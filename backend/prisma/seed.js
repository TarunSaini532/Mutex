const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

if (process.env.NODE_ENV === 'production') {
  console.error('FATAL: Seeding default staff credentials is forbidden when NODE_ENV=production.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function ensureStaffUser(email, role, passwordHash) {
  const existing = await prisma.staffUser.findUnique({ where: { email } });
  if (existing) {
    console.log(`Staff user already exists: ${email} (${existing.role})`);
    return;
  }

  await prisma.staffUser.create({
    data: { email, passwordHash, role },
  });
  console.log(`Created ${role}: ${email} / password123`);
}

async function main() {
  const passwordHash = await bcrypt.hash('password123', 10);
  await ensureStaffUser('coord@chitkara.edu.in', 'coordinator', passwordHash);
  await ensureStaffUser('spc@chitkara.edu.in', 'spc', passwordHash);
}

main()
  .catch((err) => {
    console.error('Failed to seed dev staff users:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
