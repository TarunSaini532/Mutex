import dotenv from 'dotenv';
dotenv.config();

import { prisma } from '../src/prisma';
import { queueService } from '../src/redis';

async function testCallNext() {
  const panels = await prisma.panel.findMany();
  const panel = panels[0];
  if (!panel) return console.log('No panels found');

  console.log(`Calling next for panel: ${panel.id} (${panel.label})`);
  try {
    const studentId = await queueService.callNext(panel.id, panel.interviewerId || 'manual-test');
    console.log('Result:', studentId);
  } catch (err) {
    console.error('Error:', err);
  }
}

testCallNext()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
