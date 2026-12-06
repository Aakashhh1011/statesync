import type {
  ConflictDTO,
  DeviceDTO,
  RecoverySessionDTO,
  StateSnapshotDTO,
  SyncEventDTO,
  UserDTO,
  WorkspaceDTO,
  WorkspaceStatePayload,
} from '@statesync/shared';

const API_BASE = import.meta.env.VITE_API_URL ?? '';

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(message: string, code: string, status: number, details?: unknown) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function getStoredToken(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem('statesync_token');
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const authToken = token !== undefined ? token : getStoredToken();

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(headers ?? {}),
    },
  });

  const json = await res.json().catch(() => ({
    success: false,
    error: { message: `HTTP ${res.status}`, code: 'HTTP_ERROR' },
  }));

  if (!res.ok || !json.success) {
    throw new ApiClientError(
      json?.error?.message ?? `Request failed (${res.status})`,
      json?.error?.code ?? 'REQUEST_FAILED',
      res.status,
      json?.error?.details ?? json?.data
    );
  }

  return json.data as T;
}

export const api = {
  auth: {
    register: (body: { name: string; email: string; password: string }) =>
      apiRequest<{ token: string; user: UserDTO; defaultWorkspaceId: string }>(
        '/api/auth/register',
        { method: 'POST', body: JSON.stringify(body), token: null }
      ),
    login: (body: { email: string; password: string }) =>
      apiRequest<{ token: string; user: UserDTO }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(body),
        token: null,
      }),
    me: (token?: string) => apiRequest<{ user: UserDTO }>('/api/auth/me', { token }),
  },
  workspaces: {
    list: () => apiRequest<{ workspaces: WorkspaceDTO[] }>('/api/workspaces'),
    create: (body: { name: string; description?: string }) =>
      apiRequest<{ workspace: WorkspaceDTO; initialSnapshot: StateSnapshotDTO }>(
        '/api/workspaces',
        { method: 'POST', body: JSON.stringify(body) }
      ),
    get: (id: string) =>
      apiRequest<{ workspace: WorkspaceDTO & { latestSnapshot: StateSnapshotDTO | null } }>(
        `/api/workspaces/${id}`
      ),
    update: (id: string, body: { name?: string; description?: string | null }) =>
      apiRequest<{ workspace: WorkspaceDTO }>(`/api/workspaces/${id}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    remove: (id: string) =>
      apiRequest<{ deletedId: string }>(`/api/workspaces/${id}`, { method: 'DELETE' }),
  },
  state: {
    sync: (body: {
      workspaceId: string;
      deviceId: string;
      baseVersion: number;
      statePayload: WorkspaceStatePayload;
      idempotencyKey: string;
    }) =>
      apiRequest<{
        status: 'synced' | 'merged' | 'duplicate' | 'conflict';
        snapshot?: StateSnapshotDTO;
        conflict?: ConflictDTO;
        autoMergedFields?: string[];
      }>('/api/state/sync', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    latest: (workspaceId: string) =>
      apiRequest<{
        workspace: WorkspaceDTO;
        snapshot: StateSnapshotDTO | null;
        pendingConflicts: ConflictDTO[];
      }>(`/api/state/latest/${workspaceId}`),
    history: (workspaceId: string) =>
      apiRequest<{ snapshots: StateSnapshotDTO[] }>(`/api/state/history/${workspaceId}`),
    syncStatus: (workspaceId?: string) =>
      apiRequest<{
        activeDevices: number;
        totalDevices: number;
        devices: DeviceDTO[];
        pendingConflicts: number;
        latestSnapshot: StateSnapshotDTO | null;
        events: SyncEventDTO[];
      }>(`/api/state/sync-status${workspaceId ? `?workspaceId=${workspaceId}` : ''}`),
  },
  devices: {
    register: (body: { deviceId?: string; deviceName: string; browser: string }) =>
      apiRequest<{ device: DeviceDTO }>('/api/devices/register', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    list: () =>
      apiRequest<{ devices: Array<DeviceDTO & { lastSyncedVersion: number | null }> }>(
        '/api/devices'
      ),
    revoke: (id: string) =>
      apiRequest<{ revokedDeviceId: string }>(`/api/devices/${id}`, { method: 'DELETE' }),
  },
  conflicts: {
    list: (status?: string) =>
      apiRequest<{ conflicts: Array<ConflictDTO & { workspace?: { id: string; name: string } }> }>(
        `/api/conflicts${status ? `?status=${status}` : ''}`
      ),
    resolve: (body: {
      conflictId: string;
      strategy: 'KEEP_A' | 'KEEP_B' | 'MANUAL';
      resolvedPayload?: WorkspaceStatePayload;
      deviceId?: string | null;
    }) =>
      apiRequest<{ conflict: ConflictDTO; snapshot: StateSnapshotDTO }>(
        '/api/conflicts/resolve',
        {
          method: 'POST',
          body: JSON.stringify(body),
        }
      ),
  },
  recovery: {
    latest: () =>
      apiRequest<{
        recoverable: {
          snapshot: StateSnapshotDTO;
          workspace: { id: string; name: string; updatedAt: string };
          device: { id: string; deviceName: string; browser: string } | null;
          lastRecovery: RecoverySessionDTO | null;
        } | null;
      }>('/api/recovery/latest'),
    resume: (body: {
      workspaceId: string;
      snapshotId: string;
      action: 'RESUMED' | 'CLEAN_WORKSPACE';
    }) =>
      apiRequest<{
        recoverySession: RecoverySessionDTO;
        restoredSnapshot: StateSnapshotDTO;
      }>('/api/recovery/resume', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    history: () => apiRequest<{ sessions: RecoverySessionDTO[] }>('/api/recovery/history'),
  },
};
