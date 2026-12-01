import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const API_URL = 'http://localhost:3001/api';

async function verifyAI() {
  console.log('=== AI SUMMARY VERIFICATION ===');

  // Find a drive ID to end
  const drive = await prisma.drive.findFirst();
  if (!drive) {
    console.log('No drive found');
    return;
  }
  
  console.log(`Using Drive ID: ${drive.id}`);
  
  // Coordinator login
  let coordToken = '';
  try {
    const res = await fetch(`${API_URL}/auth/staff/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'coord@chitkara.edu.in', password: 'password123' })
    }).then(r => r.json()) as any;
    coordToken = res.token;
  } catch (err) {}

  if (!coordToken) {
    console.log('Coordinator login failed');
    return;
  }

  console.log('Coordinator token retrieved.');

  // Create sample review for a student in this drive
  const student = await prisma.student.findFirst({ where: { status: 'shortlisted' } }) || await prisma.student.findFirst();
  if (student) {
    await prisma.review.create({
      data: {
        studentId: student.id,
        driveId: drive.id,
        roundId: student.currentRoundId || '',
        interviewerId: (await prisma.interviewer.findFirst())?.id || '',
        panelId: (await prisma.panel.findFirst())?.id || '',
        notes: 'Great technical skills, very strong at algorithms.',
        tags: ['strong technical', 'good communication']
      }
    });
    console.log(`Created sample review for student: ${student.rollNo}`);
  }
  
  // Call end drive API
  console.log('Concluding drive to trigger AI Summary job...');
  try {
    const res = await fetch(`${API_URL}/setup/drives/${drive.id}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${coordToken}` },
      body: JSON.stringify({ driveStatus: 'ended' })
    }).then(r => r.json()) as any;
    console.log('End Drive Response:', res);
  } catch (err: any) {
    console.log('End Drive Failed:', err.message);
  }

  // Wait a few seconds for the background job to finish
  console.log('Waiting for background job to finish...');
  await new Promise(r => setTimeout(r, 5000));

  // Check drive summary
  if (student) {
    const summaries = await prisma.driveSummary.findMany({
      where: { driveId: drive.id }
    });
    console.log(`Total summaries generated: ${summaries.length}`);
    if (summaries.length > 0) {
      console.log('Sample summary content:', summaries[0].content);
    }
  }

  console.log('Verification finished.');
  process.exit(0);
}

verifyAI().catch(console.error);
