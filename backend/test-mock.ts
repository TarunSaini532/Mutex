import { queueService } from './src/redis';
import { prisma } from './src/prisma';
import { actionService } from './src/services/action.service';

async function test() {
  await actionService.rebuildRedisState();
  const panel = await prisma.panel.findFirst({ where: { status: 'idle' } });
  if (!panel) return console.log('no idle panel');
  
  console.log('calling next for panel', panel.id);
  const keys = await require('./src/redis').redis.keys('*');
  console.log('Redis keys:', keys);
  const studentId = await queueService.callNext(panel.id);
  console.log('Result:', studentId);
}
test().catch(console.error);
