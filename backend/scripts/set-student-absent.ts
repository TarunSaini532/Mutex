import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  await prisma.student.update({
    where: { id: '21BCS101' },
    data: { status: 'absent' }
  });
  console.log('Student marked absent.');
  
  // Rebuild Redis
  const { actionService } = require('../src/services/action.service');
  await actionService.rebuildRedisState();
}

main().catch(console.error).finally(() => prisma.$disconnect());
