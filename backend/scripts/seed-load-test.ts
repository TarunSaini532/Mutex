/**
 * seed-load-test.ts
 * Creates 120 students for the load test, reusing the existing drive/role/round from seed-e2e.
 * Students are created with rollNo STUDENT_001 ... STUDENT_120 and password 'loadtest123'.
 * Safe to re-run — deletes load test students first.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

if (process.env.NODE_ENV === 'production') {
  console.error('FATAL: Seeding dummy credentials is forbidden in production environment.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  const drive = await prisma.drive.findFirst({ include: { roles: { include: { rounds: true } }, panels: true } });
  if (!drive) throw new Error('No drive found — run seed-e2e.ts first');

  const role = drive.roles[0];
  if (!role) throw new Error('No role found on drive');
  const round = role.rounds[0];
  if (!round) throw new Error('No round found on role');

  // Clean up any previous load-test students
  await prisma.student.deleteMany({ where: { rollNo: { startsWith: 'STUDENT_' } } });
  console.log('Cleared previous load-test students.');

  const hash = await bcrypt.hash('loadtest123', 10);
  const TOTAL = 120;

  for (let i = 1; i <= TOTAL; i++) {
    const rollNo = `STUDENT_${String(i).padStart(3, '0')}`;
    await prisma.student.create({
      data: {
        rollNo,
        name: `Load Test Student ${i}`,
        roleId: role.id,
        currentRoundId: round.id,
        status: 'waiting',
        oaStatus: 'passed',
        credential: { create: { passwordHash: hash } },
      },
    });
  }

  console.log(`Created ${TOTAL} load-test students (STUDENT_001 ... STUDENT_${TOTAL}, password: loadtest123).`);
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
