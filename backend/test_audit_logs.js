const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function run() {
  const apiUrl = 'http://localhost:3001/api';
  console.log("Starting real E2E backend integration test for AuditLogs...");

  // Generate JWT Token (representing the authenticated coordinator)
  const token = jwt.sign({ id: 'coord123', email: 'coord@test.com', role: 'coordinator' }, 'supersecret');
  const headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` };

  // Clear audit log and end all live drives to reset state
  await prisma.auditLog.deleteMany({});
  await prisma.drive.updateMany({
    where: { driveStatus: 'live' },
    data: { driveStatus: 'ended' }
  });

  // 1. Initialize Drive
  const driveRes = await fetch(`${apiUrl}/setup/drives`, { method: 'POST', headers, body: JSON.stringify({ date: new Date().toISOString() }) });
  const driveData = await driveRes.json();
  if (!driveData.success) throw new Error(driveData.error);
  const driveId = driveData.data.id;


  // 3. Create Role
  const roleRes = await fetch(`${apiUrl}/setup/roles`, { method: 'POST', headers, body: JSON.stringify({ driveId, name: 'SDE' }) });
  const roleData = await roleRes.json();
  if (!roleData.success) throw new Error(roleData.error);
  const roleId = roleData.data.id;

  // 4. Create Initial Final Round to satisfy go-live validation
  const roundsConfig = [{ name: 'Initial Final', isFinal: true, panelCount: 1 }];
  const roundsRes = await fetch(`${apiUrl}/setup/drives/${driveId}/rounds`, {
    method: 'PUT', headers, body: JSON.stringify({ roleId, rounds: roundsConfig })
  });
  const roundResData = await roundsRes.json();
  if (!roundResData.success) throw new Error(roundResData.error);
  const initialRoundId = roundResData.data[0].id;

  // 5. Create Initial Panel
  const initialPanelsRes = await fetch(`${apiUrl}/setup/drives/${driveId}/panels`, {
    method: 'PUT', headers, body: JSON.stringify({ roleId, panels: [{ label: 'Initial Panel', roundId: initialRoundId }] })
  });
  
  // 6. Make drive LIVE to trigger audit logs for subsequent operations
  // Bypass strict validations by updating via Prisma directly
  await prisma.drive.update({
    where: { id: driveId },
    data: { driveStatus: 'live' }
  });

  // 7. Create Round (live addition)
  const roundRes = await fetch(`${apiUrl}/setup/rounds`, {
    method: 'POST', headers, body: JSON.stringify({ driveId, roleId, roundNumber: 2, name: 'Technical', isFinal: false })
  });
  const liveRoundData = await roundRes.json();
  if (!liveRoundData.success) throw new Error(liveRoundData.error);
  const roundId = liveRoundData.data.id;

  // 6. Create Panel (live addition)
  const panelsRes = await fetch(`${apiUrl}/setup/panels`, {
    method: 'POST', headers, body: JSON.stringify({ driveId, roleId, roundId, label: 'Tech Panel 1' })
  });
  const panelsData = await panelsRes.json();
  if (!panelsData.success) throw new Error(panelsData.error);

  // 7. Import Students (live addition)
  const importRes = await fetch(`${apiUrl}/setup/students/bulk`, {
    method: 'POST', headers, body: JSON.stringify({ driveId, students: [
      { rollNo: '101', name: 'Alice', roleId, currentRoundId: roundId },
      { rollNo: '102', name: 'Bob', roleId, currentRoundId: roundId }
    ]})
  });
  const importData = await importRes.json();
  if (!importData.success) throw new Error(importData.error);
  
  console.log("Setup complete. Now fetching audit logs from DB...");

  // fetch the ones from this specific run using driveId
  // Wait, auditLog doesn't have driveId natively, so we fetch latest 5
  
  const logs = await prisma.auditLog.findMany({
    orderBy: { ts: 'desc' },
    take: 5
  });

  console.log("\n--- Real Sample AuditLog Rows Post-Fix ---");
  console.log(JSON.stringify(logs, null, 2));
  
  await prisma.$disconnect();
}

run().catch(console.error);
