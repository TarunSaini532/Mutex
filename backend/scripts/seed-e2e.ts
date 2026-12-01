import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { actionService } from '../src/services/action.service';
import { redis } from '../src/redis';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { seedDefaultData } = require('../prisma/seed-helper');

if (process.env.NODE_ENV === 'production') {
  console.error('FATAL: Seeding dummy credentials is forbidden in production environment.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  await seedDefaultData(prisma, bcrypt, { wipeExisting: true });
  console.log('Created coordinator: coord@chitkara.edu.in / password123');
  console.log('Created SPC: spc@chitkara.edu.in / password123 assigned to Panel A');
  console.log('Created drives: Google Campus Drive (ended) + Microsoft Placement Drive (live) + Atlassian Campus Drive (setup).');
  await actionService.rebuildRedisState();
  console.log('Redis state rebuilt.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await redis.quit();
  });
