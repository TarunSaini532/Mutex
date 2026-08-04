import { PrismaClient } from '@prisma/client';
import { generateDriveSummaries } from '../src/services/aiSummary.service';

const prisma = new PrismaClient();

async function main() {
  const drive = await prisma.drive.findFirst();
  const student = await prisma.student.findFirst();
  const panel = await prisma.panel.findFirst();
  const round = await prisma.round.findFirst();
  const interviewer = await prisma.interviewer.findFirst();

  if (!drive || !student || !panel || !round || !interviewer) return;

  // Add 1 review
  await prisma.review.create({
    data: {
      driveId: drive.id,
      studentId: student.id,
      panelId: panel.id,
      roundId: round.id,
      interviewerId: interviewer.id,
      rating: 4,
      notes: 'Strong candidate.'
    }
  });

  console.log(`Added 1 review for student ${student.id} in drive ${drive.id}.`);
  console.log(`Now triggering generateDriveSummaries...`);

  await generateDriveSummaries(drive.id);

  const summaries = await prisma.driveSummary.findMany({
    select: { studentId: true, driveId: true, content: true }
  });
  console.log('--- DriveSummary Table Output ---');
  console.log(JSON.stringify(summaries, null, 2));

  const reviews = await prisma.review.findMany({
    select: { studentId: true, roundId: true, rating: true, notes: true }
  });
  console.log('--- Review Table Output ---');
  console.log(JSON.stringify(reviews, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
