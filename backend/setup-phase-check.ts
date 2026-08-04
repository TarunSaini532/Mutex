import request from 'supertest';
const app = 'http://localhost:3001';
import { prisma } from './src/prisma';
import jwt from 'jsonwebtoken';

async function main() {
  console.log('--- STARTING SETUP PHASE CHECKS ---');

  const drive = await prisma.drive.findFirst();
  const role = await prisma.role.findFirst({ where: { driveId: drive?.id } });
  const round = await prisma.round.findFirst({ where: { driveId: drive?.id } });
  const coord = await prisma.staffUser.findFirst({ where: { role: 'coordinator' } });
  
  const token = jwt.sign({ role: 'coordinator', email: coord?.email }, process.env.JWT_SECRET || 'supersecret');

  console.log(`[Check 1] Bulk Import Interviewers`);
  const interviewers = [
    { driveId: drive?.id, name: 'Test Interviewer 1', company: 'Test Co', password: 'password123' },
    { driveId: drive?.id, name: 'Test Interviewer 2', company: 'Test Co', password: 'password123' }
  ];

  const intRes = await request(app).post('/api/setup/interviewers/bulk')
    .set('Authorization', `Bearer ${token}`)
    .send({ interviewers });
  console.log(`- API Status: ${intRes.status}`);
  
  const createdInterviewers = await prisma.interviewer.findMany({ where: { name: { startsWith: 'Test Interviewer' } } });
  console.log(`- DB Count: ${createdInterviewers.length}`);

  console.log(`[Check 2] Bulk Import Students`);
  const students = [
    { rollNo: '99TEST01', name: 'Test Student 1', roleId: role?.id, currentRoundId: round?.id },
    { rollNo: '99TEST02', name: 'Test Student 2', roleId: role?.id, currentRoundId: round?.id }
  ];

  const stuRes = await request(app).post('/api/setup/students/bulk')
    .set('Authorization', `Bearer ${token}`)
    .send({ students });
  console.log(`- API Status: ${stuRes.status}`);
  
  const createdStudents = await prisma.student.findMany({ where: { rollNo: { startsWith: '99TEST' } } });
  console.log(`- DB Count: ${createdStudents.length}`);

}

main().catch(console.error).finally(() => prisma.$disconnect());
