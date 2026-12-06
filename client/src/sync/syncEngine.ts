import type { ConflictDTO, StateSnapshotDTO, SyncEventDTO, WorkspaceStatePayload } from '@statesync/shared';
import { io, type Socket } from 'socket.io-client';
import { StateSyncDexieDB } from '../db/indexedDb';
import { ApiClientError, api } from '../services/api';
import { generateUuid } from '../utils/device';

export interface SyncEngineCallbacks {
  onRemoteState?: (
    snapshot: StateSnapshotDTO,
    meta?: { autoMergedFields?: string[]; resolvedConflictId?: string; isOwnAck?: boolean }
  ) => void;
  onConflictDetected?: (conflict: ConflictDTO) => void;
  onConflictResolved?: (data: { conflict: ConflictDTO; snapshot: StateSnapshotDTO }) => void;
  onSocketStatusChange?: (connected: boolean) => void;
  onSyncStatusChange?: (status: {
    syncing: boolean;
    pendingCount: number;
    lastSyncedAt: number | null;
    failedAttempts: number;
    lastError: string | null;
  }) => void;
  onSyncEvent?: (event: SyncEventDTO) => void;
  onDeviceRevoked?: () => void;
  onLog?: (message: string, level?: 'info' | 'success' | 'warn' | 'error') => void;
}

export class SyncEngine {
  private readonly db: StateSyncDexieDB;
  public readonly deviceId: string;
  private token: string | null = null;
  private socket: Socket | null = null;
  private callbacks: SyncEngineCallbacks;
  private simulatedOffline = false;
  private isFlushing = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private failedAttempts = 0;
  private lastSyncedAt: number | null = null;
  private lastError: string | null = null;
  private processedIdempotencyKeys = new Set<string>();

  constructor(db: StateSyncDexieDB, deviceId: string, callbacks: SyncEngineCallbacks = {}) {
    this.db = db;
    this.deviceId = deviceId;
    this.callbacks = callbacks;
  }

  public setCallbacks(callbacks: SyncEngineCallbacks) {
    this.callbacks = callbacks;
  }

  public isOnline(): boolean {
    const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    return browserOnline && !this.simulatedOffline;
  }

  public isSimulatedOffline(): boolean {
    return this.simulatedOffline;
  }

  public setSimulatedOffline(offline: boolean): void {
    this.simulatedOffline = offline;
    if (offline) {
      this.callbacks.onLog?.('Connection dropped — entered offline local-first mode', 'warn');
      if (this.socket?.connected) {
        this.socket.disconnect();
      }
      this.callbacks.onSocketStatusChange?.(false);
    } else {
      this.callbacks.onLog?.('Connection restored — reconnecting & flushing offline queue', 'info');
      if (this.token) {
        this.connectSocket(this.token);
        void this.flushQueue();
      }
    }
  }

  public connectSocket(token: string): void {
    this.token = token;
    if (this.simulatedOffline) return;

    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }

    const wsUrl = import.meta.env.VITE_SOCKET_URL ?? import.meta.env.VITE_WS_URL ?? '';
    const socket = io(wsUrl, {
      auth: { token, deviceId: this.deviceId },
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionDelay: 1000,
    });

    socket.on('connect', () => {
      this.callbacks.onSocketStatusChange?.(true);
      this.callbacks.onLog?.('Socket.IO connected & device authenticated', 'success');
      socket.emit('device:join', this.deviceId);
    });

    socket.on('disconnect', () => {
      this.callbacks.onSocketStatusChange?.(false);
    });

