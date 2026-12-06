import {
  type ConflictDTO,
  type StateSnapshotDTO,
  type WorkspaceStatePayload,
  createDefaultWorkspacePayload,
} from '@statesync/shared';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Database,
  GitCompare,
  Laptop,
  Play,
  RefreshCw,
  RotateCcw,
  Tablet,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { type StoreApi, useStore } from 'zustand';
import { createStateSyncDB, type StateSyncDexieDB } from '../db/indexedDb';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { type DeviceWorkspaceState, createWorkspaceStore } from '../store/workspaceStore';
import { SyncEngine } from '../sync/syncEngine';
import { generateUuid } from '../utils/device';
import { WorkspaceEditorView } from '../components/WorkspaceEditorView';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';

interface DemoLogEntry {
  id: string;
  source: 'Device A' | 'Device B' | 'Server' | 'System';
  message: string;
  level: 'info' | 'success' | 'warn' | 'error';
  timestamp: string;
}

interface DemoRuntime {
  deviceIdA: string;
  deviceIdB: string;
  dbA: StateSyncDexieDB;
  dbB: StateSyncDexieDB;
  storeA: StoreApi<DeviceWorkspaceState>;
  storeB: StoreApi<DeviceWorkspaceState>;
  engineA: SyncEngine;
  engineB: SyncEngine;
}

const DEMO_DEVICE_A_KEY = 'statesync_demo_device_a_id';
const DEMO_DEVICE_B_KEY = 'statesync_demo_device_b_id';
const DEMO_WORKSPACE_KEY = 'statesync_demo_workspace_id';

function getOrCreateDemoId(key: string): string {
  let val = localStorage.getItem(key);
  if (!val) {
    val = generateUuid();
    localStorage.setItem(key, val);
  }
  return val;
}

function createSalesAnalyticsPayload(workspaceId: string): WorkspaceStatePayload {
  const base = createDefaultWorkspacePayload(workspaceId, 'Demo · Sales Analytics');
  const dashId = `dash-sales-${workspaceId.slice(0, 6)}`;
  base.activeProject = 'Q4 Enterprise Funnel';
  base.activeDashboardId = dashId;
  base.workflowStage = 'analysis';
  base.openPanels = { notes: true, inspector: false, calculator: false, activity: false };
  base.unsavedNotes = 'Demo Data: Initial Q4 Sales Analytics review started on Laptop.';
  base.dashboards = [
    {
      id: dashId,
      title: 'Sales Analytics',
      layout: 'grid',
      updatedAt: Date.now(),
      widgets: [
        {
          id: 'w-demo-rev',
          type: 'revenue',
          title: 'Revenue',
          value: '$142,800',
          subtitle: 'Demo Q4 target',
          trend: '+18.4%',
          order: 0,
        },
        {
          id: 'w-demo-tx',
          type: 'transactions',
          title: 'Transactions',
          value: '4,120',
          subtitle: 'Completed orders',
          trend: '+9.2%',
          order: 1,
        },
        {
          id: 'w-demo-conv',
          type: 'conversion',
          title: 'Conversion Rate',
          value: '4.85%',
          subtitle: 'Checkout funnel',
          trend: '+1.1%',
          order: 2,
        },
        {
          id: 'w-demo-notes',
          type: 'notes',
          title: 'Notes',
          value: 'Active',
          content: 'Demo Data: Track enterprise demo conversions closely.',
          order: 3,
        },
      ],
    },
  ];
  return base;
}

