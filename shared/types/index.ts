export type SyncStatus = 'PENDING' | 'SYNCING' | 'SYNCED' | 'CONFLICT' | 'FAILED';

export type DeviceStatus = 'ONLINE' | 'OFFLINE' | 'REVOKED';

export type ConflictStatus = 'PENDING' | 'RESOLVED';

export type WorkflowStage = 'draft' | 'analysis' | 'review' | 'ready';

export type DashboardLayout = 'grid' | 'columns' | 'focus';

export type WidgetType = 'revenue' | 'transactions' | 'conversion' | 'notes' | 'metric' | 'tasks';

export interface WidgetItem {
  id: string;
  type: WidgetType;
  title: string;
  value: string;
  subtitle?: string;
  trend?: string;
  content?: string;
  order: number;
  config?: Record<string, string | number | boolean>;
}

export interface DashboardItem {
  id: string;
  title: string;
  layout: DashboardLayout;
  widgets: WidgetItem[];
  updatedAt: number;
}

export interface OpenPanelsState {
  notes: boolean;
  inspector: boolean;
  calculator: boolean;
  activity: boolean;
}

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface FormProgressState {
  draftDashboardName: string;
  draftProjectName: string;
  filterQuery: string;
  stepIndex: number;
  checklist: ChecklistItem[];
}

export interface TempCalculationsState {
  baseRevenue: number;
  growthRate: number;
  targetConversion: number;
  averageOrderValue: number;
  projectedTotal: number;
  expression: string;
}

export interface PartiallyCompletedAction {
  type: string;
  targetId?: string;
  draftValue?: string;
  startedAt: number;
}

export interface WorkspaceStatePayload {
  route: string;
  workspaceId: string;
  workspaceName: string;
  activeProject: string;
  activeDashboardId: string;
  dashboards: DashboardItem[];
  selectedWidgetIds: string[];
  openPanels: OpenPanelsState;
  activeTab: string;
  scrollPosition: {
    x: number;
    y: number;
  };
  unsavedNotes: string;
  formProgress: FormProgressState;
  workflowStage: WorkflowStage;
  tempCalculations: TempCalculationsState;
  partiallyCompletedAction: PartiallyCompletedAction | null;
  lastInteractionAt: number;
  fieldTimestamps: Record<string, number>;
}

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface DeviceDTO {
  id: string;
  userId: string;
  deviceName: string;
  browser: string;
  lastActiveAt: string;
  lastSyncedAt: string | null;
  status: DeviceStatus;
}

export interface WorkspaceDTO {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  latestVersion?: number;
  lastSyncedAt?: string | null;
}

export interface StateSnapshotDTO {
  id: string;
  userId: string;
  workspaceId: string;
  deviceId: string | null;
  version: number;
  statePayload: WorkspaceStatePayload;
  createdAt: string;
  syncStatus: string;
}

export interface SyncEventDTO {
  id: string;
  userId: string;
  deviceId: string | null;
  workspaceId: string | null;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
  processedAt: string | null;
}

export interface ConflictFieldDiff {
  field: string;
  label: string;
  baseValue: unknown;
  valueA: unknown;
  valueB: unknown;
}

export interface ConflictPayloadData {
  baseVersion: number;
  basePayload: WorkspaceStatePayload;
  payloadA: WorkspaceStatePayload;
  payloadB: WorkspaceStatePayload;
  conflictingFields: ConflictFieldDiff[];
  autoMergedFields: string[];
  timestampA: number;
  timestampB: number;
  deviceAName?: string;
  deviceBName?: string;
}

export interface ConflictDTO {
  id: string;
  userId: string;
  workspaceId: string;
  deviceA: string;
  deviceB: string;
  versionA: number;
  versionB: number;
  conflictPayload: ConflictPayloadData;
  status: ConflictStatus;
  resolvedAt: string | null;
  createdAt: string;
}

