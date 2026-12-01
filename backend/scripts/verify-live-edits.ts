import dotenv from 'dotenv';
dotenv.config();

import { PrismaClient } from '@prisma/client';
import * as jwt from 'jsonwebtoken';

const prisma = new PrismaClient();

async function run() {
  let drive = await prisma.drive.findFirst({ where: { driveStatus: 'live' } });
  if (!drive) {
    drive = await prisma.drive.create({
      data: {
        date: new Date(),
        driveStatus: 'live'
      }
    });
  }

  let role = await prisma.role.findFirst({ where: { driveId: drive.id } });
  if (!role) {
    role = await prisma.role.create({
      data: { name: 'Test Role', driveId: drive.id }
    });
  }

  const token = jwt.sign({ role: 'coordinator' }, process.env.JWT_SECRET || 'supersecret');
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };

  console.log('--- DB Round Action ---');
  const res1 = await fetch('http://localhost:3001/api/setup/rounds', {
    method: 'POST', headers,
    body: JSON.stringify({ driveId: drive.id, roleId: role.id, roundNumber: 1, name: 'Live Tech Round', isFinal: false })
  });
  console.log(await res1.json());

  const round = await prisma.round.findFirst({ where: { driveId: drive.id } });

  console.log('--- DB Panel Action ---');
  const res2 = await fetch('http://localhost:3001/api/setup/panels', {
    method: 'POST', headers,
    body: JSON.stringify({ driveId: drive.id, roleId: role.id, roundId: round?.id, label: 'Live Tech-1' })
  });
  console.log(await res2.json());

  console.log('--- DB Student Action ---');
  const studentsPayload = [{
    rollNo: '21BCS999',
    name: 'Straggler Bob',
    email: 'bob@example.com',
    supersetId: 'SUP-12345',
    roleId: role.id,
    currentRoundId: round?.id
  }];

  const res3 = await fetch('http://localhost:3001/api/setup/students/bulk', {
    method: 'POST', headers,
    body: JSON.stringify({ driveId: drive.id, students: studentsPayload })
  });
  console.log(await res3.json());

  const student = await prisma.student.findFirst({ where: { rollNo: '21BCS999' } });
  console.log('\n--- DB Student Row ---');
  console.log(student);

  const logs = await prisma.auditLog.findMany({
    where: { action: { in: ['add_round', 'add_panel', 'add_student'] }, ts: { gte: drive.date } },
    orderBy: { ts: 'asc' }
  });
  console.log('\n--- DB AuditLog Rows ---');
  console.log(logs);

  process.exit(0);
}

run();
