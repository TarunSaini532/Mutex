import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function run() {
  const interviewers = await prisma.interviewer.findMany();
  console.log('Interviewers:', interviewers);
  const students = await prisma.student.findMany();
  console.log('Students:', students);
}
run();
