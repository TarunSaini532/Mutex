import { actionService } from '../src/services/action.service';
import { queueService, redis } from '../src/redis';
import { prisma } from '../src/prisma';

// Setup Mock for Prisma
jest.mock('../src/prisma', () => {
  return {
    prisma: {
      $transaction: jest.fn(),
      panel: {
        update: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn()
      },
      student: {
        update: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn()
      },
      auditLog: {
        create: jest.fn()
      }
    }
  };
});

describe('Action Service Integration (Layer 3) - Prisma', () => {
  beforeEach(async () => {
    await queueService.clearRedis();
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await redis.quit();
    const { io, server } = require('../src/server');
    io.close();
    server.close();
  });

  describe('callNext rollback logic', () => {
    it('rolls back Redis state if PostgreSQL write fails', async () => {
      // 1. Setup Redis State
      await queueService.initializePanel('panel123', 'role1', 'round1');
      await queueService.addStudentToBack('role1', 'round1', 'student123');

      // 2. Mock PostgreSQL failures and queries
      (prisma.student.findUnique as jest.Mock).mockResolvedValue({
        id: 'student123',
        roleId: 'role1',
        currentRoundId: 'round1'
      });

      (prisma.panel.findUnique as jest.Mock).mockResolvedValue({
        id: 'panel123',
        interviewerId: 'int1'
      });

      // Simulate a Postgres transaction failure
      (prisma.$transaction as jest.Mock).mockRejectedValue(new Error('Postgres connection down'));

      // 3. Execute
      await expect(actionService.callNext('panel123', 'int1', 'interviewer')).rejects.toThrow('Database write failed during callNext');

      // 4. Verify Redis Rollback
      const status = await queueService.getPanelStatus('panel123');
      expect(status.status).toBe('idle'); // Rolled back from busy
      expect(status.currentStudentId).toBeUndefined();

      // Student should be back in the queue (unparkToFront)
      const queued = await redis.zrange('waiting:role1:round1', 0, -1);
      expect(queued[0]).toBe('student123'); // Still at the front of the queue
    });
  });
});
