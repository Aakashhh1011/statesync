
import http from 'http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './prisma/client.js';
import { initSocketServer } from './sockets/index.js';

async function main() {
  try {
    // Connect to database
    await prisma.$connect();

    console.log('Database connected successfully');

    // Initialize Express application
    const app = createApp();

    // Create HTTP server
    const httpServer = http.createServer(app);

    // Initialize Socket.IO
    initSocketServer(httpServer);

    // Start server
    httpServer.listen(env.port, '0.0.0.0', () => {
      console.log(
        `StateSync API & Socket.IO server listening on port ${env.port}`
      );

      console.log('Available endpoints:');
      console.log('/');
      console.log('/health');
      console.log('/health/db');
      console.log('/api/health');
    });

    // Graceful shutdown
    const shutdown = async () => {
      console.log('Shutting down StateSync server...');

      httpServer.close(async () => {
        await prisma.$disconnect();

        console.log('Database disconnected');

        process.exit(0);
      });
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

  } catch (err) {
    console.error('Failed to start StateSync server:', err);

    await prisma.$disconnect().catch(() => { });

    process.exit(1);
  }
}

main();
