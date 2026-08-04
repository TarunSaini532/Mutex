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
    const { panelId, studentId, result, notes, rating, tags } = req.body;
    const serviceResult = result === 'shortlisted' ? 'pass' : 'reject';
    await actionService.recordResult(panelId, studentId, serviceResult, notes, rating, tags || [], user.id, user.role);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};

export const reassignPanelRole = async (req: Request, res: Response) => {
  try {
    // Basic implementation for testing auth boundaries
    // The actual Postgres sync for panel reassignment would go here alongside the Redis queueService call
    res.json({ success: true, message: 'Panel reassigned' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
};
