import { Database, Laptop, Moon, ShieldCheck, Sun, Trash2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { mainDB } from '../db/indexedDb';
import { useAuthStore } from '../store/authStore';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Input } from '../components/ui/Input';

export const SettingsPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const deviceId = useAuthStore((s) => s.deviceId);
  const deviceName = useAuthStore((s) => s.deviceName);
  const setDeviceName = useAuthStore((s) => s.setDeviceName);
  const theme = useAuthStore((s) => s.theme);
  const toggleTheme = useAuthStore((s) => s.toggleTheme);

  const [nameInput, setNameInput] = useState(deviceName);
  const [snapshotCount, setSnapshotCount] = useState(0);
  const [queueCount, setQueueCount] = useState(0);
  const [swActive, setSwActive] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const loadStorageStats = async () => {
    const [snaps, queue] = await Promise.all([
      mainDB.snapshots.count(),
      mainDB.pendingQueue.count(),
    ]);
    setSnapshotCount(snaps);
    setQueueCount(queue);
  };

  useEffect(() => {
    void loadStorageStats();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        setSwActive(Boolean(reg));
      });
    }
  }, []);

  const handleSaveDeviceName = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    setDeviceName(nameInput.trim());
    setSavedNotice('Device label updated locally.');
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleClearLocalCache = async () => {
    await mainDB.clearAll();
    await loadStorageStats();
    setSavedNotice('Local IndexedDB cache cleared.');
    setTimeout(() => setSavedNotice(null), 3000);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Manage appearance, local device identity, IndexedDB offline storage, and security.
        </p>
      </div>

      {savedNotice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-400">
          {savedNotice}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            Appearance
          </CardTitle>
          <CardDescription>Switch between dark mode (default) and light mode.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <div className="text-xs text-[var(--text-secondary)]">
            Current theme: <span className="font-semibold capitalize">{theme}</span>
          </div>
          <Button variant="outline" size="sm" onClick={toggleTheme}>
            Switch to {theme === 'dark' ? 'Light' : 'Dark'} Mode
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Laptop className="h-4 w-4 text-indigo-400" />
            Device Identity
          </CardTitle>
          <CardDescription>
            Customize how this browser appears in Connected Devices and Conflict Resolution.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={handleSaveDeviceName} className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="sm:flex-1"
            />
            <Button type="submit" size="sm">
              Update Name
            </Button>
          </form>
          <div className="font-mono text-[11px] text-[var(--text-muted)]">
            Device UUID: {deviceId}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="h-4 w-4 text-cyan-400" />
            Offline Storage & PWA Status
          </CardTitle>
          <CardDescription>
            Inspect local Dexie IndexedDB persistence and Service Worker readiness.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 text-xs">
              <div className="text-[var(--text-muted)]">IndexedDB Snapshots</div>
              <div className="mt-1 text-base font-bold">{snapshotCount}</div>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 text-xs">
              <div className="text-[var(--text-muted)]">Queued Changes</div>
              <div className="mt-1 text-base font-bold">{queueCount}</div>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 text-xs">
              <div className="text-[var(--text-muted)]">Service Worker</div>
              <div className="mt-1">
                <Badge variant={swActive ? 'success' : 'outline'}>
                  {swActive ? 'Registered (PWA Ready)' : 'Dev / Inactive'}
                </Badge>
              </div>
            </div>
          </div>

          <Button variant="danger" size="sm" onClick={handleClearLocalCache}>
            <Trash2 className="h-3.5 w-3.5" />
            Clear Local IndexedDB Cache
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Account & Security
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-xs text-[var(--text-secondary)]">
          <div>
            Signed in as: <span className="font-medium text-[var(--text-primary)]">{user?.name}</span>{' '}
            ({user?.email})
          </div>
          <div className="text-[var(--text-muted)]">
            Sensitive keys (passwords, JWT tokens, secrets) are stripped before any state snapshot
            is persisted to IndexedDB or PostgreSQL.
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
