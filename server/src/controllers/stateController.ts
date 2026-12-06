import { WorkspaceStatePayload } from '@statesync/shared';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../prisma/client.js';
import { processStateSync } from '../services/syncService.js';
import { AppError, sendSuccess } from '../utils/response.js';
import { snapshotCreateSchema, stateSyncSchema } from '../utils/validation.js';

export async function createSnapshot(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const data = snapshotCreateSchema.parse(req.body);

    const result = await processStateSync({
      userId,
      workspaceId: data.workspaceId,
      deviceId: data.deviceId,
      baseVersion: data.baseVersion,
      statePayload: data.statePayload as WorkspaceStatePayload,
      idempotencyKey: data.idempotencyKey,
    });

    const statusCode = result.status === 'conflict' ? 409 : 201;
    sendSuccess(res, result, statusCode);
  } catch (err) {
    next(err);
  }
}

export async function syncState(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.id;
    const data = stateSyncSchema.parse(req.body);

    const result = await processStateSync({
      userId,
      workspaceId: data.workspaceId,
      deviceId: data.deviceId,
      baseVersion: data.baseVersion,
      statePayload: data.statePayload as WorkspaceStatePayload,
      idempotencyKey: data.idempotencyKey,
    });

    if (result.status === 'conflict') {
      res.status(409).json({
        success: false,
        error: {
          message: 'Conflicting edits detected across devices',
          code: 'CONFLICT_DETECTED',
          details: result,
        },
        data: result,
      });
      return;
    }

    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
}

export async function getLatestState(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const workspaceId = String(req.params.workspaceId);

    const workspace = await prisma.workspace.findFirst({
      where: { id: workspaceId, userId },
    });
    if (!workspace) {
      throw new AppError('Workspace not found or access denied', 404, 'WORKSPACE_NOT_FOUND');
    }

    const snapshot = await prisma.stateSnapshot.findFirst({
      where: { workspaceId, userId },
      orderBy: { version: 'desc' },
    });

    const pendingConflicts = await prisma.conflict.findMany({
      where: { workspaceId, userId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });

    sendSuccess(res, {
      workspace,
      snapshot,
      pendingConflicts,
    });
  } catch (err) {
    next(err);
  }
}

export async function getStateHistory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const workspaceId = String(req.params.workspaceId);

    const workspace = await prisma.workspace.findFirst({
      where: { id: workspaceId, userId },
    });
    if (!workspace) {
      throw new AppError('Workspace not found or access denied', 404, 'WORKSPACE_NOT_FOUND');
    }

    const snapshots = await prisma.stateSnapshot.findMany({
      where: { workspaceId, userId },
      orderBy: { version: 'desc' },
      take: 50,
      include: {
        device: {
          select: { id: true, deviceName: true, browser: true },
        },
      },
    });

    sendSuccess(res, { snapshots });
  } catch (err) {
    next(err);
  }
}

export async function getSyncStatus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const workspaceId = req.query.workspaceId ? String(req.query.workspaceId) : undefined;

    const [devices, events, pendingConflicts, latestSnapshot] = await Promise.all([
      prisma.device.findMany({
        where: { userId, status: { not: 'REVOKED' } },
        orderBy: { lastActiveAt: 'desc' },
      }),
      prisma.syncEvent.findMany({
        where: { userId, ...(workspaceId ? { workspaceId } : {}) },
        orderBy: { createdAt: 'desc' },
        take: 60,
        include: {
          device: { select: { id: true, deviceName: true, browser: true } },
          workspace: { select: { id: true, name: true } },
        },
      }),
      prisma.conflict.count({
        where: { userId, status: 'PENDING', ...(workspaceId ? { workspaceId } : {}) },
      }),
      prisma.stateSnapshot.findFirst({
        where: { userId, ...(workspaceId ? { workspaceId } : {}) },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          workspaceId: true,
          version: true,
          createdAt: true,
          syncStatus: true,
          deviceId: true,
        },
      }),
    ]);

    sendSuccess(res, {
      activeDevices: devices.filter((d) => d.status === 'ONLINE').length,
      totalDevices: devices.length,
      devices,
      pendingConflicts,
      latestSnapshot,
      events,
    });
  } catch (err) {
    next(err);
  }
}
