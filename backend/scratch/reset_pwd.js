const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const prisma = new PrismaClient();
async function main() {
  const coordHash = await bcrypt.hash('password123', 10);
  await prisma.staffUser.upsert({
    where: { email: 'coord@chitkara.edu.in' },
    update: { passwordHash: coordHash },
    create: { email: 'coord@chitkara.edu.in', passwordHash: coordHash, role: 'coordinator' }
  });
  console.log('Password reset to password123');
}
main();
