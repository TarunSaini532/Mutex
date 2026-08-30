import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { getAggregateStats } from '../controllers/student.controller';

const router = Router();

// Student must be logged in to see their aggregate stats
router.use(authMiddleware(['student']));

router.get('/aggregate-stats', getAggregateStats);

export default router;
