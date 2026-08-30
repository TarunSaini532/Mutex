const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function main() {
  const result = await prisma.$queryRaw\`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE tablename = 'Drive';
  \`;
  console.log(result);
}
main();
