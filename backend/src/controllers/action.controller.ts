import { Request, Response } from 'express';
import { actionService } from '../services/action.service';

export const callNext = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { panelId } = req.body;
    const studentId = await actionService.callNext(panelId, user.id, user.role);
    res.json({ success: true, studentId });
  } catch (error: any) {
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

    await actionService.recordResult(panelId, studentId, serviceResult, notes, rating, tags || [], user.id, user.role, holdReason);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

export const reassignPanelRole = async (req: Request, res: Response) => {
  try {
    res.json({ success: true, message: 'Panel reassigned' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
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
