import fs from 'fs';
import path from 'path';
import Redis from 'ioredis';
import RedisMock from 'ioredis-mock';

// Use mock in test environment or if USE_MOCK_REDIS is set
const isTest = process.env.NODE_ENV === 'test' || process.env.USE_MOCK_REDIS === 'true';
export const redis = isTest ? new (RedisMock as any)() : new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

// Define scripts
const loadScript = (filename: string) => {
  return fs.readFileSync(path.join(__dirname, 'scripts', filename), 'utf8');
};

redis.defineCommand('callNext', {
  numberOfKeys: 1,
  lua: loadScript('callNext.lua'),
});

redis.defineCommand('unparkToFront', {
  numberOfKeys: 1,
  lua: loadScript('unparkToFront.lua'),
});

redis.defineCommand('reassignPanelRole', {
  numberOfKeys: 1,
  lua: loadScript('reassignPanelRole.lua'),
});

redis.defineCommand('recordResultCascade', {
  numberOfKeys: 2,
  lua: loadScript('recordResultCascade.lua'),
});

// Add TypeScript definitions for custom commands
declare module 'ioredis' {
  interface RedisCmds {
    callNext(panelKey: string): Promise<string | null>;
    unparkToFront(queueKey: string, studentId: string): Promise<number>;
    reassignPanelRole(panelKey: string, newRole: string, newRound: string): Promise<number | null>; // returns 1 or null/false? Actually Lua returns true (1) or false (nil)
    recordResultCascade(panelKey: string, nextRoundQueueKey: string, expectedStudentId: string, result: string): Promise<number | null>;
  }
}

export const queueService = {
  async callNext(panelId: string): Promise<string | null> {
    if (isTest) {
      const pKey = `panel:${panelId}`;
      const status = await redis.hget(pKey, 'status');
      if (status !== 'idle') return null;
      const role = await redis.hget(pKey, 'role');
      const round = await redis.hget(pKey, 'round');
      if (!role || !round) return null;
      
      const qKey = `waiting:${role}:${round}`;
      // ZPOPMAX equivalent in ioredis-mock since zpopmax might not be supported:
      const members = await redis.zrevrange(qKey, 0, 0);
      if (members && members.length > 0) {
        const studentId = members[0];
        await redis.zrem(qKey, studentId);
        await redis.hset(pKey, 'status', 'busy');
        await redis.hset(pKey, 'currentStudentId', studentId);
        return studentId;
      }
      return null;
    }
    const result = await (redis as any).callNext(`panel:${panelId}`);
    return typeof result === 'string' ? result : null;
  },

  async unparkToFront(role: string, round: string, studentId: string): Promise<void> {
    await (redis as any).unparkToFront(`waiting:${role}:${round}`, studentId);
  },

  async reassignPanelRole(panelId: string, newRole: string, newRound: string): Promise<boolean> {
    const result = await (redis as any).reassignPanelRole(`panel:${panelId}`, newRole, newRound);
    return !!result;
  },

  async recordResultCascade(panelId: string, expectedStudentId: string, result: 'pass' | 'reject', nextRoundQueueKey: string | null): Promise<boolean> {
    if (isTest) {
      const pKey = `panel:${panelId}`;
      const currentStudentId = await redis.hget(pKey, 'currentStudentId');
      if (currentStudentId !== expectedStudentId) return false;
      
      await redis.hset(pKey, 'status', 'idle');
      await redis.hdel(pKey, 'currentStudentId');
      
      if (result === 'pass' && nextRoundQueueKey) {
        await redis.zadd(nextRoundQueueKey, Date.now(), expectedStudentId);
      }
      return true;
    }
    const res = await (redis as any).recordResultCascade(
      `panel:${panelId}`,
      nextRoundQueueKey || '',
      expectedStudentId,
      result
    );
    return !!res;
  },
  
  async addStudentToBack(role: string, round: string, studentId: string): Promise<void> {
    await redis.zadd(`waiting:${role}:${round}`, Date.now(), studentId);
  },
  
  async initializePanel(panelId: string, role: string, round: string): Promise<void> {
    await redis.hmset(`panel:${panelId}`, {
      role,
      round,
      status: 'idle'
    });
  },

  async clearRedis(): Promise<void> {
    await redis.flushdb();
  },
  
  async getPanelStatus(panelId: string): Promise<any> {
    return redis.hgetall(`panel:${panelId}`);
  }
};
