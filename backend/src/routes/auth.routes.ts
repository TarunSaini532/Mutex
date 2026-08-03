import { Router } from 'express';
import { loginStaff, loginStudent, loginInterviewer } from '../controllers/auth.controller';

const router = Router();

router.post('/staff/login', loginStaff);
router.post('/student/login', loginStudent);
router.post('/interviewer/login', loginInterviewer);

export default router;

