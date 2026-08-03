import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import {
  createDrive,
  createRole,
  createRound,
  createPanel,
  bulkImportStudents,
  createStaff,
  createInterviewersBulk,
  updateDriveStatus
} from '../controllers/setup.controller';

const router = Router();

// Protect all setup routes with the coordinator role
router.use(authMiddleware(['coordinator']));

router.post('/drives', createDrive);
router.put('/drives/:id/status', updateDriveStatus);
router.post('/roles', createRole);
router.post('/rounds', createRound);
router.post('/panels', createPanel);
router.post('/students/bulk', bulkImportStudents);
router.post('/staff', createStaff);
router.post('/interviewers/bulk', createInterviewersBulk);

export default router;