export const LiveDemoPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);

  const [runtime, setRuntime] = useState<DemoRuntime | null>(null);
  const [demoWorkspaceId, setDemoWorkspaceId] = useState<string | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [activeConflict, setActiveConflict] = useState<ConflictDTO | null>(null);
  const [deviceBToast, setDeviceBToast] = useState<string | null>(null);
  const [logs, setLogs] = useState<DemoLogEntry[]>([]);
  const [stepCompleted, setStepCompleted] = useState<number>(1);
  const [deviceBOpened, setDeviceBOpened] = useState(true);

  const lastSeqARef = useRef(0);
  const lastSeqBRef = useRef(0);
  const runtimeRef = useRef<DemoRuntime | null>(null);
  const initPromiseRef = useRef<Promise<void> | null>(null);

  const appendLog = (
    source: DemoLogEntry['source'],
    message: string,
    level: DemoLogEntry['level'] = 'info'
  ) => {
    setLogs((prev) =>
      [
        {
          id: generateUuid(),
          source,
          message,
          level,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ].slice(0, 60)
    );
  };

  const setupDemoEnvironment = async (forceReset = false) => {
    if (!user || !token) return;
    setInitializing(true);
    setActiveConflict(null);
    setDeviceBToast(null);

    try {
      const deviceIdA = getOrCreateDemoId(DEMO_DEVICE_A_KEY);
      const deviceIdB = getOrCreateDemoId(DEMO_DEVICE_B_KEY);

      const dbA = createStateSyncDB('StateSyncDB_Demo_DeviceA');
      const dbB = createStateSyncDB('StateSyncDB_Demo_DeviceB');

      if (forceReset) {
        await Promise.all([dbA.clearAll(), dbB.clearAll()]);
        localStorage.removeItem(DEMO_WORKSPACE_KEY);
      }

      // Register both simulated devices in PostgreSQL
      await Promise.all([
        api.devices.register({
          deviceId: deviceIdA,
          deviceName: 'Device A — Laptop (Demo)',
          browser: 'Simulated Chrome Laptop',
        }),
        api.devices.register({
          deviceId: deviceIdB,
          deviceName: 'Device B — Tablet (Demo)',
          browser: 'Simulated Safari Tablet',
        }),
      ]);

      // Ensure a dedicated Demo Workspace exists
      let wsId = !forceReset ? localStorage.getItem(DEMO_WORKSPACE_KEY) : null;
      if (wsId) {
        try {
          await api.workspaces.get(wsId);
        } catch {
          wsId = null;
        }
      }

      if (!wsId) {
        const created = await api.workspaces.create({
          name: 'Demo · Sales Analytics',
          description: 'Labeled demo workspace for side-by-side cross-device verification',
        });
        wsId = created.workspace.id;
        localStorage.setItem(DEMO_WORKSPACE_KEY, wsId);

        const initialDemoPayload = createSalesAnalyticsPayload(wsId);
        await api.state.sync({
          workspaceId: wsId,
          deviceId: deviceIdA,
          baseVersion: 1,
          statePayload: initialDemoPayload,
          idempotencyKey: generateUuid(),
        });
      }

      const storeA = createWorkspaceStore(deviceIdA, dbA);
      const storeB = createWorkspaceStore(deviceIdB, dbB);
      const engineA = new SyncEngine(dbA, deviceIdA);
      const engineB = new SyncEngine(dbB, deviceIdB);

      engineA.setCallbacks({
        onRemoteState: (snapshot, meta) => {
          storeA.getState().applyRemoteSnapshot(snapshot, meta);
          if (meta?.resolvedConflictId) {
            setActiveConflict(null);
            appendLog('Device A', `Converged on resolved state v${snapshot.version}`, 'success');
          } else if (!meta?.isOwnAck) {
            appendLog('Device A', `Received Socket.IO state v${snapshot.version}`, 'info');
          }
        },
        onConflictDetected: (conflict) => {
          setActiveConflict(conflict);
          appendLog(
            'Server',
            `Conflict detected! v${conflict.versionA} vs base v${conflict.versionB}`,
            'error'
          );
        },
        onConflictResolved: ({ conflict, snapshot }) => {
          setActiveConflict(null);
          storeA.getState().applyRemoteSnapshot(snapshot, { resolvedConflictId: conflict.id });
        },
        onSocketStatusChange: (connected) => storeA.getState().setSocketConnected(connected),
        onSyncStatusChange: (tel) => storeA.getState().setSyncTelemetry(tel),
        onLog: (msg, level) => appendLog('Device A', msg, level),
      });

      engineB.setCallbacks({
        onRemoteState: (snapshot, meta) => {
          storeB.getState().applyRemoteSnapshot(snapshot, meta);
          if (!meta?.isOwnAck) {
            setDeviceBToast(`Synced live via Socket.IO → v${snapshot.version}`);
            setTimeout(() => setDeviceBToast(null), 5000);
          }
          if (meta?.resolvedConflictId) {
            setActiveConflict(null);
            appendLog('Device B', `Converged on resolved state v${snapshot.version}`, 'success');
          } else if (!meta?.isOwnAck) {
            appendLog(
              'Device B',
              `Received real-time Socket.IO update → v${snapshot.version}`,
              'success'
            );
          }
        },
        onConflictDetected: (conflict) => {
          setActiveConflict(conflict);
          appendLog('Device B', `Conflict alert received (${conflict.id.slice(0, 8)})`, 'warn');
        },
        onConflictResolved: ({ conflict, snapshot }) => {
          setActiveConflict(null);
          storeB.getState().applyRemoteSnapshot(snapshot, { resolvedConflictId: conflict.id });
        },
        onSocketStatusChange: (connected) => storeB.getState().setSocketConnected(connected),
        onSyncStatusChange: (tel) => storeB.getState().setSyncTelemetry(tel),
        onLog: (msg, level) => appendLog('Device B', msg, level),
      });

      engineA.connectSocket(token);
      engineB.connectSocket(token);

      await Promise.all([
        storeA.getState().loadWorkspace(wsId, user.id, dbA),
        storeB.getState().loadWorkspace(wsId, user.id, dbB),
      ]);

      // Check if there are any pending conflicts on server for this demo workspace
      const latestServer = await api.state.latest(wsId);
      if (latestServer.pendingConflicts.length > 0) {
        setActiveConflict(latestServer.pendingConflicts[0]);
      }

      lastSeqARef.current = storeA.getState().dirtySeq;
      lastSeqBRef.current = storeB.getState().dirtySeq;

      setDemoWorkspaceId(wsId);
      const nextRuntime: DemoRuntime = {
        deviceIdA,
        deviceIdB,
        dbA,
        dbB,
        storeA,
        storeB,
        engineA,
        engineB,
      };
      runtimeRef.current = nextRuntime;
      setRuntime(nextRuntime);
      setStepCompleted(1);
      appendLog(
        'System',
        forceReset
          ? 'Demo reset: created fresh Sales Analytics workspace & isolated IndexedDB stores.'
          : 'Live Demo initialized with 2 independent IndexedDBs, Zustand stores & Socket.IO clients.',
        'info'
      );
    } finally {
      setInitializing(false);
    }
  };

  useEffect(() => {
    if (!user?.id || !token) return;
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      if (runtimeRef.current) {
        runtimeRef.current.engineA.connectSocket(token);
        runtimeRef.current.engineB.connectSocket(token);
      } else if (!initPromiseRef.current) {
        initPromiseRef.current = setupDemoEnvironment(false).finally(() => {
          initPromiseRef.current = null;
        });
      }
    }, 50);
    return () => {
      active = false;
      clearTimeout(timer);
      runtimeRef.current?.engineA.disconnect();
      runtimeRef.current?.engineB.disconnect();
    };
  }, [user?.id, token]);

  // Subscribe to Store A mutations -> Device A IndexedDB + SyncEngine A
  useEffect(() => {
    if (!runtime || !user || !demoWorkspaceId) return;
    let timerA: ReturnType<typeof setTimeout> | null = null;
    const unsubA = runtime.storeA.subscribe((state) => {
      if (state.dirtySeq > lastSeqARef.current && state.payload) {
        if (timerA) clearTimeout(timerA);
        timerA = setTimeout(() => {
          const cur = runtime.storeA.getState();
          if (!cur.payload) return;
          lastSeqARef.current = cur.dirtySeq;
          runtime.storeA.setState({ flushedSeq: cur.dirtySeq });
          appendLog(
            'Device A',
            cur.isSimulatedOffline
              ? 'Saved edit locally to Device A IndexedDB (queued offline)'
              : 'Persisted to IndexedDB & syncing to backend...',
            cur.isSimulatedOffline ? 'warn' : 'info'
          );
          void runtime.engineA.enqueueAndSync({
            userId: user.id,
            workspaceId: demoWorkspaceId,
            baseVersion: cur.confirmedVersion,
            statePayload: cur.payload,
          });
        }, 280);
      }
    });

    let timerB: ReturnType<typeof setTimeout> | null = null;
    const unsubB = runtime.storeB.subscribe((state) => {
      if (state.dirtySeq > lastSeqBRef.current && state.payload) {
        if (timerB) clearTimeout(timerB);
        timerB = setTimeout(() => {
          const cur = runtime.storeB.getState();
          if (!cur.payload) return;
          lastSeqBRef.current = cur.dirtySeq;
          runtime.storeB.setState({ flushedSeq: cur.dirtySeq });
          appendLog(
            'Device B',
            cur.isSimulatedOffline
              ? 'Saved edit locally to Device B IndexedDB (queued offline)'
              : 'Persisted to IndexedDB & syncing to backend...',
            cur.isSimulatedOffline ? 'warn' : 'info'
          );
          void runtime.engineB.enqueueAndSync({
            userId: user.id,
            workspaceId: demoWorkspaceId,
            baseVersion: cur.confirmedVersion,
            statePayload: cur.payload,
          });
        }, 280);
      }
    });

    return () => {
      unsubA();
      unsubB();
      if (timerA) clearTimeout(timerA);
      if (timerB) clearTimeout(timerB);
    };
  }, [runtime, user, demoWorkspaceId]);

  const toggleDeviceAOffline = () => {
    if (!runtime) return;
    const next = !runtime.storeA.getState().isSimulatedOffline;
    runtime.storeA.getState().setSimulatedOffline(next);
    runtime.engineA.setSimulatedOffline(next);
    setStepCompleted((prev) => Math.max(prev, next ? 3 : 7));
  };

  const toggleDeviceBOffline = () => {
    if (!runtime) return;
    const next = !runtime.storeB.getState().isSimulatedOffline;
    runtime.storeB.getState().setSimulatedOffline(next);
    runtime.engineB.setSimulatedOffline(next);
  };

  const restoreDeviceBFromServer = async () => {
    if (!runtime || !user || !demoWorkspaceId) return;
    await runtime.storeB.getState().loadWorkspace(demoWorkspaceId, user.id, runtime.dbB);
    const ver = runtime.storeB.getState().confirmedVersion;
    setDeviceBOpened(true);
    setStepCompleted((prev) => Math.max(prev, 5));
    appendLog(
      'Device B',
      `Restored latest server-confirmed workspace state (v${ver}) — excludes Device A offline edits`,
      'success'
    );
  };

  const triggerGuidedModifyA = () => {
    if (!runtime) return;
    const st = runtime.storeA.getState();
    const dash = st.payload?.dashboards[0];
    if (!dash) return;
    st.renameDashboard(dash.id, 'Sales Analytics — Q4 Forecast');
    const revWidget = dash.widgets.find((w) => w.type === 'revenue');
    if (revWidget) {
      st.updateWidget(dash.id, revWidget.id, { value: '$164,200', trend: '+22.1%' });
    }
    st.setUnsavedNotes('Updated Q4 pipeline forecast & added executive review notes.');
    st.setWorkflowStage('review');
    if (!st.payload?.openPanels.calculator) {
      st.togglePanel('calculator');
    }
    setStepCompleted((prev) => Math.max(prev, 2));
  };

  const triggerGuidedConflictDemo = async () => {
    if (!runtime || !user || !demoWorkspaceId) return;
    appendLog(
      'System',
      'Running simultaneous-edit conflict scenario (Device A offline edit + Device B edit on same field)...',
      'warn'
    );
    // 1. Ensure Device A goes offline
    runtime.storeA.getState().setSimulatedOffline(true);
    runtime.engineA.setSimulatedOffline(true);

    // 2. Edit Revenue widget + unsavedNotes on Device A while offline
    const stateA = runtime.storeA.getState();
    const dashA = stateA.payload?.dashboards[0];
    const revA = dashA?.widgets.find((w) => w.type === 'revenue');
    if (dashA && revA) {
      stateA.updateWidget(dashA.id, revA.id, { value: '$195,000 (Laptop Offline)' });
    }
    stateA.setUnsavedNotes('Device A (Laptop) offline forecast: $195k target approved.');

    // Wait briefly for Device A debounce to enqueue to IndexedDB
    await new Promise((r) => setTimeout(r, 400));

    // 3. Edit the SAME Revenue widget + unsavedNotes on Device B (online) -> syncs to server first!
    const stateB = runtime.storeB.getState();
    const dashB = stateB.payload?.dashboards[0];
    const revB = dashB?.widgets.find((w) => w.type === 'revenue');
    if (dashB && revB) {
      stateB.updateWidget(dashB.id, revB.id, { value: '$178,500 (Tablet Online)' });
    }
    stateB.setUnsavedNotes('Device B (Tablet) online revision: $178.5k conservative target.');

    // Wait for Device B to sync to server
    await new Promise((r) => setTimeout(r, 700));

    // 4. Bring Device A back online -> Device A flushes -> Server detects baseVersion conflict!
    runtime.storeA.getState().setSimulatedOffline(false);
    runtime.engineA.setSimulatedOffline(false);
    setStepCompleted(8);
  };

  const resolveInlineConflict = async (strategy: 'KEEP_A' | 'KEEP_B' | 'MERGE_NOTES') => {
    if (!activeConflict || !runtime) return;
    let resolvedPayload = undefined;
    if (strategy === 'MERGE_NOTES') {
      const merged = structuredClone(activeConflict.conflictPayload.payloadA);
      merged.unsavedNotes = `${activeConflict.conflictPayload.payloadA.unsavedNotes}\n---\n${activeConflict.conflictPayload.payloadB.unsavedNotes}`;
      resolvedPayload = merged;
    }

    const res = await api.conflicts.resolve({
      conflictId: activeConflict.id,
      strategy: strategy === 'MERGE_NOTES' ? 'MANUAL' : strategy,
      resolvedPayload,
      deviceId: runtime.deviceIdA,
    });

    setActiveConflict(null);
    runtime.storeA.getState().applyRemoteSnapshot(res.snapshot, {
      resolvedConflictId: activeConflict.id,
    });
    runtime.storeB.getState().applyRemoteSnapshot(res.snapshot, {
      resolvedConflictId: activeConflict.id,
    });
    appendLog(
      'System',
      `Conflict resolved (${strategy}). Both Device A & Device B converged on v${res.snapshot.version}!`,
      'success'
    );
  };

  if (initializing || !runtime) {
    return (
      <div className="flex h-96 items-center justify-center text-sm text-[var(--text-secondary)]">
        Initializing isolated Device A & Device B runtimes (IndexedDB + Socket.IO)...
      </div>
    );
  }

  return (
    <DemoContent
      runtime={runtime}
      activeConflict={activeConflict}
      deviceBToast={deviceBToast}
      deviceBOpened={deviceBOpened}
      setDeviceBOpened={setDeviceBOpened}
      stepCompleted={stepCompleted}
      logs={logs}
      onReset={() => void setupDemoEnvironment(true)}
      onToggleAOffline={toggleDeviceAOffline}
      onToggleBOffline={toggleDeviceBOffline}
      onRestoreB={() => void restoreDeviceBFromServer()}
      onGuidedModifyA={triggerGuidedModifyA}
      onGuidedConflict={() => void triggerGuidedConflictDemo()}
      onResolveConflict={(s) => void resolveInlineConflict(s)}
    />
  );
};

