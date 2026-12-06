import { ConflictPayloadData, WorkspaceStatePayload, sanitizeStatePayload } from '@statesync/shared';
import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../prisma/client.js';
import { emitToUser } from '../sockets/index.js';
import { AppError, sendSuccess } from '../utils/response.js';
import { conflictResolveSchema } from '../utils/validation.js';

export async function listConflicts(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const status = req.query.status ? String(req.query.status) : undefined;

    const conflicts = await prisma.conflict.findMany({
      where: {
        userId,
        ...(status ? { status } : {}),
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: {
        workspace: {
          select: { id: true, name: true },
        },
      },
    });

    sendSuccess(res, { conflicts });
  } catch (err) {
    next(err);
  }
}

export async function resolveConflict(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const data = conflictResolveSchema.parse(req.body);

    const conflict = await prisma.conflict.findFirst({
      where: { id: data.conflictId, userId },
    });

    if (!conflict) {
      throw new AppError('Conflict not found', 404, 'CONFLICT_NOT_FOUND');
    }
    if (conflict.status === 'RESOLVED') {
      throw new AppError('Conflict has already been resolved', 400, 'CONFLICT_ALREADY_RESOLVED');
    }

    const payloadData = conflict.conflictPayload as unknown as ConflictPayloadData;
    let finalPayload: WorkspaceStatePayload;

    if (data.strategy === 'KEEP_A') {
      finalPayload = sanitizeStatePayload(payloadData.payloadA);
    } else if (data.strategy === 'KEEP_B') {
      finalPayload = sanitizeStatePayload(payloadData.payloadB);
    } else {
      if (!data.resolvedPayload) {
        throw new AppError(
          'resolvedPayload is required for MANUAL conflict resolution',
          400,
          'MISSING_RESOLVED_PAYLOAD'
        );
      }
      finalPayload = sanitizeStatePayload(data.resolvedPayload as WorkspaceStatePayload);
    }

    const latest = await prisma.stateSnapshot.findFirst({
      where: { workspaceId: conflict.workspaceId },
      orderBy: { version: 'desc' },
    });
    const nextVersion = (latest?.version ?? conflict.versionA) + 1;

    const losingPayload =
      data.strategy === 'KEEP_A' ? payloadData.payloadB : payloadData.payloadA;

    const { resolvedConflict, snapshot, syncEvent } = await prisma.$transaction(async (tx) => {
      // Preserve losing version in SyncEvent history so nothing is ever silently lost
      await tx.syncEvent.create({
        data: {
          userId,
          deviceId: data.deviceId ?? null,
          workspaceId: conflict.workspaceId,
          eventType: 'CONFLICT_LOSING_VERSION_ARCHIVED',
          payload: {
            conflictId: conflict.id,
            strategy: data.strategy,
            archivedPayload: losingPayload,
          } as unknown as Prisma.InputJsonValue,
          processedAt: new Date(),
        },
      });

      const snapshot = await tx.stateSnapshot.create({
        data: {
          userId,
          workspaceId: conflict.workspaceId,
          deviceId: data.deviceId ?? null,
          version: nextVersion,
          statePayload: {
            ...finalPayload,
            lastInteractionAt: Date.now(),
          } as unknown as Prisma.InputJsonValue,
          syncStatus: 'SYNCED',
        },
      });

      const resolvedConflict = await tx.conflict.update({
        where: { id: conflict.id },
        data: {
          status: 'RESOLVED',
          resolvedAt: new Date(),
        },
      });

      await tx.workspace.update({
        where: { id: conflict.workspaceId },
        data: { updatedAt: new Date() },
      });

      const syncEvent = await tx.syncEvent.create({
        data: {
          userId,
          deviceId: data.deviceId ?? null,
          workspaceId: conflict.workspaceId,
          eventType: 'CONFLICT_RESOLVED',
          payload: {
            conflictId: conflict.id,
            strategy: data.strategy,
            resolvedVersion: nextVersion,
          } as Prisma.InputJsonValue,
          processedAt: new Date(),
        },
      });

      return { resolvedConflict, snapshot, syncEvent };
    });

    emitToUser(userId, 'conflict:resolved', {
      conflict: resolvedConflict,
      snapshot,
    });
    emitToUser(userId, 'state:updated', {
      workspaceId: conflict.workspaceId,
      originDeviceId: null, // Broadcast to ALL devices so both A and B converge!
      snapshot,
      resolvedConflictId: conflict.id,
    });
    emitToUser(userId, 'sync:event', syncEvent);

    sendSuccess(res, {
      conflict: resolvedConflict,
      snapshot,
    });
  } catch (err) {
    next(err);
  }
}
