import { Laptop, RefreshCw, ShieldAlert, Trash2, Wifi, WifiOff } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { mainWorkspaceStore, useWorkspaceStore } from '../store/workspaceStore';
import { formatRelativeTime } from '../utils/cn';
import { detectBrowser } from '../utils/device';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';

export const ConnectedDevicesPage: React.FC = () => {
  const currentDeviceId = useAuthStore((s) => s.deviceId);
  const currentDeviceName = useAuthStore((s) => s.deviceName);
  const devices = useWorkspaceStore((s) => s.devices);
  const [refreshing, setRefreshing] = useState(false);

  const refreshDevices = async () => {
    setRefreshing(true);
    try {
      await mainWorkspaceStore.getState().loadDashboardData();
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void refreshDevices();
  }, []);

  const handleRegisterCurrent = async () => {
    await api.devices.register({
      deviceId: currentDeviceId,
      deviceName: currentDeviceName,
      browser: detectBrowser(),
    });
    await refreshDevices();
  };

  const handleRevoke = async (id: string) => {
    await api.devices.revoke(id);
    await refreshDevices();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Connected Devices</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Authenticated devices registered to your account, their sync versions, and live socket
            status.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleRegisterCurrent}>
            Register This Browser
          </Button>
          <Button variant="secondary" size="sm" onClick={refreshDevices} disabled={refreshing}>
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {devices.map((device) => {
          const isCurrent = device.id === currentDeviceId;
          const isOnline = device.status === 'ONLINE';

          return (
            <Card
              key={device.id}
              className={isCurrent ? 'border-indigo-500/40' : undefined}
            >
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
                    <Laptop className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-base">{device.deviceName}</CardTitle>
                      {isCurrent && <Badge variant="info">This Device</Badge>}
                    </div>
                    <CardDescription>{device.browser}</CardDescription>
                  </div>
                </div>

                <Badge variant={isOnline ? 'success' : 'default'}>
                  {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  {device.status}
                </Badge>
              </CardHeader>

              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3">
                  <div>
                    <div className="text-[var(--text-muted)]">Last Active</div>
                    <div className="mt-0.5 font-medium">
                      {formatRelativeTime(device.lastActiveAt)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--text-muted)]">Last Synced Version</div>
                    <div className="mt-0.5 font-medium">
                      {device.lastSyncedVersion !== null && device.lastSyncedVersion !== undefined
                        ? `v${device.lastSyncedVersion} (${formatRelativeTime(device.lastSyncedAt)})`
                        : 'No snapshots yet'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                    ID: {device.id.slice(0, 12)}...
                  </span>
                  {!isCurrent ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-rose-400 hover:bg-rose-500/10 hover:text-rose-300"
                      onClick={() => handleRevoke(device.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Revoke Session
                    </Button>
                  ) : (
                    <span className="flex items-center gap-1 text-[11px] text-emerald-400">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Active Authenticated Session
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
};
