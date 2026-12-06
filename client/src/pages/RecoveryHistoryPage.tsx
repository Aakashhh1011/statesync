import type { RecoverySessionDTO } from '@statesync/shared';
import { ArrowRight, Clock, History, RotateCcw } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { formatRelativeTime } from '../utils/cn';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';

export const RecoveryHistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<RecoverySessionDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.recovery
      .history()
      .then((res) => setSessions(res.sessions))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Recovery History</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Timeline of previous working sessions reconstructed across browser restarts and device
          switches.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recorded Recovery Sessions</CardTitle>
          <CardDescription>
            Every time a workspace is resumed or reset on return, StateSync logs the restored
            snapshot version.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              Loading recovery timeline...
            </div>
          ) : sessions.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              No recovery sessions recorded yet. Sign out and sign back in or reload on a new
              session to trigger workspace recovery.
            </div>
          ) : (
            <div className="relative space-y-4 border-l border-[var(--border-strong)] pl-6">
              {sessions.map((session) => {
                const payload = session.snapshot?.statePayload;
                return (
                  <div
                    key={session.id}
                    className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4"
                  >
                    <span className="absolute -left-[31px] top-5 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-indigo-500 bg-[var(--bg-primary)]" />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {session.action === 'RESUMED' ? (
                          <History className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <RotateCcw className="h-4 w-4 text-amber-400" />
                        )}
                        <span className="text-sm font-semibold">
                          {session.workspace?.name ?? 'Workspace'}
                        </span>
                        <Badge variant={session.action === 'RESUMED' ? 'success' : 'warning'}>
                          {session.action === 'RESUMED' ? 'Resumed State' : 'Clean Workspace'}
                        </Badge>
                        {session.snapshot && (
                          <Badge variant="outline">Snapshot v{session.snapshot.version}</Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                        <Clock className="h-3.5 w-3.5" />
                        <span>{formatRelativeTime(session.recoveredAt)}</span>
                      </div>
                    </div>

                    {payload && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
                        <div className="flex flex-wrap gap-3">
                          <span>Project: {payload.activeProject}</span>
                          <span className="capitalize">Stage: {payload.workflowStage}</span>
                          <span>Dashboards: {payload.dashboards.length}</span>
                          {payload.unsavedNotes && (
                            <span>Notes: &ldquo;{payload.unsavedNotes.slice(0, 50)}&rdquo;</span>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`/editor/${session.workspaceId}`)}
                        >
                          Open Workspace
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
