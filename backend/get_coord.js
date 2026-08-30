const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();
async function main() {
  const hash = await bcrypt.hash('password', 10);
  try {
    const newCoord = await prisma.staffUser.create({
      data: {
        email: 'test@chitkara.edu.in',
        passwordHash: hash,
        role: 'coordinator'
      }
    });
    console.log("Created test user:", newCoord);
  } catch (e) {
    console.log("User may already exist or error:", e.message);
  }
}
main().catch(console.error).finally(() => prisma.$disconnect());
