import http from 'http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './prisma/client.js';
import { initSocketServer } from './sockets/index.js';

async function main() {
  await prisma.$connect();
  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  httpServer.listen(env.port, () => {
    console.log(`StateSync API & Socket.IO server listening on http://localhost:${env.port}`);
  });

  const shutdown = async () => {
    console.log('Shutting down StateSync server...');
    httpServer.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
