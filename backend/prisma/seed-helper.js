async function wipeAllDriveData(prisma) {
  await prisma.driveSummary.deleteMany({});
  await prisma.review.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.studentCredential.deleteMany({});
  await prisma.student.deleteMany({});
  await prisma.staffUser.deleteMany({});
  await prisma.panel.deleteMany({});
  await prisma.round.deleteMany({});
  await prisma.interviewerEligibility.deleteMany({});
  await prisma.interviewer.deleteMany({});
  await prisma.role.deleteMany({});
  await prisma.drive.deleteMany({});
}

async function ensureStaffUser(prisma, { email, passwordHash, role, assignedPanelId = null }) {
  const existing = await prisma.staffUser.findUnique({ where: { email } });
  if (existing) {
    if (assignedPanelId && existing.assignedPanelId !== assignedPanelId) {
      return prisma.staffUser.update({
        where: { id: existing.id },
        data: { assignedPanelId },
      });
    }
    return existing;
  }
  return prisma.staffUser.create({
    data: { email, passwordHash, role, assignedPanelId },
  });
}

/**
 * Seeds default staff accounts plus three company drives showcasing every lifecycle phase:
 * 1) Google Campus Drive (ended) — historical multi-role results & AI feedback summaries
 * 2) Microsoft Placement Drive (live) — 10 Round-1 queued candidates + Round-2 queue, active panels, hold, shortlist, reject & absent
 * 3) Atlassian Campus Drive (setup) — upcoming drive mid-configuration
 *
 * When wipeExisting=false (Docker bootstrap), preserves existing drives if already present.
 */
