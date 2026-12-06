import { createDefaultWorkspacePayload } from '@statesync/shared';
import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../prisma/client.js';
import { emitToUser } from '../sockets/index.js';
import { AppError, sendSuccess } from '../utils/response.js';
import { recoveryResumeSchema } from '../utils/validation.js';

export async function getLatestRecovery(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;

    const latestSnapshot = await prisma.stateSnapshot.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        workspace: {
          select: { id: true, name: true, updatedAt: true },
        },
        device: {
          select: { id: true, deviceName: true, browser: true },
        },
      },
    });

    if (!latestSnapshot) {
      sendSuccess(res, { recoverable: null });
      return;
    }

    const lastRecovery = await prisma.recoverySession.findFirst({
      where: { userId, workspaceId: latestSnapshot.workspaceId },
      orderBy: { recoveredAt: 'desc' },
    });

    sendSuccess(res, {
      recoverable: {
        snapshot: latestSnapshot,
        workspace: latestSnapshot.workspace,
        device: latestSnapshot.device,
        lastRecovery,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function resumeRecovery(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const data = recoveryResumeSchema.parse(req.body);

    const workspace = await prisma.workspace.findFirst({
      where: { id: data.workspaceId, userId },
    });
    if (!workspace) {
      throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
    }

    const snapshot = await prisma.stateSnapshot.findFirst({
      where: { id: data.snapshotId, workspaceId: data.workspaceId, userId },
    });
    if (!snapshot) {
      throw new AppError('Snapshot not found', 404, 'SNAPSHOT_NOT_FOUND');
    }

    const result = await prisma.$transaction(async (tx) => {
      let cleanSnapshot = null;

      if (data.action === 'CLEAN_WORKSPACE') {
        const latest = await tx.stateSnapshot.findFirst({
          where: { workspaceId: workspace.id },
          orderBy: { version: 'desc' },
        });
        const cleanPayload = createDefaultWorkspacePayload(workspace.id, workspace.name);
        cleanSnapshot = await tx.stateSnapshot.create({
          data: {
            userId,
            workspaceId: workspace.id,
            version: (latest?.version ?? 0) + 1,
            statePayload: cleanPayload as unknown as Prisma.InputJsonValue,
            syncStatus: 'SYNCED',
          },
        });
      }

      const recoverySession = await tx.recoverySession.create({
        data: {
          userId,
          workspaceId: workspace.id,
          snapshotId: snapshot.id,
          action: data.action,
        },
        include: {
          workspace: { select: { id: true, name: true } },
          snapshot: {
            select: {
              id: true,
              version: true,
              createdAt: true,
              statePayload: true,
            },
          },
        },
      });

      const syncEvent = await tx.syncEvent.create({
        data: {
          userId,
          workspaceId: workspace.id,
          eventType: data.action === 'RESUMED' ? 'WORKSPACE_RECOVERED' : 'CLEAN_WORKSPACE_OPENED',
          payload: {
            recoverySessionId: recoverySession.id,
            snapshotId: snapshot.id,
            version: snapshot.version,
          } as Prisma.InputJsonValue,
          processedAt: new Date(),
        },
      });

      return { recoverySession, cleanSnapshot, syncEvent };
    });

    emitToUser(userId, 'sync:event', result.syncEvent);
    sendSuccess(
      res,
      {
        recoverySession: result.recoverySession,
        restoredSnapshot: result.cleanSnapshot ?? snapshot,
      },
      201
    );
  } catch (err) {
    next(err);
  }
}

export async function getRecoveryHistory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const sessions = await prisma.recoverySession.findMany({
      where: { userId },
      orderBy: { recoveredAt: 'desc' },
      take: 50,
      include: {
        workspace: { select: { id: true, name: true } },
        snapshot: {
          select: {
            id: true,
            version: true,
            createdAt: true,
            statePayload: true,
            device: { select: { id: true, deviceName: true, browser: true } },
          },
        },
      },
    });

    sendSuccess(res, { sessions });
  } catch (err) {
    next(err);
  }
}
