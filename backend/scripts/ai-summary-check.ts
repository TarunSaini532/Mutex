import dotenv from 'dotenv';
dotenv.config();

import { prisma } from '../src/prisma';
import { generateDriveSummaries } from '../src/services/aiSummary.service';

async function main() {
  console.log('--- STARTING AI SUMMARY CHECK ---');

  const drive = await prisma.drive.findFirst({ orderBy: { date: 'desc' } });
  if (!drive) {
    console.error('No drive found');
    process.exitCode = 1;
    return;
  }

  console.log(`[Check 1] Updating Drive ${drive.id} status to 'ended'`);
  await prisma.drive.update({ where: { id: drive.id }, data: { driveStatus: 'ended' } });

  console.log('- Running generateDriveSummaries...');
  await generateDriveSummaries(drive.id);

  const summaries = await prisma.driveSummary.findMany({ where: { driveId: drive.id } });
  console.log(`[Check 2] Generated Summaries Count: ${summaries.length}`);

  if (summaries.length > 0 && summaries[0].content.trim().length > 0) {
    console.log(`[Check 2 Result] Summary for student ${summaries[0].studentId}:`);
    console.log(summaries[0].content);
  } else {
    console.error('[Check 2 Result] FAIL: No summaries found.');
    process.exitCode = 1;
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
