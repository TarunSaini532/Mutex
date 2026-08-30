const API = 'http://localhost:3001/api';

async function run() {
  console.log('--- UI Workflow Simulation ---');
  
  // 1. Login
  const loginRes = await fetch(`${API}/auth/staff/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'coord@chitkara.edu.in', password: 'password123' })
  });
  const loginData = await loginRes.json();
  const token = loginData.token;
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  // Clear drives first
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  await prisma.drive.deleteMany({});

  // 2. Create two setup drives back-to-back
  console.log('\n[Action] Clicking New Drive (Drive 1)');
  let res = await fetch(`${API}/setup/drives`, { method: 'POST', headers, body: JSON.stringify({ date: new Date() }) });
  const drive1 = await res.json();
  console.log('Result:', drive1.success ? `Created Drive 1 (Status: ${drive1.data.driveStatus})` : drive1.error);

  console.log('\n[Action] Clicking New Drive (Drive 2)');
  res = await fetch(`${API}/setup/drives`, { method: 'POST', headers, body: JSON.stringify({ date: new Date() }) });
  const drive2 = await res.json();
  console.log('Result:', drive2.success ? `Created Drive 2 (Status: ${drive2.data.driveStatus})` : drive2.error);

  // 3. Go live on one drive
  const roleRes = await fetch(`${API}/setup/roles`, { method: 'POST', headers, body: JSON.stringify({ driveId: drive1.data.id, name: 'SDE' }) });
  const role = await roleRes.json();
  
  const roundRes = await fetch(`${API}/setup/rounds`, { method: 'POST', headers, body: JSON.stringify({ driveId: drive1.data.id, roleId: role.data.id, roundNumber: 1, name: 'Tech 1', isFinal: true }) });
  const round = await roundRes.json();

  const intRes = await fetch(`${API}/setup/interviewers/bulk`, { method: 'POST', headers, body: JSON.stringify({ driveId: drive1.data.id, interviewers: [{ driveId: drive1.data.id, name: 'Int1', company: 'Mutex', password: 'pass', panelId: null }] }) });
  const interviewersData = await intRes.json();
  const intId = interviewersData.data[0].id;

  const panelRes = await fetch(`${API}/setup/panels`, { method: 'POST', headers, body: JSON.stringify({ driveId: drive1.data.id, roleId: role.data.id, roundId: round.data.id, interviewerId: intId, label: 'P1' }) });
  const panel = await panelRes.json();

  // now re-assign panel to interviewer
  await fetch(`${API}/setup/interviewers/bulk`, { method: 'POST', headers, body: JSON.stringify({ driveId: drive1.data.id, interviewers: [{ driveId: drive1.data.id, name: 'Int1', company: 'Mutex', password: 'pass', panelId: panel.data.id }] }) });

  console.log('\n[Action] Clicking Go Live on Drive 1');
  res = await fetch(`${API}/setup/drives/${drive1.data.id}/status`, { method: 'PUT', headers, body: JSON.stringify({ driveStatus: 'live' }) });
  const goLive = await res.json();
  console.log('Result:', goLive.success ? `Success! Status is now: ${goLive.data.driveStatus}` : goLive.error);

  // 4. Try creating a third drive while Drive 1 is live
  console.log('\n[Action] Clicking New Drive (Drive 3 - while live)');
  res = await fetch(`${API}/setup/drives`, { method: 'POST', headers, body: JSON.stringify({ date: new Date() }) });
  const drive3 = await res.json();
  console.log('Result:', drive3.success ? 'Created Drive 3' : `Blocked: ${drive3.error}`);

  // 5. Add a round and a panel while live (Additive)
  console.log('\n[Action] Adding a new round while LIVE');
  const existingRounds = [round.data];
  const newRound = { roleId: role.data.id, roundNumber: 2, name: 'HR Round', isFinal: true, isNew: true };
  res = await fetch(`${API}/setup/drives/${drive1.data.id}/rounds`, { method: 'PUT', headers, body: JSON.stringify({ rounds: [...existingRounds, newRound] }) });
  const syncRoundResult = await res.json();
  console.log('Result:', syncRoundResult.success ? `Success: Added new round` : syncRoundResult.error);

  // 6. Try to edit an existing round's name while live
  console.log('\n[Action] Editing existing round name while LIVE');
  const editedRounds = [{ ...round.data, name: 'Hacked Tech 1' }, newRound];
  res = await fetch(`${API}/setup/drives/${drive1.data.id}/rounds`, { method: 'PUT', headers, body: JSON.stringify({ rounds: editedRounds }) });
  const editRoundResult = await res.json();
  console.log('Result:', editRoundResult.success ? `Success` : `Blocked: ${editRoundResult.error}`);

  // 7. Check Results tab while Live
  console.log('\n[Action] Viewing Results tab (Live Drive)');
  res = await fetch(`${API}/setup/drives/${drive1.data.id}/results`, { headers });
  const resultsMid = await res.json();
  console.log('Result:', resultsMid.success ? `Fetched ${resultsMid.data.length} students` : resultsMid.error);

  // 8. End the drive
  console.log('\n[Action] Ending Drive 1');
  res = await fetch(`${API}/setup/drives/${drive1.data.id}/status`, { method: 'PUT', headers, body: JSON.stringify({ driveStatus: 'ended' }) });
  const endDrive = await res.json();
  console.log('Result:', endDrive.success ? `Success! Status is now: ${endDrive.data.driveStatus}` : endDrive.error);

  // 9. Check Results tab when Ended
  console.log('\n[Action] Viewing Results tab (Ended Drive)');
  res = await fetch(`${API}/setup/drives/${drive1.data.id}/results`, { headers });
  const resultsEnded = await res.json();
  console.log('Result:', resultsEnded.success ? `Fetched ${resultsEnded.data.length} students` : resultsEnded.error);
}

run().catch(console.error);