    socket.on(
      'state:updated',
      (data: {
        workspaceId: string;
        originDeviceId: string | null;
        idempotencyKey?: string | null;
        snapshot: StateSnapshotDTO;
        autoMergedFields?: string[];
        resolvedConflictId?: string;
      }) => {
        if (this.simulatedOffline) return;

        // Loop prevention: ignore updates originated by this same device unless it's a conflict resolution convergence
        if (data.originDeviceId === this.deviceId && !data.resolvedConflictId) {
          return;
        }
        if (data.idempotencyKey && this.processedIdempotencyKeys.has(data.idempotencyKey)) {
          return;
        }
        if (data.idempotencyKey) {
          this.processedIdempotencyKeys.add(data.idempotencyKey);
        }

        void this.persistRemoteSnapshot(data.snapshot);
        this.callbacks.onRemoteState?.(data.snapshot, {
          autoMergedFields: data.autoMergedFields,
          resolvedConflictId: data.resolvedConflictId,
        });
      }
    );

    socket.on('conflict:detected', (conflict: ConflictDTO) => {
      if (this.simulatedOffline) return;
      this.callbacks.onConflictDetected?.(conflict);
    });

    socket.on('conflict:resolved', (data: { conflict: ConflictDTO; snapshot: StateSnapshotDTO }) => {
      if (this.simulatedOffline) return;
      void this.persistRemoteSnapshot(data.snapshot);
      this.callbacks.onConflictResolved?.(data);
    });

    socket.on('sync:event', (event: SyncEventDTO) => {
      if (this.simulatedOffline) return;
      this.callbacks.onSyncEvent?.(event);
    });

    socket.on('device:revoked', (data: { deviceId: string }) => {
      if (data.deviceId === this.deviceId) {
        this.callbacks.onDeviceRevoked?.();
      }
    });

