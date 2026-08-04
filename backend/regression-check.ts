import { prisma } from './src/prisma';
import { actionService } from './src/services/action.service';
import { queueService } from './src/redis';
import { redis } from './src/redis';

async function main() {
  console.log('--- STARTING REGRESSION CHECKS ---');

  // Clear Redis state completely
  await redis.flushdb();
  console.log(`[Check 1] Redis state cleared.`);

  // Rebuild Redis state
  await actionService.rebuildRedisState();
  console.log(`[Check 1 Result] Redis state rebuilt successfully.`);

  const panel = await prisma.panel.findFirst({ where: { status: 'idle' } });
  if (!panel) {
    console.error('No idle panel found for testing.');
    return;
  }

  // Find a student in waiting status
  const student = await prisma.student.findFirst({ where: { status: 'waiting' } });
  if (!student) {
    console.error('No waiting student found.');
    return;
  }

  // Ensure queue has something by manually pushing just in case
  const qKey = `waiting:${panel.roleId}:${panel.roundId}`;
  await redis.zadd(qKey, Date.now(), student.id);

  console.log(`[Check 2] Concurrent callNext for Panel ${panel.id}`);
  const spc = await prisma.staffUser.findFirst({ where: { role: 'spc' } });

  // Simulate 3 concurrent callNext
  const promises = [
    actionService.callNext(panel.id, spc?.id!),
    actionService.callNext(panel.id, spc?.id!),
    actionService.callNext(panel.id, spc?.id!)
  ];

  const results = await Promise.allSettled(promises);
  
  let successCount = 0;
  let failCount = 0;
  let errorCount = 0;

  for (let i = 0; i < results.length; i++) {
    const res = results[i];
    if (res.status === 'fulfilled') {
      if (res.value) {
        successCount++;
        console.log(`- Request ${i+1}: Success, returned student ${res.value}`);
      } else {
        failCount++;
        console.log(`- Request ${i+1}: Failed (returned null/empty)`);
      }
    } else {
      errorCount++;
      console.log(`- Request ${i+1}: Error, ${res.reason.message}`);
    }
  }

  console.log(`[Check 2 Result] Successful callNext: ${successCount}, Failed/Empty: ${failCount}, Errors: ${errorCount}`);
  if (successCount === 1 && (failCount + errorCount) === 2) {
    console.log('--- REGRESSION CHECK PASSED: Concurrency handled correctly ---');
  } else {
    console.log('--- REGRESSION CHECK FAILED: Concurrency violation ---');
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
