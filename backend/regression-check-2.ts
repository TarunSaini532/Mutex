import { prisma } from './src/prisma';
import { actionService } from './src/services/action.service';
import { redis } from './src/redis';

async function main() {
  console.log('--- STARTING REGRESSION CHECK 2 ---');

  await redis.flushdb();
  await actionService.rebuildRedisState();

  const drive = await prisma.drive.findFirst();
  const role = await prisma.role.findFirst();
  const round = await prisma.round.findFirst();
  
  if (!drive || !role || !round) {
    console.error('Missing setup data'); return;
  }

  // Ensure two active panels exist in the same role and round
  const panelC = await prisma.panel.create({
    data: { driveId: drive.id, roleId: role.id, roundId: round.id, label: 'Panel C', status: 'idle' }
  });
  const panelD = await prisma.panel.create({
    data: { driveId: drive.id, roleId: role.id, roundId: round.id, label: 'Panel D', status: 'idle' }
  });
  await actionService.rebuildRedisState();

  // Pick two waiting students and push them to this round's queue
  const students = await prisma.student.findMany({ where: { currentRoundId: round.id }, take: 2 });
  for (const stu of students) {
    await prisma.student.update({ where: { id: stu.id }, data: { status: 'waiting' } });
    await redis.zadd(`waiting:${role.id}:${round.id}`, Date.now(), stu.id);
  }

  console.log(`[Check] Shared Queue: waiting:${role.id}:${round.id} length: ${await redis.zcard(`waiting:${role.id}:${round.id}`)}`);

  console.log(`[Action] Firing concurrent callNext on Panel C and Panel D...`);

  const spc = await prisma.staffUser.findFirst({ where: { role: 'spc' } });
  
  const promises = [
    actionService.callNext(panelC.id, spc?.id!, 'spc'),
    actionService.callNext(panelD.id, spc?.id!, 'spc')
  ];

  const results = await Promise.allSettled(promises);
  
  const studentResults: string[] = [];

  for (let i = 0; i < results.length; i++) {
    const res = results[i];
    if (res.status === 'fulfilled' && res.value) {
      console.log(`- Request ${i+1}: Success, returned student ${res.value}`);
      studentResults.push(res.value);
    } else {
      console.log(`- Request ${i+1}: Failed or returned null`);
    }
  }

  const uniqueStudents = new Set(studentResults);
  if (studentResults.length === 2 && uniqueStudents.size === 2) {
    console.log(`[Result] PASS: Distinct students assigned. No duplication.`);
  } else {
    console.log(`[Result] FAIL: Same student distributed multiple times or missing assignments.`);
  }

  console.log('--- REGRESSION CHECK 2 COMPLETE ---');
}

main().catch(console.error).finally(() => prisma.$disconnect());