async function seedDefaultData(prisma, bcrypt, { wipeExisting = false } = {}) {
  if (wipeExisting) {
    await wipeAllDriveData(prisma);
  }

  const staffHash = await bcrypt.hash('password123', 10);
  const existingDriveCount = wipeExisting ? 0 : await prisma.drive.count();

  if (existingDriveCount > 0) {
    await ensureStaffUser(prisma, {
      email: 'coord@chitkara.edu.in',
      passwordHash: staffHash,
      role: 'coordinator',
    });
    await ensureStaffUser(prisma, {
      email: 'spc@chitkara.edu.in',
      passwordHash: staffHash,
      role: 'spc',
    });
    return { seededDrives: false };
  }

  const studentPinHash = await bcrypt.hash('123456', 10);
  const interviewerHash = await bcrypt.hash('password123', 10);
  const now = Date.now();

  const createStudent = ({
    id,
    rollNo,
    name,
    status,
    oaStatus = 'passed',
    roleId,
    currentRoundId,
    currentPanelId = null,
    panelJoinedAt = null,
    holdReason = null,
    pendingDecisionByInterviewerId = null,
    updatedAt = new Date(now),
  }) =>
    prisma.student.create({
      data: {
        ...(id ? { id } : {}),
        rollNo,
        name,
        email: `${rollNo.toLowerCase()}@chitkara.edu.in`,
        supersetId: `SUP-${rollNo}`,
        status,
        oaStatus,
        roleId,
        currentRoundId,
        currentPanelId,
        panelJoinedAt,
        holdReason,
        pendingDecisionByInterviewerId,
        updatedAt,
        credential: { create: { passwordHash: studentPinHash } },
      },
    });

  // =========================================================================
  // 1. ENDED HISTORICAL DRIVE — Google Campus Drive (7 days ago, 2 roles)
  // =========================================================================
  const endedDrive = await prisma.drive.create({
    data: {
      name: 'Google Campus Drive',
      date: new Date(now - 7 * 24 * 60 * 60 * 1000),
      driveStatus: 'ended',
    },
  });

  const endedSweRole = await prisma.role.create({
    data: { driveId: endedDrive.id, name: 'Software Engineer' },
  });
  const endedApmRole = await prisma.role.create({
    data: { driveId: endedDrive.id, name: 'Associate Product Manager' },
  });

  const endedSweR1 = await prisma.round.create({
    data: { driveId: endedDrive.id, roleId: endedSweRole.id, roundNumber: 1, name: 'Technical Round', isFinal: false },
  });
  const endedSweR2 = await prisma.round.create({
    data: { driveId: endedDrive.id, roleId: endedSweRole.id, roundNumber: 2, name: 'HR Round', isFinal: true },
  });
  const endedApmR1 = await prisma.round.create({
    data: { driveId: endedDrive.id, roleId: endedApmRole.id, roundNumber: 1, name: 'Product Sense', isFinal: false },
  });
  const endedApmR2 = await prisma.round.create({
    data: { driveId: endedDrive.id, roleId: endedApmRole.id, roundNumber: 2, name: 'Leadership & HR', isFinal: true },
  });

  const endedIntTech = await prisma.interviewer.create({
    data: {
      driveId: endedDrive.id,
      name: 'Rahul Verma',
      company: 'Google',
      credentialHash: interviewerHash,
      eligibilities: { create: [{ roleId: endedSweRole.id, roundId: null }] },
    },
  });
  const endedIntHr = await prisma.interviewer.create({
    data: {
      driveId: endedDrive.id,
      name: 'Sneha Kapoor',
      company: 'Google',
      credentialHash: interviewerHash,
      eligibilities: {
        create: [
          { roleId: endedSweRole.id, roundId: endedSweR2.id },
          { roleId: endedApmRole.id, roundId: endedApmR2.id },
        ],
      },
    },
  });
  const endedIntApm = await prisma.interviewer.create({
    data: {
      driveId: endedDrive.id,
      name: 'Arjun Sethi',
      company: 'Google',
      credentialHash: interviewerHash,
      eligibilities: { create: [{ roleId: endedApmRole.id, roundId: endedApmR1.id }] },
    },
  });

  const endedPanelTech = await prisma.panel.create({
    data: { driveId: endedDrive.id, roleId: endedSweRole.id, roundId: endedSweR1.id, label: 'Technical Panel 1', status: 'idle', active: false, interviewerId: endedIntTech.id },
  });
  const endedPanelHr = await prisma.panel.create({
    data: { driveId: endedDrive.id, roleId: endedSweRole.id, roundId: endedSweR2.id, label: 'HR Panel 1', status: 'idle', active: false, interviewerId: endedIntHr.id },
  });
  const endedPanelApm = await prisma.panel.create({
    data: { driveId: endedDrive.id, roleId: endedApmRole.id, roundId: endedApmR1.id, label: 'Product Panel 1', status: 'idle', active: false, interviewerId: endedIntApm.id },
  });

  const endedStu1 = await createStudent({ rollNo: '21BCS001', name: 'Ananya Sharma', status: 'shortlisted', roleId: endedSweRole.id, currentRoundId: endedSweR2.id });
  const endedStu2 = await createStudent({ rollNo: '21BCS002', name: 'Rohan Mehta', status: 'rejected', roleId: endedSweRole.id, currentRoundId: endedSweR1.id });
  const endedStu3 = await createStudent({ rollNo: '21BCS003', name: 'Kabir Verma', status: 'shortlisted', roleId: endedSweRole.id, currentRoundId: endedSweR2.id });
  const endedStu4 = await createStudent({ rollNo: '21BCS004', name: 'Mehak Bedi', status: 'shortlisted', roleId: endedApmRole.id, currentRoundId: endedApmR2.id });
  const endedStu5 = await createStudent({ rollNo: '21BCS005', name: 'Aditya Khanna', status: 'rejected', roleId: endedApmRole.id, currentRoundId: endedApmR1.id });
  await createStudent({ rollNo: '21BCS006', name: 'Simran Kaur', status: 'absent', roleId: endedApmRole.id, currentRoundId: endedApmR1.id });

  await prisma.review.createMany({
    data: [
      {
        studentId: endedStu1.id, panelId: endedPanelTech.id, roundId: endedSweR1.id, driveId: endedDrive.id, interviewerId: endedIntTech.id,
        tags: ['Strong DSA', 'Clean Code'], rating: 5,
        notes: 'Solved graph traversal cleanly and articulated time/space complexity clearly.',
      },
      {
        studentId: endedStu1.id, panelId: endedPanelHr.id, roundId: endedSweR2.id, driveId: endedDrive.id, interviewerId: endedIntHr.id,
        tags: ['Communication', 'Culture Fit'], rating: 5,
        notes: 'Clear ownership mindset and strong collaboration examples.',
      },
      {
        studentId: endedStu2.id, panelId: endedPanelTech.id, roundId: endedSweR1.id, driveId: endedDrive.id, interviewerId: endedIntTech.id,
        tags: ['Needs Practice: SQL', 'Edge Cases'], rating: 2,
        notes: 'Missed null/empty edge cases during problem solving and struggled with indexing basics.',
      },
      {
        studentId: endedStu3.id, panelId: endedPanelTech.id, roundId: endedSweR1.id, driveId: endedDrive.id, interviewerId: endedIntTech.id,
        tags: ['System Design', 'Problem Solving'], rating: 4,
        notes: 'Solid API design tradeoffs; can tighten concurrency edge-case handling.',
      },
      {
        studentId: endedStu4.id, panelId: endedPanelApm.id, roundId: endedApmR1.id, driveId: endedDrive.id, interviewerId: endedIntApm.id,
        tags: ['Product Thinking', 'Metrics'], rating: 5,
        notes: 'Structured user funnel decomposition with sharp prioritization tradeoffs.',
      },
      {
        studentId: endedStu5.id, panelId: endedPanelApm.id, roundId: endedApmR1.id, driveId: endedDrive.id, interviewerId: endedIntApm.id,
        tags: ['Metric Definition'], rating: 2,
        notes: 'Jumped into UI solutions before clarifying target persona or success metrics.',
      },
    ],
  });

  await prisma.driveSummary.createMany({
    data: [
      {
        studentId: endedStu1.id, driveId: endedDrive.id,
        content: 'Demonstrated strong DSA fundamentals and clear communication across Technical and HR rounds. Continue deepening distributed systems intuition as you scale up.',
      },
      {
        studentId: endedStu2.id, driveId: endedDrive.id,
        content: 'Focus on systematic edge-case testing before finalizing code and review core SQL indexing concepts to strengthen technical round performance.',
      },
      {
        studentId: endedStu3.id, driveId: endedDrive.id,
        content: 'Strong API and problem-solving fundamentals; dedicate extra practice to concurrency control and failure-mode reasoning in system design interviews.',
      },
      {
        studentId: endedStu4.id, driveId: endedDrive.id,
        content: 'Exceptional product structured thinking and metric clarity across both rounds; ready for associate product ownership.',
      },
      {
        studentId: endedStu5.id, driveId: endedDrive.id,
        content: 'Anchor product answers with clear user segmentation and North Star KPIs before proposing feature solutions.',
      },
    ],
  });

  // =========================================================================
  // 2. LIVE RUNNING DRIVE — Microsoft Placement Drive (today)
  //    Single primary role keeps ui.spec.ts round indexing deterministic,
  //    with 3 rounds, 4 active panels, 10 queued R1 students, 2 queued R2
  //    students, 2 active in_progress, 1 on_hold, 1 shortlisted, 1 rejected, 1 absent.
  // =========================================================================
  const liveDrive = await prisma.drive.create({
    data: {
      name: 'Microsoft Placement Drive',
      date: new Date(now),
      driveStatus: 'live',
    },
  });

  const liveRole = await prisma.role.create({
    data: { driveId: liveDrive.id, name: 'Software Engineer' },
  });

  const liveRound1 = await prisma.round.create({
    data: { driveId: liveDrive.id, roleId: liveRole.id, roundNumber: 1, name: 'Technical Screening', isFinal: false },
  });
  const liveRound2 = await prisma.round.create({
    data: { driveId: liveDrive.id, roleId: liveRole.id, roundNumber: 2, name: 'System Design & Coding', isFinal: false },
  });
  const liveRound3 = await prisma.round.create({
    data: { driveId: liveDrive.id, roleId: liveRole.id, roundNumber: 3, name: 'HR & Leadership', isFinal: true },
  });

  const interviewerA = await prisma.interviewer.create({
    data: {
      driveId: liveDrive.id, name: 'Interviewer A', company: 'Microsoft', credentialHash: interviewerHash,
      eligibilities: { create: [{ roleId: liveRole.id, roundId: null }] },
    },
  });
  const interviewerC = await prisma.interviewer.create({
    data: {
      driveId: liveDrive.id, name: 'Meera Nair', company: 'Microsoft', credentialHash: interviewerHash,
      eligibilities: { create: [{ roleId: liveRole.id, roundId: liveRound1.id }] },
    },
  });
  const interviewerD = await prisma.interviewer.create({
    data: {
      driveId: liveDrive.id, name: 'Vikram Rao', company: 'Microsoft', credentialHash: interviewerHash,
      eligibilities: { create: [{ roleId: liveRole.id, roundId: liveRound2.id }] },
    },
  });
  const interviewerB = await prisma.interviewer.create({
    data: {
      driveId: liveDrive.id, name: 'Interviewer B', company: 'Microsoft', credentialHash: interviewerHash,
      eligibilities: { create: [{ roleId: liveRole.id, roundId: null }] },
    },
  });

  const panelA = await prisma.panel.create({
    data: { driveId: liveDrive.id, roleId: liveRole.id, roundId: liveRound1.id, label: 'Panel A (Technical)', status: 'idle', active: true, interviewerId: interviewerA.id },
  });
  const panelC = await prisma.panel.create({
    data: { driveId: liveDrive.id, roleId: liveRole.id, roundId: liveRound1.id, label: 'Panel C (Technical 2)', status: 'busy', active: true, interviewerId: interviewerC.id },
  });
  const panelD = await prisma.panel.create({
    data: { driveId: liveDrive.id, roleId: liveRole.id, roundId: liveRound2.id, label: 'Panel D (System Design)', status: 'idle', active: true, interviewerId: interviewerD.id },
  });
  const panelB = await prisma.panel.create({
    data: { driveId: liveDrive.id, roleId: liveRole.id, roundId: liveRound3.id, label: 'Panel B (HR)', status: 'busy', active: true, interviewerId: interviewerB.id },
  });

  // 10 Round-1 waiting students (Alice Johnson 21BCS101 explicitly earliest so Call Next always pops Pos #1 first)
  const round1QueueSeed = [
    { id: '21BCS101', rollNo: '21BCS101', name: 'Alice Johnson' },
    { rollNo: '21BCS103', name: 'Diya Kulkarni' },
    { rollNo: '21BCS104', name: 'Arjun Nair' },
    { rollNo: '21BCS105', name: 'Priya Sharma' },
    { rollNo: '21BCS106', name: 'Siddharth Joshi' },
    { rollNo: '21BCS107', name: 'Neha Gupta' },
    { rollNo: '21BCS108', name: 'Karan Malhotra' },
    { rollNo: '21BCS109', name: 'Ishita Bansal' },
    { rollNo: '21BCS110', name: 'Devansh Tiwari' },
    { rollNo: '21BCS111', name: 'Tanya Aggarwal' },
  ];
  for (let i = 0; i < round1QueueSeed.length; i++) {
    const candidate = round1QueueSeed[i];
    await createStudent({
      ...candidate,
      status: 'waiting',
      roleId: liveRole.id,
      currentRoundId: liveRound1.id,
      updatedAt: new Date(now - (25 - i * 2) * 60 * 1000),
    });
  }

  // 2 Active in_progress candidates (shown on Live Display Board + Interviewer portals)
  const bob = await createStudent({
    id: '21BCS100',
    rollNo: '21BCS100',
    name: 'Bob Smith',
    status: 'in_progress',
    roleId: liveRole.id,
    currentRoundId: liveRound3.id,
    currentPanelId: panelB.id,
    panelJoinedAt: new Date(now - 6 * 60 * 1000),
    updatedAt: new Date(now - 6 * 60 * 1000),
  });
  const aarav = await createStudent({
    rollNo: '21BCS102',
    name: 'Aarav Patel',
    status: 'in_progress',
    roleId: liveRole.id,
    currentRoundId: liveRound1.id,
    currentPanelId: panelC.id,
    panelJoinedAt: new Date(now - 3 * 60 * 1000),
    updatedAt: new Date(now - 3 * 60 * 1000),
  });

  await prisma.panel.update({ where: { id: panelB.id }, data: { currentStudentId: bob.id } });
  await prisma.panel.update({ where: { id: panelC.id }, data: { currentStudentId: aarav.id } });

  // 2 Round-2 waiting candidates (advanced after passing Round 1)
  const raghav = await createStudent({
    rollNo: '21BCS112',
    name: 'Raghav Sengupta',
    status: 'waiting',
    roleId: liveRole.id,
    currentRoundId: liveRound2.id,
    updatedAt: new Date(now - 11 * 60 * 1000),
  });
  const mehek = await createStudent({
    rollNo: '21BCS113',
    name: 'Mehek Kapoor',
    status: 'waiting',
    roleId: liveRole.id,
    currentRoundId: liveRound2.id,
    updatedAt: new Date(now - 7 * 60 * 1000),
  });

  // 1 Parked / On-Hold candidate assigned back to Interviewer A
  const nikhil = await createStudent({
    rollNo: '21BCS114',
    name: 'Nikhil Chauhan',
    status: 'on_hold',
    roleId: liveRole.id,
    currentRoundId: liveRound1.id,
    holdReason: 'Verify distributed cache project ownership in quick follow-up',
    pendingDecisionByInterviewerId: interviewerA.id,
    updatedAt: new Date(now - 9 * 60 * 1000),
  });

  // 1 Already Shortlisted, 1 Rejected, 1 Absent candidate in the live drive
  const anjali = await createStudent({
    rollNo: '21BCS115',
    name: 'Anjali Deshmukh',
    status: 'shortlisted',
    roleId: liveRole.id,
    currentRoundId: liveRound3.id,
    updatedAt: new Date(now - 2 * 60 * 1000),
  });
  const harsh = await createStudent({
    rollNo: '21BCS116',
    name: 'Harsh Vardhan',
    status: 'rejected',
    roleId: liveRole.id,
    currentRoundId: liveRound1.id,
    updatedAt: new Date(now - 14 * 60 * 1000),
  });
  const pooja = await createStudent({
    rollNo: '21BCS117',
    name: 'Pooja Yadav',
    status: 'absent',
    roleId: liveRole.id,
    currentRoundId: liveRound1.id,
    updatedAt: new Date(now - 19 * 60 * 1000),
  });

  await prisma.review.createMany({
    data: [
      {
        studentId: bob.id, panelId: panelA.id, roundId: liveRound1.id, driveId: liveDrive.id, interviewerId: interviewerA.id,
        tags: ['Trees', 'Clean Code'], rating: 5,
        notes: 'Solved LCA & level-order variant in 14 minutes with clean test cases.',
      },
      {
        studentId: bob.id, panelId: panelD.id, roundId: liveRound2.id, driveId: liveDrive.id, interviewerId: interviewerD.id,
        tags: ['System Design', 'Redis'], rating: 4,
        notes: 'Strong rate-limiter architecture and storage estimation.',
      },
      {
        studentId: raghav.id, panelId: panelA.id, roundId: liveRound1.id, driveId: liveDrive.id, interviewerId: interviewerA.id,
        tags: ['DSA', 'Recursion'], rating: 4,
        notes: 'Strong backtracking solution; ready for system design evaluation.',
      },
      {
        studentId: mehek.id, panelId: panelC.id, roundId: liveRound1.id, driveId: liveDrive.id, interviewerId: interviewerC.id,
        tags: ['Graphs', 'Optimal Complexity'], rating: 5,
        notes: 'Nailed topological sort and explained edge cases fluently.',
      },
      {
        studentId: nikhil.id, panelId: panelA.id, roundId: liveRound1.id, driveId: liveDrive.id, interviewerId: interviewerA.id,
        tags: ['Needs Clarification', 'Backend Project'], rating: 3,
        notes: 'Good coding basics; held briefly to confirm architecture ownership details.',
      },
      {
        studentId: anjali.id, panelId: panelA.id, roundId: liveRound1.id, driveId: liveDrive.id, interviewerId: interviewerA.id,
        tags: ['Dynamic Programming', 'Fast Solver'], rating: 5,
        notes: 'Optimum O(N) DP state optimization.',
      },
      {
        studentId: anjali.id, panelId: panelD.id, roundId: liveRound2.id, driveId: liveDrive.id, interviewerId: interviewerD.id,
        tags: ['High Availability', 'Database Sharding'], rating: 5,
        notes: 'Deep grasp of read replicas, consistent hashing, and failover.',
      },
      {
        studentId: anjali.id, panelId: panelB.id, roundId: liveRound3.id, driveId: liveDrive.id, interviewerId: interviewerB.id,
        tags: ['Leadership', 'Strong Offer'], rating: 5,
        notes: 'Clear career alignment and strong ownership track record. Selected.',
      },
      {
        studentId: harsh.id, panelId: panelC.id, roundId: liveRound1.id, driveId: liveDrive.id, interviewerId: interviewerC.id,
        tags: ['Weak Time Complexity'], rating: 2,
        notes: 'Could not optimize nested loop beyond brute force.',
      },
    ],
  });

  await prisma.auditLog.createMany({
    data: [
      { actorType: 'interviewer', actorId: interviewerA.id, action: 'callNext', panelId: panelA.id, studentId: bob.id },
      { actorType: 'interviewer', actorId: interviewerA.id, action: 'recordResult', panelId: panelA.id, studentId: bob.id, meta: { result: 'pass', rating: 5 } },
      { actorType: 'interviewer', actorId: interviewerB.id, action: 'callNext', panelId: panelB.id, studentId: bob.id },
      { actorType: 'interviewer', actorId: interviewerC.id, action: 'callNext', panelId: panelC.id, studentId: aarav.id },
      { actorType: 'interviewer', actorId: interviewerA.id, action: 'recordResult', panelId: panelA.id, studentId: nikhil.id, meta: { result: 'hold', rating: 3 } },
      { actorType: 'spc', actorId: 'seed-spc', action: 'markAbsent', studentId: pooja.id },
    ],
  });

  // =========================================================================
  // 3. UPCOMING SETUP DRIVE — Atlassian Campus Drive (tomorrow)
  //    Showcases the 3rd lifecycle state (SETUP) & multi-company display board.
  // =========================================================================
  const setupDrive = await prisma.drive.create({
    data: {
      name: 'Atlassian Campus Drive',
      date: new Date(now + 24 * 60 * 60 * 1000),
      driveStatus: 'setup',
    },
  });

  const attBackendRole = await prisma.role.create({
    data: { driveId: setupDrive.id, name: 'Backend Engineer' },
  });
  const attFrontendRole = await prisma.role.create({
    data: { driveId: setupDrive.id, name: 'Frontend Engineer' },
  });

  const attBeR1 = await prisma.round.create({
    data: { driveId: setupDrive.id, roleId: attBackendRole.id, roundNumber: 1, name: 'Data Structures & Code Design', isFinal: false },
  });
  const attBeR2 = await prisma.round.create({
    data: { driveId: setupDrive.id, roleId: attBackendRole.id, roundNumber: 2, name: 'Values & Management', isFinal: true },
  });
  const attFeR1 = await prisma.round.create({
    data: { driveId: setupDrive.id, roleId: attFrontendRole.id, roundNumber: 1, name: 'Browser & React Architecture', isFinal: false },
  });
  await prisma.round.create({
    data: { driveId: setupDrive.id, roleId: attFrontendRole.id, roundNumber: 2, name: 'Values & Management', isFinal: true },
  });

  const attInt1 = await prisma.interviewer.create({
    data: {
      driveId: setupDrive.id, name: 'Rohan Kulkarni', company: 'Atlassian', credentialHash: interviewerHash,
      eligibilities: { create: [{ roleId: attBackendRole.id, roundId: null }] },
    },
  });
  const attInt2 = await prisma.interviewer.create({
    data: {
      driveId: setupDrive.id, name: 'Sanya Mirza', company: 'Atlassian', credentialHash: interviewerHash,
      eligibilities: { create: [{ roleId: attFrontendRole.id, roundId: null }] },
    },
  });

  await prisma.panel.createMany({
    data: [
      { driveId: setupDrive.id, roleId: attBackendRole.id, roundId: attBeR1.id, label: 'Atlassian BE Panel 1', status: 'idle', active: true, interviewerId: attInt1.id },
      { driveId: setupDrive.id, roleId: attFrontendRole.id, roundId: attFeR1.id, label: 'Atlassian FE Panel 1', status: 'idle', active: true, interviewerId: attInt2.id },
      { driveId: setupDrive.id, roleId: attBackendRole.id, roundId: attBeR2.id, label: 'Atlassian Values Panel', status: 'idle', active: true, interviewerId: null },
    ],
  });

  await createStudent({ rollNo: '22BCS201', name: 'Kabir Anand', status: 'waiting', roleId: attBackendRole.id, currentRoundId: attBeR1.id });
  await createStudent({ rollNo: '22BCS202', name: 'Riya Chatterjee', status: 'waiting', roleId: attBackendRole.id, currentRoundId: attBeR1.id });
  await createStudent({ rollNo: '22BCS203', name: 'Vivaan Kapoor', status: 'waiting', roleId: attFrontendRole.id, currentRoundId: attFeR1.id });
  await createStudent({ rollNo: '22BCS204', name: 'Sara Khan', status: 'waiting', roleId: attFrontendRole.id, currentRoundId: attFeR1.id });

  await ensureStaffUser(prisma, {
    email: 'coord@chitkara.edu.in',
    passwordHash: staffHash,
    role: 'coordinator',
  });
  await ensureStaffUser(prisma, {
    email: 'spc@chitkara.edu.in',
    passwordHash: staffHash,
    role: 'spc',
    assignedPanelId: panelA.id,
  });

  return {
    seededDrives: true,
    endedDriveId: endedDrive.id,
    liveDriveId: liveDrive.id,
    setupDriveId: setupDrive.id,
  };
}

module.exports = { seedDefaultData };
