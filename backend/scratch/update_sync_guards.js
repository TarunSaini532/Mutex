const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../src/controllers/setup.controller.ts');
let code = fs.readFileSync(filePath, 'utf-8');

// Update syncRounds
code = code.replace(/export const syncRounds = async \(req: Request, res: Response\) => \{[\s\S]*?if \(existing\.length > rounds\.length\) \{[\s\S]*?throw new Error\('Deletion of existing rounds is forbidden during or after the setup phase\.'\);\s*\}\s*await handleAdditiveSync\(driveId\);\s*return res\.status\(200\)\.json\(\{ success: true, data: newRounds \}\);/g, (match) => {
  return match.replace(/if \(i < existing\.length\) \{[\s\S]*?newRounds\.push\(r\);\s*\}/, `if (i < existing.length) {
        const existingRound = existing[i];
        const drive = await prisma.drive.findUnique({ where: { id: driveId } });
        if (drive?.driveStatus === 'live') {
           if (existingRound.name !== name || existingRound.isFinal !== isFinal || existingRound.roundNumber !== roundNumber) {
              throw new Error('Modifying existing rounds is forbidden while the drive is live.');
           }
        }
        // Update in-place to preserve ID for panels
        const r = await prisma.round.update({
          where: { id: existing[i].id },
          data: { name, isFinal, roundNumber }
        });
        newRounds.push(r);
      }`);
});

// Update syncPanels
code = code.replace(/export const syncPanels = async \(req: Request, res: Response\) => \{[\s\S]*?if \(existing\.length > panels\.length\) \{[\s\S]*?throw new Error\('Deletion of existing panels is forbidden during or after the setup phase\.'\);\s*\}\s*await handleAdditiveSync\(driveId\);\s*return res\.status\(200\)\.json\(\{ success: true, data: newPanels \}\);/g, (match) => {
  return match.replace(/if \(i < existing\.length\) \{[\s\S]*?newPanels\.push\(pnl\);\s*\}/, `if (i < existing.length) {
        const existingPanel = existing[i];
        const drive = await prisma.drive.findUnique({ where: { id: driveId } });
        if (drive?.driveStatus === 'live') {
           if (existingPanel.label !== p.label || existingPanel.roundId !== p.roundId) {
              throw new Error('Modifying existing panels is forbidden while the drive is live.');
           }
        }
        // Update in-place to preserve interviewerId mapping
        const pnl = await prisma.panel.update({
          where: { id: existing[i].id },
          data: { roundId: p.roundId, label: p.label }
        });
        newPanels.push(pnl);
      }`);
});


fs.writeFileSync(filePath, code, 'utf-8');
console.log("Updated syncRounds and syncPanels to strictly block modification while live");
