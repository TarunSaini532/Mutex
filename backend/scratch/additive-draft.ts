import { redis } from '../src/redis';
import { prisma } from '../src/prisma';

export async function applyAdditiveStateDiff(driveId: string): Promise<void> {
  // 1. Diff Panels
  const panels = await prisma.panel.findMany({ 
    where: { driveId, active: true, roleId: { not: null }, roundId: { not: null } } 
  });
  
  const pipeline = redis.pipeline();
  
  for (const panel of panels) {
    const pKey = `panel:${panel.id}`;
    // We only want to initialize panels that do NOT exist in Redis yet
    // An existing panel will have keys, so EXISTS > 0
    const exists = await redis.exists(pKey);
    if (!exists) {
      pipeline.hmset(pKey, {
        role: panel.roleId!,
        round: panel.roundId!,
        status: panel.status
      });
    }
  }

  // 2. Diff Waiting Students
  const waitingStudents = await prisma.student.findMany({
    where: { status: 'waiting', role: { driveId } },
    orderBy: { updatedAt: 'asc' }
  });
  
  // We need to know current queue sizes/scores to append correctly, or just use timestamp
  // Using timestamp as score ensures new additions go to the back of their respective time buckets
  for (const st of waitingStudents) {
    const qKey = `waiting:${st.roleId}:${st.currentRoundId}`;
    // NX flag ensures we only add if it doesn't already exist in the sorted set
    const score = new Date(st.updatedAt).getTime();
    pipeline.zadd(qKey, 'NX', score, st.id);
  }

  // 3. Diff Parked Students
  const parkedStudents = await prisma.student.findMany({
    where: { status: 'on_hold', role: { driveId } }
  });
  
  for (const st of parkedStudents) {
    const sKey = `onhold:${st.roleId}:${st.currentRoundId}`;
    // SADD is idempotent and only adds if not exists
    pipeline.sadd(sKey, st.id);
  }

  await pipeline.exec();
}
