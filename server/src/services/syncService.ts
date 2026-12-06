import {
  ConflictPayloadData,
  WorkspaceStatePayload,
  sanitizeStatePayload,
} from '@statesync/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma/client.js';
import { emitToUser } from '../sockets/index.js';
import { threeWayMergeState } from '../utils/merge.js';
import { AppError } from '../utils/response.js';

export interface SyncInput {
  userId: string;
  workspaceId: string;
  deviceId?: string | null;
  baseVersion?: number;
  statePayload: WorkspaceStatePayload;
  idempotencyKey?: string;
}

export async function processStateSync(input: SyncInput) {
  const { userId, workspaceId, deviceId, baseVersion, idempotencyKey } = input;
  const cleanPayload = sanitizeStatePayload(input.statePayload);

  // Verify workspace ownership
  const workspace = await prisma.workspace.findFirst({
    where: { id: workspaceId, userId },
  });
  if (!workspace) {
    throw new AppError('Workspace not found or access denied', 404, 'WORKSPACE_NOT_FOUND');
  }

  // Verify device ownership & non-revoked status if provided
  let deviceName = 'Unknown Device';
  if (deviceId) {
    const device = await prisma.device.findFirst({
      where: { id: deviceId, userId },
    });
    if (!device) {
      throw new AppError('Device not registered for this user', 403, 'DEVICE_FORBIDDEN');
    }
    if (device.status === 'REVOKED') {
      throw new AppError('Device session has been revoked', 403, 'DEVICE_REVOKED');
    }
    deviceName = device.deviceName;
  }

  // Idempotency check (prevents duplicate processing on retries/reconnections)
  if (idempotencyKey) {
    const existing = await prisma.stateSnapshot.findUnique({
      where: { idempotencyKey },
    });
    if (existing && existing.userId === userId && existing.workspaceId === workspaceId) {
      return {
        status: 'duplicate' as const,
        snapshot: existing,
        alreadyProcessed: true,
      };
    }
  }

  // Check if there is an unresolved conflict blocking normal blind overwrites?
  // Note: If baseVersion matches latest or is newer, we still allow sync or conflict check.
  const latest = await prisma.stateSnapshot.findFirst({
    where: { workspaceId },
    orderBy: { version: 'desc' },
  });

  const currentVersion = latest?.version ?? 0;

  // Fast-forward path: no latest snapshot yet, or baseVersion matches latest version
  if (!latest || baseVersion === undefined || baseVersion >= currentVersion) {
    const nextVersion = currentVersion + 1;
    const result = await prisma.$transaction(async (tx) => {
      const snapshot = await tx.stateSnapshot.create({
        data: {
          userId,
          workspaceId,
          deviceId: deviceId ?? null,
          version: nextVersion,
          statePayload: cleanPayload as unknown as Prisma.InputJsonValue,
          syncStatus: 'SYNCED',
          idempotencyKey: idempotencyKey ?? null,
        },
      });

      await tx.workspace.update({
        where: { id: workspaceId },
        data: { updatedAt: new Date() },
      });

      if (deviceId) {
        await tx.device.update({
          where: { id: deviceId },
          data: { lastSyncedAt: new Date(), lastActiveAt: new Date(), status: 'ONLINE' },
        });
      }

      const syncEvent = await tx.syncEvent.create({
        data: {
          userId,
          deviceId: deviceId ?? null,
          workspaceId,
          eventType: 'STATE_SYNCED',
          payload: {
            version: nextVersion,
            deviceName,
            idempotencyKey: idempotencyKey ?? null,
            activeProject: cleanPayload.activeProject,
            workflowStage: cleanPayload.workflowStage,
          } as Prisma.InputJsonValue,
          processedAt: new Date(),
        },
      });

      return { snapshot, syncEvent };
    });

    emitToUser(userId, 'state:updated', {
      workspaceId,
      originDeviceId: deviceId ?? null,
      idempotencyKey: idempotencyKey ?? null,
      snapshot: result.snapshot,
    });
    emitToUser(userId, 'sync:event', result.syncEvent);

    return {
      status: 'synced' as const,
      snapshot: result.snapshot,
      idempotencyKey: idempotencyKey ?? null,
    };
  }

  // Outdated baseVersion detected: run 3-way merge
  const baseSnapshot = await prisma.stateSnapshot.findFirst({
    where: { workspaceId, version: baseVersion },
  });

  const basePayload = (baseSnapshot?.statePayload ??
    latest.statePayload) as unknown as WorkspaceStatePayload;
  const serverPayload = latest.statePayload as unknown as WorkspaceStatePayload;

  const mergeResult = threeWayMergeState(basePayload, serverPayload, cleanPayload);

  if (!mergeResult.hasConflict) {
    const nextVersion = currentVersion + 1;
    const result = await prisma.$transaction(async (tx) => {
      const snapshot = await tx.stateSnapshot.create({
        data: {
          userId,
          workspaceId,
          deviceId: deviceId ?? null,
          version: nextVersion,
          statePayload: mergeResult.mergedPayload as unknown as Prisma.InputJsonValue,
          syncStatus: 'SYNCED',
          idempotencyKey: idempotencyKey ?? null,
        },
      });

      await tx.workspace.update({
        where: { id: workspaceId },
        data: { updatedAt: new Date() },
      });

      if (deviceId) {
        await tx.device.update({
          where: { id: deviceId },
          data: { lastSyncedAt: new Date(), lastActiveAt: new Date(), status: 'ONLINE' },
        });
      }

      const syncEvent = await tx.syncEvent.create({
        data: {
          userId,
          deviceId: deviceId ?? null,
          workspaceId,
          eventType: 'AUTO_MERGED',
          payload: {
            version: nextVersion,
            baseVersion,
            mergedFromVersion: currentVersion,
            autoMergedFields: mergeResult.autoMergedFields,
            deviceName,
          } as Prisma.InputJsonValue,
          processedAt: new Date(),
        },
      });

      return { snapshot, syncEvent };
    });

    emitToUser(userId, 'state:updated', {
      workspaceId,
      originDeviceId: deviceId ?? null,
      idempotencyKey: idempotencyKey ?? null,
      snapshot: result.snapshot,
      autoMergedFields: mergeResult.autoMergedFields,
    });
    emitToUser(userId, 'sync:event', result.syncEvent);

    return {
      status: 'merged' as const,
      snapshot: result.snapshot,
      autoMergedFields: mergeResult.autoMergedFields,
    };
  }

  // Conflict detected! Preserve both versions without discarding user content.
  const deviceARecord = latest.deviceId
    ? await prisma.device.findUnique({ where: { id: latest.deviceId } })
    : null;

  const conflictPayload: ConflictPayloadData = {
    baseVersion,
    basePayload,
    payloadA: serverPayload,
    payloadB: cleanPayload,
    conflictingFields: mergeResult.conflictingFields,
    autoMergedFields: mergeResult.autoMergedFields,
    timestampA: latest.createdAt.getTime(),
    timestampB: cleanPayload.lastInteractionAt || Date.now(),
    deviceAName: deviceARecord?.deviceName ?? 'Device A',
    deviceBName: deviceName,
  };

  const { conflict, syncEvent } = await prisma.$transaction(async (tx) => {
    const conflict = await tx.conflict.create({
      data: {
        userId,
        workspaceId,
        deviceA: latest.deviceId ?? 'server',
        deviceB: deviceId ?? 'client',
        versionA: latest.version,
        versionB: baseVersion,
        conflictPayload: conflictPayload as unknown as Prisma.InputJsonValue,
        status: 'PENDING',
      },
    });

    const syncEvent = await tx.syncEvent.create({
      data: {
        userId,
        deviceId: deviceId ?? null,
        workspaceId,
        eventType: 'CONFLICT_DETECTED',
        payload: {
          conflictId: conflict.id,
          versionA: latest.version,
          versionB: baseVersion,
          conflictingFieldCount: mergeResult.conflictingFields.length,
          conflictingFields: mergeResult.conflictingFields.map((c) => c.label),
        } as Prisma.InputJsonValue,
        processedAt: new Date(),
      },
    });

    return { conflict, syncEvent };
  });

  emitToUser(userId, 'conflict:detected', conflict);
  emitToUser(userId, 'sync:event', syncEvent);

  return {
    status: 'conflict' as const,
    conflict,
    serverSnapshot: latest,
  };
}
