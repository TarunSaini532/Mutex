const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function main() {
  const result = await prisma.$queryRawUnsafe(`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE tablename = 'Drive' AND indexdef LIKE '%driveStatus%';
  `);
  
  console.log("Indexes found:");
  console.log(result);
}
main();
