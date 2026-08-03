import { Request, Response } from 'express';
import { actionService } from '../services/action.service';

export const callNext = async (req: Request, res: Response) => {
  try {
    const { panelId } = req.body;
    const studentId = await actionService.callNext(panelId, 'system', 'spc');
    res.json({ success: true, studentId });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

export const recordResult = async (req: Request, res: Response) => {
  try {
    const { panelId, studentId, result, notes, rating, tags } = req.body;
    const serviceResult = result === 'shortlisted' ? 'pass' : 'reject';
    await actionService.recordResult(panelId, studentId, serviceResult, notes, rating, tags || [], 'system', 'spc');
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};