export interface RecoverySessionDTO {
  id: string;
  userId: string;
  workspaceId: string;
  snapshotId: string;
  action: 'RESUMED' | 'CLEAN_WORKSPACE';
  recoveredAt: string;
  workspace?: {
    id: string;
    name: string;
  };
  snapshot?: {
    id: string;
    version: number;
    createdAt: string;
    statePayload: WorkspaceStatePayload;
  };
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    message: string;
    code: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export const NON_CRITICAL_STATE_FIELDS = [
  'route',
  'scrollPosition',
  'openPanels',
  'activeTab',
  'selectedWidgetIds',
  'lastInteractionAt',
] as const;

export const CRITICAL_STATE_FIELDS = [
  'workspaceName',
  'activeProject',
  'activeDashboardId',
  'dashboards',
  'unsavedNotes',
  'formProgress',
  'workflowStage',
  'tempCalculations',
  'partiallyCompletedAction',
] as const;

const SENSITIVE_KEY_PATTERN = /^(password|passwordHash|token|accessToken|refreshToken|secret|jwt|cookie|authorization|apiKey|privateKey)$/i;

export function sanitizeStatePayload<T>(input: T): T {
  if (input === null || input === undefined) {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeStatePayload(item)) as unknown as T;
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        continue;
      }
      out[key] = sanitizeStatePayload(val);
    }
    return out as T;
  }
  return input;
}

export function createDefaultWorkspacePayload(
  workspaceId: string,
  workspaceName: string
): WorkspaceStatePayload {
  const now = Date.now();
  const defaultDashId = `dash-${workspaceId.slice(0, 8)}-main`;
  return {
    route: '/editor',
    workspaceId,
    workspaceName,
    activeProject: 'Core Operations',
    activeDashboardId: defaultDashId,
    dashboards: [
      {
        id: defaultDashId,
        title: `${workspaceName} Overview`,
        layout: 'grid',
        updatedAt: now,
        widgets: [
          {
            id: `w-${defaultDashId}-rev`,
            type: 'revenue',
            title: 'Revenue',
            value: '$128,450',
            subtitle: 'Monthly recurring',
            trend: '+14.2%',
            order: 0,
          },
          {
            id: `w-${defaultDashId}-tx`,
            type: 'transactions',
            title: 'Transactions',
            value: '3,842',
            subtitle: 'Processed this cycle',
            trend: '+6.8%',
            order: 1,
          },
          {
            id: `w-${defaultDashId}-conv`,
            type: 'conversion',
            title: 'Conversion Rate',
            value: '4.65%',
            subtitle: 'Checkout completion',
            trend: '+0.9%',
            order: 2,
          },
          {
            id: `w-${defaultDashId}-notes`,
            type: 'notes',
            title: 'Executive Notes',
            value: 'Active',
            content: 'Review Q4 funnel benchmarks before finalizing stage.',
            order: 3,
          },
        ],
      },
    ],
    selectedWidgetIds: [],
    openPanels: {
      notes: true,
      inspector: false,
      calculator: false,
      activity: false,
    },
    activeTab: 'canvas',
    scrollPosition: { x: 0, y: 0 },
    unsavedNotes: '',
    formProgress: {
      draftDashboardName: '',
      draftProjectName: '',
      filterQuery: '',
      stepIndex: 0,
      checklist: [
        { id: 'chk-1', label: 'Validate KPI thresholds', done: true },
        { id: 'chk-2', label: 'Review cross-region funnel', done: false },
        { id: 'chk-3', label: 'Publish executive summary', done: false },
      ],
    },
    workflowStage: 'draft',
    tempCalculations: {
      baseRevenue: 128450,
      growthRate: 15,
      targetConversion: 4.8,
      averageOrderValue: 84,
      projectedTotal: 147717.5,
      expression: '128450 * 1.15',
    },
    partiallyCompletedAction: null,
    lastInteractionAt: now,
    fieldTimestamps: {
      workspaceName: now,
      activeProject: now,
      dashboards: now,
      unsavedNotes: now,
      workflowStage: now,
    },
  };
}
