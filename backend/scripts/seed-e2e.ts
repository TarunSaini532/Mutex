import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

if (process.env.NODE_ENV === 'production') {
  console.error('FATAL: Seeding dummy credentials is forbidden in production environment.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  // Clean up existing
  await prisma.student.deleteMany({});
  await prisma.staffUser.deleteMany({});
  await prisma.drive.deleteMany({});
  
  // 1. Create a Drive with a Panel
  const drive = await prisma.drive.create({
    data: {
      date: new Date(),
      driveStatus: 'live',
      panels: {
        create: [
          { label: 'Panel A (Technical)', status: 'idle', active: true },
          { label: 'Panel B (HR)', status: 'busy', active: true, currentStudentId: '21BCS100' }
        ]
      }
    },
    include: {
      panels: true
    }
  });

  const techPanel = drive.panels.find(p => p.label === 'Panel A (Technical)');

  // 2. Create Coordinator
  const coordHash = await bcrypt.hash('password123', 10);
  await prisma.staffUser.create({
    data: {
      email: 'coord@chitkara.edu.in',
      passwordHash: coordHash,
      role: 'coordinator',
    }
  });
  console.log('Created coordinator: coord@chitkara.edu.in / password123');

  // 3. Create SPC assigned to Panel A
  const spcHash = await bcrypt.hash('password123', 10);
  await prisma.staffUser.create({
    data: {
      email: 'spc@chitkara.edu.in',
      passwordHash: spcHash,
      role: 'spc',
      assignedPanelId: techPanel?.id
    }
  });
  console.log(`Created SPC: spc@chitkara.edu.in / password123 assigned to Panel A`);
  
  // Create a Role for Students
  const role = await prisma.role.create({
    data: {
      driveId: drive.id,
      name: 'Software Engineer'
    }
  });

  const round = await prisma.round.create({
    data: {
      driveId: drive.id,
      roleId: role.id,
      roundNumber: 1,
      name: 'Technical Round'
    }
  });

  // Assign panels to this role and round
  await prisma.panel.updateMany({
    where: { driveId: drive.id },
    data: { roleId: role.id, roundId: round.id }
  });

  // 4. Create Students
  const pinHash = await bcrypt.hash('123456', 10);
  await prisma.student.create({
    data: {
      id: '21BCS101', // Setting ID to match RollNo for easier assertions
      rollNo: '21BCS101',
      name: 'Alice Johnson',
      status: 'waiting',
      oaStatus: 'passed',
      roleId: role.id,
      currentRoundId: round.id,
      credential: {
        create: {
          passwordHash: pinHash
        }
      }
    }
  });

  await prisma.student.create({
    data: {
      id: '21BCS100', // Setting ID to match RollNo for easier assertions
      rollNo: '21BCS100',
      name: 'Bob Smith',
      status: 'in_progress',
      roleId: role.id,
      currentPanelId: drive.panels.find(p => p.label === 'Panel B (HR)')?.id,
      oaStatus: 'passed',
      currentRoundId: round.id,
      credential: {
        create: {
          passwordHash: pinHash
        }
      }
    }
  });

  console.log('Created students.');

  // Create Interviewer
  const interviewerHash = await bcrypt.hash('password123', 10);
  const interviewerA = await prisma.interviewer.create({
    data: {
      driveId: drive.id,
      name: 'Interviewer A',
      company: 'Tech Corp',
      credentialHash: interviewerHash,
      eligibilities: {
        create: [{ roleId: role.id, roundId: null }]
      }
    }
  });

  const interviewerB = await prisma.interviewer.create({
    data: {
      driveId: drive.id,
      name: 'Interviewer B',
      company: 'Tech Corp',
      credentialHash: interviewerHash,
      eligibilities: {
        create: [{ roleId: role.id, roundId: null }]
      }
    }
  });

  // Assign Interviewer A to Tech Panel
  await prisma.panel.update({
    where: { id: techPanel?.id },
    data: { interviewerId: interviewerA.id }
  });

  console.log('Created interviewers. E2E DB seed complete.');
  // 5. Rebuild Redis state so queues are populated
  const { actionService } = require('../src/services/action.service');
  await actionService.rebuildRedisState();
  console.log('Redis state rebuilt.');
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    const { redis } = require('../src/redis');
    await redis.quit();
  });
