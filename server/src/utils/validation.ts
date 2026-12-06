import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const workspaceCreateSchema = z.object({
  name: z.string().trim().min(1, 'Workspace name is required').max(100),
  description: z.string().trim().max(400).optional(),
});

export const workspaceUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(400).nullable().optional(),
});

export const deviceRegisterSchema = z.object({
  deviceId: z.string().uuid().optional(),
  deviceName: z.string().trim().min(1).max(100),
  browser: z.string().trim().min(1).max(120),
});

const widgetSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['revenue', 'transactions', 'conversion', 'notes', 'metric', 'tasks']),
  title: z.string().max(120),
  value: z.string().max(200),
  subtitle: z.string().max(200).optional(),
  trend: z.string().max(50).optional(),
  content: z.string().max(5000).optional(),
  order: z.number().int().min(0),
  config: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
});

const dashboardSchema = z.object({
  id: z.string().min(1),
  title: z.string().max(120),
  layout: z.enum(['grid', 'columns', 'focus']),
  widgets: z.array(widgetSchema),
  updatedAt: z.number(),
});

export const statePayloadSchema = z
  .object({
    route: z.string().max(200),
    workspaceId: z.string().min(1),
    workspaceName: z.string().max(120),
    activeProject: z.string().max(120),
    activeDashboardId: z.string().max(120),
    dashboards: z.array(dashboardSchema),
    selectedWidgetIds: z.array(z.string()),
    openPanels: z.object({
      notes: z.boolean(),
      inspector: z.boolean(),
      calculator: z.boolean(),
      activity: z.boolean(),
    }),
    activeTab: z.string().max(60),
    scrollPosition: z.object({
      x: z.number(),
      y: z.number(),
    }),
    unsavedNotes: z.string().max(20000),
    formProgress: z.object({
      draftDashboardName: z.string().max(120),
      draftProjectName: z.string().max(120),
      filterQuery: z.string().max(200),
      stepIndex: z.number().int().min(0),
      checklist: z.array(
        z.object({
          id: z.string(),
          label: z.string().max(200),
          done: z.boolean(),
        })
      ),
    }),
    workflowStage: z.enum(['draft', 'analysis', 'review', 'ready']),
    tempCalculations: z.object({
      baseRevenue: z.number(),
      growthRate: z.number(),
      targetConversion: z.number(),
      averageOrderValue: z.number(),
      projectedTotal: z.number(),
      expression: z.string().max(200),
    }),
    partiallyCompletedAction: z
      .object({
        type: z.string().max(100),
        targetId: z.string().max(120).optional(),
        draftValue: z.string().max(1000).optional(),
        startedAt: z.number(),
      })
      .nullable(),
    lastInteractionAt: z.number(),
    fieldTimestamps: z.record(z.number()),
  })
  .passthrough();

export const snapshotCreateSchema = z.object({
  workspaceId: z.string().uuid(),
  deviceId: z.string().uuid().optional().nullable(),
  baseVersion: z.number().int().min(0).optional(),
  statePayload: statePayloadSchema,
  idempotencyKey: z.string().max(128).optional(),
});

export const stateSyncSchema = z.object({
  workspaceId: z.string().uuid(),
  deviceId: z.string().uuid(),
  baseVersion: z.number().int().min(0),
  statePayload: statePayloadSchema,
  idempotencyKey: z.string().min(1).max(128),
});

export const conflictResolveSchema = z.object({
  conflictId: z.string().uuid(),
  strategy: z.enum(['KEEP_A', 'KEEP_B', 'MANUAL']),
  resolvedPayload: statePayloadSchema.optional(),
  deviceId: z.string().uuid().optional().nullable(),
});

export const recoveryResumeSchema = z.object({
  workspaceId: z.string().uuid(),
  snapshotId: z.string().uuid(),
  action: z.enum(['RESUMED', 'CLEAN_WORKSPACE']).default('RESUMED'),
});
