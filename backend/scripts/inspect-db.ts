import { prisma } from '../src/prisma';

async function inspect() {
  const activeDrive = await prisma.drive.findFirst({
    where: { driveStatus: { in: ['setup', 'live'] } },
    orderBy: { date: 'desc' },
    include: {
      roles: true,
      rounds: true,
      panels: true
    }
  });

  console.log(JSON.stringify(activeDrive, null, 2));
}

inspect().catch(console.error).finally(() => process.exit(0));
