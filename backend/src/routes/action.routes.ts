import { Router } from 'express';
import { callNext, recordResult, reassignPanelRole } from '../controllers/action.controller';
import { authMiddleware } from '../middleware/auth';

const router = Router();

// SPC + Coordinator actions
router.post('/callNext', authMiddleware(['spc', 'coordinator']), callNext as any);
router.post('/recordResult', authMiddleware(['spc', 'coordinator']), recordResult as any);

// Coordinator-only actions
router.post('/reassignPanelRole', authMiddleware(['coordinator']), reassignPanelRole as any);

export default router;
