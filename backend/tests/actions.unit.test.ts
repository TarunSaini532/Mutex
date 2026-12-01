import { queueService, redis } from '../src/redis';

describe('Redis Bounded Actions (Layer 1 Unit Tests)', () => {
  beforeEach(async () => {
    await queueService.clearRedis();
  });

  afterAll(async () => {
    await redis.quit();
  });

  describe('callNext', () => {
    it('pops the next student when panel is idle', async () => {
      await queueService.initializePanel('p1', 'FullStack', '1');
      await queueService.addStudentToBack('FullStack', '1', 's1');
      await queueService.addStudentToBack('FullStack', '1', 's2');

      const studentId = await queueService.callNext('p1', 'int1');
      expect(studentId).toBe('s1');

      const status = await queueService.getPanelStatus('p1');
      expect(status.status).toBe('busy');
      expect(status.currentStudentId).toBe('s1');
    });

    it('returns null if panel is not idle', async () => {
      await queueService.initializePanel('p1', 'FullStack', '1');
      await redis.hset('panel:p1', 'status', 'busy', 'currentStudentId', 's_other');
      await queueService.addStudentToBack('FullStack', '1', 's1');

      const studentId = await queueService.callNext('p1', 'int1');
      expect(studentId).toBeNull();
    });

    it('returns null if queue is empty', async () => {
      await queueService.initializePanel('p1', 'FullStack', '1');
      const studentId = await queueService.callNext('p1', 'int1');
      expect(studentId).toBeNull();
    });
  });

  describe('unparkToFront', () => {
    it('inserts student at the front of the queue', async () => {
      await queueService.addStudentToBack('FullStack', '1', 's1');
      await queueService.addStudentToBack('FullStack', '1', 's2');
      
      await queueService.unparkToFront('FullStack', '1', 's_parked');

      // The unparked student should be popped first
      await queueService.initializePanel('p1', 'FullStack', '1');
      const studentId = await queueService.callNext('p1', 'int1');
      expect(studentId).toBe('s_parked');
    });
  });

  describe('reassignPanelRole', () => {
    it('updates role and round if panel is idle', async () => {
      await queueService.initializePanel('p1', 'FullStack', '1');
      
      const success = await queueService.reassignPanelRole('p1', 'Salesforce', '2');
      expect(success).toBe(true);

      const status = await queueService.getPanelStatus('p1');
      expect(status.role).toBe('Salesforce');
      expect(status.round).toBe('2');
    });

    it('returns false if panel is busy', async () => {
      await queueService.initializePanel('p1', 'FullStack', '1');
      await redis.hset('panel:p1', 'status', 'busy', 'currentStudentId', 's1');
      
      const success = await queueService.reassignPanelRole('p1', 'Salesforce', '2');
      expect(success).toBe(false);
    });
  });

  describe('recordResultCascade', () => {
    it('cascades to next round on pass', async () => {
      await queueService.initializePanel('p1', 'FullStack', '1');
      await redis.hset('panel:p1', 'status', 'busy', 'currentStudentId', 's1');
      
      const success = await queueService.recordResultCascade('p1', 's1', 'pass', 'waiting:FullStack:2', 'int1');
      expect(success).toBe(true);

      const status = await queueService.getPanelStatus('p1');
      expect(status.status).toBe('idle');
      expect(status.currentStudentId).toBeUndefined();

      // Check if student is in round 2
      const queued = await redis.zrange('waiting:FullStack:2', 0, -1);
      expect(queued).toContain('s1');
    });

    it('fails if expected student does not match', async () => {
      await queueService.initializePanel('p1', 'FullStack', '1');
      await redis.hset('panel:p1', 'status', 'busy', 'currentStudentId', 's1');
      
      const success = await queueService.recordResultCascade('p1', 'wrong_student', 'pass', 'waiting:FullStack:2', 'int1');
      expect(success).toBe(false);
    });

    it('does not cascade on reject', async () => {
      await queueService.initializePanel('p1', 'FullStack', '1');
      await redis.hset('panel:p1', 'status', 'busy', 'currentStudentId', 's1');
      
      const success = await queueService.recordResultCascade('p1', 's1', 'reject', 'waiting:FullStack:2', 'int1');
      expect(success).toBe(true);

      const queued = await redis.zrange('waiting:FullStack:2', 0, -1);
      expect(queued).not.toContain('s1');
    });

    it('does not cascade if no next round provided', async () => {
      await queueService.initializePanel('p1', 'FullStack', '1');
      await redis.hset('panel:p1', 'status', 'busy', 'currentStudentId', 's1');
      
      const success = await queueService.recordResultCascade('p1', 's1', 'pass', null, 'int1');
      expect(success).toBe(true);
    });
  });
});
