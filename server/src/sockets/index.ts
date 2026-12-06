import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { env } from '../config/env.js';
import { verifyToken } from '../middleware/auth.js';
import { prisma } from '../prisma/client.js';

let ioInstance: Server | null = null;

interface AuthenticatedSocket extends Socket {
  data: {
    userId: string;
    email: string;
    deviceId?: string;
  };
}

export function initSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.clientOrigin
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ??
        socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');

      if (!token) {
        next(new Error('Authentication token required'));
        return;
      }

      const user = verifyToken(token);
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: { id: true, email: true },
      });
      if (!dbUser) {
        next(new Error('User not found'));
        return;
      }

      const deviceId = socket.handshake.auth?.deviceId as string | undefined;
      socket.data.userId = dbUser.id;
      socket.data.email = dbUser.email;
      socket.data.deviceId = deviceId;
      next();
    } catch {
      next(new Error('Invalid authentication token'));
    }
  });

  io.on('connection', async (rawSocket) => {
    const socket = rawSocket as AuthenticatedSocket;
    const { userId, deviceId } = socket.data;

    await socket.join(`user:${userId}`);
    if (deviceId) {
      await socket.join(`device:${deviceId}`);
      try {
        const device = await prisma.device.findFirst({
          where: { id: deviceId, userId },
        });
        if (device && device.status !== 'REVOKED') {
          const updated = await prisma.device.update({
            where: { id: deviceId },
            data: { status: 'ONLINE', lastActiveAt: new Date() },
          });
          io.to(`user:${userId}`).emit('device:updated', updated);
        }
      } catch {
        // Ignore if device not yet registered
      }
    }

    socket.on('device:heartbeat', async () => {
      if (!deviceId) return;
      try {
        const device = await prisma.device.findFirst({
          where: { id: deviceId, userId },
        });
        if (device && device.status !== 'REVOKED') {
          const updated = await prisma.device.update({
            where: { id: deviceId },
            data: { status: 'ONLINE', lastActiveAt: new Date() },
          });
          io.to(`user:${userId}`).emit('device:updated', updated);
        }
      } catch {
        // Ignore heartbeat errors
      }
    });

    socket.on('device:join', async (newDeviceId: string) => {
      if (!newDeviceId || typeof newDeviceId !== 'string') return;
      socket.data.deviceId = newDeviceId;
      await socket.join(`device:${newDeviceId}`);
    });

    socket.on('disconnect', async () => {
      if (!deviceId) return;
      try {
        const room = io.sockets.adapter.rooms.get(`device:${deviceId}`);
        if (!room || room.size === 0) {
          const device = await prisma.device.findFirst({
            where: { id: deviceId, userId },
          });
          if (device && device.status !== 'REVOKED') {
            const updated = await prisma.device.update({
              where: { id: deviceId },
              data: { status: 'OFFLINE', lastActiveAt: new Date() },
            });
            io.to(`user:${userId}`).emit('device:updated', updated);
          }
        }
      } catch {
        // Ignore disconnect errors
      }
    });
  });

  ioInstance = io;
  return io;
}

export function getSocketServer(): Server | null {
  return ioInstance;
}

export function emitToUser(userId: string, event: string, data: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, data);
}
