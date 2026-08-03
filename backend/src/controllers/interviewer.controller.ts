import { Request, Response } from 'express';
import { prisma } from '../prisma';

export const getCurrentStudent = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (user.role !== 'interviewer') {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }
    const { panelId } = user;
    
    // Scoping is already enforced partly by auth middleware if passing panelId in params,
    // but here we rely on the token's panelId for implicitly scoped reads.
    const panel = await prisma.panel.findUnique({ where: { id: panelId } });
    if (!panel) {
      return res.status(404).json({ success: false, error: 'Panel not found' });
    }

    if (!panel.currentStudentId) {
      return res.status(200).json({ success: true, data: null });
    }

    const student = await prisma.student.findUnique({
      where: { id: panel.currentStudentId },
      include: {
        reviews: {
          where: { driveId: panel.driveId } // Only reviews from THIS drive
        }
      }
    });

    return res.status(200).json({ success: true, data: student });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const submitReview = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (user.role !== 'interviewer') {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }
    const { panelId, interviewerId } = user;
    const { tags, rating, notes } = req.body;

    const panel = await prisma.panel.findUnique({ where: { id: panelId } });
    if (!panel) return res.status(404).json({ success: false, error: 'Panel not found' });

    if (!panel.currentStudentId) {
      return res.status(400).json({ success: false, error: 'No student is currently at this panel' });
    }
    
    // Authoritatively use the current student at the panel at the exact time of submission
    const authoritativeStudentId = panel.currentStudentId;

    if (!panel.roundId) {
      return res.status(400).json({ success: false, error: 'Panel is not assigned to a round' });
    }

    const review = await prisma.review.create({
      data: {
        studentId: authoritativeStudentId,
        panelId,
        roundId: panel.roundId,
        driveId: panel.driveId,
        interviewerId,
        tags: tags || [],
        rating,
        notes
      }
    });

    // Generate AuditLog
    await prisma.auditLog.create({
      data: {
        actorType: 'interviewer',
        actorId: interviewerId,
        action: 'submitReview',
        studentId: authoritativeStudentId,
        panelId,
        meta: { reviewId: review.id }
      }
    });

    return res.status(201).json({ success: true, data: review });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};
