import re

with open('src/controllers/setup.controller.ts', 'r', encoding='utf-8') as f:
    code = f.read()

# 1. Replace checkDriveLive definition with checkDriveNotLiveOrEnded and checkDriveNotEnded
new_guards = """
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
"""
code = re.sub(r'const checkDriveLive = async \(driveId: string\) => \{.*?\};\n', new_guards, code, flags=re.DOTALL)

# 2. Add actionService import if not there
if "import { actionService }" not in code:
    code = code.replace("import { prisma } from '../prisma';", "import { prisma } from '../prisma';\nimport { actionService } from '../services/action.service';")

# 3. Replace await checkDriveLive(...) with await checkDriveNotLiveOrEnded(...) in createRole, updateRole, createStaff
code = re.sub(r'(export const createRole.*?^ {4})await checkDriveLive\(driveId\);', r'\1await checkDriveNotLiveOrEnded(driveId);', code, flags=re.MULTILINE | re.DOTALL)
code = re.sub(r'(export const updateRole.*?^ {4})await checkDriveLive\(driveId\);', r'\1await checkDriveNotLiveOrEnded(driveId);', code, flags=re.MULTILINE | re.DOTALL)
code = re.sub(r'(export const createStaff.*?^ {4})await checkDriveLive\(driveId\);', r'\1await checkDriveNotLiveOrEnded(driveId);', code, flags=re.MULTILINE | re.DOTALL)

# 4. update syncRounds
def sync_rounds_sub(match):
    body = match.group(0)
    body = body.replace('await checkDriveLive(driveId);', 'await checkDriveNotEnded(driveId);')
    body = re.sub(r'if \(existing\.length > rounds\.length\) \{.*?\n {4}\}', r'''if (existing.length > rounds.length) {
      throw new Error('Deletion of existing rounds is forbidden during or after the setup phase.');
    }''', body, flags=re.DOTALL)
    body = re.sub(r'return res\.status\(200\)\.json\(\{ success: true, data: newRounds \}\);', 
                  'await handleAdditiveSync(driveId);\n    return res.status(200).json({ success: true, data: newRounds });', body)
    return body

code = re.sub(r'export const syncRounds = async \(req: Request, res: Response\) => \{.*?\n\};', sync_rounds_sub, code, flags=re.DOTALL)

# 5. update syncPanels
def sync_panels_sub(match):
    body = match.group(0)
    body = body.replace('await checkDriveLive(driveId);', 'await checkDriveNotEnded(driveId);')
    body = re.sub(r'if \(existing\.length > panels\.length\) \{.*?\n {4}\}', r'''if (existing.length > panels.length) {
      throw new Error('Deletion of existing panels is forbidden during or after the setup phase.');
    }''', body, flags=re.DOTALL)
    body = re.sub(r'return res\.status\(200\)\.json\(\{ success: true, data: newPanels \}\);', 
                  'await handleAdditiveSync(driveId);\n    return res.status(200).json({ success: true, data: newPanels });', body)
    return body

code = re.sub(r'export const syncPanels = async \(req: Request, res: Response\) => \{.*?\n\};', sync_panels_sub, code, flags=re.DOTALL)

# 6. update createRound, createPanel, bulkImportStudents, createInterviewersBulk
for fn in ['createRound', 'createPanel', 'bulkImportStudents', 'createInterviewersBulk']:
    def fn_sub(match):
        body = match.group(0)
        body = body.replace('await checkDriveLive(driveId);', 'await checkDriveNotEnded(driveId);')
        body = re.sub(r'(return res\.status\(20[01]\)\.json\(\{.*?\}\);)', 
                      r'await handleAdditiveSync(driveId);\n    \1', body)
        return body
    code = re.sub(rf'export const {fn} = async \(req: Request, res: Response\) => \{{.*?\n\}};', fn_sub, code, flags=re.DOTALL)


with open('src/controllers/setup.controller.ts', 'w', encoding='utf-8') as f:
    f.write(code)

print("Updated setup.controller.ts")
