import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import {
  getCurrentStudent,
  submitReview
} from '../controllers/interviewer.controller';

const router = Router();

// Protect all interviewer routes with interviewer role
router.use(authMiddleware(['interviewer']));

router.get('/current-student', getCurrentStudent);
router.post('/review', submitReview);

export default router;
