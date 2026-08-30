import { chromium } from 'playwright';
import path from 'path';
import jwt from '../backend/node_modules/jsonwebtoken';
import { PrismaClient } from '../backend/node_modules/@prisma/client';

const prisma = new PrismaClient();

async function run() {
  const browser = await chromium.launch();
  const artifactsDir = 'C:\\Users\\tarun\\.gemini\\antigravity-ide\\brain\\0acd36eb-2795-422b-940f-5439ecfc5213';

  // Find any active interviewer and student
  const panel = await prisma.panel.findFirst({ where: { active: true, interviewerId: { not: null } } });
  const interviewer = await prisma.interviewer.findUnique({ where: { id: panel!.interviewerId! } });
  
  const student = await prisma.student.findFirst();

  const secret = process.env.JWT_SECRET || 'supersecret';
  
  const intToken = jwt.sign({
    id: interviewer!.id,
    role: 'interviewer',
    interviewerId: interviewer!.id,
    panelId: panel!.id,
  }, secret);

  const stuToken = jwt.sign({
    id: student!.id,
    role: 'student',
    studentId: student!.id,
  }, secret);

  // 1. Interviewer Screenshot
  const contextInt = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageInt = await contextInt.newPage();
  await pageInt.goto('http://localhost:3000'); // Go to home to set storage on same origin
  await pageInt.evaluate(({ t, pId }) => {
    localStorage.setItem('mutex_token', t);
    localStorage.setItem('mutex_store', JSON.stringify({ state: { auth: { token: t, role: 'interviewer', panelId: pId } } }));
  }, { t: intToken, pId: panel!.id });
  await pageInt.goto('http://localhost:3000/interviewer');
  await pageInt.waitForTimeout(2000);
  await pageInt.screenshot({ path: path.join(artifactsDir, 'interviewer_dashboard.png') });
  await contextInt.close();
  console.log('Saved Interviewer screenshot');

  // 2. Student Screenshot
  const contextStud = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageStud = await contextStud.newPage();
  await pageStud.goto('http://localhost:3000'); 
  await pageStud.evaluate(({ t }) => {
    localStorage.setItem('mutex_token', t);
    localStorage.setItem('mutex_store', JSON.stringify({ state: { auth: { token: t, role: 'student' } } }));
  }, { t: stuToken });
  await pageStud.goto('http://localhost:3000/student');
  await pageStud.waitForTimeout(2000);
  await pageStud.screenshot({ path: path.join(artifactsDir, 'student_dashboard.png') });
  await contextStud.close();
  console.log('Saved Student screenshot');

  await browser.close();
  await prisma.$disconnect();
}

run().catch(console.error);
