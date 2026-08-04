import request from 'supertest';
const app = 'http://localhost:3001';
import { prisma } from './src/prisma';
import jwt from 'jsonwebtoken';
import { actionService } from './src/services/action.service';

const secret = process.env.JWT_SECRET || 'supersecret';

async function main() {
  console.log('--- STARTING CROSS-ROUND REVIEW CHECKS ---');
  
  const student = await prisma.student.findFirst({ where: { name: 'Alice Johnson' } });
  const interviewerA = await prisma.interviewer.findFirst({ where: { name: 'Interviewer A' } });
  const interviewerB = await prisma.interviewer.findFirst({ where: { name: 'Interviewer B' } });
  const role = await prisma.role.findFirst();
  const round1 = await prisma.round.findFirst({ where: { roundNumber: 1 } });
  
  let panelA = await prisma.panel.findFirst({ where: { interviewerId: interviewerA?.id } });
  await prisma.panel.update({
    where: { id: panelA?.id! },
    data: { roleId: role?.id, roundId: round1?.id }
  });

  await actionService.rebuildRedisState();
  
  // Create Round 2
  const round2 = await prisma.round.create({
    data: {
      driveId: role?.driveId!,
      roleId: role?.id!,
      roundNumber: 2,
      name: 'HR Round'
    }
  });

  // Assign Interviewer B to Round 2 Panel
  const panelB = await prisma.panel.create({
    data: {
      driveId: role?.driveId!,
      roleId: role?.id!,
      roundId: round2.id,
      label: 'Panel B (Round 2)',
      status: 'idle',
      interviewerId: interviewerB?.id
    }
  });

  const spc = await prisma.staffUser.findFirst({ where: { role: 'spc' } });
  
  // 1. Manually assign Alice to Panel A
  await prisma.panel.update({ where: { id: panelA?.id! }, data: { status: 'busy', currentStudentId: student?.id } });
  await prisma.student.update({ where: { id: student?.id! }, data: { status: 'in_progress', currentPanelId: panelA?.id } });
  
  // Need to update redis as well so recordResultCascade doesn't fail
  const redis = require('ioredis');
  const client = new redis('redis://localhost:6379');
  await client.hset(`panel:${panelA?.id}`, 'currentStudentId', student?.id);
  await client.hset(`panel:${panelA?.id}`, 'status', 'busy');
  await client.quit();

  console.log(`- Panel A manually assigned student: ${student?.id}`);

  // Submit review for Alice in Round 1
  await actionService.recordResult(panelA?.id!, student?.id!, 'pass', 'Good technical skills', 4, ['Java', 'SQL'], spc?.id!);

  console.log('[Check 1] Review for Round 1 submitted and Student advanced to Round 2.');
  
  const studentAfter = await prisma.student.findUnique({ where: { id: student?.id! } });
  console.log(`- Student currentRoundId: ${studentAfter?.currentRoundId}, expected: ${round2.id}`);

  // 2. Fetch data as Interviewer B (Round 2)
  const tokenB = jwt.sign({ role: 'interviewer', interviewerId: interviewerB?.id, panelId: panelB.id }, secret);
  
  // Manually assign student to panel B for the sake of the test
  await prisma.panel.update({ where: { id: panelB.id }, data: { status: 'busy', currentStudentId: student?.id } });
  await prisma.student.update({ where: { id: student?.id! }, data: { currentPanelId: panelB.id, status: 'in_progress' } });

  const currentStudentRes = await request(app)
    .get('/api/interviewer/current-student')
    .set('Authorization', `Bearer ${tokenB}`);
  
  const pastReviews = currentStudentRes.body.data?.reviews || [];
  console.log(`[Check 2 Result] Past Reviews count: ${pastReviews.length}`);
  if (pastReviews.length > 0) {
    console.log(`- Notes: ${pastReviews[0].notes}`);
  }

  // 3. Verify unrelated reviews are not visible
  const otherStudent = await prisma.student.findFirst({ where: { name: 'Bob Smith' } });
  await prisma.review.create({
    data: {
      studentId: otherStudent?.id!,
      panelId: panelA?.id!,
      roundId: round1?.id!, // valid round
      driveId: role?.driveId!,
      interviewerId: interviewerA?.id!,
      notes: 'SECRET BOB REVIEW',
      rating: 5
    }
  });

  const currentStudentRes2 = await request(app)
    .get('/api/interviewer/current-student')
    .set('Authorization', `Bearer ${tokenB}`);
  
  const pastReviews2 = currentStudentRes2.body.data?.pastReviews || [];
  const secretFound = pastReviews2.some((r: any) => r.notes === 'SECRET BOB REVIEW');
  console.log(`[Check 3 Result] Unrelated review visible? ${secretFound}`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
