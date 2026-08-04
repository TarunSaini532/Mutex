import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const name = 'UI Interviewer A';
  const password = 'password123';
  
  const interviewer = await prisma.interviewer.findFirst({ where: { name } });
  if (!interviewer) {
    console.log('Interviewer not found!');
    return;
  }
  console.log('Found interviewer:', interviewer);

  const valid = await bcrypt.compare(password, interviewer.credentialHash);
  if (!valid) {
    console.log('Password does not match!');
    return;
  }
  console.log('Password matches!');

  const panel = await prisma.panel.findFirst({
    where: { interviewerId: interviewer.id, active: true }
  });

  if (!panel) {
    console.log('No active panel assigned to this interviewer!');
    
    const allPanels = await prisma.panel.findMany({ where: { interviewerId: interviewer.id } });
    console.log('All panels for this interviewer:', allPanels);
    return;
  }
  console.log('Panel found:', panel);
  console.log('SUCCESS');
}

main().catch(console.error).finally(() => prisma.$disconnect());
