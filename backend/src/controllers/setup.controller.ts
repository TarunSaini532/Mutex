import { Request, Response } from 'express';
import { prisma } from '../prisma';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const checkDriveLive = async (driveId: string) => {
  const drive = await prisma.drive.findUnique({ where: { id: driveId } });
  if (!drive) throw new Error('Drive not found');
  if (drive.driveStatus !== 'setup') throw new Error('Drive is live or ended; structural changes are blocked.');
};

export const createDrive = async (req: Request, res: Response) => {
  try {
    const { date } = req.body;
    const drive = await prisma.drive.create({
      data: { date: new Date(date) }
    });
    return res.status(201).json({ success: true, data: drive });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const createRole = async (req: Request, res: Response) => {
  try {
    const { driveId, name } = req.body;
    await checkDriveLive(driveId);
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

export const createRound = async (req: Request, res: Response) => {
  try {
    const { driveId, roleId, roundNumber, name, isFinal } = req.body;
    await checkDriveLive(driveId);
    const round = await prisma.round.create({
      data: { driveId, roleId, roundNumber, name, isFinal }
    });
    return res.status(201).json({ success: true, data: round });
  } catch (error: any) {
    if (error.code === 'P2003') {
       return res.status(400).json({ success: false, error: 'Foreign key constraint failed: roleId or driveId does not exist.' });
    }
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const createPanel = async (req: Request, res: Response) => {
  try {
    const { driveId, label, roleId, roundId } = req.body;
    await checkDriveLive(driveId);
    const panel = await prisma.panel.create({
      data: { driveId, label, roleId, roundId }
    });
    return res.status(201).json({ success: true, data: panel });
  } catch (error: any) {
    if (error.code === 'P2003') {
       return res.status(400).json({ success: false, error: 'Foreign key constraint failed.' });
    }
    return res.status(400).json({ success: false, error: error.message });
  }
};

export const bulkImportStudents = async (req: Request, res: Response) => {
  try {
    const { students } = req.body; // array of { rollNo, name, roleId, currentRoundId }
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

    return res.status(201).json({ success: true, data: results });
  } catch (error: any) {
    if (error.code === 'P2003') {
       return res.status(400).json({ success: false, error: 'Foreign key constraint failed. Ensure roleId and currentRoundId are valid for all students.' });
    }
    return res.status(400).json({ success: false, error: error.message });
  }
};
