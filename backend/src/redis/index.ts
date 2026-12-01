import fs from 'fs';
import path from 'path';
import Redis from 'ioredis';

// Load ioredis-mock lazily only when USE_MOCK_REDIS=true so production builds (--omit=dev) stay lean
const isTest = process.env.USE_MOCK_REDIS === 'true';
const createRedisClient = (): Redis => {
  if (isTest) {
    const mod = require('ioredis-mock');
    const MockRedis = mod.default || mod;
    return new MockRedis();
  }
  return new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
};
export const redis: Redis = createRedisClient();

// Define scripts (check compiled dir first, fall back to src dir in dev/ts-node)
const loadScript = (filename: string) => {
  const primaryPath = path.join(__dirname, 'scripts', filename);
  if (fs.existsSync(primaryPath)) {
    return fs.readFileSync(primaryPath, 'utf8');
  }
  const fallbackPath = path.join(__dirname, '..', '..', 'src', 'redis', 'scripts', filename);
  if (fs.existsSync(fallbackPath)) {
    return fs.readFileSync(fallbackPath, 'utf8');
  }
  return fs.readFileSync(primaryPath, 'utf8');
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

redis.defineCommand('togglePause', {
  numberOfKeys: 1,
  lua: loadScript('togglePause.lua'),
});

redis.defineCommand('recordResultCascade', {
  numberOfKeys: 2,
  lua: loadScript('recordResultCascade.lua'),
});

redis.defineCommand('manualOverride', {
  numberOfKeys: 2,
  lua: loadScript('manualOverride.lua'),
});

// Add TypeScript definitions for custom commands
declare module 'ioredis' {
  interface RedisCmds {
    callNext(panelKey: string, interviewerId: string): Promise<string | null>;
    unparkToFront(queueKey: string, studentId: string): Promise<number>;
    reassignPanelRole(panelKey: string, newRole: string, newRound: string): Promise<number | null>; // returns 1 or null/false? Actually Lua returns true (1) or false (nil)
    togglePause(panelKey: string): Promise<string>;
    recordResultCascade(panelKey: string, nextRoundQueueKey: string, expectedStudentId: string, result: string, interviewerId: string): Promise<number | null>;
    manualOverride(panelKey: string, queueKey: string, studentId: string, queueType: string): Promise<string>;
  }
}

export const queueService = {
  async callNext(panelId: string, interviewerId: string): Promise<string | null> {
    const result = await (redis as any).callNext(`panel:${panelId}`, interviewerId);
    return typeof result === 'string' ? result : null;
  },

  async manualOverride(panelId: string, queueKey: string, studentId: string, queueType: 'waiting' | 'onhold'): Promise<string> {
    const result = await (redis as any).manualOverride(`panel:${panelId}`, queueKey, studentId, queueType);
    return result;
  },

  async togglePause(panelId: string): Promise<string> {
    const result = await (redis as any).togglePause(`panel:${panelId}`);
    return result;
  },

  async unparkToFront(role: string, round: string, studentId: string): Promise<void> {
    await (redis as any).unparkToFront(`waiting:${role}:${round}`, studentId);
  },

  async reassignPanelRole(panelId: string, newRole: string, newRound: string): Promise<boolean> {
    const result = await (redis as any).reassignPanelRole(`panel:${panelId}`, newRole, newRound);
    return !!result;
  },

  async recordResultCascade(panelId: string, expectedStudentId: string, result: 'pass' | 'reject', nextRoundQueueKey: string | null, interviewerId: string): Promise<boolean> {
    const res = await (redis as any).recordResultCascade(
      `panel:${panelId}`,
      nextRoundQueueKey || '',
      expectedStudentId,
      result,
      interviewerId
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
    if (process.env.NODE_ENV !== 'test') {
      throw new Error('Refusing clearRedis(): NODE_ENV must be "test"');
    }
    await redis.flushdb();
  },

  async getPanelStatus(panelId: string): Promise<any> {
    return redis.hgetall(`panel:${panelId}`);
  }
};
