import { Request, Response } from 'express';
import { actionService, broadcastEvent } from '../services/action.service';
import { queueService } from '../redis';
import { prisma } from '../prisma';

export const callNext = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const actorId = user.id || user.interviewerId;
    const { panelId } = req.body;
    const studentId = await actionService.callNext(panelId, actorId, user.role);
    res.json({ success: true, studentId });
  } catch (error: any) {
    if (error.message?.includes('Forbidden')) {
      return res.status(403).json({ success: false, error: error.message });
    }
    res.status(500).json({ success: false, error: error.message });
  }
};

export const recordResult = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { panelId, studentId, result, notes, rating, tags, holdReason } = req.body;
    let serviceResult: 'pass' | 'reject' | 'hold' = 'reject';
    if (result === 'shortlisted' || result === 'pass') serviceResult = 'pass';
    if (result === 'hold') serviceResult = 'hold';

    const actorId = user.id || user.interviewerId;
    await actionService.recordResult(panelId, studentId, serviceResult, notes, rating, tags || [], actorId, user.role, holdReason);
    res.json({ success: true });
  } catch (error: any) {
    if (error.message?.includes('Forbidden')) {
      return res.status(403).json({ success: false, error: error.message });
    }
    res.status(500).json({ success: false, error: error.message });
  }
};

export const reassignPanelRole = async (req: Request, res: Response) => {
  try {
    const { panelId, newRole, newRound } = req.body;
    if (!panelId || !newRole || !newRound) {
      return res.status(400).json({ success: false, error: 'panelId, newRole, and newRound are required' });
    }

    // 1. Pre-flight Validation (Relational integrity check before Redis mutation)
    const panel = await prisma.panel.findUnique({
      where: { id: panelId },
      include: {
        drive: true,
        interviewer: {
          include: { eligibilities: true }
        }
      }
    });
    if (!panel) {
      return res.status(404).json({ success: false, error: 'Panel not found' });
    }
    if (panel.drive.driveStatus === 'ended') {
      return res.status(400).json({ success: false, error: 'Drive has ended. Reassignment forbidden.' });
    }

    const round = await prisma.round.findUnique({
      where: { id: newRound }
    });
    if (!round) {
      return res.status(400).json({ success: false, error: 'Target round does not exist' });
    }
    if (round.roleId !== newRole) {
      return res.status(400).json({ success: false, error: 'Target round does not belong to the specified role' });
    }
    if (round.driveId !== panel.driveId) {
      return res.status(400).json({ success: false, error: 'Target round does not belong to this drive' });
    }

    // Verify assigned interviewer eligibility for new role/round
    if (panel.interviewerId && panel.interviewer) {
      const isEligible = panel.interviewer.eligibilities.some((e: any) => {
        if (e.roleId !== newRole) return false;
        if (e.roundId === null) return true;
        return e.roundId === newRound;
      });

      if (!isEligible) {
        return res.status(400).json({
          success: false,
          error: `Assigned interviewer ${panel.interviewer.name} is not eligible for the requested role and round`
        });
      }
    }

    // 2. Redis Op (Authoritative atomic guard: single-threaded Lua script checks status == 'idle')
    const ok = await queueService.reassignPanelRole(panelId, newRole, newRound);
    if (!ok) {
      return res.status(409).json({ success: false, error: 'Conflict: Panel is busy or not idle' });
    }

    // 3. Postgres Write
    const updatedPanel = await prisma.panel.update({
      where: { id: panelId },
      data: { roleId: newRole, roundId: newRound }
    });

    // 4. WebSocket Broadcast
    broadcastEvent('panel:state_changed', {
      driveId: panel.driveId,
      panelId,
      roleId: newRole,
      roundId: newRound,
      status: 'idle'
    });

    return res.status(200).json({ success: true, message: 'Panel reassigned', panel: updatedPanel });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const markAbsent = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { studentId } = req.body;
    await actionService.markAbsent(studentId, user.id, user.role);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

export const manualOverride = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { panelId, studentId } = req.body;
    
    if (!panelId || !studentId) {
      return res.status(400).json({ success: false, error: 'panelId and studentId required' });
    }

    const assignedId = await actionService.manualOverride(panelId, studentId, user.id, user.role);
    res.json({ success: true, studentId: assignedId });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};
