import { ArrowRight, Edit3, FolderKanban, Plus, Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { mainWorkspaceStore, useWorkspaceStore } from '../store/workspaceStore';
import { formatRelativeTime } from '../utils/cn';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Input } from '../components/ui/Input';

export const WorkspacesPage: React.FC = () => {
  const navigate = useNavigate();
  const workspaces = useWorkspaceStore((s) => s.workspaces);

  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void mainWorkspaceStore.getState().loadDashboardData();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const { workspace } = await api.workspaces.create({
        name: newName.trim(),
        description: newDesc.trim() || undefined,
      });
      setNewName('');
      setNewDesc('');
      await mainWorkspaceStore.getState().loadDashboardData();
      navigate(`/editor/${workspace.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create workspace');
    } finally {
      setCreating(false);
    }
  };

  const handleRename = async (id: string) => {
    if (!editingName.trim()) return;
    try {
      await api.workspaces.update(id, { name: editingName.trim() });
      setEditingId(null);
      await mainWorkspaceStore.getState().loadDashboardData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename workspace');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.workspaces.remove(id);
      await mainWorkspaceStore.getState().loadDashboardData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete workspace');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Workspaces</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Each workspace maintains independent versioned state snapshots and cross-device sync.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-400">
          {error}
        </div>
      )}

      {/* Create Workspace Form */}
      <Card>
        <CardHeader>
          <CardTitle>Create New Workspace</CardTitle>
          <CardDescription>
            Automatically provisions an initial v1 state snapshot in PostgreSQL and IndexedDB.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="flex flex-col gap-3 sm:flex-row">
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Workspace name (e.g., Q4 Revenue Operations)"
              required
              className="sm:flex-1"
            />
            <Input
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Optional description"
              className="sm:flex-1"
            />
            <Button type="submit" disabled={creating}>
              <Plus className="h-4 w-4" />
              {creating ? 'Creating...' : 'Create Workspace'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Workspace Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {workspaces.map((ws) => (
          <Card key={ws.id} className="flex flex-col justify-between">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
                    <FolderKanban className="h-4 w-4" />
                  </div>
                  {editingId === ws.id ? (
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        className="h-7 text-xs"
                      />
                      <Button size="sm" onClick={() => handleRename(ws.id)}>
                        Save
                      </Button>
                    </div>
                  ) : (
                    <div>
                      <CardTitle className="text-base">{ws.name}</CardTitle>
                      <CardDescription>
                        {ws.description || 'Cross-device synced workspace'}
                      </CardDescription>
                    </div>
                  )}
                </div>
                <Badge variant="outline">v{ws.latestVersion ?? 1}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>Last synced</span>
                <span>{formatRelativeTime(ws.lastSyncedAt ?? ws.updatedAt)}</span>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      setEditingId(ws.id);
                      setEditingName(ws.name);
                    }}
                    title="Rename workspace"
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(ws.id)}
                    title="Delete workspace"
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <Button size="sm" onClick={() => navigate(`/editor/${ws.id}`)}>
                  Open Editor
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};
