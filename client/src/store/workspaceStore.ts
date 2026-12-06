import {
  type ConflictDTO,
  type DashboardItem,
  type DashboardLayout,
  type DeviceDTO,
  type FormProgressState,
  type OpenPanelsState,
  type PartiallyCompletedAction,
  type StateSnapshotDTO,
  type SyncEventDTO,
  type TempCalculationsState,
  type WidgetItem,
  type WidgetType,
  type WorkflowStage,
  type WorkspaceDTO,
  type WorkspaceStatePayload,
  createDefaultWorkspacePayload,
  sanitizeStatePayload,
} from '@statesync/shared';
import { createStore, useStore } from 'zustand';
import { StateSyncDexieDB, mainDB } from '../db/indexedDb';
import { api } from '../services/api';
import { SyncEngine } from '../sync/syncEngine';
import { generateUuid, getOrCreateLocalDeviceId } from '../utils/device';

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warn' | 'error';
  timestamp: number;
  read: boolean;
}

export interface RecoveryCandidate {
  workspaceId: string;
  snapshotId: string;
  workspaceName: string;
  version: number;
  payload: WorkspaceStatePayload;
  syncedAt: string;
  deviceName?: string;
}

export interface DeviceWorkspaceState {
  deviceId: string;
  activeWorkspaceId: string | null;
  confirmedVersion: number;
  payload: WorkspaceStatePayload | null;
  dirtySeq: number;
  flushedSeq: number;

  // Server & workspace metadata
  workspaces: WorkspaceDTO[];
  devices: Array<DeviceDTO & { lastSyncedVersion?: number | null }>;
  pendingConflicts: ConflictDTO[];
  syncEvents: SyncEventDTO[];
  notifications: NotificationItem[];

  // Sync telemetry
  isOnline: boolean;
  isSimulatedOffline: boolean;
  socketConnected: boolean;
  syncing: boolean;
  pendingCount: number;
  lastSyncedAt: number | null;
  failedAttempts: number;
  lastError: string | null;

  // Recovery flow
  recoveryCandidate: RecoveryCandidate | null;
  showRecoveryModal: boolean;

  // Core lifecycle actions
  setOnlineStatus: (online: boolean) => void;
  setSimulatedOffline: (offline: boolean) => void;
  setSocketConnected: (connected: boolean) => void;
  setSyncTelemetry: (telemetry: {
    syncing: boolean;
    pendingCount: number;
    lastSyncedAt: number | null;
    failedAttempts: number;
    lastError: string | null;
  }) => void;
  addNotification: (n: Omit<NotificationItem, 'id' | 'timestamp' | 'read'>) => void;
  markAllNotificationsRead: () => void;

  // Hydrate & load
  loadDashboardData: () => Promise<void>;
  loadWorkspace: (workspaceId: string, userId: string, db?: StateSyncDexieDB) => Promise<void>;
  applyRemoteSnapshot: (
    snapshot: StateSnapshotDTO,
    meta?: { autoMergedFields?: string[]; resolvedConflictId?: string; isOwnAck?: boolean }
  ) => void;
  checkRecoveryCandidate: (userId: string) => Promise<void>;
  dismissRecoveryModal: () => void;
  acceptRecovery: (action: 'RESUMED' | 'CLEAN_WORKSPACE') => Promise<WorkspaceStatePayload | null>;

  // Workspace State Payload mutations (all captured automatically!)
  setPayloadDirect: (payload: WorkspaceStatePayload, confirmedVersion?: number) => void;
  setRoute: (route: string) => void;
  setActiveProject: (project: string) => void;
  setActiveDashboard: (dashboardId: string) => void;
  createDashboard: (title: string) => DashboardItem | null;
  renameDashboard: (dashboardId: string, title: string) => void;
  deleteDashboard: (dashboardId: string) => void;
  setDashboardLayout: (dashboardId: string, layout: DashboardLayout) => void;
  addWidget: (dashboardId: string, type: WidgetType, title: string) => void;
  updateWidget: (dashboardId: string, widgetId: string, patch: Partial<WidgetItem>) => void;
  removeWidget: (dashboardId: string, widgetId: string) => void;
  moveWidget: (dashboardId: string, widgetId: string, direction: 'up' | 'down') => void;
  toggleSelectWidget: (widgetId: string) => void;
  togglePanel: (panel: keyof OpenPanelsState) => void;
  setActiveTab: (tab: string) => void;
  setScrollPosition: (x: number, y: number, recordDirty?: boolean) => void;
  setUnsavedNotes: (text: string) => void;
  updateFormProgress: (patch: Partial<FormProgressState>) => void;
  toggleChecklistItem: (itemId: string) => void;
  setWorkflowStage: (stage: WorkflowStage) => void;
  updateTempCalculations: (patch: Partial<TempCalculationsState>) => void;
  setPartiallyCompletedAction: (action: PartiallyCompletedAction | null) => void;
  resetStore: () => void;
}

