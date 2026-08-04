import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const staff = await prisma.staffUser.findUnique({ where: { email: 'coord@test.com' } });
  if (!staff) {
    console.log('No staff found');
    return;
  }
  console.log('Staff hash:', staff.passwordHash);
  const match = await bcrypt.compare('password123', staff.passwordHash);
  console.log('Match?', match);
}

main().catch(console.error).finally(() => prisma.$disconnect());
