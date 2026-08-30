"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const action_controller_1 = require("../controllers/action.controller");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
// Interviewer + Coordinator actions
router.post('/callNext', (0, auth_1.authMiddleware)(['interviewer', 'coordinator']), action_controller_1.callNext);
router.post('/recordResult', (0, auth_1.authMiddleware)(['interviewer', 'coordinator']), action_controller_1.recordResult);
// Coordinator-only actions
router.post('/reassignPanelRole', (0, auth_1.authMiddleware)(['coordinator']), action_controller_1.reassignPanelRole);
router.post('/override', (0, auth_1.authMiddleware)(['coordinator']), action_controller_1.manualOverride);
// SPC + Coordinator actions
router.post('/mark-absent', (0, auth_1.authMiddleware)(['spc', 'coordinator']), action_controller_1.markAbsent);
exports.default = router;
