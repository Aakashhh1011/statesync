import { useEffect, useRef } from 'react';
import { mainDB } from '../db/indexedDb';
import { useAuthStore } from '../store/authStore';
import { mainSyncEngine, mainWorkspaceStore, useWorkspaceStore } from '../store/workspaceStore';

export function useStateCaptureEngine() {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const dirtySeq = useWorkspaceStore((s) => s.dirtySeq);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFlushedSeqRef = useRef<number>(0);

  // Wire SyncEngine callbacks to mainWorkspaceStore once authenticated
  useEffect(() => {
    mainSyncEngine.setCallbacks({
      onRemoteState: (snapshot, meta) => {
        mainWorkspaceStore.getState().applyRemoteSnapshot(snapshot, meta);
        if (meta?.resolvedConflictId) {
          mainWorkspaceStore.getState().addNotification({
            title: 'Conflict Resolved',
            message: `Devices converged on version v${snapshot.version}.`,
            type: 'success',
          });
        } else if (!meta?.isOwnAck) {
          mainWorkspaceStore.getState().addNotification({
            title: 'Cross-Device Sync',
            message: `Received workspace update v${snapshot.version} from another device.`,
            type: 'info',
          });
        }
      },
      onConflictDetected: (conflict) => {
        const state = mainWorkspaceStore.getState();
        const exists = state.pendingConflicts.some((c) => c.id === conflict.id);
        if (!exists) {
          mainWorkspaceStore.setState({
            pendingConflicts: [conflict, ...state.pendingConflicts],
          });
        }
        state.addNotification({
          title: 'Sync Conflict Detected',
          message: `Overlapping edits detected (v${conflict.versionA} vs v${conflict.versionB}). Review in Conflict Resolution.`,
          type: 'warn',
        });
      },
      onConflictResolved: ({ conflict, snapshot }) => {
        mainWorkspaceStore.getState().applyRemoteSnapshot(snapshot, {
          resolvedConflictId: conflict.id,
        });
      },
      onSocketStatusChange: (connected) => {
        mainWorkspaceStore.getState().setSocketConnected(connected);
      },
      onSyncStatusChange: (telemetry) => {
        mainWorkspaceStore.getState().setSyncTelemetry(telemetry);
      },
      onSyncEvent: (event) => {
        const prev = mainWorkspaceStore.getState().syncEvents;
        if (!prev.some((e) => e.id === event.id)) {
          mainWorkspaceStore.setState({ syncEvents: [event, ...prev].slice(0, 60) });
        }
      },
      onDeviceRevoked: () => {
        mainWorkspaceStore.getState().addNotification({
          title: 'Device Revoked',
          message: 'This device session was revoked from another session.',
          type: 'error',
        });
        void useAuthStore.getState().logout();
      },
    });
  }, []);

  // Connect Socket.IO and check recovery when user & token are ready
  useEffect(() => {
    if (!user || !token) {
      mainSyncEngine.disconnect();
      return;
    }

    const connectTimer = setTimeout(() => {
      mainSyncEngine.connectSocket(token);
      void mainWorkspaceStore.getState().loadDashboardData();
      void mainWorkspaceStore.getState().checkRecoveryCandidate(user.id);
      void mainSyncEngine.flushQueue();
    }, 50);

    return () => {
      clearTimeout(connectTimer);
      mainSyncEngine.disconnect();
    };
  }, [user, token]);

  // Capture dirty state mutations with debounce -> IndexedDB + SyncQueue
  useEffect(() => {
    if (!user || dirtySeq === 0 || dirtySeq === lastFlushedSeqRef.current) return;

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(() => {
      const state = mainWorkspaceStore.getState();
      if (!state.payload || !state.activeWorkspaceId) return;
      lastFlushedSeqRef.current = state.dirtySeq;
      mainWorkspaceStore.setState({ flushedSeq: state.dirtySeq });

      void mainSyncEngine.enqueueAndSync({
        userId: user.id,
        workspaceId: state.activeWorkspaceId,
        baseVersion: state.confirmedVersion,
        statePayload: state.payload,
      });
    }, 350);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [dirtySeq, user]);

  // Browser lifecycle & network monitoring events
  useEffect(() => {
    const flushNow = () => {
      const state = mainWorkspaceStore.getState();
      const currentUser = useAuthStore.getState().user;
      if (!currentUser || !state.payload || !state.activeWorkspaceId) return;
      if (state.dirtySeq > lastFlushedSeqRef.current) {
        lastFlushedSeqRef.current = state.dirtySeq;
        mainWorkspaceStore.setState({ flushedSeq: state.dirtySeq });
        void mainSyncEngine.enqueueAndSync({
          userId: currentUser.id,
          workspaceId: state.activeWorkspaceId,
          baseVersion: state.confirmedVersion,
          statePayload: state.payload,
          immediate: true,
        });
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };

    const onOnline = () => {
      mainWorkspaceStore.getState().setOnlineStatus(true);
      const authToken = useAuthStore.getState().token;
      if (authToken) {
        mainSyncEngine.connectSocket(authToken);
        void mainSyncEngine.flushQueue();
      }
      mainWorkspaceStore.getState().addNotification({
        title: 'Back Online',
        message: 'Network restored. Synchronizing pending local changes...',
        type: 'success',
      });
    };

    const onOffline = () => {
      mainWorkspaceStore.getState().setOnlineStatus(false);
      mainWorkspaceStore.getState().addNotification({
        title: 'Offline Mode Active',
        message: 'Edits are saved locally to IndexedDB and queued for automatic sync.',
        type: 'warn',
      });
    };

    const onServiceWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === 'BACKGROUND_SYNC_TRIGGER') {
        void mainSyncEngine.flushQueue();
      }
    };

    window.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onServiceWorkerMessage);
    }

    // Hydrate initial pending count from IndexedDB
    void mainDB.getPendingCount().then((count) => {
      mainWorkspaceStore.setState({ pendingCount: count });
    });

    return () => {
      window.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onServiceWorkerMessage);
      }
    };
  }, []);
}
