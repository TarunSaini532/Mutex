import { Request, Response } from 'express';
import { prisma } from '../prisma';
import { redis } from '../redis';

export const getAggregateStats = async (req: Request, res: Response) => {
  try {
    const studentId = (req as any).user?.studentId;
    if (!studentId) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      include: {
        role: { include: { drive: { select: { id: true, name: true, driveStatus: true } } } },
        currentRound: true,
        currentPanel: { select: { id: true, label: true } },
      }
    });

    if (!student) return res.status(404).json({ success: false, error: 'Student not found' });

    const allStudents = await prisma.student.findMany({
      where: { roleId: student.roleId }
    });

    const total = allStudents.length;
    const shortlisted = allStudents.filter(s => s.status === 'shortlisted').length;
    const rejected = allStudents.filter(s => s.status === 'rejected').length;
    const inProgress = allStudents.filter(s =>
      ['waiting', 'called', 'in_progress', 'on_hold'].includes(s.status)
    ).length;

    const activePanels = await prisma.panel.findMany({
      where: {
        active: true,
        currentStudentId: { not: null },
        round: { roleId: student.roleId }
      },
      include: { round: true }
    });

    let currentRoundName = student.currentRound?.name || 'N/A';
    if (activePanels.length > 0) {
      currentRoundName = activePanels[0].round?.name || currentRoundName;
    }

    let queuePosition: number | null = null;
    if (student.status === 'waiting' && student.currentRoundId) {
      const qKey = `waiting:${student.roleId}:${student.currentRoundId}`;
      const rank = await redis.zrank(qKey, studentId);
      if (rank !== null) {
        queuePosition = rank + 1;
      }
    }

    return res.json({
      success: true,
      data: {
        total,
        shortlisted,
        rejected,
        inProgress,
        currentRound: currentRoundName,
        roleName: student.role?.name || 'Unknown Role',
        driveName: student.role?.drive?.name || null,
        driveStatus: student.role?.drive?.driveStatus || null,
        currentPanelLabel: student.currentPanel?.label || null,
        queuePosition
      }
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};