    this.socket = socket;
  }

  public disconnect(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.token = null;
    this.callbacks.onSocketStatusChange?.(false);
  }

  private async persistRemoteSnapshot(snapshot: StateSnapshotDTO): Promise<void> {
    await this.db.saveLocalSnapshot({
      id: snapshot.id,
      userId: snapshot.userId,
      deviceId: snapshot.deviceId ?? this.deviceId,
      workspaceId: snapshot.workspaceId,
      version: snapshot.version,
      timestamp: new Date(snapshot.createdAt).getTime(),
      statePayload: snapshot.statePayload,
      syncStatus: 'SYNCED',
    });
    await this.db.setMeta(`confirmedVersion:${snapshot.workspaceId}`, snapshot.version);
    this.lastSyncedAt = Date.now();
  }

  public async enqueueAndSync(params: {
    userId: string;
    workspaceId: string;
    baseVersion: number;
    statePayload: WorkspaceStatePayload;
    immediate?: boolean;
  }): Promise<void> {
    const idempotencyKey = generateUuid();

    // 1. Persist snapshot immediately to IndexedDB
    await this.db.saveLocalSnapshot({
      id: `local-${params.workspaceId}`,
      userId: params.userId,
      deviceId: this.deviceId,
      workspaceId: params.workspaceId,
      version: params.baseVersion,
      timestamp: Date.now(),
      statePayload: params.statePayload,
      syncStatus: this.isOnline() ? 'PENDING' : 'PENDING',
    });

    // 2. Replace or queue latest pending item for this workspace (collapse rapid queued edits safely while keeping latest state)
    const existingQueued = await this.db.pendingQueue
      .where('workspaceId')
      .equals(params.workspaceId)
      .toArray();
    const queuedOnly = existingQueued.filter((item) => item.status === 'QUEUED');
    for (const oldItem of queuedOnly) {
      if (oldItem.id !== undefined) {
        await this.db.removePendingItem(oldItem.id);
      }
    }

    await this.db.enqueuePendingChange({
      workspaceId: params.workspaceId,
      deviceId: this.deviceId,
      baseVersion: params.baseVersion,
      idempotencyKey,
      statePayload: params.statePayload,
      createdAt: Date.now(),
    });

    const pendingCount = await this.db.getPendingCount();
    this.callbacks.onSyncStatusChange?.({
      syncing: false,
      pendingCount,
      lastSyncedAt: this.lastSyncedAt,
      failedAttempts: this.failedAttempts,
      lastError: this.lastError,
    });

    // Register Background Sync if available and offline
    if (!this.isOnline() && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => {
          const syncManager = (reg as unknown as { sync?: { register: (tag: string) => Promise<void> } }).sync;
          if (syncManager) {
            return syncManager.register('statesync-flush-queue');
          }
        })
        .catch(() => {});
    }

    if (this.isOnline()) {
      await this.flushQueue();
    }
  }

  public async flushQueue(): Promise<void> {
    if (!this.isOnline() || !this.token || this.isFlushing) return;

    const queue = await this.db.getPendingQueue();
    if (queue.length === 0) {
      this.callbacks.onSyncStatusChange?.({
        syncing: false,
        pendingCount: 0,
        lastSyncedAt: this.lastSyncedAt,
        failedAttempts: this.failedAttempts,
        lastError: null,
      });
      return;
    }

    this.isFlushing = true;
    this.callbacks.onSyncStatusChange?.({
      syncing: true,
      pendingCount: queue.length,
      lastSyncedAt: this.lastSyncedAt,
      failedAttempts: this.failedAttempts,
      lastError: this.lastError,
    });

    try {
      for (const item of queue) {
        if (!this.isOnline()) break;
        if (item.id === undefined) continue;

        await this.db.markPendingItemStatus(item.id, 'SYNCING');

        try {
          this.processedIdempotencyKeys.add(item.idempotencyKey);
          const result = await api.state.sync({
            workspaceId: item.workspaceId,
            deviceId: this.deviceId,
            baseVersion: item.baseVersion,
            statePayload: item.statePayload,
            idempotencyKey: item.idempotencyKey,
          });

          await this.db.removePendingItem(item.id);
          this.failedAttempts = 0;
          this.lastError = null;

          if (result.snapshot) {
            await this.persistRemoteSnapshot(result.snapshot);
            this.callbacks.onRemoteState?.(result.snapshot, {
              autoMergedFields: result.autoMergedFields,
              isOwnAck: result.status !== 'merged',
            });
            this.callbacks.onLog?.(
              `Synced workspace v${result.snapshot.version} (${result.status})`,
              'success'
            );
          }
        } catch (err) {
          if (err instanceof ApiClientError && err.status === 409) {
            // Conflict detected! Mark item as CONFLICT so it doesn't loop forever and surface conflict UI
            await this.db.markPendingItemStatus(item.id, 'CONFLICT', item.retryCount, err.message);
            const details = err.details as { conflict?: ConflictDTO } | undefined;
            if (details?.conflict) {
              this.callbacks.onConflictDetected?.(details.conflict);
              this.callbacks.onLog?.(
                `Sync conflict detected (v${details.conflict.versionA} vs base v${details.conflict.versionB})`,
                'error'
              );
            }
          } else {
            const nextRetry = item.retryCount + 1;
            this.failedAttempts += 1;
            const errMsg = err instanceof Error ? err.message : 'Sync failed';
            this.lastError = errMsg;
            await this.db.markPendingItemStatus(item.id, 'QUEUED', nextRetry, errMsg);
            this.callbacks.onLog?.(`Sync attempt failed (${errMsg}), scheduling backoff`, 'warn');

            // Exponential backoff retry
            const delayMs = Math.min(30000, 1000 * Math.pow(2, Math.min(nextRetry, 5)));
            if (this.retryTimer) clearTimeout(this.retryTimer);
            this.retryTimer = setTimeout(() => {
              void this.flushQueue();
            }, delayMs);
            break;
          }
        }
      }
    } finally {
      this.isFlushing = false;
      const remaining = await this.db.getPendingCount();
      this.callbacks.onSyncStatusChange?.({
        syncing: false,
        pendingCount: remaining,
        lastSyncedAt: this.lastSyncedAt,
        failedAttempts: this.failedAttempts,
        lastError: this.lastError,
      });
    }
  }
}
