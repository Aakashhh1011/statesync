import { createDefaultWorkspacePayload } from '@statesync/shared';
import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { prisma } from '../prisma/client.js';
import { AppError, sendSuccess } from '../utils/response.js';
import { workspaceCreateSchema, workspaceUpdateSchema } from '../utils/validation.js';

export async function listWorkspaces(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const workspaces = await prisma.workspace.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      include: {
        stateSnapshots: {
          orderBy: { version: 'desc' },
          take: 1,
          select: {
            id: true,
            version: true,
            createdAt: true,
            syncStatus: true,
          },
        },
        _count: {
          select: {
            stateSnapshots: true,
            conflicts: { where: { status: 'PENDING' } },
          },
        },
      },
    });

    const formatted = workspaces.map((ws) => ({
      id: ws.id,
      userId: ws.userId,
      name: ws.name,
      description: ws.description,
      createdAt: ws.createdAt,
      updatedAt: ws.updatedAt,
      latestVersion: ws.stateSnapshots[0]?.version ?? 0,
      lastSyncedAt: ws.stateSnapshots[0]?.createdAt ?? null,
      snapshotCount: ws._count.stateSnapshots,
      pendingConflicts: ws._count.conflicts,
    }));

    sendSuccess(res, { workspaces: formatted });
  } catch (err) {
    next(err);
  }
}

export async function createWorkspace(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const data = workspaceCreateSchema.parse(req.body);

    const result = await prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          userId,
          name: data.name,
          description: data.description ?? null,
        },
      });

      const payload = createDefaultWorkspacePayload(workspace.id, workspace.name);
      const snapshot = await tx.stateSnapshot.create({
        data: {
          userId,
          workspaceId: workspace.id,
          version: 1,
          statePayload: payload as unknown as Prisma.InputJsonValue,
          syncStatus: 'SYNCED',
        },
      });

      await tx.syncEvent.create({
        data: {
          userId,
          workspaceId: workspace.id,
          eventType: 'WORKSPACE_CREATED',
          payload: { name: workspace.name, version: 1 } as Prisma.InputJsonValue,
          processedAt: new Date(),
        },
      });

      return { workspace, snapshot };
    });

    sendSuccess(
      res,
      {
        workspace: {
          ...result.workspace,
          latestVersion: result.snapshot.version,
          lastSyncedAt: result.snapshot.createdAt,
        },
        initialSnapshot: result.snapshot,
      },
      201
    );
  } catch (err) {
    next(err);
  }
}

export async function getWorkspace(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const id = String(req.params.id);

    const workspace = await prisma.workspace.findFirst({
      where: { id, userId },
      include: {
        stateSnapshots: {
          orderBy: { version: 'desc' },
          take: 1,
        },
      },
    });

    if (!workspace) {
      throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
    }

    sendSuccess(res, {
      workspace: {
        id: workspace.id,
        userId: workspace.userId,
        name: workspace.name,
        description: workspace.description,
        createdAt: workspace.createdAt,
        updatedAt: workspace.updatedAt,
        latestSnapshot: workspace.stateSnapshots[0] ?? null,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateWorkspace(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const id = String(req.params.id);
    const data = workspaceUpdateSchema.parse(req.body);

    const existing = await prisma.workspace.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
    }

    const updated = await prisma.workspace.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
      },
    });

    sendSuccess(res, { workspace: updated });
  } catch (err) {
    next(err);
  }
}

export async function deleteWorkspace(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const id = String(req.params.id);

    const existing = await prisma.workspace.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
    }

    await prisma.workspace.delete({
      where: { id },
    });

    sendSuccess(res, { deletedId: id });
  } catch (err) {
    next(err);
  }
}
