const fs = require('fs');
const path = require('path');

let code = fs.readFileSync(path.join(__dirname, '../src/controllers/setup.controller.ts'), 'utf-8');

// 1. Replace checkDriveLive definition with checkDriveNotLiveOrEnded and checkDriveNotEnded
const newGuards = `
const checkDriveNotLiveOrEnded = async (driveId: string) => {
  const drive = await prisma.drive.findUnique({ where: { id: driveId } });
  if (!drive || drive.driveStatus !== 'setup') {
    throw new Error('Drive is no longer in setup phase. Operation forbidden.');
  }
};

const checkDriveNotEnded = async (driveId: string) => {
  const drive = await prisma.drive.findUnique({ where: { id: driveId } });
  if (!drive || drive.driveStatus === 'ended') {
    throw new Error('Drive has ended. Operation forbidden.');
  }
  return drive;
};

const handleAdditiveSync = async (driveId: string) => {
  const drive = await prisma.drive.findUnique({ where: { id: driveId } });
  if (drive?.driveStatus === 'live') {
    await actionService.applyAdditiveStateDiff(driveId);
  }
};
`;
code = code.replace(/const checkDriveLive = async \(driveId: string\) => \{[\s\S]*?\};\n/, newGuards);

// 2. Add actionService import if not there
if (!code.includes("import { actionService }")) {
    code = code.replace("import { prisma } from '../prisma';", "import { prisma } from '../prisma';\nimport { actionService } from '../services/action.service';");
}

// 3. Replace await checkDriveLive(...) with await checkDriveNotLiveOrEnded(...) in createRole, updateRole, createStaff
code = code.replace(/(export const createRole[\s\S]*?^ {4})await checkDriveLive\(driveId\);/gm, '$1await checkDriveNotLiveOrEnded(driveId);');
code = code.replace(/(export const updateRole[\s\S]*?^ {4})await checkDriveLive\(driveId\);/gm, '$1await checkDriveNotLiveOrEnded(driveId);');
code = code.replace(/(export const createStaff[\s\S]*?^ {4})await checkDriveLive\(driveId\);/gm, '$1await checkDriveNotLiveOrEnded(driveId);');

// 4. update syncRounds
code = code.replace(/(export const syncRounds = async \(req: Request, res: Response\) => \{[\s\S]*?\n\};)/g, (match) => {
    let body = match;
    body = body.replace('await checkDriveLive(driveId);', 'await checkDriveNotEnded(driveId);');
    body = body.replace(/if \(existing\.length > rounds\.length\) \{[\s\S]*?\n {4}\}/, `if (existing.length > rounds.length) {
      throw new Error('Deletion of existing rounds is forbidden during or after the setup phase.');
    }`);
    body = body.replace(/return res\.status\(200\)\.json\(\{ success: true, data: newRounds \}\);/, 
                  'await handleAdditiveSync(driveId);\n    return res.status(200).json({ success: true, data: newRounds });');
    return body;
});

// 5. update syncPanels
code = code.replace(/(export const syncPanels = async \(req: Request, res: Response\) => \{[\s\S]*?\n\};)/g, (match) => {
    let body = match;
    body = body.replace('await checkDriveLive(driveId);', 'await checkDriveNotEnded(driveId);');
    body = body.replace(/if \(existing\.length > panels\.length\) \{[\s\S]*?\n {4}\}/, `if (existing.length > panels.length) {
      throw new Error('Deletion of existing panels is forbidden during or after the setup phase.');
    }`);
    body = body.replace(/return res\.status\(200\)\.json\(\{ success: true, data: newPanels \}\);/, 
                  'await handleAdditiveSync(driveId);\n    return res.status(200).json({ success: true, data: newPanels });');
    return body;
});

// 6. update createRound, createPanel, bulkImportStudents, createInterviewersBulk
['createRound', 'createPanel', 'bulkImportStudents', 'createInterviewersBulk'].forEach(fn => {
    const regex = new RegExp(`(export const ${fn} = async \\(req: Request, res: Response\\) => \\{[\\s\\S]*?\\n\\};)`, 'g');
    code = code.replace(regex, (match) => {
        let body = match;
        body = body.replace('await checkDriveLive(driveId);', 'await checkDriveNotEnded(driveId);');
        body = body.replace(/(return res\.status\(20[01]\)\.json\(\{.*?\}\);)/, 
                      'await handleAdditiveSync(driveId);\n    $1');
        return body;
    });
});

fs.writeFileSync(path.join(__dirname, '../src/controllers/setup.controller.ts'), code, 'utf-8');
console.log("Updated setup.controller.ts");
