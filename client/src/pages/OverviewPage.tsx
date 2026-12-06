import type { RecoverySessionDTO } from '@statesync/shared';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  CloudOff,
  FolderKanban,
  GitCompare,
  History,
  Laptop,
  PlayCircle,
  Sparkles,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { mainWorkspaceStore, useWorkspaceStore } from '../store/workspaceStore';
import { formatRelativeTime } from '../utils/cn';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';

export const OverviewPage: React.FC = () => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const devices = useWorkspaceStore((s) => s.devices);
  const pendingConflicts = useWorkspaceStore((s) => s.pendingConflicts);
  const pendingCount = useWorkspaceStore((s) => s.pendingCount);
  const isOnline = useWorkspaceStore((s) => s.isOnline);
  const isSimulatedOffline = useWorkspaceStore((s) => s.isSimulatedOffline);
  const lastSyncedAt = useWorkspaceStore((s) => s.lastSyncedAt);
  const confirmedVersion = useWorkspaceStore((s) => s.confirmedVersion);
  const payload = useWorkspaceStore((s) => s.payload);

  const [recentRecoveries, setRecentRecoveries] = useState<RecoverySessionDTO[]>([]);
  const [latestRecoverable, setLatestRecoverable] = useState<{
    workspaceId: string;
    workspaceName: string;
    version: number;
    syncedAt: string;
    activeProject: string;
    workflowStage: string;
    unsavedNotes: string;
  } | null>(null);

  useEffect(() => {
    void mainWorkspaceStore.getState().loadDashboardData();
    api.recovery
      .history()
      .then((res) => setRecentRecoveries(res.sessions.slice(0, 5)))
      .catch(() => {});

    api.recovery
      .latest()
      .then((res) => {
        if (res.recoverable) {
          const snap = res.recoverable.snapshot;
          setLatestRecoverable({
            workspaceId: res.recoverable.workspace.id,
            workspaceName: res.recoverable.workspace.name,
            version: snap.version,
            syncedAt: snap.createdAt,
            activeProject: snap.statePayload.activeProject,
            workflowStage: snap.statePayload.workflowStage,
            unsavedNotes: snap.statePayload.unsavedNotes,
          });
        }
      })
      .catch(() => {});
  }, []);

  const activeDevicesCount = devices.filter((d) => d.status === 'ONLINE').length;
  const effectiveOnline = isOnline && !isSimulatedOffline;

  const continueTarget = payload
    ? {
        workspaceId: payload.workspaceId,
        workspaceName: payload.workspaceName,
        project: payload.activeProject,
        stage: payload.workflowStage,
        version: confirmedVersion,
        notes: payload.unsavedNotes,
      }
    : latestRecoverable
      ? {
          workspaceId: latestRecoverable.workspaceId,
          workspaceName: latestRecoverable.workspaceName,
          project: latestRecoverable.activeProject,
          stage: latestRecoverable.workflowStage,
          version: latestRecoverable.version,
          notes: latestRecoverable.unsavedNotes,
        }
      : workspaces[0]
        ? {
            workspaceId: workspaces[0].id,
            workspaceName: workspaces[0].name,
            project: 'Core Operations',
            stage: 'draft',
            version: workspaces[0].latestVersion ?? 1,
            notes: '',
          }
        : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Welcome back, {user?.name?.split(' ')[0] || 'User'}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Real-time cross-device telemetry, active workspaces, and recovery readiness.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/demo">
            <Button variant="outline">
              <PlayCircle className="h-4 w-4 text-indigo-400" />
              Live Cross-Device Demo
            </Button>
          </Link>
          {continueTarget && (
            <Button onClick={() => navigate(`/editor/${continueTarget.workspaceId}`)}>
              Open Editor
              <ArrowRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Continue Working Card */}
      {continueTarget && (
        <Card className="border-indigo-500/30 bg-gradient-to-br from-indigo-500/10 via-[var(--bg-elevated)] to-[var(--bg-elevated)]">
          <CardContent className="flex flex-col justify-between gap-4 p-6 md:flex-row md:items-center">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Badge variant="info">
                  <Sparkles className="h-3 w-3" />
                  Continue Working
                </Badge>
                <Badge variant="outline">v{continueTarget.version}</Badge>
                <Badge variant="outline" className="capitalize">
                  Stage: {continueTarget.stage}
                </Badge>
              </div>
              <h2 className="text-lg font-semibold">{continueTarget.workspaceName}</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Active Project: <span className="font-medium text-[var(--text-primary)]">{continueTarget.project}</span>
                {continueTarget.notes
                  ? ` · Unsaved note: "${continueTarget.notes.slice(0, 80)}${continueTarget.notes.length > 80 ? '...' : ''}"`
                  : ' · All state snapshots persisted and ready to resume'}
              </p>
            </div>
            <Button
              size="lg"
              onClick={() => navigate(`/editor/${continueTarget.workspaceId}`)}
            >
              Resume Session
              <ArrowRight className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Sync Health Metrics Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Sync Health</span>
              {effectiveOnline ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <CloudOff className="h-4 w-4 text-amber-400" />
              )}
            </div>
            <div className="mt-2 text-xl font-bold">
              {effectiveOnline ? 'Healthy · Online' : 'Offline Mode'}
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              Last sync: {formatRelativeTime(lastSyncedAt)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Pending Changes</span>
              <Activity className="h-4 w-4 text-indigo-400" />
            </div>
            <div className="mt-2 text-xl font-bold">{pendingCount} queued</div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              Persisted in local IndexedDB
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Active Devices</span>
              <Laptop className="h-4 w-4 text-cyan-400" />
            </div>
            <div className="mt-2 text-xl font-bold">
              {activeDevicesCount} / {devices.length} online
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              <Link to="/devices" className="text-indigo-400 hover:underline">
                Manage connected devices →
              </Link>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Pending Conflicts</span>
              <GitCompare className="h-4 w-4 text-rose-400" />
            </div>
            <div className="mt-2 text-xl font-bold">{pendingConflicts.length}</div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              <Link to="/conflicts" className="text-indigo-400 hover:underline">
                {pendingConflicts.length > 0 ? 'Resolve conflicts →' : 'No conflicts detected'}
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Grid: Recent Workspaces + Active Devices + Recovery Events */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Workspaces */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Workspaces</CardTitle>
              <CardDescription>Synced across all authenticated sessions</CardDescription>
            </div>
            <Link to="/workspaces" className="text-xs font-medium text-indigo-400 hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {workspaces.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--text-muted)]">
                No workspaces yet. Create one in My Workspaces.
              </div>
            ) : (
              workspaces.slice(0, 5).map((ws) => (
                <div
                  key={ws.id}
                  onClick={() => navigate(`/editor/${ws.id}`)}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5 transition-colors hover:border-indigo-500/40 cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
                      <FolderKanban className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-sm font-medium">{ws.name}</div>
                      <div className="text-xs text-[var(--text-muted)]">
                        Version v{ws.latestVersion ?? 1} · Updated {formatRelativeTime(ws.updatedAt)}
                      </div>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm">
                    Open
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Recent Recovery Events */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Recovery Events</CardTitle>
              <CardDescription>Logged session restorations</CardDescription>
            </div>
            <Link to="/recovery" className="text-xs font-medium text-indigo-400 hover:underline">
              History
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {recentRecoveries.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--text-muted)]">
                No recovery sessions logged yet.
              </div>
            ) : (
              recentRecoveries.map((session) => (
                <div
                  key={session.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-medium">
                      <History className="h-3.5 w-3.5 text-cyan-400" />
                      {session.workspace?.name ?? 'Workspace'}
                    </span>
                    <Badge variant={session.action === 'RESUMED' ? 'success' : 'outline'}>
                      {session.action === 'RESUMED' ? 'Resumed' : 'Clean'}
                    </Badge>
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                    Snapshot v{session.snapshot?.version ?? '?'} ·{' '}
                    {formatRelativeTime(session.recoveredAt)}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
