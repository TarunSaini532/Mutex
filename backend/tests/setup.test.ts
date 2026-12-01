import request from 'supertest';
import { app } from '../src/server';
import { prisma } from '../src/prisma';
import jwt from 'jsonwebtoken';

const secret = process.env.JWT_SECRET || 'supersecret';
const coordinatorToken = jwt.sign({ role: 'coordinator' }, secret);
const spcToken = jwt.sign({ role: 'spc' }, secret);

describe('Setup API (Phase 4)', () => {
  let driveId: string;
  let roleId: string;
  let roundId: string;
  let p1Id: string;
  let p2Id: string;
  let p3Id: string;
  let round2Id: string;
  let int1Id: string;
  let int2Id: string;

  beforeAll(async () => {
    // Clear DB for a clean slate
    await prisma.studentCredential.deleteMany();
    await prisma.student.deleteMany();
    await prisma.panel.deleteMany();
    await prisma.round.deleteMany();
    await prisma.role.deleteMany();
    await prisma.drive.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    const { io, server } = require('../src/server');
    const { redis } = require('../src/redis');
    await redis.quit();
    io.close();
    server.close();
  });

  it('should reject unauthorized access (no token)', async () => {
    const res = await request(app).post('/api/setup/drives').send({ date: new Date() });
    expect(res.status).toBe(401);
  });

  it('should reject SPC access', async () => {
    const res = await request(app)
      .post('/api/setup/drives')
      .set('Authorization', `Bearer ${spcToken}`)
      .send({ date: new Date() });
    expect(res.status).toBe(403);
  });

  it('should create a drive as coordinator', async () => {
    const res = await request(app)
      .post('/api/setup/drives')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ date: new Date() });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeDefined();
    driveId = res.body.data.id;
  });

  it('should create a role', async () => {
    const res = await request(app)
      .post('/api/setup/roles')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, name: 'SDE 1' });
    expect(res.status).toBe(201);
    expect(res.body.data.id).toBeDefined();
    roleId = res.body.data.id;
  });

  it('should reject role creation with invalid driveId (P2003)', async () => {
    const res = await request(app)
      .post('/api/setup/roles')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId: 'invalid-id', name: 'SDE 2' });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Drive is no longer in setup phase. Operation forbidden.');
  });

  it('should create a round', async () => {
    const res = await request(app)
      .post('/api/setup/rounds')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, roleId, roundNumber: 1, name: 'Technical', isFinal: false });
    expect(res.status).toBe(201);
    expect(res.body.data.id).toBeDefined();
    roundId = res.body.data.id;
  });

  it('should create a panel', async () => {
    const res = await request(app)
      .post('/api/setup/panels')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, roleId, roundId, label: 'Panel A' });
    expect(res.status).toBe(201);
    expect(res.body.data.id).toBeDefined();
  });

  it('should bulk import students with 6-digit PINs', async () => {
    const students = [
      { rollNo: '101', name: 'Alice', roleId, currentRoundId: roundId },
      { rollNo: '102', name: 'Bob', roleId, currentRoundId: roundId }
    ];
    const res = await request(app)
      .post('/api/setup/students/bulk')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, students });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].pin).toBeDefined();
    expect(res.body.data[0].pin).toMatch(/^\d{6}$/); // ensure 6 digit PIN
  });

  describe('assignInterviewers API', () => {

    beforeAll(async () => {
      // Create a second round to host p3Id
      const resRound2 = await request(app)
        .post('/api/setup/rounds')
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ driveId, roleId, roundNumber: 2, name: 'HR', isFinal: true });
      round2Id = resRound2.body.data.id;

      // Create a panel in round 2
      const resPanel3 = await request(app)
        .post('/api/setup/panels')
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ driveId, roleId, roundId: round2Id, label: 'Panel C' });
      p3Id = resPanel3.body.data.id;

      // Create a second panel for the first round
      const resPanel2 = await request(app)
        .post('/api/setup/panels')
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ driveId, roleId, roundId, label: 'Panel B' });
      p2Id = resPanel2.body.data.id;

      // We need p1Id which was created earlier
      const panels = await prisma.panel.findMany({ where: { driveId } });
      p1Id = panels.find(p => p.label === 'Panel A')?.id as string;

      // Import 2 interviewers
      const resInt = await request(app)
        .post('/api/setup/interviewers/bulk')
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({
          driveId, interviewers: [
            { driveId, name: 'Int 1', company: 'C1', password: 'p1', eligibleRoles: 'SDE 1' },
            { driveId, name: 'Int 2', company: 'C2', password: 'p2', eligibleRoles: 'SDE 1' }
          ]
        });
      int1Id = resInt.body.data[0].id;
      int2Id = resInt.body.data[1].id;
    });

    it('should reject payload with a duplicate interviewer in the same round', async () => {
      // To bypass min-count (2), provide 2 distinct interviewers, but put int1 in both p1 and p2 (same round)
      const res = await request(app)
        .put(`/api/setup/drives/${driveId}/panels/assignments`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({
          assignments: [
            { panelId: p1Id, interviewerId: int1Id },
            { panelId: p2Id, interviewerId: int1Id }, // duplicate!
            { panelId: p3Id, interviewerId: int2Id }
          ]
        });
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('An interviewer cannot be assigned to multiple panels in the same round');
    });

    it('should reject payload missing a panel assignment entirely', async () => {
      // To bypass min-count (2), provide 2 distinct interviewers, but leave out p2Id
      const res = await request(app)
        .put(`/api/setup/drives/${driveId}/panels/assignments`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({
          assignments: [
            { panelId: p1Id, interviewerId: int1Id },
            { panelId: p3Id, interviewerId: int2Id }
            // missing p2Id
          ]
        });
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('All panels must be assigned an interviewer');
    });

    it('should reject payload with fewer distinct interviewers than the max round size', async () => {
      // Only 1 distinct interviewer provided, but max round size is 2 (p1 and p2)
      const res = await request(app)
        .put(`/api/setup/drives/${driveId}/panels/assignments`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({
          assignments: [
            { panelId: p1Id, interviewerId: int1Id }
          ]
        });
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('You need at least 2 distinct interviewers');
    });

    it('should accept a fully valid payload', async () => {
      const res = await request(app)
        .put(`/api/setup/drives/${driveId}/panels/assignments`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({
          assignments: [
            { panelId: p1Id, interviewerId: int1Id },
            { panelId: p2Id, interviewerId: int2Id },
            { panelId: p3Id, interviewerId: int1Id } // Valid: int1 in round 1 and round 2
          ]
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Interviewer Eligibility Constraints', () => {
    let intRoleAId: string;
    let intRoleBId: string;
    let intRoleABId: string;

    beforeAll(async () => {
      // Add a second role
      const roleRes = await request(app)
        .post('/api/setup/roles')
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ driveId, name: 'SDE 2' });
      const role2Id = roleRes.body.data.id;

      // Add interviewers with specific eligibleRoles
      const resInt = await request(app)
        .post('/api/setup/interviewers/bulk')
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({
          driveId, interviewers: [
            { driveId, name: 'Int RoleA', company: 'C1', password: 'p1', eligibleRoles: 'SDE 1' },
            { driveId, name: 'Int RoleB', company: 'C2', password: 'p2', eligibleRoles: 'SDE 2' },
            { driveId, name: 'Int RoleAB', company: 'C3', password: 'p3', eligibleRoles: 'SDE 1, SDE 2' }
          ]
        });
      intRoleAId = resInt.body.data[0].id;
      intRoleBId = resInt.body.data[1].id;
      intRoleABId = resInt.body.data[2].id;
    });

    it('should reject assignment of an ineligible interviewer to a panel', async () => {
      // p1Id is a panel for SDE 1 (roleId). intRoleB is only eligible for SDE 2.
      const res = await request(app)
        .put(`/api/setup/drives/${driveId}/panels/assignments`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({
          assignments: [
            { panelId: p1Id, interviewerId: intRoleBId },
            { panelId: p2Id, interviewerId: int1Id },
            { panelId: p3Id, interviewerId: int2Id }
          ]
        });
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('is not eligible for panel');
    });

    it('should accept assignment of an all-rounds-eligible interviewer', async () => {
      // intRoleAB is eligible for both SDE 1 and SDE 2, all rounds
      const res = await request(app)
        .put(`/api/setup/drives/${driveId}/panels/assignments`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({
          assignments: [
            { panelId: p1Id, interviewerId: intRoleABId },
            { panelId: p2Id, interviewerId: int1Id },
            { panelId: p3Id, interviewerId: int2Id }
          ]
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should accept/reject correctly when an interviewer is round-restricted', async () => {
      // Override eligibility for intRoleA to only allow p1Id's round (roundId) and NOT p3Id's round
      // Wait, p1Id and p2Id are roundId, p3Id is round2Id.
      const resOverride = await request(app)
        .put(`/api/setup/drives/${driveId}/interviewers/${intRoleAId}/eligibility`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ roleId, roundIds: [roundId] });
      expect(resOverride.status).toBe(200);

      // Now intRoleA can be assigned to p1Id but NOT p3Id
      const resReject = await request(app)
        .put(`/api/setup/drives/${driveId}/panels/assignments`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({
          assignments: [
            { panelId: p1Id, interviewerId: int1Id },
            { panelId: p2Id, interviewerId: int2Id },
            { panelId: p3Id, interviewerId: intRoleAId }
          ]
        });
      expect(resReject.status).toBe(400);
      expect(resReject.body.error).toContain('is not eligible for panel');

      // But assigning to p1Id should work
      const resAccept = await request(app)
        .put(`/api/setup/drives/${driveId}/panels/assignments`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({
          assignments: [
            { panelId: p1Id, interviewerId: intRoleAId },
            { panelId: p2Id, interviewerId: int1Id },
            { panelId: p3Id, interviewerId: int2Id }
          ]
        });
      expect(resAccept.status).toBe(200);
    });
  });

  it('should return rounds, panels, interviewers, and eligibilities when reopening a setup drive via getAllDrives', async () => {
    const res = await request(app)
      .get('/api/setup/drives')
      .set('Authorization', `Bearer ${coordinatorToken}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const reopened = res.body.data.find((d: { id: string }) => d.id === driveId);
    expect(reopened).toBeDefined();
    expect(reopened.driveStatus).toBe('setup');
    expect(reopened.roles.length).toBe(2);
    expect(reopened.rounds.length).toBe(2);
    expect(reopened.rounds.map((r: { name: string }) => r.name)).toEqual(['Technical', 'HR']);
    expect(reopened.panels.length).toBe(3);
    expect(reopened.panels.every((p: { roundId: string | null }) => Boolean(p.roundId))).toBe(true);
    expect(reopened.panels.some((p: { id: string; interviewerId: string | null; interviewer?: { name: string } | null }) => p.id === p2Id && p.interviewerId === int1Id && p.interviewer?.name === 'Int 1')).toBe(true);
    expect(reopened.panels.some((p: { id: string; interviewerId: string | null }) => p.id === p3Id && p.interviewerId === int2Id)).toBe(true);
    expect(reopened.interviewers.length).toBe(5);
    expect(reopened.interviewers[0].credentialHash).toBeUndefined();
    expect(Array.isArray(reopened.interviewers[0].eligibilities)).toBe(true);
    expect(Array.isArray(reopened.students)).toBe(true);
    expect(reopened.students.length).toBe(2);
    expect(reopened.students[0].credential).toBeUndefined();
  });

  it('should leave counts unchanged with zero duplicates when reopening and re-saving without changes', async () => {
    const resBefore = await request(app)
      .get('/api/setup/drives')
      .set('Authorization', `Bearer ${coordinatorToken}`);
    const beforeDrive = resBefore.body.data.find((d: { id: string }) => d.id === driveId);
    const beforeRoundIds = beforeDrive.rounds.map((r: { id: string }) => r.id);
    const beforePanelIds = beforeDrive.panels.map((p: { id: string }) => p.id);

    const roleToSave = beforeDrive.roles.find((r: { id: string }) => r.id === roleId);
    expect(roleToSave).toBeDefined();
    const resRole = await request(app)
      .put(`/api/setup/roles/${roleId}`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, name: roleToSave.name });
    expect(resRole.status).toBe(200);

    const roleRounds = beforeDrive.rounds.filter((r: { roleId: string }) => r.roleId === roleId);
    const resRounds = await request(app)
      .put(`/api/setup/drives/${driveId}/rounds`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        roleId,
        rounds: roleRounds.map((r: { name: string; isFinal: boolean }) => ({ name: r.name, isFinal: r.isFinal }))
      });
    expect(resRounds.status).toBe(200);

    const rolePanels = beforeDrive.panels.filter((p: { roleId: string }) => p.roleId === roleId);
    const resPanels = await request(app)
      .put(`/api/setup/drives/${driveId}/panels`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        roleId,
        panels: rolePanels.map((p: { label: string; roundId: string }) => ({ label: p.label, roundId: p.roundId }))
      });
    expect(resPanels.status).toBe(200);

    const resAssign = await request(app)
      .put(`/api/setup/drives/${driveId}/panels/assignments`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        assignments: rolePanels.map((p: { id: string; interviewerId: string }) => ({
          panelId: p.id,
          interviewerId: p.interviewerId
        }))
      });
    expect(resAssign.status).toBe(200);

    const resAfter = await request(app)
      .get('/api/setup/drives')
      .set('Authorization', `Bearer ${coordinatorToken}`);
    const afterDrive = resAfter.body.data.find((d: { id: string }) => d.id === driveId);
    expect(afterDrive.roles.length).toBe(beforeDrive.roles.length);
    expect(afterDrive.rounds.length).toBe(beforeDrive.rounds.length);
    expect(afterDrive.panels.length).toBe(beforeDrive.panels.length);
    expect(afterDrive.rounds.map((r: { id: string }) => r.id)).toEqual(beforeRoundIds);
    expect(afterDrive.panels.map((p: { id: string }) => p.id)).toEqual(beforePanelIds);
    expect(afterDrive._count).toEqual(beforeDrive._count);
  });

  it('should block structural changes when drive is live', async () => {
    await prisma.drive.update({ where: { id: driveId }, data: { driveStatus: 'live' } });
    const res = await request(app)
      .post('/api/setup/roles')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, name: 'SDE 2' });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Drive is no longer in setup phase. Operation forbidden.');
  });

  it('should allow student import even when drive is live and write AuditLog', async () => {
    const coordWithIdToken = jwt.sign({ id: 'coord-setup-test', role: 'coordinator' }, secret);
    const students = [
      { rollNo: '103', name: 'Charlie', roleId, currentRoundId: roundId }
    ];
    const res = await request(app)
      .post('/api/setup/students/bulk')
      .set('Authorization', `Bearer ${coordWithIdToken}`)
      .send({ driveId, students });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(1);

    const log = await prisma.auditLog.findFirst({
      where: { action: 'add_student', studentId: res.body.data[0].id }
    });
    expect(log).not.toBeNull();
    expect(log?.actorId).toBe('coord-setup-test');
  });

  it('should write AuditLog with actorId when adding a round or panel on a live drive', async () => {
    const coordWithIdToken = jwt.sign({ id: 'coord-audit-live', role: 'coordinator' }, secret);

    const roundRes = await request(app)
      .post('/api/setup/rounds')
      .set('Authorization', `Bearer ${coordWithIdToken}`)
      .send({ driveId, roleId, roundNumber: 3, name: 'Bar Raiser', isFinal: false });
    expect(roundRes.status).toBe(201);

    const panelRes = await request(app)
      .post('/api/setup/panels')
      .set('Authorization', `Bearer ${coordWithIdToken}`)
      .send({ driveId, roleId, roundId: roundRes.body.data.id, label: 'Bar Raiser - Panel 1' });
    expect(panelRes.status).toBe(201);

    const roundLog = await prisma.auditLog.findFirst({
      where: { action: 'add_round', actorId: 'coord-audit-live' }
    });
    const panelLog = await prisma.auditLog.findFirst({
      where: { action: 'add_panel', actorId: 'coord-audit-live', panelId: panelRes.body.data.id }
    });
    expect(roundLog).not.toBeNull();
    expect(panelLog).not.toBeNull();
  });

  it('should reject student import with invalid roleId (P2003)', async () => {
    const students = [
      { rollNo: '104', name: 'Dave', roleId: 'invalid-role', currentRoundId: roundId }
    ];
    const res = await request(app)
      .post('/api/setup/students/bulk')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, students });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Foreign key constraint failed');
  });

  describe('Drive naming and cross-drive isolation', () => {
    let secondDriveId: string;

    it('should allow creating and renaming a named setup drive while another drive is live', async () => {
      const createRes = await request(app)
        .post('/api/setup/drives')
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ date: new Date(), name: 'Atlassian Campus Drive' });
      expect(createRes.status).toBe(201);
      expect(createRes.body.data.name).toBe('Atlassian Campus Drive');
      expect(createRes.body.data.driveStatus).toBe('setup');
      secondDriveId = createRes.body.data.id;

      const renameRes = await request(app)
        .put(`/api/setup/drives/${secondDriveId}`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ name: 'Atlassian India Drive' });
      expect(renameRes.status).toBe(200);
      expect(renameRes.body.data.name).toBe('Atlassian India Drive');

      const listRes = await request(app)
        .get('/api/setup/drives')
        .set('Authorization', `Bearer ${coordinatorToken}`);
      expect(listRes.status).toBe(200);
      const found = listRes.body.data.find((d: { id: string }) => d.id === secondDriveId);
      expect(found?.name).toBe('Atlassian India Drive');
    });

    it('should reject cross-drive updateRole, syncRounds, and syncPanels with another drive roleId', async () => {
      const resUpdateRole = await request(app)
        .put(`/api/setup/roles/${roleId}`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ driveId: secondDriveId, name: 'Hijacked Role' });
      expect(resUpdateRole.status).toBe(400);
      expect(resUpdateRole.body.error).toContain('Role does not belong to this drive');

      const resSyncRounds = await request(app)
        .put(`/api/setup/drives/${secondDriveId}/rounds`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ roleId, rounds: [{ name: 'Technical', isFinal: true }] });
      expect(resSyncRounds.status).toBe(400);
      expect(resSyncRounds.body.error).toContain('Role does not belong to this drive');

      const resSyncPanels = await request(app)
        .put(`/api/setup/drives/${secondDriveId}/panels`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ roleId, panels: [{ label: 'Panel X', roundId }] });
      expect(resSyncPanels.status).toBe(400);
      expect(resSyncPanels.body.error).toContain('Role does not belong to this drive');
    });

    it('should still reject launching a second drive live while one is already live', async () => {
      const statusRes = await request(app)
        .put(`/api/setup/drives/${secondDriveId}/status`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ driveStatus: 'live' });
      expect(statusRes.status).toBe(400);
      expect(statusRes.body.error).toContain('Another drive is currently live');
    });
  });
});
