const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { seedDefaultData } = require('./seed-helper');

if (process.env.NODE_ENV === 'production') {
  console.error('FATAL: Seeding default staff credentials is forbidden when NODE_ENV=production.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function rebuildRedisIfAvailable() {
  const distActionPath = path.join(__dirname, '..', 'dist', 'services', 'action.service.js');
  if (!fs.existsSync(distActionPath)) {
    console.warn('Skipping Redis rebuild: compiled dist/services/action.service.js not found.');
    return;
  }
  const { actionService } = require(distActionPath);
  const { redis } = require(path.join(__dirname, '..', 'dist', 'redis'));
  await actionService.rebuildRedisState();
  await redis.quit();
  console.log('Redis state rebuilt for live drive.');
}

async function main() {
  const result = await seedDefaultData(prisma, bcrypt, { wipeExisting: false });
  if (result.seededDrives) {
    console.log('Seeded default drives: Google Campus Drive (ended), Microsoft Placement Drive (live), and Atlassian Campus Drive (setup).');
    await rebuildRedisIfAvailable();
  } else {
    console.log('Existing drives preserved; ensured coordinator and SPC staff accounts exist.');
  }
}

main()
  .catch((err) => {
    console.error('Failed to seed dev environment:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
