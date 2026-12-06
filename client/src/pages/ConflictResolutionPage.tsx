import type { ConflictDTO, WorkspaceStatePayload } from '@statesync/shared';
import { Check, CheckCircle2, GitCompare, Laptop, Layers, RefreshCw } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { mainWorkspaceStore } from '../store/workspaceStore';
import { formatRelativeTime } from '../utils/cn';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Textarea } from '../components/ui/Input';

function formatFieldValue(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'string') return val || '(empty)';
  return JSON.stringify(val, null, 2);
}

export const ConflictResolutionPage: React.FC = () => {
  const currentDeviceId = useAuthStore((s) => s.deviceId);
  const [conflicts, setConflicts] = useState<
    Array<ConflictDTO & { workspace?: { id: string; name: string } }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [manualModeId, setManualModeId] = useState<string | null>(null);
  const [fieldChoices, setFieldChoices] = useState<Record<string, 'A' | 'B' | 'CUSTOM'>>({});
  const [mergedNotesDraft, setMergedNotesDraft] = useState<Record<string, string>>({});
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const loadConflicts = async () => {
    setLoading(true);
    try {
      const res = await api.conflicts.list();
      setConflicts(res.conflicts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConflicts();
  }, []);

  const handleResolve = async (
    conflict: ConflictDTO,
    strategy: 'KEEP_A' | 'KEEP_B' | 'MANUAL'
  ) => {
    setResolvingId(conflict.id);
    setBannerMsg(null);
    try {
      let resolvedPayload: WorkspaceStatePayload | undefined;

      if (strategy === 'MANUAL') {
        const base = structuredClone(conflict.conflictPayload.payloadA);
        const payloadB = conflict.conflictPayload.payloadB;

        for (const diff of conflict.conflictPayload.conflictingFields) {
          const choiceKey = `${conflict.id}:${diff.field}`;
          const choice = fieldChoices[choiceKey] ?? 'A';

          if (diff.field === 'unsavedNotes') {
            if (choice === 'CUSTOM') {
              base.unsavedNotes =
                mergedNotesDraft[conflict.id] ??
                `${conflict.conflictPayload.payloadA.unsavedNotes}\n---\n${payloadB.unsavedNotes}`;
            } else if (choice === 'B') {
              base.unsavedNotes = payloadB.unsavedNotes;
            }
          } else if (diff.field.startsWith('dashboards.')) {
            // Apply dashboard or widget choice from B if chosen
            if (choice === 'B') {
              const parts = diff.field.split('.');
              const dashId = parts[1];
              const dashB = payloadB.dashboards.find((d) => d.id === dashId);
              const dashIdxA = base.dashboards.findIndex((d) => d.id === dashId);
              if (parts.length === 3 && parts[2] === 'title' && dashB && dashIdxA >= 0) {
                base.dashboards[dashIdxA].title = dashB.title;
              } else if (parts.length === 3 && parts[2] === 'layout' && dashB && dashIdxA >= 0) {
                base.dashboards[dashIdxA].layout = dashB.layout;
              } else if (parts[2] === 'widgets' && dashB && dashIdxA >= 0) {
                const widgetId = parts[3];
                const wB = dashB.widgets.find((w) => w.id === widgetId);
                const wIdxA = base.dashboards[dashIdxA].widgets.findIndex((w) => w.id === widgetId);
                if (wB && wIdxA >= 0) {
                  base.dashboards[dashIdxA].widgets[wIdxA] = structuredClone(wB);
                } else if (wB && wIdxA < 0) {
                  base.dashboards[dashIdxA].widgets.push(structuredClone(wB));
                }
              } else if (dashB && dashIdxA >= 0) {
                base.dashboards[dashIdxA] = structuredClone(dashB);
              }
            }
          } else if (choice === 'B') {
            (base as unknown as Record<string, unknown>)[diff.field] = structuredClone(
              (payloadB as unknown as Record<string, unknown>)[diff.field]
            );
          }
        }
        resolvedPayload = base;
      }

      const res = await api.conflicts.resolve({
        conflictId: conflict.id,
        strategy,
        resolvedPayload,
        deviceId: currentDeviceId,
      });

      mainWorkspaceStore.getState().applyRemoteSnapshot(res.snapshot, {
        resolvedConflictId: conflict.id,
      });
      setBannerMsg(
        `Conflict resolved (${strategy}). All connected devices converged on snapshot v${res.snapshot.version}.`
      );
      setManualModeId(null);
      await loadConflicts();
      await mainWorkspaceStore.getState().loadDashboardData();
    } finally {
      setResolvingId(null);
    }
  };

  const pendingList = conflicts.filter((c) => c.status === 'PENDING');
  const resolvedList = conflicts.filter((c) => c.status === 'RESOLVED');

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Conflict Resolution</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Compare simultaneous offline or cross-device edits side by side. Unresolved content is
            never silently discarded.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadConflicts}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {bannerMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-400">
          <CheckCircle2 className="h-4 w-4" />
          {bannerMsg}
        </div>
      )}

      {loading ? (
        <Card>
          <CardContent className="py-12 text-center text-xs text-[var(--text-muted)]">
            Checking for conflicting state snapshots...
          </CardContent>
        </Card>
      ) : pendingList.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <CheckCircle2 className="h-8 w-8 text-emerald-400" />
            <h3 className="mt-3 text-sm font-semibold">All devices are in sync</h3>
            <p className="mt-1 max-w-md text-xs text-[var(--text-secondary)]">
              No pending conflicts exist. You can trigger a real conflict anytime in the Live Demo
              by editing the same field on Device A and Device B before syncing.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {pendingList.map((conflict) => {
            const cp = conflict.conflictPayload;
            const isManual = manualModeId === conflict.id;

            return (
              <Card
                key={conflict.id}
                className="border-amber-500/40"
                data-testid={`conflict-card-${conflict.id}`}
              >
                <CardHeader className="border-b border-[var(--border-subtle)]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <GitCompare className="h-5 w-5 text-amber-400" />
                      <div>
                        <CardTitle className="text-base">
                          {conflict.workspace?.name ?? 'Workspace'} · Overlapping Critical Edits
                        </CardTitle>
                        <CardDescription>
                          {cp.conflictingFields.length} conflicting field(s) ·{' '}
                          {cp.autoMergedFields.length} field(s) auto-merged safely
                        </CardDescription>
                      </div>
                    </div>
                    <Badge variant="warning">Pending Resolution</Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-5 pt-5">
                  {/* Side-by-Side Device Header */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-indigo-400">
                          <Laptop className="h-3.5 w-3.5" />
                          Device A ({cp.deviceAName ?? 'Server State'})
                        </span>
                        <Badge variant="info">Version v{conflict.versionA}</Badge>
                      </div>
                      <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                        Modified {formatRelativeTime(cp.timestampA)}
                      </div>
                    </div>

                    <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-cyan-400">
                          <Layers className="h-3.5 w-3.5" />
                          Device B ({cp.deviceBName ?? 'Incoming Device'})
                        </span>
                        <Badge variant="outline">Base v{conflict.versionB}</Badge>
                      </div>
                      <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                        Modified {formatRelativeTime(cp.timestampB)}
                      </div>
                    </div>
                  </div>

                  {/* Conflicting Fields Side-by-Side Preview */}
                  <div className="space-y-3">
                    {cp.conflictingFields.map((diff) => {
                      const choiceKey = `${conflict.id}:${diff.field}`;
                      const selectedChoice = fieldChoices[choiceKey] ?? 'A';

                      return (
                        <div
                          key={diff.field}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4"
                        >
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--text-primary)]">
                              {diff.label}
                            </span>
                            {isManual && (
                              <div className="flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant={selectedChoice === 'A' ? 'primary' : 'outline'}
                                  onClick={() =>
                                    setFieldChoices((prev) => ({ ...prev, [choiceKey]: 'A' }))
                                  }
                                >
                                  Use A
                                </Button>
                                <Button
                                  size="sm"
                                  variant={selectedChoice === 'B' ? 'primary' : 'outline'}
                                  onClick={() =>
                                    setFieldChoices((prev) => ({ ...prev, [choiceKey]: 'B' }))
                                  }
                                >
                                  Use B
                                </Button>
                                {diff.field === 'unsavedNotes' && (
                                  <Button
                                    size="sm"
                                    variant={selectedChoice === 'CUSTOM' ? 'primary' : 'outline'}
                                    onClick={() => {
                                      setFieldChoices((prev) => ({
                                        ...prev,
                                        [choiceKey]: 'CUSTOM',
                                      }));
                                      if (!mergedNotesDraft[conflict.id]) {
                                        setMergedNotesDraft((prev) => ({
                                          ...prev,
                                          [conflict.id]: `${String(diff.valueA ?? '')}\n${String(
                                            diff.valueB ?? ''
                                          )}`.trim(),
                                        }));
                                      }
                                    }}
                                  >
                                    Merge Text
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            <div className="rounded-lg border border-indigo-500/20 bg-[var(--bg-primary)] p-3">
                              <div className="mb-1 text-[10px] font-semibold uppercase text-indigo-400">
                                Device A Value
                              </div>
                              <pre className="whitespace-pre-wrap break-words font-mono text-xs text-[var(--text-secondary)]">
                                {formatFieldValue(diff.valueA)}
                              </pre>
                            </div>
                            <div className="rounded-lg border border-cyan-500/20 bg-[var(--bg-primary)] p-3">
                              <div className="mb-1 text-[10px] font-semibold uppercase text-cyan-400">
                                Device B Value
                              </div>
                              <pre className="whitespace-pre-wrap break-words font-mono text-xs text-[var(--text-secondary)]">
                                {formatFieldValue(diff.valueB)}
                              </pre>
                            </div>
                          </div>

                          {isManual &&
                            diff.field === 'unsavedNotes' &&
                            selectedChoice === 'CUSTOM' && (
                              <div className="mt-3">
                                <label className="mb-1 block text-[11px] font-medium text-emerald-400">
                                  Merged Notes Text
                                </label>
                                <Textarea
                                  rows={3}
                                  value={mergedNotesDraft[conflict.id] ?? ''}
                                  onChange={(e) =>
                                    setMergedNotesDraft((prev) => ({
                                      ...prev,
                                      [conflict.id]: e.target.value,
                                    }))
                                  }
                                  className="text-xs"
                                />
                              </div>
                            )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Resolution Actions */}
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
                    <Button
                      variant="outline"
                      onClick={() => handleResolve(conflict, 'KEEP_A')}
                      disabled={resolvingId === conflict.id}
                      data-testid="resolve-keep-a-btn"
                    >
                      Keep Device A Changes
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => handleResolve(conflict, 'KEEP_B')}
                      disabled={resolvingId === conflict.id}
                      data-testid="resolve-keep-b-btn"
                    >
                      Keep Device B Changes
                    </Button>
                    {!isManual ? (
                      <Button
                        variant="secondary"
                        onClick={() => setManualModeId(conflict.id)}
                        data-testid="resolve-manual-toggle-btn"
                      >
                        Resolve Field by Field
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        onClick={() => handleResolve(conflict, 'MANUAL')}
                        disabled={resolvingId === conflict.id}
                        data-testid="resolve-manual-commit-btn"
                      >
                        <Check className="h-4 w-4" />
                        Apply Manual Merge
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Resolved Conflicts Archive */}
      {resolvedList.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Resolved Conflict Archive</CardTitle>
            <CardDescription>
              Losing versions remain preserved in sync history for auditability and recovery.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {resolvedList.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 text-xs"
              >
                <div>
                  <span className="font-medium">{c.workspace?.name ?? 'Workspace'}</span> · v
                  {c.versionA} vs v{c.versionB} ({c.conflictPayload.conflictingFields.length} fields)
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="success">Resolved</Badge>
                  <span className="text-[var(--text-muted)]">
                    {formatRelativeTime(c.resolvedAt)}
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
};
