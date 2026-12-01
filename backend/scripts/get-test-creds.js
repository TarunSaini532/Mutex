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
      interviewers: true,
      roles: {
        include: { students: true }
      }
    }
  });

  if (!liveDrive) {
    console.log('No live drive found.');
    return;
  }

  console.log('Live Drive ID:', liveDrive.id);
  
  if (liveDrive.interviewers.length > 0) {
    const interviewer = liveDrive.interviewers[0];
    const password = 'password123';
    const hash = await bcrypt.hash(password, 10);
    await prisma.interviewer.update({
      where: { id: interviewer.id },
      data: { credentialHash: hash }
    });
    console.log('\n--- INTERVIEWER CREDENTIALS ---');
    console.log(`Name: ${interviewer.name}`);
    console.log(`Company: ${interviewer.company}`);
    console.log(`Password: ${password}`);
  } else {
    console.log('No interviewers found in live drive.');
  }

  const allStudents = liveDrive.roles.flatMap(r => r.students);
  if (allStudents.length > 0) {
    const student = allStudents[0];
    const pin = '123456';
    const hash = await bcrypt.hash(pin, 10);
    
    // Check if credential exists
    const existingCred = await prisma.studentCredential.findUnique({ where: { studentId: student.id } });
    if (existingCred) {
      await prisma.studentCredential.update({
        where: { studentId: student.id },
        data: { passwordHash: hash }
      });
    } else {
      await prisma.studentCredential.create({
        data: { studentId: student.id, passwordHash: hash }
      });
    }

    console.log('\n--- STUDENT CREDENTIALS ---');
    console.log(`Name: ${student.name}`);
    console.log(`Roll No: ${student.rollNo}`);
    console.log(`PIN: ${pin}`);
  } else {
    console.log('No students found in live drive.');
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
