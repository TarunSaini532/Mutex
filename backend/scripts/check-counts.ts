import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const roles = await prisma.role.count();
  const rounds = await prisma.round.count();
  const panels = await prisma.panel.count();
  const students = await prisma.student.count();
  const interviewers = await prisma.interviewer.count();
  
  console.log(`[DB COUNTS] Roles: ${roles}, Rounds: ${rounds}, Panels: ${panels}, Students: ${students}, Interviewers: ${interviewers}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
