import { prisma } from '../src/prisma';
import { actionService } from '../src/services/action.service';

async function run() {
  console.log('--- STARTING E2E WORKFLOW TEST ---');
  
  // 1. Cleanup all existing drives for a clean slate
  console.log('Cleaning up existing database...');
  await prisma.student.deleteMany();
  await prisma.interviewer.deleteMany();
  await prisma.staffUser.deleteMany();
  await prisma.panel.deleteMany();
  await prisma.round.deleteMany();
  await prisma.role.deleteMany();
  await prisma.drive.deleteMany();

  // 2. Create Drive
  console.log('Creating Drive...');
  const drive = await prisma.drive.create({
    data: { date: new Date(), driveStatus: 'setup' }
  });
  console.log(`Drive Created: ${drive.id}`);

  // 3. Create Role
  const role = await prisma.role.create({
    data: { driveId: drive.id, name: 'Software Engineer (E2E Test)' }
  });
  console.log(`Role Created: ${role.id}`);

  // 4. Create Rounds
  const round1 = await prisma.round.create({
    data: { driveId: drive.id, roleId: role.id, roundNumber: 1, name: 'Technical', isFinal: false }
  });
  const round2 = await prisma.round.create({
    data: { driveId: drive.id, roleId: role.id, roundNumber: 2, name: 'HR', isFinal: true }
  });
  console.log(`Rounds Created: Tech(${round1.id}), HR(${round2.id})`);

  // 5. Create Panels
  const p1 = await prisma.panel.create({
    data: { driveId: drive.id, roleId: role.id, roundId: round1.id, label: 'Tech Panel 1' }
  });
  console.log(`Panel Created: ${p1.id}`);

  // 6. Import Data
  console.log('Importing Interviewers & Students...');
  const interviewer = await prisma.interviewer.create({
    data: {
      driveId: drive.id, name: 'TechInt', company: 'TechCorp', credentialHash: 'hash',
      panels: { connect: { id: p1.id } }
    }
  });
  
  const student = await prisma.student.create({
    data: {
      rollNo: '21BCS_E2E', name: 'Alice Test', roleId: role.id, currentRoundId: round1.id,
      credential: { create: { passwordHash: 'hash' } }
    }
  });

  // 7. Go Live
  console.log('Going Live...');
  await prisma.drive.update({ where: { id: drive.id }, data: { driveStatus: 'live' } });
  await actionService.rebuildRedisState();
  console.log('Drive is LIVE. Redis State Rebuilt.');

  // 8. Workflow Test: Call Next
  console.log('Testing callNext...');
  const calledStudentId = await actionService.callNext(p1.id, interviewer.id, 'interviewer');
  if (calledStudentId === student.id) {
    console.log('✅ callNext SUCCESS');
  } else {
    console.log(`❌ callNext FAILED. Expected ${student.id}, got ${calledStudentId}`);
  }

  console.log('--- E2E WORKFLOW TEST COMPLETE ---');
}

run().catch(console.error).finally(() => process.exit(0));
