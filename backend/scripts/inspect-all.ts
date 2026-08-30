import { prisma } from '../src/prisma';

async function inspectAll() {
  const drives = await prisma.drive.findMany({
    orderBy: { date: 'desc' },
    include: {
      roles: true,
      rounds: true,
      panels: true
    }
  });

  console.log(JSON.stringify(drives, null, 2));
}

inspectAll().catch(console.error).finally(() => process.exit(0));
