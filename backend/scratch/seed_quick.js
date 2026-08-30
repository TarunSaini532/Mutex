const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const drive = await prisma.drive.create({
    data: {
      date: new Date(),
      driveStatus: 'ended',
      roles: {
        create: {
          name: 'SDE',
          students: {
            create: [
              { name: 'Alice', rollNo: '1', status: 'shortlisted', currentRoundId: 'temp1' },
              { name: 'Bob', rollNo: '2', status: 'rejected', currentRoundId: 'temp1' }
            ]
          }
        }
      }
    },
    include: { roles: { include: { students: true } } }
  });
  console.log('Seeded Drive:', drive.id);
}
main().catch(e => console.error(e)).finally(() => prisma.$disconnect());