interface DemoContentProps {
  runtime: DemoRuntime;
  activeConflict: ConflictDTO | null;
  deviceBToast: string | null;
  deviceBOpened: boolean;
  setDeviceBOpened: (v: boolean) => void;
  stepCompleted: number;
  logs: DemoLogEntry[];
  onReset: () => void;
  onToggleAOffline: () => void;
  onToggleBOffline: () => void;
  onRestoreB: () => void;
  onGuidedModifyA: () => void;
  onGuidedConflict: () => void;
  onResolveConflict: (strategy: 'KEEP_A' | 'KEEP_B' | 'MERGE_NOTES') => void;
}

const DemoContent: React.FC<DemoContentProps> = ({
  runtime,
  activeConflict,
  deviceBToast,
  deviceBOpened,
  stepCompleted,
  logs,
  onReset,
  onToggleAOffline,
  onToggleBOffline,
  onRestoreB,
  onGuidedModifyA,
  onGuidedConflict,
  onResolveConflict,
}) => {
  const stateA = useStore(runtime.storeA);
  const stateB = useStore(runtime.storeB);

  const aOffline = stateA.isSimulatedOffline || !stateA.isOnline;
  const bOffline = stateB.isSimulatedOffline || !stateB.isOnline;

  return (
    <div className="mx-auto max-w-[1600px] space-y-5">
      {/* Header + Controls */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="info">DEMO DATA · REAL BACKEND & INDEXEDDB</Badge>
            <Badge variant="outline">2 Isolated Stores · 2 Socket.IO Connections</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">
            Live Cross-Device Synchronization Demo
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Device A (Laptop) and Device B (Tablet) run independent Dexie IndexedDB databases,
            Zustand stores, and Socket.IO sessions against the live PostgreSQL backend.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onGuidedModifyA} data-testid="demo-modify-a-btn">
            <Play className="h-3.5 w-3.5 text-indigo-400" />
            Step 2: Edit Device A
          </Button>
          <Button variant="secondary" size="sm" onClick={onToggleAOffline} data-testid="demo-toggle-a-offline-btn">
            {aOffline ? <Wifi className="h-3.5 w-3.5 text-emerald-400" /> : <WifiOff className="h-3.5 w-3.5 text-amber-400" />}
            {aOffline ? 'Step 6: Reconnect A' : 'Step 3: Disconnect A'}
          </Button>
          <Button variant="secondary" size="sm" onClick={onRestoreB} data-testid="demo-restore-b-btn">
            <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />
            Step 5: Restore B
          </Button>
          <Button variant="outline" size="sm" onClick={onGuidedConflict} data-testid="demo-trigger-conflict-btn">
            <Zap className="h-3.5 w-3.5 text-rose-400" />
            Step 8: Conflict Demo
          </Button>
          <Button variant="danger" size="sm" onClick={onReset} data-testid="demo-reset-btn">
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo
          </Button>
        </div>
      </div>

      {/* 8-Step Walkthrough Indicator */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-8">
        {[
          '1. Open A',
          '2. Modify A',
          '3. A Offline',
          '4. Open B',
          '5. Restore B',
          '6. A Reconnects',
          '7. B Syncs Live',
          '8. Conflict Resolve',
        ].map((label, idx) => {
          const stepNum = idx + 1;
          const done = stepCompleted >= stepNum;
          return (
            <div
              key={label}
              className={`rounded-lg border px-2.5 py-2 text-[11px] font-medium ${
                done
                  ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-400'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-muted)]'
              }`}
            >
              {label}
            </div>
          );
        })}
      </div>

      {/* Inline Conflict Detection & Resolution Banner */}
      {activeConflict && (
        <Card className="border-amber-500/50 bg-amber-500/5" data-testid="demo-conflict-banner">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <GitCompare className="h-5 w-5 text-amber-400" />
                <div>
                  <CardTitle className="text-base">
                    Simultaneous Edit Conflict Detected (v{activeConflict.versionA} vs Base v
                    {activeConflict.versionB})
                  </CardTitle>
                  <CardDescription>
                    {activeConflict.conflictPayload.conflictingFields
                      .map((f) => f.label)
                      .join(' · ')}
                  </CardDescription>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onResolveConflict('KEEP_A')}
                  data-testid="demo-resolve-keep-a"
                >
                  Keep Device A (Server)
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onResolveConflict('KEEP_B')}
                  data-testid="demo-resolve-keep-b"
                >
                  Keep Device B (Incoming)
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => onResolveConflict('MERGE_NOTES')}
                  data-testid="demo-resolve-merge"
                >
                  Merge Notes & Converge
                </Button>
              </div>
            </div>
          </CardHeader>
        </Card>
      )}

      {/* Side-by-Side Devices */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* DEVICE A — LAPTOP */}
        <Card className="border-indigo-500/30" data-testid="demo-device-a">
          <CardHeader className="border-b border-[var(--border-subtle)] bg-indigo-500/5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400">
                  <Laptop className="h-4 w-4" />
                </div>
                <div>
                  <CardTitle>Device A — Laptop</CardTitle>
                  <CardDescription className="font-mono text-[10px]">
                    ID: {runtime.deviceIdA.slice(0, 8)} · DB: StateSyncDB_Demo_DeviceA
                  </CardDescription>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={stateA.pendingCount > 0 ? 'warning' : 'success'}>
                  <Database className="h-3 w-3" />
                  {stateA.pendingCount > 0
                    ? `${stateA.pendingCount} Pending Local`
                    : `Synced v${stateA.confirmedVersion}`}
                </Badge>
                <button
                  onClick={onToggleAOffline}
                  data-testid="device-a-network-btn"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    aOffline
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                  }`}
                >
                  {aOffline ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
                  {aOffline ? 'Offline (Click to Reconnect)' : 'Online'}
                </button>
              </div>
            </div>

            {aOffline && (
              <div className="mt-2 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                <CloudOff className="h-4 w-4 shrink-0" />
                <span>
                  Device A is offline. Edits persist immediately to Device A&apos;s IndexedDB and
                  remain ONLY on Device A until reconnected.
                </span>
              </div>
            )}
          </CardHeader>

          <CardContent className="pt-4">
            <WorkspaceEditorView
              store={runtime.storeA}
              compact
              testIdPrefix="demo-a"
            />
          </CardContent>
        </Card>

        {/* DEVICE B — TABLET */}
        <Card className="border-cyan-500/30" data-testid="demo-device-b">
          <CardHeader className="border-b border-[var(--border-subtle)] bg-cyan-500/5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-400">
                  <Tablet className="h-4 w-4" />
                </div>
                <div>
                  <CardTitle>Device B — Tablet</CardTitle>
                  <CardDescription className="font-mono text-[10px]">
                    ID: {runtime.deviceIdB.slice(0, 8)} · DB: StateSyncDB_Demo_DeviceB
                  </CardDescription>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={stateB.pendingCount > 0 ? 'warning' : 'success'}>
                  <Database className="h-3 w-3" />
                  {stateB.pendingCount > 0
                    ? `${stateB.pendingCount} Pending Local`
                    : `Server v${stateB.confirmedVersion}`}
                </Badge>
                <button
                  onClick={onToggleBOffline}
                  data-testid="device-b-network-btn"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    bOffline
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                  }`}
                >
                  {bOffline ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
                  {bOffline ? 'Offline' : 'Online'}
                </button>
              </div>
            </div>

            {/* Honest Local-First Notice when Device A has unsynced offline changes */}
            {aOffline && stateA.pendingCount > 0 && (
              <div
                data-testid="device-b-offline-warning"
                className="mt-2 flex items-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-300"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  Device A has <strong>{stateA.pendingCount}</strong> unsynchronized offline change(s)
                  not yet on the server. Device B shows only the latest{' '}
                  <strong>server-confirmed</strong> state (v{stateB.confirmedVersion}).
                </span>
              </div>
            )}

            {deviceBToast && (
              <div
                data-testid="device-b-sync-toast"
                className="mt-2 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{deviceBToast}</span>
              </div>
            )}
          </CardHeader>

          <CardContent className="pt-4">
            {deviceBOpened ? (
              <WorkspaceEditorView
                store={runtime.storeB}
                compact
                testIdPrefix="demo-b"
              />
            ) : (
              <div className="flex h-64 flex-col items-center justify-center gap-3">
                <Button onClick={onRestoreB}>Restore Server-Confirmed Workspace</Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Live Sync Event Log */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Live Cross-Device Sync Log</CardTitle>
          <CardDescription>
            Real-time stream of IndexedDB writes, queue flushes, Socket.IO pushes, and conflict
            resolutions
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 font-mono text-xs">
            {logs.map((entry) => {
              const colorMap = {
                info: 'text-indigo-400',
                success: 'text-emerald-400',
                warn: 'text-amber-400',
                error: 'text-rose-400',
              };
              return (
                <div key={entry.id} className="flex items-start gap-2">
                  <span className="shrink-0 text-[var(--text-muted)]">[{entry.timestamp}]</span>
                  <span className={`shrink-0 font-semibold ${colorMap[entry.level]}`}>
                    [{entry.source}]
                  </span>
                  <span className="text-[var(--text-secondary)]">{entry.message}</span>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
