import { Request, Response } from 'express';
import { prisma } from '../prisma';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { generateDriveSummaries } from '../services/aiSummary.service';
import { actionService } from '../services/action.service';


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

const normalizeDriveName = (name: unknown): string | null => {
  if (typeof name !== 'string') return null;
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const assertRoleInDrive = async (roleId: string, driveId: string) => {
  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) {
    throw new Error('Foreign key constraint failed: roleId does not exist.');
  }
  if (role.driveId !== driveId) {
    throw new Error('Role does not belong to this drive.');
  }
  return role;
};

const assertRoundInDrive = async (roundId: string, driveId: string, roleId?: string) => {
  const round = await prisma.round.findUnique({ where: { id: roundId } });
  if (!round) {
    throw new Error('Foreign key constraint failed: roundId does not exist.');
  }
  if (round.driveId !== driveId) {
    throw new Error('Round does not belong to this drive.');
  }
  if (roleId && round.roleId !== roleId) {
    throw new Error('Round does not belong to the specified role.');
  }
  return round;
};

export const getActiveDrive = async (req: Request, res: Response) => {
  try {
    const activeDrive =
      (await prisma.drive.findFirst({ where: { driveStatus: 'live' } })) ||
      (await prisma.drive.findFirst({ where: { driveStatus: 'setup' }, orderBy: { date: 'desc' } })) ||
      (await prisma.drive.findFirst({ where: { driveStatus: 'ended' }, orderBy: { date: 'desc' } }));
    return res.status(200).json({ success: true, data: activeDrive });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const getAllDrives = async (req: Request, res: Response) => {
  try {
    const drives = await prisma.drive.findMany({
      orderBy: { date: 'desc' },
      include: {
        _count: {
          select: { roles: true, rounds: true, panels: true, interviewers: true }
        },
        roles: {
          include: {
            students: {
              select: {
                id: true,
                rollNo: true,
                name: true,
                email: true,
                supersetId: true,
                status: true,
                oaStatus: true,
                roleId: true,
                currentRoundId: true,
                currentPanelId: true,
              },
              orderBy: { rollNo: 'asc' }
            }
          }
        },
        rounds: {
          orderBy: { roundNumber: 'asc' }
        },
        panels: {
          orderBy: { id: 'asc' },
          include: {
            interviewer: {
              select: { id: true, name: true, company: true }
            },
            round: {
              select: { id: true, name: true, roundNumber: true, isFinal: true }
            },
            role: {
              select: { id: true, name: true }
            }
          }
        },
        interviewers: {
          select: {
            id: true,
            name: true,
            company: true,
            eligibilities: {
              select: { roleId: true, roundId: true }
            }
          }
        }
      }
    });

    const drivesWithStats = drives.map(drive => {
      let totalStudents = 0;
      let shortlistedCount = 0;
      const students: Array<{
        id: string;
        rollNo: string;
        name: string;
        email: string | null;
        supersetId: string | null;
        status: string;
        oaStatus: string;
        roleId: string;
        currentRoundId: string;
        currentPanelId: string | null;
      }> = [];

      drive.roles.forEach(role => {
        totalStudents += role.students.length;
        shortlistedCount += role.students.filter(s => s.status === 'shortlisted').length;
        students.push(...role.students);
      });

      students.sort((a, b) => a.rollNo.localeCompare(b.rollNo));
      const rolesWithoutStudents = drive.roles.map(({ students: _students, ...r }) => r);

      return {
        ...drive,
        roles: rolesWithoutStudents,
        students,
        _count: {
          ...drive._count,
          students: totalStudents,
          shortlisted: shortlistedCount
        }
      };
    });

    return res.status(200).json({ success: true, data: drivesWithStats });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const createDrive = async (req: Request, res: Response) => {
  try {
    const { date, name } = req.body;
    const drive = await prisma.drive.create({
      data: {
        date: date ? new Date(date) : new Date(),
        name: normalizeDriveName(name)
      }
    });
    return res.status(201).json({ success: true, data: drive });
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(400).json({ success: false, error: 'A live drive already exists.' });
    }
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const updateDrive = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { name, date } = req.body;
    await checkDriveNotEnded(id);

    const updateData: { name?: string | null; date?: Date } = {};
    if (name !== undefined) {
      updateData.name = normalizeDriveName(name);
    }
    if (date !== undefined) {
      updateData.date = new Date(date);
    }

    const drive = await prisma.drive.update({
      where: { id },
      data: updateData
    });
    return res.status(200).json({ success: true, data: drive });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const createRole = async (req: Request, res: Response) => {
  try {
    const { driveId, name } = req.body;
    await checkDriveNotLiveOrEnded(driveId);
    const role = await prisma.role.create({
      data: { driveId, name }
    });
    return res.status(201).json({ success: true, data: role });
  } catch (error: any) {
    if (error.code === 'P2003') {
       return res.status(400).json({ success: false, error: 'Foreign key constraint failed: driveId does not exist.' });
    }
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const updateRole = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { name, driveId } = req.body;
    if (!driveId) {
      return res.status(400).json({ success: false, error: 'driveId is required' });
    }
    await checkDriveNotLiveOrEnded(driveId);
    await assertRoleInDrive(id, driveId);
    const role = await prisma.role.update({ where: { id }, data: { name } });
    return res.status(200).json({ success: true, data: role });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const createRound = async (req: Request, res: Response) => {
  try {
    const { driveId, roleId, roundNumber, name, isFinal } = req.body;
    const drive = await checkDriveNotEnded(driveId);
    await assertRoleInDrive(roleId, driveId);
    const round = await prisma.round.create({
      data: { driveId, roleId, roundNumber, name, isFinal }
    });
    if (drive.driveStatus === 'live') {
       await prisma.auditLog.create({
         data: {
           actorType: 'coordinator',
           actorId: (req as any).user?.id,
           action: 'add_round',
           meta: { roundName: name, isFinal }
         }
       });
    }
    await handleAdditiveSync(driveId);
    return res.status(201).json({ success: true, data: round });
  } catch (error: any) {
    if (error.code === 'P2003') {
       return res.status(400).json({ success: false, error: 'Foreign key constraint failed: roleId or driveId does not exist.' });
    }
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const syncRounds = async (req: Request, res: Response) => {
  try {
    const driveId = req.params.driveId as string;
    const { rounds, roleId } = req.body;
    const drive = await checkDriveNotEnded(driveId);
    await assertRoleInDrive(roleId, driveId);
    
    // Fetch existing rounds ordered by roundNumber
    const existing = await prisma.round.findMany({ 
      where: { driveId, roleId }, 
      orderBy: { roundNumber: 'asc' } 
    });
    
    const newRounds = [];
    for (let i = 0; i < rounds.length; i++) {
      const isFinal = rounds[i].isFinal;
      const name = rounds[i].name;
      const roundNumber = i + 1;

      if (i < existing.length) {
        const existingRound = existing[i];
        if (drive.driveStatus === 'live') {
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
      } else {
        const r = await prisma.round.create({
          data: { driveId, roleId, roundNumber, name, isFinal }
        });
        newRounds.push(r);
      }
    }

    // Delete any excess rounds
    if (existing.length > rounds.length) {
      throw new Error('Deletion of existing rounds is forbidden during or after the setup phase.');
    }
    
    await handleAdditiveSync(driveId);
    return res.status(200).json({ success: true, data: newRounds });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const createPanel = async (req: Request, res: Response) => {
  try {
    const { driveId, label, roleId, roundId } = req.body;
    const drive = await checkDriveNotEnded(driveId);
    if (roleId) await assertRoleInDrive(roleId, driveId);
    if (roundId) await assertRoundInDrive(roundId, driveId, roleId || undefined);
    const panel = await prisma.panel.create({
      data: { driveId, label, roleId, roundId }
    });
    if (drive.driveStatus === 'live') {
       await prisma.auditLog.create({
         data: {
           actorType: 'coordinator',
           actorId: (req as any).user?.id,
           action: 'add_panel',
           panelId: panel.id,
           meta: { panelLabel: label }
         }
       });
    }
    await handleAdditiveSync(driveId);
    return res.status(201).json({ success: true, data: panel });
  } catch (error: any) {
    if (error.code === 'P2003') {
       return res.status(400).json({ success: false, error: 'Foreign key constraint failed.' });
    }
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const syncPanels = async (req: Request, res: Response) => {
  try {
    const driveId = req.params.driveId as string;
    const { panels, roleId } = req.body;
    const drive = await checkDriveNotEnded(driveId);
    await assertRoleInDrive(roleId, driveId);

    for (const p of panels) {
      if (p.roundId) {
        await assertRoundInDrive(p.roundId, driveId, roleId);
      }
    }
    
    // Fetch existing panels
    const existing = await prisma.panel.findMany({ 
      where: { driveId, roleId },
      orderBy: { id: 'asc' } 
    });
    
    const newPanels = [];
    for (let i = 0; i < panels.length; i++) {
      const p = panels[i];
      if (i < existing.length) {
        const existingPanel = existing[i];
        if (drive.driveStatus === 'live') {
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
      } else {
        const pnl = await prisma.panel.create({
          data: { driveId, roleId, roundId: p.roundId, label: p.label }
        });
        newPanels.push(pnl);
      }
    }

    if (existing.length > panels.length) {
      throw new Error('Deletion of existing panels is forbidden during or after the setup phase.');
    }
    await handleAdditiveSync(driveId);
    return res.status(200).json({ success: true, data: newPanels });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const bulkImportStudents = async (req: Request, res: Response) => {
  try {
    const { driveId, students } = req.body; // array of { rollNo, name, roleId, currentRoundId }
    if (!driveId) {
      return res.status(400).json({ success: false, error: 'driveId is required' });
    }
    const drive = await checkDriveNotEnded(driveId);

    if (!Array.isArray(students)) {
      return res.status(400).json({ success: false, error: 'Expected students array' });
    }

    const distinctRoleIds = [...new Set(students.map((s: any) => String(s.roleId)))];
    const distinctRoundIds = [...new Set(students.map((s: any) => String(s.currentRoundId)))];
    const [validRoles, validRounds] = await Promise.all([
      prisma.role.findMany({ where: { id: { in: distinctRoleIds } }, select: { id: true, driveId: true } }),
      prisma.round.findMany({ where: { id: { in: distinctRoundIds } }, select: { id: true, driveId: true, roleId: true } })
    ]);
    const roleMap = new Map(validRoles.map(r => [r.id, r]));
    const roundMap = new Map(validRounds.map(r => [r.id, r]));

    for (const s of students) {
      const r = roleMap.get(String(s.roleId));
      const rd = roundMap.get(String(s.currentRoundId));
      if (!r || !rd) {
        return res.status(400).json({ success: false, error: 'Foreign key constraint failed. Ensure roleId and currentRoundId are valid for all students.' });
      }
      if (r.driveId !== driveId || rd.driveId !== driveId) {
        return res.status(400).json({ success: false, error: 'Student roleId or currentRoundId does not belong to this drive.' });
      }
    }

    const results: any[] = [];

    // Pre-generate pins and hashes outside of the transaction closure
    const prepared = await Promise.all(students.map(async (s) => {
      const pin = crypto.randomInt(100000, 999999).toString();
      const hash = await bcrypt.hash(pin, 10);
      return {
        studentData: {
          rollNo: String(s.rollNo),
          name: String(s.name),
          email: s.email ? String(s.email) : null,
          supersetId: s.supersetId ? String(s.supersetId) : null,
          roleId: String(s.roleId),
          currentRoundId: String(s.currentRoundId)
        },
        pin,
        hash
      };
    }));

    // Create all students via an interactive transaction so they succeed or fail together
    const createdStudents = await prisma.$transaction(prepared.map(p => 
      prisma.student.create({
        data: {
          ...p.studentData,
          credential: {
            create: {
              passwordHash: p.hash
            }
          }
        }
      })
    ));

    for (let i = 0; i < createdStudents.length; i++) {
      results.push({
        id: createdStudents[i].id,
        rollNo: createdStudents[i].rollNo,
        name: createdStudents[i].name,
        pin: prepared[i].pin
      });
    }

    if (req.query.format === 'csv') {
      const csvLines = ['id,rollNo,name,pin'];
      results.forEach(r => {
        // Enclose in quotes to handle names with commas
        csvLines.push(`${r.id},"${r.rollNo}","${r.name}",${r.pin}`);
      });
      const csvString = csvLines.join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="students_pins.csv"');
      return res.status(201).send(csvString);
    }

    if (drive.driveStatus === 'live') {
       const auditLogs = createdStudents.map(student => ({
         actorType: 'coordinator',
         actorId: (req as any).user?.id,
         action: 'add_student',
         studentId: student.id,
         meta: { rollNo: student.rollNo, name: student.name }
       }));
       await prisma.auditLog.createMany({
         data: auditLogs
       });
    }

    await handleAdditiveSync(driveId);
    return res.status(201).json({ success: true, data: results });
  } catch (error: any) {
    if (error.code === 'P2003') {
       return res.status(400).json({ success: false, error: 'Foreign key constraint failed. Ensure roleId and currentRoundId are valid for all students.' });
    }
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const createStaff = async (req: Request, res: Response) => {
  try {
    const { email, password, role, assignedPanelId } = req.body;
    if (!email || !password || !role) {
      return res.status(400).json({ success: false, error: 'Email, password, and role are required' });
    }

    // Domain validation: StaffUser accounts (coordinator, spc) must use Chitkara institutional emails.
    // NOTE: This restriction does NOT apply to Interviewer accounts — interviewers are external
    // guests from visiting companies and will never have @chitkara.edu.in emails, by design.
    const ALLOWED_DOMAIN = '@chitkara.edu.in';
    if (!email.toLowerCase().endsWith(ALLOWED_DOMAIN)) {
      return res.status(400).json({
        success: false,
        error: `Staff accounts must use a Chitkara institutional email (ending in ${ALLOWED_DOMAIN}).`
      });
    }

    const hash = await bcrypt.hash(password, 10);
    const staff = await prisma.staffUser.create({
      data: {
        email,
        passwordHash: hash,
        role,
        assignedPanelId: assignedPanelId || null
      }
    });

    return res.status(201).json({ success: true, data: { id: staff.id, email: staff.email, role: staff.role } });
  } catch (error: any) {
    if (error.code === 'P2002') {
       return res.status(400).json({ success: false, error: 'Email already exists' });
    }
    return res.status(500).json({ success: false, error: error.message });
  }
};


export const createInterviewersBulk = async (req: Request, res: Response) => {
  try {
    const { driveId, interviewers } = req.body; // array of { driveId, name, company, password }
    if (!driveId) {
      return res.status(400).json({ success: false, error: 'driveId is required' });
    }
    await checkDriveNotLiveOrEnded(driveId);

    if (!Array.isArray(interviewers)) {
      return res.status(400).json({ success: false, error: 'Expected interviewers array' });
    }

    const results: any[] = [];
    const prepared = await Promise.all(interviewers.map(async (i) => {
      if (!i.name || !i.company || !i.password) {
        throw new Error('Each interviewer requires name, company, and password.');
      }
      if (i.driveId && String(i.driveId) !== driveId) {
        throw new Error(`Interviewer ${i.name} driveId does not match target drive.`);
      }
      const hash = await bcrypt.hash(String(i.password), 10);
      
      // Parse eligibleRoles (comma-separated list of role names)
      let roleIds: string[] = [];
      if (i.eligibleRoles) {
        const roleNames = String(i.eligibleRoles).split(',').map(r => r.trim()).filter(Boolean);
        const rolesInDrive = await prisma.role.findMany({ where: { driveId } });
        const existingRoleNames = rolesInDrive.map(r => r.name).join(', ');
        
        for (const roleName of roleNames) {
          const matchedRole = rolesInDrive.find(r => r.name.toLowerCase() === roleName.toLowerCase());
          if (!matchedRole) {
            const roundsInDrive = await prisma.round.findMany({ where: { driveId } });
            const matchedRound = roundsInDrive.find(r => r.name.toLowerCase() === roleName.toLowerCase());
            
            if (matchedRound) {
              throw new Error(`"${roleName}" is not a role in this drive — it looks like a round name. Roles in this drive: ${existingRoleNames}. If you meant to restrict an interviewer to a specific round, import them with the role name (e.g. "${rolesInDrive[0]?.name || 'Software Engineer'}"), then use Exception Overrides in Step 6 to restrict them to that round.`);
            }

            throw new Error(`Role "${roleName}" not found in this drive for interviewer ${i.name}. Roles in this drive: ${existingRoleNames}`);
          }
          roleIds.push(matchedRole.id);
        }
      }

      return {
        interviewerData: {
          driveId: String(driveId),
          name: String(i.name),
          company: String(i.company),
          credentialHash: hash,
          eligibilities: {
            create: roleIds.map(roleId => ({
              roleId,
              roundId: null // eligible for all rounds under this role by default
            }))
          }
        }
      };
    }));

    const created = await prisma.$transaction(prepared.map(p => 
      prisma.interviewer.create({
        data: p.interviewerData,
        include: { eligibilities: true }
      })
    ));

    for (let i = 0; i < created.length; i++) {
      results.push({
        id: created[i].id,
        driveId: created[i].driveId,
        name: created[i].name,
        company: created[i].company,
        eligibilities: created[i].eligibilities
      });
    }

    await handleAdditiveSync(driveId);
    return res.status(201).json({ success: true, data: results });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const assignInterviewers = async (req: Request, res: Response) => {
  try {
    const driveId = req.params.driveId as string;
    const { assignments } = req.body; // array of { panelId, interviewerId }

    const drive = await checkDriveNotEnded(driveId);

    // 1. Fetch all panels for this drive
    const drivePanels = await prisma.panel.findMany({ where: { driveId } });
    if (drivePanels.length === 0) return res.status(400).json({ success: false, error: 'No panels found for this drive' });

    // 2. Validate all interviewers belong to this drive and fetch their eligibilities
    const interviewerIds = [...new Set(assignments.map((a: any) => a.interviewerId).filter(Boolean))] as string[];
    let validInterviewers: any[] = [];
    if (interviewerIds.length > 0) {
      validInterviewers = await prisma.interviewer.findMany({
        where: { id: { in: interviewerIds }, driveId: driveId },
        include: { eligibilities: true }
      });
      if (validInterviewers.length !== interviewerIds.length) {
        return res.status(400).json({ success: false, error: 'One or more interviewers do not belong to this drive' });
      }
    }
    // 3. Validate minimum interviewer count globally
    const panelsByRound: Record<string, number> = {};
    drivePanels.forEach(p => {
      if (p.roundId) {
        panelsByRound[p.roundId] = (panelsByRound[p.roundId] || 0) + 1;
      }
    });
    const maxPanelsInAnyRound = Math.max(...Object.values(panelsByRound), 0);
    const uniqueInterviewerIds = new Set(assignments.map((a: any) => a.interviewerId).filter(Boolean));
    
    if (uniqueInterviewerIds.size < maxPanelsInAnyRound) {
      return res.status(400).json({ success: false, error: `You need at least ${maxPanelsInAnyRound} distinct interviewers (based on the largest round).` });
    }

    // 4. Ensure all panels in the drive are mapped and have an interviewer assigned
    const assignedPanelIds = assignments.map((a: any) => a.panelId);
    const missingPanels = drivePanels.filter(p => 
      !assignedPanelIds.includes(p.id) || !assignments.find((a: any) => a.panelId === p.id)?.interviewerId
    );
    if (missingPanels.length > 0) {
      return res.status(400).json({ success: false, error: 'All panels must be assigned an interviewer' });
    }

    // 4. Ensure no interviewer is assigned multiple times in the same round
    const assignmentsByRound: Record<string, Set<string>> = {};
    for (const assignment of assignments) {
      const panel = drivePanels.find(p => p.id === assignment.panelId);
      if (!panel || !panel.roundId) continue;
      
      if (!assignmentsByRound[panel.roundId]) {
        assignmentsByRound[panel.roundId] = new Set();
      }
      
      if (assignmentsByRound[panel.roundId].has(assignment.interviewerId)) {
        return res.status(400).json({ success: false, error: 'An interviewer cannot be assigned to multiple panels in the same round' });
      }
      assignmentsByRound[panel.roundId].add(assignment.interviewerId);
    }

    // 6. Ensure all assigned interviewers are actually eligible for the panel's role and round
    for (const assignment of assignments) {
      const panel = drivePanels.find(p => p.id === assignment.panelId);
      if (!panel) continue;

      const interviewer = validInterviewers.find(i => i.id === assignment.interviewerId);
      if (!interviewer) continue;

      // An interviewer is eligible if they have an InterviewerEligibility row for this roleId
      // AND the roundId is either null (all rounds) or matches this panel's roundId
      const isEligible = interviewer.eligibilities.some((e: any) => {
        if (e.roleId !== panel.roleId) return false;
        if (e.roundId === null) return true;
        return e.roundId === panel.roundId;
      });

      if (!isEligible) {
        return res.status(400).json({ 
          success: false, 
          error: `Interviewer ${interviewer.name} is not eligible for panel '${panel.label}'.` 
        });
      }
    }

    const updates = assignments.map((a: any) => 
      prisma.panel.update({
        where: { id: a.panelId },
        data: { interviewerId: a.interviewerId || null }
      })
    );

    await prisma.$transaction(updates);

    await handleAdditiveSync(driveId);
    return res.status(200).json({ success: true });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const updateDriveStatus = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { driveStatus } = req.body; // 'setup', 'live', 'ended'

    if (!['setup', 'live', 'ended'].includes(driveStatus)) {
      return res.status(400).json({ success: false, error: 'Invalid driveStatus' });
    }

    if (driveStatus === 'live') {
      // Prevent multiple live drives
      const existingLive = await prisma.drive.findFirst({ where: { driveStatus: 'live' } });
      if (existingLive) {
        if (existingLive.id !== id) {
          return res.status(400).json({ success: false, error: 'Another drive is currently live. You must end it before starting a new one.' });
        } else {
          return res.status(400).json({ success: false, error: 'Drive is already live.' });
        }
      }

      const roles = await prisma.role.findMany({ where: { driveId: id } });
      for (const role of roles) {
        const finalRounds = await prisma.round.count({ where: { roleId: role.id, isFinal: true } });
        if (finalRounds !== 1) {
          return res.status(400).json({ success: false, error: `Role ${role.name} must have exactly one final round. Found ${finalRounds}.` });
        }
      }

      // Check for orphaned panels
      const orphanedPanels = await prisma.panel.count({ where: { driveId: id, roundId: null } });
      if (orphanedPanels > 0) {
        return res.status(400).json({ success: false, error: 'Cannot go live: Some panels are orphaned from their rounds. Please revisit the Panels step and save changes.' });
      }

      // Check for unassigned interviewers
      const unassignedInterviewers = await prisma.interviewer.count({
        where: { driveId: id, panels: { none: {} } }
      });
      if (unassignedInterviewers > 0) {
        return res.status(400).json({ success: false, error: 'Cannot go live: Some interviewers are not assigned to any panel. Please revisit the Data Import step and fix mapping.' });
      }

      // Check for unmanned panels
      const unmannedPanels = await prisma.panel.count({
        where: { driveId: id, interviewerId: null }
      });
      if (unmannedPanels > 0) {
        return res.status(400).json({ success: false, error: 'Cannot go live: Some panels do not have an assigned interviewer. Please revisit the Data Import step.' });
      }
    }

    const drive = await prisma.drive.update({
      where: { id },
      data: { driveStatus }
    });

    if (driveStatus === 'live') {
      await actionService.rebuildRedisState();
    }

    if (driveStatus === 'ended') {
      // Find unresolved pending decisions in this drive only and auto-reject
      const unresolved = await prisma.student.findMany({ 
        where: { role: { driveId: id }, pendingDecisionByInterviewerId: { not: null } } 
      });
      for (const student of unresolved) {
        await prisma.student.update({
          where: { id: student.id },
          data: { status: 'rejected', pendingDecisionByInterviewerId: null }
        });
        await prisma.auditLog.create({
          data: {
            actorType: 'system',
            action: 'recordResult',
            studentId: student.id,
            meta: { result: 'reject', tags: [], rating: null, note: 'Automatic resolution due to drive end' } as any
          }
        });
      }

      // Rebuild Redis to clear ended drive queues/panels cleanly
      await actionService.rebuildRedisState();

      // Trigger background job, do not await it
      generateDriveSummaries(id).catch(err => {
        console.error('Background AI summary generation failed entirely:', err);
      });
    }

    return res.status(200).json({ success: true, data: drive });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const getDriveResults = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    
    // Only return results if the drive is live or ended.
    const drive = await prisma.drive.findUnique({ where: { id } });
    if (!drive) return res.status(404).json({ success: false, error: 'Drive not found' });
    if (drive.driveStatus === 'setup') {
      return res.status(400).json({ success: false, error: 'Results not available for a drive in setup phase' });
    }

    const students = await prisma.student.findMany({
      where: { role: { driveId: id } },
      include: {
        role: { select: { name: true } },
        currentRound: { select: { name: true, roundNumber: true } },
        currentPanel: { select: { label: true } },
        driveSummaries: {
          where: { driveId: id }
        }
      },
      orderBy: { rollNo: 'asc' }
    });

    const results = students.map(student => ({
      rollNo: student.rollNo,
      name: student.name,
      status: student.status, // "in_progress", "shortlisted", "rejected", "pending", "absent"
      role: student.role?.name || null,
      currentRound: student.currentRound?.name || null,
      currentPanel: student.currentPanel?.label || null,
      aiSummary: student.driveSummaries[0]?.content || null
    }));

    return res.status(200).json({ success: true, data: results });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const updateInterviewerEligibility = async (req: Request, res: Response) => {
  try {
    const driveId = req.params.driveId as string;
    const interviewerId = req.params.interviewerId as string;
    const { roleId, roundIds } = req.body; // roundIds array or null

    if (!roleId) return res.status(400).json({ success: false, error: 'roleId is required' });
    await assertRoleInDrive(roleId, driveId);

    // Ensure interviewer belongs to drive
    const interviewer = await prisma.interviewer.findUnique({ where: { id: interviewerId } });
    if (!interviewer || interviewer.driveId !== driveId) {
      return res.status(404).json({ success: false, error: 'Interviewer not found in this drive' });
    }

    // Replace the eligibility rows for this specific role only
    await prisma.$transaction(async (tx) => {
      await tx.interviewerEligibility.deleteMany({
        where: { interviewerId, roleId }
      });

      if (!roundIds || roundIds.length === 0) {
        // null / empty array means eligible for all rounds
        await tx.interviewerEligibility.create({
          data: { interviewerId, roleId, roundId: null }
        });
      } else {
        // create specific round records
        await tx.interviewerEligibility.createMany({
          data: roundIds.map((roundId: string) => ({
            interviewerId,
            roleId,
            roundId
          }))
        });
      }
    });

    return res.status(200).json({ success: true });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};
