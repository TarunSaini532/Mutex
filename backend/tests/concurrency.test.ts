import { queueService, redis } from '../src/redis';

describe('Concurrency Harness (Layer 2)', () => {
  beforeAll(async () => {
    const info = await redis.info('server').catch(() => '');
    if (!info || !info.includes('redis_version')) {
      throw new Error('GUARD FAILURE: Concurrency suite must run against a real Redis server (detected mock or unreachable Redis).');
    }
  });

  beforeEach(async () => {
    await queueService.clearRedis();
  });

  afterAll(async () => {
    await redis.quit();
  });

  it('handles N simultaneous callNext calls across multiple panels safely (no double assignment)', async () => {
    // 5 panels, 10 students in queue
    for (let i = 1; i <= 5; i++) {
      await queueService.initializePanel(`p${i}`, 'FullStack', '1');
    }
    for (let i = 1; i <= 10; i++) {
      await queueService.addStudentToBack('FullStack', '1', `s${i}`);
    }

    // Fire 5 callNext simultaneously
    const promises = [];
    for (let i = 1; i <= 5; i++) {
      promises.push(queueService.callNext(`p${i}`, 'interviewer1'));
    }
    
    const results = await Promise.all(promises);
    
    // Each panel should get a distinct student (s1 to s5) in some order
    const validStudents = ['s1', 's2', 's3', 's4', 's5'];
    
    // Results should be unique and non-null
    const assignedStudents = results.filter(r => r !== null);
    expect(assignedStudents.length).toBe(5);
    
    const uniqueStudents = new Set(assignedStudents);
    expect(uniqueStudents.size).toBe(5);

    // Queue should have 5 remaining students
    const remaining = await redis.zcard('waiting:FullStack:1');
    expect(remaining).toBe(5);
  });

  it('handles 5 rapid repeat callNext calls on the same panel (only first succeeds)', async () => {
    await queueService.initializePanel('p1', 'FullStack', '1');
    for (let i = 1; i <= 10; i++) {
      await queueService.addStudentToBack('FullStack', '1', `s${i}`);
    }

    // SPC spam taps the button 5 times
    const promises = [];
    for (let i = 0; i < 5; i++) {
      promises.push(queueService.callNext('p1', 'interviewer1'));
    }

    const results = await Promise.all(promises);
    
    // Exactly one should succeed, others should be null
    const successes = results.filter(r => r !== null);
    const failures = results.filter(r => r === null);
    
    expect(successes.length).toBe(1);
    expect(failures.length).toBe(4);
    
    // The panel should be busy with the one successful student
    const status = await queueService.getPanelStatus('p1');
    expect(status.status).toBe('busy');
    expect(status.currentStudentId).toBe(successes[0]);
  });

  it('handles simultaneous unparkToFront safely without order corruption', async () => {
    // Both try to unpark at the same ms
    await queueService.addStudentToBack('FullStack', '1', 's_normal');
    
    const promises = [
      queueService.unparkToFront('FullStack', '1', 's_unparked1'),
      queueService.unparkToFront('FullStack', '1', 's_unparked2')
    ];
    
    await Promise.all(promises);
    
    // Get the queue ordered by score
    const queue = await redis.zrange('waiting:FullStack:1', 0, -1);
    
    // s_normal should be at the back (index 2)
    expect(queue[2]).toBe('s_normal');
    // s_unparked1 and s_unparked2 should be at 0 and 1
    expect(['s_unparked1', 's_unparked2']).toContain(queue[0]);
    expect(['s_unparked1', 's_unparked2']).toContain(queue[1]);
  });

  it('handles race between recordResultCascade and reassignPanelRole on the same panel', async () => {
    await queueService.initializePanel('p1', 'FullStack', '1');
    await redis.hset('panel:p1', 'status', 'busy', 'currentStudentId', 's1');
    
    // A pass result and a coordinator reassignment happen at the same time
    const promises = [
      queueService.recordResultCascade('p1', 's1', 'pass', 'waiting:FullStack:2', 'interviewer1'),
      queueService.reassignPanelRole('p1', 'Salesforce', '1')
    ];
    
    const [resultSuccess, reassignSuccess] = await Promise.all(promises);
    
    // Since recordResultCascade makes it idle, reassignPanelRole will fail if it runs BEFORE recordResultCascade (because panel is busy).
    // If reassignPanelRole runs AFTER recordResultCascade, it will succeed (because panel is idle).
    // Redis guarantees serial execution of Lua scripts.
    
    const finalStatus = await queueService.getPanelStatus('p1');
    
    if (reassignSuccess) {
      // Reassign ran second
      expect(resultSuccess).toBe(true);
      expect(finalStatus.status).toBe('idle');
      expect(finalStatus.role).toBe('Salesforce');
      expect(finalStatus.round).toBe('1');
    } else {
      // Reassign ran first (and failed), Result ran second
      expect(resultSuccess).toBe(true);
      expect(finalStatus.status).toBe('idle');
      expect(finalStatus.role).toBe('FullStack');
      expect(finalStatus.round).toBe('1');
    }
  });

  it('enforces anti-repeat constraint: an interviewer never receives a student they have already reviewed', async () => {
    await queueService.initializePanel('p1', 'FullStack', '1');
    await queueService.initializePanel('p2', 'FullStack', '2');
    
    // Add 2 students to round 1 queue
    await queueService.addStudentToBack('FullStack', '1', 's1');
    
    // p1 calls next (interviewer 'int1')
    const s1_assigned = await queueService.callNext('p1', 'int1');
    expect(s1_assigned).toBe('s1'); 

    // p1 records result pass for s1, cascading to round 2, interviewed by 'int1'
    await queueService.recordResultCascade('p1', 's1', 'pass', 'waiting:FullStack:2', 'int1');

    // Add another student to round 2 manually to test skip
    await queueService.addStudentToBack('FullStack', '2', 's2'); 

    // p2 calls next (interviewer 'int1')
    // Round 2 queue has: s1 (passed from R1), s2 (added manually).
    // Because s1 was already seen by 'int1', p2 should SKIP s1 and pull s2!
    const s2_assigned = await queueService.callNext('p2', 'int1');
    expect(s2_assigned).toBe('s2'); 
    
    await queueService.initializePanel('p3', 'FullStack', '2');
    
    // If we call next again with a DIFFERENT interviewer, s1 should be available
    const s1_assigned_again = await queueService.callNext('p3', 'int2');
    expect(s1_assigned_again).toBe('s1');
  });
});
