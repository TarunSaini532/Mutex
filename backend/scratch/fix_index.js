const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function main() {
  // Find the index name
  const result = await prisma.$queryRawUnsafe(`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE tablename = 'Drive' AND indexdef LIKE '%driveStatus%';
  `);
  
  console.log("Indexes found:");
  console.log(result);

  for (const row of result) {
    if (row.indexdef.includes('UNIQUE') && (row.indexdef.includes('setup') || row.indexdef.includes('live'))) {
      console.log('Dropping index:', row.indexname);
      await prisma.$executeRawUnsafe(`DROP INDEX IF EXISTS "${row.indexname}";`);
    }
  }

  console.log('Creating new partial unique index for live drives only...');
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX "Drive_driveStatus_live_idx" ON "Drive"("driveStatus") WHERE "driveStatus" = 'live';
  `);
  console.log('Done!');
}
main();
