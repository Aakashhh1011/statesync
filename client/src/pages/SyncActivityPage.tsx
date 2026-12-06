import { Activity, CheckCircle2, CloudOff, GitCompare, Laptop, RefreshCw } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { mainWorkspaceStore, useWorkspaceStore } from '../store/workspaceStore';
import { formatRelativeTime } from '../utils/cn';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';

export const SyncActivityPage: React.FC = () => {
  const syncEvents = useWorkspaceStore((s) => s.syncEvents);
  const isOnline = useWorkspaceStore((s) => s.isOnline);
  const isSimulatedOffline = useWorkspaceStore((s) => s.isSimulatedOffline);
  const syncing = useWorkspaceStore((s) => s.syncing);
  const pendingCount = useWorkspaceStore((s) => s.pendingCount);
  const lastSyncedAt = useWorkspaceStore((s) => s.lastSyncedAt);
  const confirmedVersion = useWorkspaceStore((s) => s.confirmedVersion);
  const failedAttempts = useWorkspaceStore((s) => s.failedAttempts);
  const devices = useWorkspaceStore((s) => s.devices);

  const [filter, setFilter] = useState<string>('ALL');

  useEffect(() => {
    void mainWorkspaceStore.getState().loadDashboardData();
  }, []);

  const effectiveOnline = isOnline && !isSimulatedOffline;
  const activeDevices = devices.filter((d) => d.status === 'ONLINE').length;

  const filteredEvents =
    filter === 'ALL' ? syncEvents : syncEvents.filter((ev) => ev.eventType === filter);

  const eventTypes = ['ALL', ...Array.from(new Set(syncEvents.map((e) => e.eventType)))];

  const badgeForType = (type: string) => {
    if (type.includes('CONFLICT_DETECTED')) return 'danger';
    if (type.includes('RESOLVED') || type.includes('SYNCED') || type.includes('RECOVERED'))
      return 'success';
    if (type.includes('MERGED')) return 'info';
    return 'outline';
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Synchronization Activity</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Live network telemetry, queue health, and chronological timeline of all sync events.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void mainWorkspaceStore.getState().loadDashboardData()}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Feed
        </Button>
      </div>

      {/* Monitoring KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--text-muted)]">Network</div>
            <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
              {effectiveOnline ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Online
                </>
              ) : (
                <>
                  <CloudOff className="h-4 w-4 text-amber-400" />
                  Offline
                </>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--text-muted)]">Sync Status</div>
            <div className="mt-1 text-sm font-semibold">
              {syncing ? 'Syncing...' : pendingCount > 0 ? 'Queued' : 'Up to date'}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--text-muted)]">Last Sync</div>
            <div className="mt-1 text-sm font-semibold">{formatRelativeTime(lastSyncedAt)}</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--text-muted)]">Pending Queue</div>
            <div className="mt-1 text-sm font-semibold">{pendingCount} items</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--text-muted)]">State Version</div>
            <div className="mt-1 text-sm font-semibold">v{confirmedVersion}</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="text-[11px] text-[var(--text-muted)]">Failed Attempts</div>
            <div className="mt-1 text-sm font-semibold">
              {failedAttempts} · {activeDevices} active dev
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Sync Timeline */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Visual Sync Timeline</CardTitle>
            <CardDescription>
              Every acknowledgement, auto-merge, conflict, and recovery session recorded on the
              server.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1">
            {eventTypes.map((type) => (
              <button
                key={type}
                onClick={() => setFilter(type)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  filter === type
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
                }`}
              >
                {type}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent>
          {filteredEvents.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              No synchronization events recorded yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5 sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 rounded-lg bg-[var(--bg-elevated)] p-2">
                      {ev.eventType.includes('CONFLICT') ? (
                        <GitCompare className="h-4 w-4 text-amber-400" />
                      ) : ev.eventType.includes('DEVICE') ? (
                        <Laptop className="h-4 w-4 text-cyan-400" />
                      ) : (
                        <Activity className="h-4 w-4 text-indigo-400" />
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={badgeForType(ev.eventType)}>{ev.eventType}</Badge>
                        <span className="text-xs font-medium">
                          {(ev as unknown as { workspace?: { name: string } }).workspace?.name ??
                            'Global'}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                        {JSON.stringify(ev.payload).slice(0, 140)}
                      </div>
                    </div>
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {formatRelativeTime(ev.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
