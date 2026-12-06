import { NextFunction, Request, Response } from 'express';
import { prisma } from '../prisma/client.js';
import { emitToUser } from '../sockets/index.js';
import { AppError, sendSuccess } from '../utils/response.js';
import { deviceRegisterSchema } from '../utils/validation.js';

export async function registerDevice(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const data = deviceRegisterSchema.parse(req.body);

    let device = null;
    if (data.deviceId) {
      const existing = await prisma.device.findUnique({
        where: { id: data.deviceId },
      });

      if (existing && existing.userId === userId) {
        if (existing.status === 'REVOKED') {
          throw new AppError('This device session was revoked', 403, 'DEVICE_REVOKED');
        }
        device = await prisma.device.update({
          where: { id: existing.id },
          data: {
            deviceName: data.deviceName,
            browser: data.browser,
            lastActiveAt: new Date(),
            status: 'ONLINE',
          },
        });
      } else if (!existing) {
        try {
          device = await prisma.device.create({
            data: {
              id: data.deviceId,
              userId,
              deviceName: data.deviceName,
              browser: data.browser,
              lastActiveAt: new Date(),
              status: 'ONLINE',
            },
          });

          await prisma.syncEvent.create({
            data: {
              userId,
              deviceId: device.id,
              eventType: 'DEVICE_REGISTERED',
              payload: {
                deviceName: device.deviceName,
                browser: device.browser,
              },
              processedAt: new Date(),
            },
          });
        } catch (err: unknown) {
          // Handle concurrent registration race condition (e.g., StrictMode double-invoke)
          if (
            typeof err === 'object' &&
            err !== null &&
            'code' in err &&
            (err as { code: string }).code === 'P2002'
          ) {
            const raceExisting = await prisma.device.findFirst({
              where: { id: data.deviceId, userId },
            });
            if (raceExisting) {
              device = raceExisting;
            }
          } else {
            throw err;
          }
        }
      }
    }

    if (!device) {
      device = await prisma.device.create({
        data: {
          userId,
          deviceName: data.deviceName,
          browser: data.browser,
          lastActiveAt: new Date(),
          status: 'ONLINE',
        },
      });

      await prisma.syncEvent.create({
        data: {
          userId,
          deviceId: device.id,
          eventType: 'DEVICE_REGISTERED',
          payload: {
            deviceName: device.deviceName,
            browser: device.browser,
          },
          processedAt: new Date(),
        },
      });
    }

    emitToUser(userId, 'device:updated', device);
    sendSuccess(res, { device }, 201);
  } catch (err) {
    next(err);
  }
}

export async function listDevices(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const devices = await prisma.device.findMany({
      where: { userId },
      orderBy: { lastActiveAt: 'desc' },
      include: {
        stateSnapshots: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { version: true, workspaceId: true, createdAt: true },
        },
      },
    });

    const formatted = devices.map((d) => ({
      id: d.id,
      userId: d.userId,
      deviceName: d.deviceName,
      browser: d.browser,
      lastActiveAt: d.lastActiveAt,
      lastSyncedAt: d.lastSyncedAt,
      status: d.status,
      lastSyncedVersion: d.stateSnapshots[0]?.version ?? null,
    }));

    sendSuccess(res, { devices: formatted });
  } catch (err) {
    next(err);
  }
}

export async function revokeDevice(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const id = String(req.params.id);

    const device = await prisma.device.findFirst({
      where: { id, userId },
    });
    if (!device) {
      throw new AppError('Device not found', 404, 'DEVICE_NOT_FOUND');
    }

    await prisma.$transaction(async (tx) => {
      await tx.device.delete({
        where: { id },
      });

      await tx.syncEvent.create({
        data: {
          userId,
          eventType: 'DEVICE_REVOKED',
          payload: {
            revokedDeviceId: id,
            deviceName: device.deviceName,
          },
          processedAt: new Date(),
        },
      });
    });

    emitToUser(userId, 'device:revoked', { deviceId: id });
    sendSuccess(res, { revokedDeviceId: id });
  } catch (err) {
    next(err);
  }
}
