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

export const getActiveDrive = async (req: Request, res: Response) => {
  try {
    const activeDrive = await prisma.drive.findFirst({
      where: { driveStatus: { in: ['setup', 'live', 'ended'] } },
      orderBy: { date: 'desc' }
    });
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
            students: { select: { status: true } }
          }
        }
      }
    });

    const drivesWithStats = drives.map(drive => {
      let totalStudents = 0;
      let shortlistedCount = 0;
      
      drive.roles.forEach(role => {
        totalStudents += role.students.length;
        shortlistedCount += role.students.filter(s => s.status === 'shortlisted').length;
      });

      // don't send all students down
      const rolesWithoutStudents = drive.roles.map(({ students, ...r }) => r);
      
      return {
        ...drive,
        roles: rolesWithoutStudents,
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
    const { date } = req.body;
    
    // Only prevent creation if there is a LIVE drive currently running
    const existingLive = await prisma.drive.findFirst({
      where: { driveStatus: 'live' }
    });
    
    if (existingLive) {
      return res.status(400).json({ success: false, error: 'A live drive already exists. You must end it before creating a new one.' });
    }

    const drive = await prisma.drive.create({
      data: { date: new Date(date) }
    });
    return res.status(201).json({ success: true, data: drive });
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(400).json({ success: false, error: 'A live or setup drive already exists.' });
    }
    return res.status(500).json({ success: false, error: error.message });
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
      const hash = await bcrypt.hash(i.password, 10);
      return {
        interviewerData: {
          driveId: String(i.driveId),
          name: String(i.name),
          company: String(i.company),
          credentialHash: hash
        }
      };
    }));

    const created = await prisma.$transaction(prepared.map(p => 
      prisma.interviewer.create({
        data: p.interviewerData
      })
    ));

    for (let i = 0; i < created.length; i++) {
      results.push({
        id: created[i].id,
        driveId: created[i].driveId,
        name: created[i].name,
        company: created[i].company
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
      // Find unresolved pending decisions and Auto-reject
      const unresolved = await prisma.student.findMany({ 
        where: { pendingDecisionByInterviewerId: { not: null } } 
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
      aiSummary: student.driveSummaries[0]?.content || null
    }));

    return res.status(200).json({ success: true, data: results });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};
