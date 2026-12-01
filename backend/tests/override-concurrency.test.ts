import { queueService, redis } from '../src/redis';

describe('Manual Override Concurrency', () => {
  beforeEach(async () => {
    await queueService.clearRedis();
  });

  afterAll(async () => {
    await redis.quit();
  });

  it('handles race between callNext and manualOverride on the same panel', async () => {
    // Setup 1 idle panel
    await queueService.initializePanel('p1', 'FullStack', '1');
    // Setup 2 students waiting
    await queueService.addStudentToBack('FullStack', '1', 's1');
    await queueService.addStudentToBack('FullStack', '1', 's2');

    // Fire callNext and manualOverride (for s2) simultaneously on the SAME panel
    const promises = [
      queueService.callNext('p1', 'int1'),
      queueService.manualOverride('p1', 'waiting:FullStack:1', 's2', 'waiting')
    ];
    
    const [callNextResult, overrideResult] = await Promise.all(promises);
    
    // Exactly one must succeed and exactly one must fail.
    // If callNext won, it pops s1, override sees busy and returns ERR_PANEL_BUSY
    // If override won, it pops s2, callNext sees busy and returns null

    const finalStatus = await queueService.getPanelStatus('p1');
    expect(finalStatus.status).toBe('busy');

    if (overrideResult === 'OK') {
      // Override ran first
      expect(callNextResult).toBeNull();
      expect(finalStatus.currentStudentId).toBe('s2');
      
      // s1 should still be in the queue
      const queue = await redis.zrange('waiting:FullStack:1', 0, -1);
      expect(queue).toEqual(['s1']);
    } else {
      // callNext ran first
      expect(callNextResult).toBe('s1');
      expect(overrideResult).toBe('ERR_PANEL_BUSY');
      expect(finalStatus.currentStudentId).toBe('s1');

      // s2 should still be in the queue
      const queue = await redis.zrange('waiting:FullStack:1', 0, -1);
      expect(queue).toEqual(['s2']);
    }
  });

  it('handles race between two manualOverrides for the same student on different panels', async () => {
    // Setup 2 idle panels
    await queueService.initializePanel('p1', 'FullStack', '1');
    await queueService.initializePanel('p2', 'FullStack', '1');
    // Setup 1 student waiting
    await queueService.addStudentToBack('FullStack', '1', 's1');

    // Fire manualOverride for the same student on different panels simultaneously
    const promises = [
      queueService.manualOverride('p1', 'waiting:FullStack:1', 's1', 'waiting'),
      queueService.manualOverride('p2', 'waiting:FullStack:1', 's1', 'waiting')
    ];

    const [override1, override2] = await Promise.all(promises);

    // One must succeed, one must fail with ERR_STUDENT_NOT_WAITING
    if (override1 === 'OK') {
      expect(override2).toBe('ERR_STUDENT_NOT_WAITING');
      const p1Status = await queueService.getPanelStatus('p1');
      const p2Status = await queueService.getPanelStatus('p2');
      expect(p1Status.status).toBe('busy');
      expect(p1Status.currentStudentId).toBe('s1');
      expect(p2Status.status).toBe('idle');
    } else {
      expect(override1).toBe('ERR_STUDENT_NOT_WAITING');
      expect(override2).toBe('OK');
      const p1Status = await queueService.getPanelStatus('p1');
      const p2Status = await queueService.getPanelStatus('p2');
      expect(p1Status.status).toBe('idle');
      expect(p2Status.status).toBe('busy');
      expect(p2Status.currentStudentId).toBe('s1');
    }

    // Queue should be empty
    const queueSize = await redis.zcard('waiting:FullStack:1');
    expect(queueSize).toBe(0);
  });

  it('handles race between callNext and manualOverride for the same student (Scenario B)', async () => {
    // Setup 2 idle panels
    await queueService.initializePanel('p1', 'FullStack', '1');
    await queueService.initializePanel('p2', 'FullStack', '1');
    
    // Setup 1 student waiting
    await queueService.addStudentToBack('FullStack', '1', 's1');

    // p1 fires callNext (which will try to pop s1)
    // p2 fires manualOverride for s1
    const promises = [
      queueService.callNext('p1', 'int1'),
      queueService.manualOverride('p2', 'waiting:FullStack:1', 's1', 'waiting')
    ];

    const [callNextResult, overrideResult] = await Promise.all(promises);

    // Exactly one must succeed. 
    // If callNext won, it pops s1, override sees s1 is not in queue (ERR_STUDENT_NOT_WAITING).
    // If override won, it pops s1, callNext sees queue is empty (null).
    if (callNextResult === 's1') {
      expect(overrideResult).toBe('ERR_STUDENT_NOT_WAITING');
      const p1Status = await queueService.getPanelStatus('p1');
      const p2Status = await queueService.getPanelStatus('p2');
      expect(p1Status.status).toBe('busy');
      expect(p1Status.currentStudentId).toBe('s1');
      expect(p2Status.status).toBe('idle');
    } else {
      expect(callNextResult).toBeNull();
      expect(overrideResult).toBe('OK');
      const p1Status = await queueService.getPanelStatus('p1');
      const p2Status = await queueService.getPanelStatus('p2');
      expect(p1Status.status).toBe('idle');
      expect(p2Status.status).toBe('busy');
      expect(p2Status.currentStudentId).toBe('s1');
    }
  });

  it('handles manualOverride assigning a student from the on_hold queue', async () => {
    await queueService.initializePanel('p1', 'FullStack', '1');
    
    // Park a student
    await redis.sadd('onhold:FullStack:1', 's_hold');

    const overrideResult = await queueService.manualOverride('p1', 'onhold:FullStack:1', 's_hold', 'onhold');
    expect(overrideResult).toBe('OK');

    const finalStatus = await queueService.getPanelStatus('p1');
    expect(finalStatus.status).toBe('busy');
    expect(finalStatus.currentStudentId).toBe('s_hold');

    // Confirm student is removed from the set
    const isMember = await redis.sismember('onhold:FullStack:1', 's_hold');
    expect(isMember).toBe(0);
  });
});
