import { SyncStatus, WorkspaceStatePayload, sanitizeStatePayload } from '@statesync/shared';
import Dexie, { type Table } from 'dexie';

export interface LocalSnapshotRecord {
  id: string;
  userId: string;
  deviceId: string;
  workspaceId: string;
  version: number;
  timestamp: number;
  statePayload: WorkspaceStatePayload;
  syncStatus: SyncStatus;
}

export interface PendingSyncItem {
  id?: number;
  workspaceId: string;
  deviceId: string;
  baseVersion: number;
  idempotencyKey: string;
  statePayload: WorkspaceStatePayload;
  createdAt: number;
  retryCount: number;
  status: 'QUEUED' | 'SYNCING' | 'CONFLICT' | 'FAILED';
  lastError?: string;
}

export interface MetaRecord {
  key: string;
  value: string | number | boolean | null;
}

export class StateSyncDexieDB extends Dexie {
  snapshots!: Table<LocalSnapshotRecord, string>;
  pendingQueue!: Table<PendingSyncItem, number>;
  meta!: Table<MetaRecord, string>;

  constructor(dbName: string) {
    super(dbName);
    this.version(1).stores({
      snapshots: 'id, workspaceId, deviceId, version, timestamp, syncStatus',
      pendingQueue: '++id, workspaceId, deviceId, baseVersion, idempotencyKey, createdAt, status',
      meta: 'key',
    });
  }

  async saveLocalSnapshot(record: LocalSnapshotRecord): Promise<void> {
    const clean: LocalSnapshotRecord = {
      ...record,
      statePayload: sanitizeStatePayload(record.statePayload),
    };
    await this.snapshots.put(clean);
  }

  async getLatestLocalSnapshot(workspaceId: string): Promise<LocalSnapshotRecord | undefined> {
    const items = await this.snapshots.where('workspaceId').equals(workspaceId).toArray();
    if (items.length === 0) return undefined;
    items.sort((a, b) => b.timestamp - a.timestamp || b.version - a.version);
    return items[0];
  }

  async enqueuePendingChange(
    item: Omit<PendingSyncItem, 'id' | 'retryCount' | 'status'>
  ): Promise<number> {
    const cleanItem: PendingSyncItem = {
      ...item,
      statePayload: sanitizeStatePayload(item.statePayload),
      retryCount: 0,
      status: 'QUEUED',
    };
    return this.pendingQueue.add(cleanItem);
  }

  async getPendingQueue(workspaceId?: string): Promise<PendingSyncItem[]> {
    const all = workspaceId
      ? await this.pendingQueue.where('workspaceId').equals(workspaceId).toArray()
      : await this.pendingQueue.toArray();
    return all
      .filter((item) => item.status !== 'CONFLICT')
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  async getPendingCount(workspaceId?: string): Promise<number> {
    const items = await this.getPendingQueue(workspaceId);
    return items.length;
  }

  async removePendingItem(id: number): Promise<void> {
    await this.pendingQueue.delete(id);
  }

  async markPendingItemStatus(
    id: number,
    status: PendingSyncItem['status'],
    retryCount?: number,
    lastError?: string
  ): Promise<void> {
    await this.pendingQueue.update(id, {
      status,
      ...(retryCount !== undefined ? { retryCount } : {}),
      ...(lastError !== undefined ? { lastError } : {}),
    });
  }

  async clearWorkspaceQueue(workspaceId: string): Promise<void> {
    await this.pendingQueue.where('workspaceId').equals(workspaceId).delete();
  }

  async setMeta(key: string, value: string | number | boolean | null): Promise<void> {
    await this.meta.put({ key, value });
  }

  async getMeta<T = string | number | boolean | null>(key: string): Promise<T | undefined> {
    const record = await this.meta.get(key);
    return record?.value as T | undefined;
  }

  async clearAll(): Promise<void> {
    await Promise.all([
      this.snapshots.clear(),
      this.pendingQueue.clear(),
      this.meta.clear(),
    ]);
  }
}

export function createStateSyncDB(dbName: string): StateSyncDexieDB {
  return new StateSyncDexieDB(dbName);
}

export const mainDB = createStateSyncDB('StateSyncDB_Main');
