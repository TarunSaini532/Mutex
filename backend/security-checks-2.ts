import request from 'supertest';
process.env.NODE_ENV = 'test';
import { app } from './src/server';
import { prisma } from './src/prisma';
import jwt from 'jsonwebtoken';
import { io as Client } from 'socket.io-client';

async function main() {
  console.log('--- STARTING SECURITY CHECKS 2 ---');

  const interviewerUser = await prisma.interviewer.findFirst();
  const tokenInterviewer = jwt.sign({ 
    role: 'interviewer', 
    id: interviewerUser?.id, 
    panelId: interviewerUser?.driveId // just a dummy 
  }, process.env.JWT_SECRET || 'supersecret');

  console.log(`[Check 1] Interviewer attempting to callNext (API endpoint)`);
  const res = await request(app).post('/api/actions/callNext')
    .set('Authorization', `Bearer ${tokenInterviewer}`)
    .send({ panelId: 'some-panel-id' });
  
  console.log(`[Check 1 Result] Status: ${res.status}, Body:`, res.body);


  console.log(`\n[Check 2] Student A attempting to fetch Student B's data (Socket sync:full_state)`);
  const students = await prisma.student.findMany({ take: 2 });
  if (students.length < 2) {
    console.error('Not enough students for test');
    return;
  }
  
  const studentA = students[0];
  const studentB = students[1];

  // Token for Student A
  const tokenStudentA = jwt.sign({
    role: 'student',
    studentId: studentA.id
  }, process.env.JWT_SECRET || 'supersecret');

  const socket = Client('http://localhost:3001', {
    auth: { token: tokenStudentA }
  });

  await new Promise<void>((resolve, reject) => {
    socket.on('connect', () => {
      console.log(`- Socket connected for Student A (${studentA.id})`);
      
      // Request full state, cannot provide Student B's ID in request
      socket.emit('sync:full_state', (response: any) => {
        console.log(`- Server responded to sync:full_state with data for student ID: ${response.data.id}`);
        if (response.data.id === studentA.id) {
          console.log(`[Check 2 Result] Secure: Student A ONLY received Student A's data.`);
        } else {
          console.log(`[Check 2 Result] Insecure: Received different student's data!`);
        }
        socket.disconnect();
        resolve();
      });
    });

    socket.on('connect_error', (err: any) => {
      console.error('- Socket connection error:', err);
      reject(err);
    });
  });

  console.log('--- SECURITY CHECKS 2 COMPLETE ---');
}

main().catch(console.error).finally(() => prisma.$disconnect());
