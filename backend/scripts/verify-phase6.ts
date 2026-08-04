
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const API_URL = 'http://localhost:3001/api';

async function verify() {
  console.log('=== SECURITY FIX VERIFICATION (Phase 6) ===');
  
  // 1. Attempt interviewer login with mismatching panelId
  console.log('1. Interviewer Login (Panel Scoping Fix)');
  try {
    const loginRes = await fetch(`${API_URL}/auth/interviewer/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Interviewer A',
        password: 'password123',
        panelId: 'fake-panel-123'
      })
    }).then(r => r.json()) as any;
    console.log('Login Response:', loginRes);
    const token = loginRes.token;
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(atob(base64).split('').map(function(c) {
        return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
    }).join(''));
    console.log('JWT Payload:', JSON.parse(jsonPayload));
  } catch (err: any) {
    console.error('Login Failed:', err.message);
  }

  // Find panel IDs for later
  const panels = await prisma.panel.findMany({ include: { interviewer: true } });
  const panelA = panels.find(p => p.label === 'Panel A (Technical)');
  const panelB = panels.find(p => p.label === 'Panel B (HR)');

  // Coordinator login
  let coordToken = '';
  try {
    const res = await fetch(`${API_URL}/auth/staff/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'coord@test.com', password: 'password123' })
    }).then(r => r.json()) as any;
    console.log('Coord login:', res);
    coordToken = res.token;
  } catch (err) {}

  // SPC login
  let spcToken = '';
  try {
    const res = await fetch(`${API_URL}/auth/staff/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'spc@test.com', password: 'password123' })
    }).then(r => r.json()) as any;
    spcToken = res.token;
  } catch (err) {}

  // 6. Setup-Phase Additions
  console.log('\n=== SETUP-PHASE ADDITIONS ===');
  console.log('1. Bulk interviewer creation');
  try {
    const res = await fetch(`${API_URL}/setup/interviewers/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${coordToken}` },
      body: JSON.stringify({
        interviewers: [
          { driveId: panelA?.driveId, name: 'Interviewer C', company: 'Google', password: 'pw' },
          { driveId: panelA?.driveId, name: 'Interviewer D', company: 'Meta', password: 'pw' },
          { driveId: panelA?.driveId, name: 'Interviewer E', company: 'Amazon', password: 'pw' }
        ]
      })
    }).then(r => r.json()) as any;
    console.log('Response:', res);
  } catch (err: any) {
    console.log('Failed:', err.message);
  }

  console.log('\n2. bulkImportStudents with CSV format');
  try {
    const res = await fetch(`${API_URL}/setup/students/bulk?format=csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${coordToken}` },
      body: JSON.stringify({
        driveId: panelA?.driveId,
        students: [
          { rollNo: '101', name: 'S1', roleId: panelA?.roleId, currentRoundId: panelA?.roundId },
          { rollNo: '102', name: 'S2', roleId: panelA?.roleId, currentRoundId: panelA?.roundId }
        ]
      })
    }).then(r => r.text()) as any;
    console.log('CSV Output:', res);
  } catch (err: any) {
    console.log('Failed:', err.message);
  }

  console.log('\nVerification script finished.');
  process.exit(0);
}

verify().catch(console.error);
