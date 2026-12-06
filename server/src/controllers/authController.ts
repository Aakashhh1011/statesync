import { createDefaultWorkspacePayload } from '@statesync/shared';
import bcrypt from 'bcryptjs';
import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { signToken } from '../middleware/auth.js';
import { prisma } from '../prisma/client.js';
import { AppError, sendSuccess } from '../utils/response.js';
import { loginSchema, registerSchema } from '../utils/validation.js';

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = registerSchema.parse(req.body);

    const existing = await prisma.user.findUnique({
      where: { email: data.email },
    });
    if (existing) {
      throw new AppError('An account with this email already exists', 409, 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    const { user, workspace } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: data.name,
          email: data.email,
          passwordHash,
        },
        select: {
          id: true,
          name: true,
          email: true,
          createdAt: true,
        },
      });

      // Provision a default starter workspace with initial snapshot so new users can work immediately
      const workspace = await tx.workspace.create({
        data: {
          userId: user.id,
          name: 'Product Growth Ops',
          description: 'Primary cross-device workspace',
        },
      });

      const initialPayload = createDefaultWorkspacePayload(workspace.id, workspace.name);
      await tx.stateSnapshot.create({
        data: {
          userId: user.id,
          workspaceId: workspace.id,
          version: 1,
          statePayload: initialPayload as unknown as Prisma.InputJsonValue,
          syncStatus: 'SYNCED',
        },
      });

      return { user, workspace };
    });

    const token = signToken(user);
    sendSuccess(
      res,
      {
        token,
        user,
        defaultWorkspaceId: workspace.id,
      },
      201
    );
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = loginSchema.parse(req.body);

    const userRecord = await prisma.user.findUnique({
      where: { email: data.email },
    });

    if (!userRecord) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const isValid = await bcrypt.compare(data.password, userRecord.passwordHash);
    if (!isValid) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const user = {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      createdAt: userRecord.createdAt,
    };

    const token = signToken(user);
    sendSuccess(res, { token, user });
  } catch (err) {
    next(err);
  }
}

export async function getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user?.id;
    if (!userId) {
      throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }

    sendSuccess(res, { user });
  } catch (err) {
    next(err);
  }
}
