import { prisma } from '../src/prisma';
import { redis } from '../src/redis';

async function check() {
  const panels = await prisma.panel.findMany();
  console.log('Panels:', panels.map(p => ({ id: p.id, label: p.label, roleId: p.roleId, roundId: p.roundId })));
  
  const waitingStudents = await prisma.student.findMany({ where: { status: 'waiting' } });
  console.log('Waiting Students:', waitingStudents.map(s => ({ id: s.id, rollNo: s.rollNo, roleId: s.roleId, currentRoundId: s.currentRoundId })));
  
  for (const panel of panels) {
    const pKey = `panel:${panel.id}`;
    const pData = await redis.hgetall(pKey);
    console.log(`Panel ${panel.label} Redis:`, pData);
    
    if (pData.role && pData.round) {
      const qKey = `waiting:${pData.role}:${pData.round}`;
      const qData = await redis.zrange(qKey, 0, -1);
      console.log(`Queue ${qKey} Redis:`, qData);
    }
  }
}

check().catch(console.error).finally(() => process.exit(0));
