import { prisma } from '../src/prisma';
import bcrypt from 'bcryptjs';

if (process.env.NODE_ENV === 'production') {
  console.error('FATAL: Seeding dummy credentials is forbidden in production environment.');
  process.exit(1);
}

async function seed() {
  const email = 'admin@chitkara.edu.in';
  const password = 'password123';
  
  // Check if exists
  const existing = await prisma.staffUser.findUnique({ where: { email } });
  if (existing) {
    console.log('Coordinator already exists:', email);
    return;
  }

  const hash = await bcrypt.hash(password, 10);
  await prisma.staffUser.create({
    data: {
      email,
      passwordHash: hash,
      role: 'coordinator'
    }
  });
  console.log(`Coordinator seeded successfully!
Email: ${email}
Password: ${password}`);
}

seed().catch(console.error).finally(() => process.exit(0));
