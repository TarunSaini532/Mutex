import { Router } from 'express';
import { callNext, recordResult, reassignPanelRole, markAbsent, manualOverride } from '../controllers/action.controller';
import { authMiddleware } from '../middleware/auth';

const router = Router();

// Interviewer + Coordinator actions
router.post('/callNext', authMiddleware(['interviewer', 'coordinator']), callNext as any);
router.post('/recordResult', authMiddleware(['interviewer', 'coordinator']), recordResult as any);

// Coordinator-only actions
router.post('/reassignPanelRole', authMiddleware(['coordinator']), reassignPanelRole as any);
router.post('/override', authMiddleware(['coordinator']), manualOverride as any);

// SPC + Coordinator actions
router.post('/mark-absent', authMiddleware(['spc', 'coordinator']), markAbsent as any);

export default router;
