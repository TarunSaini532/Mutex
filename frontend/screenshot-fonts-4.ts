import { chromium } from 'playwright';
import path from 'path';
import { PrismaClient } from '../backend/node_modules/@prisma/client';
import bcrypt from '../backend/node_modules/bcryptjs';

const prisma = new PrismaClient();

async function run() {
  const browser = await chromium.launch();
  const artifactsDir = 'C:\\Users\\tarun\\.gemini\\antigravity-ide\\brain\\0acd36eb-2795-422b-940f-5439ecfc5213';

  // 1. Setup DB state
  const drive = await prisma.drive.findFirst();
  const role = await prisma.role.findFirst();
  const round = await prisma.round.findFirst();
  const hash = await bcrypt.hash('password123', 10);
  
  let int = await prisma.interviewer.findFirst({ where: { name: 'Playwright Interviewer' } });
  if (!int) {
    int = await prisma.interviewer.create({
      data: {
        id: 'playwright-int',
        name: 'Playwright Interviewer',
        company: 'Test Co',
        credentialHash: hash,
        driveId: drive.id,
      }
    });
  }

  let panel = await prisma.panel.findFirst({ where: { interviewerId: int.id } });
  if (!panel) {
    panel = await prisma.panel.create({
      data: {
        id: 'playwright-panel',
        label: 'Playwright Panel',
        status: 'idle',
        interviewerId: int.id,
        driveId: drive.id,
        roleId: role.id,
        roundId: round.id,
        active: true,
      }
    });
  }
  
  let student = await prisma.student.findFirst({ where: { rollNo: '21BCS999' } });
  if (!student) {
    student = await prisma.student.create({
      data: {
        rollNo: '21BCS999',
        name: 'Playwright Student',
        status: 'waiting',
        roleId: role.id,
        currentRoundId: round.id,
        credential: { create: { passwordHash: hash } }
      }
    });
  }

  // 1. Interviewer Screenshot
  const contextInt = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageInt = await contextInt.newPage();
  await pageInt.goto('http://localhost:3000/interviewer/login');
  await pageInt.fill('input[type="text"]', 'Playwright Interviewer');
  await pageInt.fill('input[type="password"]', 'password123');
  await pageInt.click('button[type="submit"]');
  await pageInt.waitForURL('**/interviewer');
  await pageInt.waitForTimeout(2000);
  await pageInt.screenshot({ path: path.join(artifactsDir, 'interviewer_dashboard.png') });
  await contextInt.close();
  console.log('Saved Interviewer screenshot');

  // 2. Student Screenshot
  const contextStud = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageStud = await contextStud.newPage();
  await pageStud.goto('http://localhost:3000/login');
  await pageStud.fill('input[type="text"]', '21BCS999');
  await pageStud.fill('input[type="password"]', 'password123');
  await pageStud.click('button:has-text("Enter Portal")');
  await pageStud.waitForURL('**/student');
  await pageStud.waitForTimeout(2000);
  await pageStud.screenshot({ path: path.join(artifactsDir, 'student_dashboard.png') });
  await contextStud.close();
  console.log('Saved Student screenshot');

  await browser.close();
  await prisma.$disconnect();
}

run().catch(console.error);