export function createWorkspaceStore(initialDeviceId: string, db: StateSyncDexieDB) {
  return createStore<DeviceWorkspaceState>((set, get) => {
    const mutatePayload = (
      updater: (prev: WorkspaceStatePayload) => WorkspaceStatePayload,
      changedCriticalField?: string
    ) => {
      const current = get().payload;
      if (!current) return;
      const now = Date.now();
      const updated = sanitizeStatePayload(updater(current));
      updated.lastInteractionAt = now;
      if (changedCriticalField) {
        updated.fieldTimestamps = {
          ...(updated.fieldTimestamps ?? {}),
          [changedCriticalField]: now,
        };
      }
      set((state) => ({
        payload: updated,
        dirtySeq: state.dirtySeq + 1,
      }));
    };

    return {
      deviceId: initialDeviceId,
      activeWorkspaceId: null,
      confirmedVersion: 0,
      payload: null,
      dirtySeq: 0,
      flushedSeq: 0,

      workspaces: [],
      devices: [],
      pendingConflicts: [],
      syncEvents: [],
      notifications: [],

      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      isSimulatedOffline: false,
      socketConnected: false,
      syncing: false,
      pendingCount: 0,
      lastSyncedAt: null,
      failedAttempts: 0,
      lastError: null,

      recoveryCandidate: null,
      showRecoveryModal: false,

      setOnlineStatus: (online) => set({ isOnline: online }),
      setSimulatedOffline: (offline) => set({ isSimulatedOffline: offline }),
      setSocketConnected: (connected) => set({ socketConnected: connected }),
      setSyncTelemetry: (telemetry) => set(telemetry),

      addNotification: (n) =>
        set((state) => ({
          notifications: [
            {
              ...n,
              id: generateUuid(),
              timestamp: Date.now(),
              read: false,
            },
            ...state.notifications,
          ].slice(0, 30),
        })),

      markAllNotificationsRead: () =>
        set((state) => ({
          notifications: state.notifications.map((item) => ({ ...item, read: true })),
        })),

      loadDashboardData: async () => {
        try {
          const [wsRes, devRes, confRes, syncRes] = await Promise.all([
            api.workspaces.list(),
            api.devices.list(),
            api.conflicts.list('PENDING'),
            api.state.syncStatus(get().activeWorkspaceId ?? undefined),
          ]);
          set({
            workspaces: wsRes.workspaces,
            devices: devRes.devices,
            pendingConflicts: confRes.conflicts,
            syncEvents: syncRes.events,
          });
        } catch {
          // Offline safe: keep existing cached metadata
        }
      },

      loadWorkspace: async (workspaceId, userId, targetDb = db) => {
        const localSnap = await targetDb.getLatestLocalSnapshot(workspaceId);
        const pendingCount = await targetDb.getPendingCount(workspaceId);

        if (get().isOnline && !get().isSimulatedOffline) {
          try {
            const { workspace, snapshot, pendingConflicts } = await api.state.latest(workspaceId);
            const serverVersion = snapshot?.version ?? 0;

            // If we have unsynced pending changes locally for this workspace, prefer local state until flushed!
            if (localSnap && pendingCount > 0) {
              set({
                activeWorkspaceId: workspaceId,
                confirmedVersion: Math.max(serverVersion, localSnap.version),
                payload: localSnap.statePayload,
                pendingConflicts,
                pendingCount,
              });
              await targetDb.setMeta('activeWorkspaceId', workspaceId);
              return;
            }

            if (snapshot) {
              await targetDb.saveLocalSnapshot({
                id: snapshot.id,
                userId,
                deviceId: snapshot.deviceId ?? get().deviceId,
                workspaceId,
                version: snapshot.version,
                timestamp: new Date(snapshot.createdAt).getTime(),
                statePayload: snapshot.statePayload,
                syncStatus: 'SYNCED',
              });
              await targetDb.setMeta(`confirmedVersion:${workspaceId}`, snapshot.version);
              await targetDb.setMeta('activeWorkspaceId', workspaceId);

              set({
                activeWorkspaceId: workspaceId,
                confirmedVersion: snapshot.version,
                payload: snapshot.statePayload,
                pendingConflicts,
                lastSyncedAt: new Date(snapshot.createdAt).getTime(),
              });
              return;
            }

            const fallbackPayload = createDefaultWorkspacePayload(workspace.id, workspace.name);
            set({
              activeWorkspaceId: workspaceId,
              confirmedVersion: 0,
              payload: fallbackPayload,
              pendingConflicts,
            });
            return;
          } catch {
            // Fall through to IndexedDB offline recovery
          }
        }

        if (localSnap) {
          await targetDb.setMeta('activeWorkspaceId', workspaceId);
          set({
            activeWorkspaceId: workspaceId,
            confirmedVersion: localSnap.version,
            payload: localSnap.statePayload,
            pendingCount,
          });
        }
      },

      applyRemoteSnapshot: (snapshot, meta) => {
        const state = get();
        if (state.activeWorkspaceId && snapshot.workspaceId !== state.activeWorkspaceId) {
          return;
        }
        const hasNewerLocalEdits = state.dirtySeq > state.flushedSeq;
        const shouldApplyPayload =
          Boolean(meta?.resolvedConflictId) ||
          (!meta?.isOwnAck && !hasNewerLocalEdits) ||
          (meta?.autoMergedFields && meta.autoMergedFields.length > 0 && !hasNewerLocalEdits);

        set({
          activeWorkspaceId: snapshot.workspaceId,
          confirmedVersion: Math.max(state.confirmedVersion, snapshot.version),
          ...(shouldApplyPayload ? { payload: snapshot.statePayload } : {}),
          lastSyncedAt: new Date(snapshot.createdAt).getTime(),
          ...(meta?.resolvedConflictId
            ? {
                pendingConflicts: state.pendingConflicts.filter(
                  (c) => c.id !== meta.resolvedConflictId
                ),
                flushedSeq: state.dirtySeq,
              }
            : {}),
        });
      },

      checkRecoveryCandidate: async (_userId) => {
        if (sessionStorage.getItem('statesync_recovery_checked') === '1') return;
        sessionStorage.setItem('statesync_recovery_checked', '1');

        try {
          const { recoverable } = await api.recovery.latest();
          if (recoverable && recoverable.snapshot) {
            set({
              recoveryCandidate: {
                workspaceId: recoverable.workspace.id,
                snapshotId: recoverable.snapshot.id,
                workspaceName: recoverable.workspace.name,
                version: recoverable.snapshot.version,
                payload: recoverable.snapshot.statePayload,
                syncedAt: recoverable.snapshot.createdAt,
                deviceName: recoverable.device?.deviceName,
              },
              showRecoveryModal: true,
            });
          }
        } catch {
          // Offline fallback: check IndexedDB for last active workspace
          const savedWsId = await db.getMeta<string>('activeWorkspaceId');
          if (savedWsId) {
            const localSnap = await db.getLatestLocalSnapshot(savedWsId);
            if (localSnap) {
              set({
                recoveryCandidate: {
                  workspaceId: savedWsId,
                  snapshotId: localSnap.id,
                  workspaceName: localSnap.statePayload.workspaceName,
                  version: localSnap.version,
                  payload: localSnap.statePayload,
                  syncedAt: new Date(localSnap.timestamp).toISOString(),
                  deviceName: 'Local IndexedDB Cache',
                },
                showRecoveryModal: true,
              });
            }
          }
        }
      },

      dismissRecoveryModal: () => set({ showRecoveryModal: false }),

      acceptRecovery: async (action) => {
        const candidate = get().recoveryCandidate;
        if (!candidate) {
          set({ showRecoveryModal: false });
          return null;
        }

        try {
          const { restoredSnapshot } = await api.recovery.resume({
            workspaceId: candidate.workspaceId,
            snapshotId: candidate.snapshotId,
            action,
          });
          set({
            activeWorkspaceId: candidate.workspaceId,
            confirmedVersion: restoredSnapshot.version,
            payload: restoredSnapshot.statePayload,
            showRecoveryModal: false,
            recoveryCandidate: null,
          });
          await db.setMeta('activeWorkspaceId', candidate.workspaceId);
          return restoredSnapshot.statePayload;
        } catch {
          // Offline recovery from local cache
          const payload =
            action === 'CLEAN_WORKSPACE'
              ? createDefaultWorkspacePayload(candidate.workspaceId, candidate.workspaceName)
              : candidate.payload;
          set({
            activeWorkspaceId: candidate.workspaceId,
            confirmedVersion: candidate.version,
            payload,
            showRecoveryModal: false,
            recoveryCandidate: null,
          });
          return payload;
        }
      },

      setPayloadDirect: (payload, confirmedVersion) =>
        set((state) => ({
          activeWorkspaceId: payload.workspaceId,
          payload,
          ...(confirmedVersion !== undefined ? { confirmedVersion } : {}),
          dirtySeq: state.dirtySeq,
        })),

      setRoute: (route) => {
        const current = get().payload;
        if (!current || current.route === route) return;
        mutatePayload((p) => ({ ...p, route }));
      },

      setActiveProject: (activeProject) =>
        mutatePayload((p) => ({ ...p, activeProject }), 'activeProject'),

      setActiveDashboard: (activeDashboardId) =>
        mutatePayload((p) => ({ ...p, activeDashboardId }), 'activeDashboardId'),

      createDashboard: (title) => {
        const current = get().payload;
        if (!current) return null;
        const now = Date.now();
        const newDash: DashboardItem = {
          id: `dash-${generateUuid().slice(0, 8)}`,
          title: title.trim() || 'Untitled Dashboard',
          layout: 'grid',
          updatedAt: now,
          widgets: [
            {
              id: `w-${generateUuid().slice(0, 6)}`,
              type: 'revenue',
              title: 'Revenue',
              value: '$48,200',
              subtitle: 'Current period',
              trend: '+11.4%',
              order: 0,
            },
            {
              id: `w-${generateUuid().slice(0, 6)}`,
              type: 'transactions',
              title: 'Transactions',
              value: '1,290',
              subtitle: 'Completed orders',
              trend: '+5.1%',
              order: 1,
            },
            {
              id: `w-${generateUuid().slice(0, 6)}`,
              type: 'conversion',
              title: 'Conversion Rate',
              value: '3.92%',
              subtitle: 'Session to checkout',
              trend: '+0.4%',
              order: 2,
            },
          ],
        };

        mutatePayload(
          (p) => ({
            ...p,
            activeDashboardId: newDash.id,
            dashboards: [...p.dashboards, newDash],
          }),
          'dashboards'
        );
        return newDash;
      },

      renameDashboard: (dashboardId, title) =>
        mutatePayload(
          (p) => ({
            ...p,
            dashboards: p.dashboards.map((d) =>
              d.id === dashboardId ? { ...d, title, updatedAt: Date.now() } : d
            ),
          }),
          'dashboards'
        ),

      deleteDashboard: (dashboardId) =>
        mutatePayload((p) => {
          const remaining = p.dashboards.filter((d) => d.id !== dashboardId);
          return {
            ...p,
            dashboards: remaining,
            activeDashboardId:
              p.activeDashboardId === dashboardId
                ? (remaining[0]?.id ?? '')
                : p.activeDashboardId,
          };
        }, 'dashboards'),

      setDashboardLayout: (dashboardId, layout) =>
        mutatePayload(
          (p) => ({
            ...p,
            dashboards: p.dashboards.map((d) =>
              d.id === dashboardId ? { ...d, layout, updatedAt: Date.now() } : d
            ),
          }),
          'dashboards'
        ),

      addWidget: (dashboardId, type, title) => {
        const defaultValues: Record<WidgetType, { value: string; trend: string; content?: string }> = {
          revenue: { value: '$94,500', trend: '+12.8%' },
          transactions: { value: '2,410', trend: '+7.3%' },
          conversion: { value: '4.18%', trend: '+0.6%' },
          notes: { value: 'Draft', trend: '', content: 'Add strategic observations here...' },
          metric: { value: '99.4%', trend: '+0.2%' },
          tasks: { value: '3 / 5', trend: 'On track', content: 'Pending review tasks' },
        };
        const preset = defaultValues[type];
        mutatePayload((p) => ({
          ...p,
          dashboards: p.dashboards.map((d) => {
            if (d.id !== dashboardId) return d;
            const newWidget: WidgetItem = {
              id: `w-${generateUuid().slice(0, 6)}`,
              type,
              title: title || type.toUpperCase(),
              value: preset.value,
              trend: preset.trend,
              content: preset.content,
              order: d.widgets.length,
            };
            return {
              ...d,
              updatedAt: Date.now(),
              widgets: [...d.widgets, newWidget],
            };
          }),
        }), 'dashboards');
      },

      updateWidget: (dashboardId, widgetId, patch) =>
        mutatePayload(
          (p) => ({
            ...p,
            dashboards: p.dashboards.map((d) =>
              d.id === dashboardId
                ? {
                    ...d,
                    updatedAt: Date.now(),
                    widgets: d.widgets.map((w) => (w.id === widgetId ? { ...w, ...patch } : w)),
                  }
                : d
            ),
          }),
          'dashboards'
        ),

      removeWidget: (dashboardId, widgetId) =>
        mutatePayload(
          (p) => ({
            ...p,
            selectedWidgetIds: p.selectedWidgetIds.filter((id) => id !== widgetId),
            dashboards: p.dashboards.map((d) =>
              d.id === dashboardId
                ? {
                    ...d,
                    updatedAt: Date.now(),
                    widgets: d.widgets
                      .filter((w) => w.id !== widgetId)
                      .map((w, idx) => ({ ...w, order: idx })),
                  }
                : d
            ),
          }),
          'dashboards'
        ),

      moveWidget: (dashboardId, widgetId, direction) =>
        mutatePayload(
          (p) => ({
            ...p,
            dashboards: p.dashboards.map((d) => {
              if (d.id !== dashboardId) return d;
              const sorted = [...d.widgets].sort((a, b) => a.order - b.order);
              const idx = sorted.findIndex((w) => w.id === widgetId);
              if (idx < 0) return d;
              const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
              if (targetIdx < 0 || targetIdx >= sorted.length) return d;
              const temp = sorted[idx];
              sorted[idx] = sorted[targetIdx];
              sorted[targetIdx] = temp;
              return {
                ...d,
                updatedAt: Date.now(),
                widgets: sorted.map((w, i) => ({ ...w, order: i })),
              };
            }),
          }),
          'dashboards'
        ),

      toggleSelectWidget: (widgetId) =>
        mutatePayload((p) => {
          const exists = p.selectedWidgetIds.includes(widgetId);
          return {
            ...p,
            selectedWidgetIds: exists
              ? p.selectedWidgetIds.filter((id) => id !== widgetId)
              : [...p.selectedWidgetIds, widgetId],
          };
        }),

      togglePanel: (panel) =>
        mutatePayload((p) => ({
          ...p,
          openPanels: {
            ...p.openPanels,
            [panel]: !p.openPanels[panel],
          },
        })),

      setActiveTab: (activeTab) => mutatePayload((p) => ({ ...p, activeTab })),

      setScrollPosition: (x, y, recordDirty = true) => {
        const current = get().payload;
        if (!current) return;
        if (current.scrollPosition.x === x && current.scrollPosition.y === y) return;
        if (recordDirty) {
          mutatePayload((p) => ({ ...p, scrollPosition: { x, y } }));
        } else {
          set({
            payload: { ...current, scrollPosition: { x, y } },
          });
        }
      },

      setUnsavedNotes: (unsavedNotes) =>
        mutatePayload((p) => ({ ...p, unsavedNotes }), 'unsavedNotes'),

      updateFormProgress: (patch) =>
        mutatePayload(
          (p) => ({
            ...p,
            formProgress: { ...p.formProgress, ...patch },
          }),
          'formProgress'
        ),

      toggleChecklistItem: (itemId) =>
        mutatePayload(
          (p) => ({
            ...p,
            formProgress: {
              ...p.formProgress,
              checklist: p.formProgress.checklist.map((item) =>
                item.id === itemId ? { ...item, done: !item.done } : item
              ),
            },
          }),
          'formProgress'
        ),

      setWorkflowStage: (workflowStage) =>
        mutatePayload((p) => ({ ...p, workflowStage }), 'workflowStage'),

      updateTempCalculations: (patch) =>
        mutatePayload((p) => {
          const next = { ...p.tempCalculations, ...patch };
          next.projectedTotal = Number(
            (next.baseRevenue * (1 + next.growthRate / 100)).toFixed(2)
          );
          return { ...p, tempCalculations: next };
        }, 'tempCalculations'),

      setPartiallyCompletedAction: (partiallyCompletedAction) =>
        mutatePayload(
          (p) => ({ ...p, partiallyCompletedAction }),
          'partiallyCompletedAction'
        ),

      resetStore: () =>
        set({
          activeWorkspaceId: null,
          confirmedVersion: 0,
          payload: null,
          dirtySeq: 0,
          workspaces: [],
          devices: [],
          pendingConflicts: [],
          syncEvents: [],
          recoveryCandidate: null,
          showRecoveryModal: false,
        }),
    };
  });
}

const initialDeviceId = getOrCreateLocalDeviceId();
export const mainWorkspaceStore = createWorkspaceStore(initialDeviceId, mainDB);
export const mainSyncEngine = new SyncEngine(mainDB, initialDeviceId);

export function useWorkspaceStore(): DeviceWorkspaceState;
export function useWorkspaceStore<T>(selector: (state: DeviceWorkspaceState) => T): T;
export function useWorkspaceStore<T>(selector?: (state: DeviceWorkspaceState) => T) {
  return useStore(mainWorkspaceStore, selector as (state: DeviceWorkspaceState) => T);
}
