import {
  ArrowRight,
  Clock,
  FileText,
  FolderKanban,
  Layers,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWorkspaceStore } from '../store/workspaceStore';
import { formatRelativeTime } from '../utils/cn';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';

export const RecoveryModal: React.FC = () => {
  const navigate = useNavigate();
  const showRecoveryModal = useWorkspaceStore((s) => s.showRecoveryModal);
  const candidate = useWorkspaceStore((s) => s.recoveryCandidate);
  const acceptRecovery = useWorkspaceStore((s) => s.acceptRecovery);
  const dismissRecoveryModal = useWorkspaceStore((s) => s.dismissRecoveryModal);
  const [submitting, setSubmitting] = useState<'RESUMED' | 'CLEAN_WORKSPACE' | null>(null);

  if (!showRecoveryModal || !candidate) return null;

  const { payload } = candidate;
  const activeDash =
    payload.dashboards.find((d) => d.id === payload.activeDashboardId) ?? payload.dashboards[0];
  const pendingChecklistCount = payload.formProgress.checklist.filter((c) => !c.done).length;

  const handleAction = async (action: 'RESUMED' | 'CLEAN_WORKSPACE') => {
    setSubmitting(action);
    try {
      const restored = await acceptRecovery(action);
      if (restored) {
        const targetRoute = action === 'RESUMED' ? restored.route || '/editor' : '/editor';
        navigate(targetRoute);
      }
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      data-testid="recovery-modal"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-2xl">
        <div className="flex items-start justify-between border-b border-[var(--border-subtle)] p-6 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                Welcome back! Your workspace is ready.
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                StateSync reconstructed your exact operational context from snapshot v
                {candidate.version}.
              </p>
            </div>
          </div>
          <button
            onClick={dismissRecoveryModal}
            aria-label="Close recovery modal"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5">
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <FolderKanban className="h-3.5 w-3.5 text-indigo-400" />
                Workspace & Project
              </div>
              <div className="mt-1 text-sm font-medium text-[var(--text-primary)]">
                {candidate.workspaceName}
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Project: {payload.activeProject}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5">
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Clock className="h-3.5 w-3.5 text-cyan-400" />
                Last Synchronized
              </div>
              <div className="mt-1 text-sm font-medium text-[var(--text-primary)]">
                {formatRelativeTime(candidate.syncedAt)}
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                {candidate.deviceName || 'Synced Cloud State'} · v{candidate.version}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
                <Layers className="h-3.5 w-3.5 text-indigo-400" />
                Active Dashboard: <span className="text-[var(--text-primary)]">{activeDash?.title ?? 'Main'}</span>
              </div>
              <Badge variant="info" className="capitalize">
                Stage: {payload.workflowStage}
              </Badge>
            </div>

            <div className="flex flex-wrap gap-2 text-xs text-[var(--text-secondary)]">
              <span className="rounded-md bg-[var(--bg-muted)] px-2 py-1">
                {activeDash?.widgets.length ?? 0} widgets
              </span>
              <span className="rounded-md bg-[var(--bg-muted)] px-2 py-1">
                {pendingChecklistCount} pending actions
              </span>
              <span className="rounded-md bg-[var(--bg-muted)] px-2 py-1">
                Route: {payload.route}
              </span>
              {payload.partiallyCompletedAction && (
                <span className="rounded-md bg-amber-500/15 px-2 py-1 text-amber-400">
                  In-progress: {payload.partiallyCompletedAction.type}
                </span>
              )}
            </div>

            {payload.unsavedNotes && (
              <div className="mt-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5">
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  <FileText className="h-3 w-3" />
                  Unsaved Notes Preserved
                </div>
                <p className="line-clamp-2 text-xs text-[var(--text-secondary)]">
                  {payload.unsavedNotes}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-[var(--border-subtle)] p-6 pt-4 sm:flex-row sm:justify-end">
          <Button
            variant="outline"
            onClick={() => handleAction('CLEAN_WORKSPACE')}
            disabled={submitting !== null}
          >
            <RotateCcw className="h-4 w-4" />
            {submitting === 'CLEAN_WORKSPACE' ? 'Opening Clean...' : 'Open a clean workspace'}
          </Button>
          <Button
            variant="primary"
            onClick={() => handleAction('RESUMED')}
            disabled={submitting !== null}
            data-testid="resume-workspace-btn"
          >
            {submitting === 'RESUMED' ? 'Restoring...' : 'Resume where I left off'}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
};
