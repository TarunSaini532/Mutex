import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import {
  getActiveDrive,
  getAllDrives,
  createDrive,
  updateDrive,
  createRole,
  createRound,
  createPanel,
  bulkImportStudents,
  createStaff,
  createInterviewersBulk,
  assignInterviewers,
  updateDriveStatus,
  updateRole,
  syncRounds,
  syncPanels,
  getDriveResults,
  updateInterviewerEligibility
} from '../controllers/setup.controller';

const router = Router();

// Protect all setup routes with the coordinator role
router.use(authMiddleware(['coordinator']));

router.get('/drives/active', getActiveDrive);
router.get('/drives', getAllDrives);
router.post('/drives', createDrive);
router.put('/drives/:id', updateDrive);
router.put('/drives/:id/status', updateDriveStatus);
router.get('/drives/:id/results', getDriveResults);
router.post('/roles', createRole);
router.put('/roles/:id', updateRole);
router.post('/rounds', createRound);
router.put('/drives/:driveId/rounds', syncRounds);
router.post('/panels', createPanel);
router.put('/drives/:driveId/panels', syncPanels);
router.post('/students/bulk', bulkImportStudents);
router.post('/staff', createStaff);
router.post('/interviewers/bulk', createInterviewersBulk);
router.put('/drives/:driveId/panels/assignments', assignInterviewers);
router.put('/drives/:driveId/interviewers/:interviewerId/eligibility', updateInterviewerEligibility);

export default router;
