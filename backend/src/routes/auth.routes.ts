import { Router } from 'express';
import { loginStaff, loginStudent, loginInterviewer, verifyMe } from '../controllers/auth.controller';
import { authMiddleware } from '../middleware/auth';

const router = Router();

router.get('/me', authMiddleware(['coordinator', 'spc', 'interviewer', 'student', 'readonly']), verifyMe);
router.post('/staff/login', loginStaff);
router.post('/student/login', loginStudent);
router.post('/interviewer/login', loginInterviewer);

export default router;

