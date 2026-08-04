import request from 'supertest';
const app = 'http://localhost:3001';
import { prisma } from './src/prisma';
import jwt from 'jsonwebtoken';
import { actionService } from './src/services/action.service';

const secret = process.env.JWT_SECRET || 'supersecret';

async function main() {
  console.log('--- STARTING SECURITY CHECKS ---');

  // 1. Interviewer Login Mismatch
  const interviewer = await prisma.interviewer.findFirst({ where: { name: 'Interviewer A' } });
  const assignedPanel = await prisma.panel.findFirst({ where: { interviewerId: interviewer?.id } });
  const otherPanel = await prisma.panel.findFirst({ where: { interviewerId: null } }); 

  console.log(`[Check 1] Attempting login for Interviewer A (${interviewer?.id}) with mismatched panelId: ${otherPanel?.id}`);
  const loginRes = await request(app).post('/api/auth/interviewer/login').send({
    name: 'Interviewer A',
    password: 'password123',
    panelId: otherPanel?.id // Mismatched panel
  });

  if (!loginRes.body.token) {
    console.error('Login failed:', loginRes.body);
    return;
  }

  const token = loginRes.body.token;
  const decoded = jwt.decode(token) as any;
  console.log(`[Check 1 Result] JWT assigned panelId: ${decoded.panelId}, Expected actual assigned panel: ${assignedPanel?.id}`);

  // 2. GET /api/interviewer/current-student override attempt
  console.log(`\n[Check 2] Attempting to fetch current student with override panelId in query: ${otherPanel?.id}`);
  const fetchRes = await request(app)
    .get(`/api/interviewer/current-student?panelId=${otherPanel?.id}`)
    .set('Authorization', `Bearer ${token}`);
  console.log(`[Check 2 Result] Status: ${fetchRes.status}, Body:`, fetchRes.body);

  // 3. Staleness scenario
  const spc = await prisma.staffUser.findFirst({ where: { role: 'spc' } });
  const spcToken = jwt.sign({ id: spc?.id, role: 'spc', assignedPanelId: assignedPanel?.id }, secret);

  const studentA = await prisma.student.findFirst({ where: { name: 'Alice Johnson' } });
  const studentB = await prisma.student.findFirst({ where: { name: 'Bob Smith' } });

  console.log(`\n[Check 3] Simulating Staleness`);
  console.log(`- SPC calls next...`);
  const firstStudentId = await actionService.callNext(assignedPanel?.id!, spc?.id!);
  
  if (firstStudentId) {
    console.log(`- SPC records result for Student A...`);
    await actionService.recordResult(assignedPanel?.id!, firstStudentId, 'pass', 'SPC resolved', 5, [], spc?.id!);
  } else {
    console.log(`- SPC callNext failed, returned null. Skipping recordResult.`);
  }

  console.log(`- SPC calls next again (should be Student B)...`);
  const secondStudentId = await actionService.callNext(assignedPanel?.id!, spc?.id!);

  console.log(`- Interviewer submits review for Student A from stale view...`);
  const reviewRes = await request(app)
    .post('/api/interviewer/reviews')
    .set('Authorization', `Bearer ${token}`)
    .send({
      studentId: studentA?.id, // Stale student ID
      rating: 4,
      notes: 'Stale review'
    });
  
  console.log(`[Check 3 Result] Submission Status: ${reviewRes.status}, Body:`, reviewRes.body);
  const dbReview = await prisma.review.findFirst({ where: { notes: 'Stale review' } });
  console.log(`[Check 3 Result] DB Review attached to student: ${dbReview?.studentId || 'None'}`);

  // 4. markAbsent and park
  console.log(`\n[Check 4] markAbsent and park clearing currentStudentId`);
  const panelStatusBefore = await prisma.panel.findUnique({ where: { id: assignedPanel?.id! } });
  console.log(`- Panel status before park: ${panelStatusBefore?.status}, studentId: ${panelStatusBefore?.currentStudentId}`);
  
  await request(app)
    .post('/api/spc/park')
    .set('Authorization', `Bearer ${spcToken}`)
    .send({ studentId: studentB?.id, panelId: assignedPanel?.id });

  const panelStatusAfterPark = await prisma.panel.findUnique({ where: { id: assignedPanel?.id! } });
  console.log(`- Panel status after park: ${panelStatusAfterPark?.status}, studentId: ${panelStatusAfterPark?.currentStudentId || 'null'}`);

  // 5. JWT spoofing
  console.log(`\n[Check 5] Student JWT spoofing attempt`);
  const studentTokenA = jwt.sign({ id: studentA?.id, role: 'student' }, secret);
  const spoofRes = await request(app)
    .get(`/api/student/${studentB?.id}/status`) 
    .set('Authorization', `Bearer ${studentTokenA}`);
  console.log(`[Check 5 Result] Status: ${spoofRes.status}`);

  // 6. Cross-role routing
  console.log(`\n[Check 6] Cross-role routing access`);
  const coordAccessWithSpc = await request(app)
    .get('/api/coordinator/drives')
    .set('Authorization', `Bearer ${spcToken}`);
  console.log(`- SPC -> Coordinator route status: ${coordAccessWithSpc.status}`);

  const spcAccessWithStudent = await request(app)
    .get('/api/spc/panels')
    .set('Authorization', `Bearer ${studentTokenA}`);
  console.log(`- Student -> SPC route status: ${spcAccessWithStudent.status}`);
}

main().catch(console.error).finally(() => prisma.$disconnect());
