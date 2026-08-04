import request from 'supertest';
const app = 'http://localhost:3001';
import { prisma } from './src/prisma';
import { generateDriveSummaries } from './src/services/aiSummary.service';

async function main() {
  console.log('--- STARTING AI SUMMARY CHECK ---');

  const drive = await prisma.drive.findFirst();
  if (!drive) {
    console.error('No drive found');
    return;
  }
  
  console.log(`[Check 1] Updating Drive ${drive.id} status to 'ended'`);
  await prisma.drive.update({ where: { id: drive.id }, data: { driveStatus: 'ended' } });

  console.log(`- Running generateDriveSummaries...`);
  await generateDriveSummaries(drive.id);

  console.log('Waiting for AI summary job to run (5 seconds)...');
  await new Promise(r => setTimeout(r, 5000));

  const summaries = await prisma.driveSummary.findMany({ where: { driveId: drive.id } });
  console.log(`[Check 2] Generated Summaries Count: ${summaries.length}`);

  if (summaries.length > 0) {
    console.log(`[Check 2 Result] Summary for student ${summaries[0].studentId}:`);
    console.log(summaries[0].content);
  } else {
    console.log(`[Check 2 Result] No summaries found.`);
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
