import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import {
  getCurrentStudent,
  submitReview,
  getPendingDecisions,
  resolvePendingDecision,
  togglePause
} from '../controllers/interviewer.controller';

const router = Router();

// Protect all interviewer routes with interviewer role
router.use(authMiddleware(['interviewer']));

router.get('/current-student', getCurrentStudent);
router.post('/review', submitReview);
router.get('/pending-decisions', getPendingDecisions);
router.post('/resolve-held/:studentId', resolvePendingDecision);
router.post('/toggle-pause', togglePause);

export default router;
