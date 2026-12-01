const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

if (process.env.NODE_ENV === 'production') {
  console.error('FATAL: Modifying credentials is forbidden in production environment.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  const liveDrive = await prisma.drive.findFirst({
    where: { driveStatus: 'live' },
    include: {
      interviewers: true
    }
  });

  if (!liveDrive) {
    console.log('No live drive found.');
    return;
  }
  
  if (liveDrive.interviewers.length > 0) {
    const password = 'password123';
    const hash = await bcrypt.hash(password, 10);
    
    console.log(`Found ${liveDrive.interviewers.length} interviewers. Updating passwords to ${password}...`);
    
    for (const interviewer of liveDrive.interviewers) {
      await prisma.interviewer.update({
        where: { id: interviewer.id },
        data: { credentialHash: hash }
      });
      console.log(`- Name: ${interviewer.name} | Company: ${interviewer.company}`);
    }
  } else {
    console.log('No interviewers found in live drive.');
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
