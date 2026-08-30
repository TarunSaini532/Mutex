"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const interviewer_controller_1 = require("../controllers/interviewer.controller");
const router = (0, express_1.Router)();
// Protect all interviewer routes with interviewer role
router.use((0, auth_1.authMiddleware)(['interviewer']));
router.get('/current-student', interviewer_controller_1.getCurrentStudent);
router.post('/review', interviewer_controller_1.submitReview);
router.get('/pending-decisions', interviewer_controller_1.getPendingDecisions);
router.post('/resolve-held/:studentId', interviewer_controller_1.resolvePendingDecision);
router.post('/toggle-pause', interviewer_controller_1.togglePause);
exports.default = router;
