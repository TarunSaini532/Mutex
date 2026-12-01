import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

if (process.env.NODE_ENV === 'production') {
  console.error('FATAL: Wiping database is forbidden in production environment.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  console.log('--- Wiping Database (Zero Seed) ---');
  
  // 1. Delete deeply nested child tables
  await prisma.driveSummary.deleteMany({});
  await prisma.review.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.studentCredential.deleteMany({});
  
  // 2. Delete Student
  await prisma.student.deleteMany({});
  
  // 3. Delete StaffUser (references Panel)
  await prisma.staffUser.deleteMany({});
  
  // 4. Delete Panel
  await prisma.panel.deleteMany({});
  
  // 5. Delete Round, Interviewer, Role
  await prisma.round.deleteMany({});
  await prisma.interviewer.deleteMany({});
  await prisma.role.deleteMany({});
  
  // 6. Delete Drive
  await prisma.drive.deleteMany({});
  
  console.log('Database completely wiped.');
  
  // 7. Seed single Coordinator account
  const coordHash = await bcrypt.hash('password123', 10);
  await prisma.staffUser.create({
    data: {
      email: 'coord@chitkara.edu.in',
      passwordHash: coordHash,
      role: 'coordinator',
    }
  });
  
  console.log('Created coordinator: coord@chitkara.edu.in / password123');
  
  // 8. Seed single SPC account
  await prisma.staffUser.create({
    data: {
      email: 'spc@chitkara.edu.in',
      passwordHash: coordHash, // reuse same hash for simplicity
      role: 'spc',
    }
  });
  
  console.log('Created SPC: spc@chitkara.edu.in / password123');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
