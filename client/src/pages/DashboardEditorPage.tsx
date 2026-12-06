import React, { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { mainWorkspaceStore, useWorkspaceStore } from '../store/workspaceStore';
import { WorkspaceEditorView } from '../components/WorkspaceEditorView';
import { Badge } from '../components/ui/Badge';

export const DashboardEditorPage: React.FC = () => {
  const { workspaceId } = useParams<{ workspaceId?: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const payload = useWorkspaceStore((s) => s.payload);

  useEffect(() => {
    if (!user) return;
    const targetId = workspaceId ?? activeWorkspaceId ?? workspaces[0]?.id;
    if (targetId && targetId !== activeWorkspaceId) {
      void mainWorkspaceStore.getState().loadWorkspace(targetId, user.id);
    } else if (targetId && !payload) {
      void mainWorkspaceStore.getState().loadWorkspace(targetId, user.id);
    }
  }, [workspaceId, user, workspaces.length, activeWorkspaceId]);

  // Keep route synced inside captured state payload
  useEffect(() => {
    if (payload && activeWorkspaceId) {
      mainWorkspaceStore.getState().setRoute(`/editor/${activeWorkspaceId}`);
    }
  }, [activeWorkspaceId, payload?.workspaceId]);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard Editor</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Every dashboard, widget edit, note, open panel, calculation, and scroll offset captures
            automatically to IndexedDB and syncs in real time.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={activeWorkspaceId ?? ''}
            onChange={(e) => {
              if (e.target.value) {
                navigate(`/editor/${e.target.value}`);
              }
            }}
            className="h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-xs font-medium"
          >
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name} (v{ws.latestVersion ?? 1})
              </option>
            ))}
          </select>
          <Badge variant="outline">Auto-Capture Active</Badge>
        </div>
      </div>

      <WorkspaceEditorView store={mainWorkspaceStore} testIdPrefix="main-editor" />
    </div>
  );
};
