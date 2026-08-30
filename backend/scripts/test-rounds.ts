import { prisma } from '../src/prisma';

async function testRoundsBug() {
  console.log('Testing rounds initialization...');

  // 1. Create a dummy drive in setup mode
  const drive = await prisma.drive.create({
    data: { date: new Date(), driveStatus: 'setup' }
  });
  console.log('Created drive:', drive.id);

  // 2. Create role
  const role = await prisma.role.create({
    data: { driveId: drive.id, name: 'Test Role' }
  });
  console.log('Created role:', role.id);

  // 3. Try to provision rounds using the fetch call (simulated backend handler)
  try {
    const round1 = await prisma.round.create({
      data: { driveId: drive.id, roleId: role.id, roundNumber: 1, name: 'Technical', isFinal: false }
    });
    console.log('Round 1 success:', round1.id);
  } catch (e: any) {
    console.log('Round 1 failed:', e.message);
  }

  try {
    const round2 = await prisma.round.create({
      data: { driveId: drive.id, roleId: role.id, roundNumber: 2, name: 'HR', isFinal: true }
    });
    console.log('Round 2 success:', round2.id);
  } catch (e: any) {
    console.log('Round 2 failed:', e.message);
  }

  // Cleanup
  await prisma.drive.delete({ where: { id: drive.id } });
  console.log('Test completed and cleaned up.');
}

testRoundsBug().catch(console.error);
