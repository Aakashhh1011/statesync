import { createDefaultWorkspacePayload } from '@statesync/shared';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import '../config/env.js';
import { prisma } from './client.js';

async function seed() {
  const email = 'demo@statesync.dev';
  const password = 'DemoPassword123!';
  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.user.upsert({
    where: { email },
    update: { name: 'Alex Rivera (Demo)', passwordHash },
    create: {
      name: 'Alex Rivera (Demo)',
      email,
      passwordHash,
    },
  });

  const existingWorkspace = await prisma.workspace.findFirst({
    where: { userId: user.id, name: 'Product Growth Ops' },
  });

  if (!existingWorkspace) {
    const workspace = await prisma.workspace.create({
      data: {
        userId: user.id,
        name: 'Product Growth Ops',
        description: 'Seeded cross-device workspace for judge evaluation',
      },
    });

    const payload = createDefaultWorkspacePayload(workspace.id, workspace.name);
    payload.activeProject = 'Q4 Revenue Rollout';
    payload.workflowStage = 'analysis';
    payload.unsavedNotes = 'Seeded note: Ready to test offline persistence and cross-device sync.';

    await prisma.stateSnapshot.create({
      data: {
        userId: user.id,
        workspaceId: workspace.id,
        version: 1,
        statePayload: payload as unknown as Prisma.InputJsonValue,
        syncStatus: 'SYNCED',
      },
    });
  }

  console.log(`Seeded StateSync demo account: ${email} / ${password}`);
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
