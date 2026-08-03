import { Router } from 'express';
import { callNext, recordResult } from '../controllers/action.controller';

const router = Router();

router.post('/callNext', callNext as any);
router.post('/recordResult', recordResult as any);

export default router;
