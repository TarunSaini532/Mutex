const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function main() {
  await prisma.drive.updateMany({ data: { driveStatus: 'ended' } });
  console.log("Drives marked as ended.");
}
main();
