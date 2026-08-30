

async function testAdditiveLiveEdit() {
  const url = 'http://127.0.0.1:3001';
  let token = '';

  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  await prisma.student.deleteMany({});
  await prisma.panel.deleteMany({});
  await prisma.round.deleteMany({});
  await prisma.role.deleteMany({});
  await prisma.drive.deleteMany({});
  
  // 1. Login
  const loginRes = await fetch(`${url}/api/auth/staff/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'coord@chitkara.edu.in', password: 'password123' })
  });
  const loginData = await loginRes.json();
  if (!loginData.success) throw new Error('Login failed: ' + loginData.error);
  token = loginData.token;
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };

  // 2. Create Drive
  const createDriveRes = await fetch(`${url}/api/setup/drives`, {
    method: 'POST', headers,
    body: JSON.stringify({ date: new Date().toISOString() })
  });
  const driveData = await createDriveRes.json();
  if (!driveData.success) throw new Error('Create drive failed: ' + JSON.stringify(driveData));
  const drive = driveData.data;
  console.log(`Created Drive: ${drive.id}`);

  // 3. Create Role
  const createRoleRes = await fetch(`${url}/api/setup/roles`, {
    method: 'POST', headers,
    body: JSON.stringify({ driveId: drive.id, name: 'Software Engineer' })
  });
  const roleData = await createRoleRes.json();
  if (!roleData.success) throw new Error('Create role failed: ' + JSON.stringify(roleData));
  const role = roleData.data;
  console.log(`Created Role: ${role.id}`);

  // 4. Create Round
  const syncRoundsRes = await fetch(`${url}/api/setup/drives/${drive.id}/rounds`, {
    method: 'PUT', headers,
    body: JSON.stringify({
      roleId: role.id,
      rounds: [
        { name: 'Tech Round', isFinal: true }
      ]
    })
  });
  const rounds = (await syncRoundsRes.json()).data;
  console.log(`Created Round: ${rounds[0].id}`);

  // 5. Create Panel
  const syncPanelsRes = await fetch(`${url}/api/setup/drives/${drive.id}/panels`, {
    method: 'PUT', headers,
    body: JSON.stringify({
      roleId: role.id,
      panels: [
        { label: 'Panel 1', roundId: rounds[0].id }
      ]
    })
  });
  const panels = (await syncPanelsRes.json()).data;
  console.log(`Created Panel: ${panels[0].id}`);

  // 6. Go Live
  const liveRes = await fetch(`${url}/api/setup/drives/${drive.id}/status`, {
    method: 'PUT', headers,
    body: JSON.stringify({ status: 'live' })
  });
  console.log(`Went Live: ${(await liveRes.json()).success}`);

  // 7. Simulate mid-interview student
  const student = await prisma.student.create({
    data: {
      roleId: role.id,
      rollNo: '21BCS101',
      name: 'Test Student',
      status: 'in_progress',
      currentRoundId: rounds[0].id,
      currentPanelId: panels[0].id
    }
  });
  await prisma.panel.update({
    where: { id: panels[0].id },
    data: { status: 'busy' }
  });
  console.log(`Simulated active interview for panel ${panels[0].id}`);
  
  // 8. Add a new round & panel while live!
  const syncRoundsLiveRes = await fetch(`${url}/api/setup/drives/${drive.id}/rounds`, {
    method: 'PUT', headers,
    body: JSON.stringify({
      roleId: role.id,
      rounds: [
        { name: 'Tech Round', isFinal: true },
        { name: 'HR Round', isFinal: false }
      ]
    })
  });
  const newRounds = (await syncRoundsLiveRes.json()).data;
  console.log(`Synced rounds while live. Total rounds: ${newRounds.length}`);

  const syncPanelsLiveRes = await fetch(`${url}/api/setup/drives/${drive.id}/panels`, {
    method: 'PUT', headers,
    body: JSON.stringify({
      roleId: role.id,
      panels: [
        { label: 'Panel 1', roundId: rounds[0].id },
        { label: 'Panel 2', roundId: newRounds[1].id }
      ]
    })
  });
  const newPanels = (await syncPanelsLiveRes.json()).data;
  console.log(`Synced panels while live. Total panels: ${newPanels.length}`);

  // 9. Verify first panel is still busy
  const updatedPanel1 = await prisma.panel.findUnique({ where: { id: panels[0].id } });
  console.log(`Original Panel Status: ${updatedPanel1.status}`);

  if (updatedPanel1.status !== 'busy') {
    throw new Error('Panel status was clobbered by additive sync!');
  } else {
    console.log('SUCCESS! Active panel state was untouched during additive sync.');
  }

}

testAdditiveLiveEdit().catch(console.error);
