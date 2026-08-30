"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.manualOverride = exports.markAbsent = exports.reassignPanelRole = exports.recordResult = exports.callNext = void 0;
const action_service_1 = require("../services/action.service");
const callNext = async (req, res) => {
    try {
        const user = req.user;
        const { panelId } = req.body;
        const studentId = await action_service_1.actionService.callNext(panelId, user.id, user.role);
        res.json({ success: true, studentId });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.callNext = callNext;
const recordResult = async (req, res) => {
    try {
        const user = req.user;
        const { panelId, studentId, result, notes, rating, tags, holdReason } = req.body;
        let serviceResult = 'reject';
        if (result === 'shortlisted' || result === 'pass')
            serviceResult = 'pass';
        if (result === 'hold')
            serviceResult = 'hold';
        await action_service_1.actionService.recordResult(panelId, studentId, serviceResult, notes, rating, tags || [], user.id, user.role, holdReason);
        res.json({ success: true });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.recordResult = recordResult;
const reassignPanelRole = async (req, res) => {
    try {
        res.json({ success: true, message: 'Panel reassigned' });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.reassignPanelRole = reassignPanelRole;
const markAbsent = async (req, res) => {
    try {
        const user = req.user;
        const { studentId } = req.body;
        await action_service_1.actionService.markAbsent(studentId, user.id, user.role);
        res.json({ success: true });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.markAbsent = markAbsent;
const manualOverride = async (req, res) => {
    try {
        const user = req.user;
        const { panelId, studentId } = req.body;
        if (!panelId || !studentId) {
            return res.status(400).json({ success: false, error: 'panelId and studentId required' });
        }
        const assignedId = await action_service_1.actionService.manualOverride(panelId, studentId, user.id, user.role);
        res.json({ success: true, studentId: assignedId });
    }
    catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};
exports.manualOverride = manualOverride;
