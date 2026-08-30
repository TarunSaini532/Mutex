"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const student_controller_1 = require("../controllers/student.controller");
const router = (0, express_1.Router)();
// Student must be logged in to see their aggregate stats
router.use((0, auth_1.authMiddleware)(['student']));
router.get('/aggregate-stats', student_controller_1.getAggregateStats);
exports.default = router;
