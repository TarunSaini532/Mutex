const fs = require('fs');

const jwt = require('jsonwebtoken');

async function run() {
  const apiUrl = 'http://localhost:3001/api';
  console.log("Starting real E2E backend integration test for round/panel mapping...");

  // 1. Generate JWT Token directly (assuming local dev secret is known or just "secret")
  // You might need to check your .env, but for the integration test let's try common ones if "secret" fails.
  const token = jwt.sign({ id: 'coord123', email: 'coord@test.com', role: 'coordinator' }, 'supersecret');
  
  const headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` };

  // 2. Initialize Drive
  const driveRes = await fetch(`${apiUrl}/setup/drives`, { method: 'POST', headers, body: JSON.stringify({ date: new Date().toISOString() }) });
  const driveJson = await driveRes.json();
  console.log("Drive Res:", driveJson);
  const driveId = driveJson.data?.id;
  if (!driveId) throw new Error("Failed to create drive");

  // 3. Create Role
  console.log("Creating role...");
  const roleRes = await fetch(`${apiUrl}/setup/roles`, { method: 'POST', headers, body: JSON.stringify({ driveId, name: 'SDE' }) });
  const roleId = (await roleRes.json()).data.id;

  // 4. Create 3 Rounds (Sync)
  const initialRoundsConfig = [
    { name: 'Technical', isFinal: false, panelCount: 1 },
    { name: 'HR', isFinal: false, panelCount: 1 },
    { name: 'Managerial', isFinal: true, panelCount: 1 }
  ];
  console.log("Provisioning 3 rounds to backend:", initialRoundsConfig.map(r => r.name));
  const roundsRes = await fetch(`${apiUrl}/setup/drives/${driveId}/rounds`, {
    method: 'PUT', headers, body: JSON.stringify({ roleId, rounds: initialRoundsConfig })
  });
  const createdRounds = (await roundsRes.json()).data;
  console.log("Backend returned createdRounds (persisted IDs):");
  createdRounds.forEach((r, i) => console.log(`  [${i}] ${r.name}: ${r.id}`));

  // 5. User UI Actions: changes panel counts, navigates back, and DELETES 'HR' round without clicking sync
  // so roundsConfig is locally updated, but createdRounds remains stale!
  console.log("\n--- UI SIMULATION: Mid-array deletion without re-sync ---");
  let currentRoundsConfig = [...initialRoundsConfig];
  currentRoundsConfig[0].panelCount = 3; // Technical
  currentRoundsConfig[1].panelCount = 1; // HR
  currentRoundsConfig[2].panelCount = 2; // Managerial
  
  // Deleting HR (index 1)
  currentRoundsConfig = currentRoundsConfig.filter((_, idx) => idx !== 1);
  console.log("Local roundsConfig is now length 2:", currentRoundsConfig.map(r => `${r.name} (count: ${r.panelCount})`));
  console.log("Stale createdRounds is still length 3");

  // 6. User clicks 'Create Panels' in UI
  const generatedPanels = [];
  for (let i = 0; i < currentRoundsConfig.length; i++) {
    // NEW LOGIC: Match by name
    const roundId = createdRounds.find(r => r.name === currentRoundsConfig[i].name)?.id;
    const count = currentRoundsConfig[i].panelCount || 1;
    
    if (!roundId) continue;
    for (let j = 0; j < count; j++) {
      generatedPanels.push({ label: `${currentRoundsConfig[i].name} - Panel ${j + 1}`, roundId });
    }
  }

  console.log("\nSending generatedPanels payload to backend...");
  console.log(JSON.stringify(generatedPanels, null, 2));

  const panelsRes = await fetch(`${apiUrl}/setup/drives/${driveId}/panels`, {
    method: 'PUT', headers, body: JSON.stringify({ roleId, panels: generatedPanels })
  });
  
  const createdPanels = (await panelsRes.json()).data;
  
  // Verify correct association
  console.log("\n--- VERIFICATION RESULT ---");
  console.log("Backend created panels mapped to Round IDs:");
  createdPanels.forEach(p => {
    const roundName = createdRounds.find(r => r.id === p.roundId)?.name;
    console.log(`Panel '${p.label}' -> Round '${roundName}' (ID: ${p.roundId})`);
  });

  const technicalPanels = createdPanels.filter(p => p.roundId === createdRounds.find(r => r.name === 'Technical').id);
  const managerialPanels = createdPanels.filter(p => p.roundId === createdRounds.find(r => r.name === 'Managerial').id);
  const hrPanels = createdPanels.filter(p => p.roundId === createdRounds.find(r => r.name === 'HR').id);

  console.log(`\nSummary counts in DB:`);
  console.log(`Technical: ${technicalPanels.length} (Expected: 3)`);
  console.log(`HR: ${hrPanels.length} (Expected: 0)`);
  console.log(`Managerial: ${managerialPanels.length} (Expected: 2)`);
  
  if (technicalPanels.length === 3 && hrPanels.length === 0 && managerialPanels.length === 2) {
    console.log("\n✅ Test Passed: Panels correctly mapped to IDs via name despite local array index mismatch.");
  } else {
    console.error("\n❌ Test Failed: Panel counts incorrect.");
  }
}

run().catch(console.error);
