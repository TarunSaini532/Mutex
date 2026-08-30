"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setupSockets = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const prisma_1 = require("../prisma");
const action_service_1 = require("../services/action.service");
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
    throw new Error('FATAL: JWT_SECRET environment variable is missing.');
}
const setupSockets = (io) => {
    (0, action_service_1.setSocketEmitters)((event, payload) => {
        io.to('drive_room').emit(event, payload);
    }, (studentId, event, payload) => {
        io.to(`student_${studentId}`).emit(event, payload);
    });
    io.use((socket, next) => {
        const token = socket.handshake.auth.token;
        if (!token)
            return next(new Error('Authentication error'));
        try {
            const payload = jsonwebtoken_1.default.verify(token, JWT_SECRET);
            socket.user = payload;
            next();
        }
        catch (err) {
            next(new Error('Authentication error'));
        }
    });
    io.on('connection', async (socket) => {
        const user = socket.user;
        socket.join('drive_room');
        if (user.role === 'student' && user.studentId) {
            socket.join(`student_${user.studentId}`);
        }
        socket.on('sync:full_state', async (callback) => {
            try {
                const activeDrive = await prisma_1.prisma.drive.findFirst({
                    where: { driveStatus: { in: ['setup', 'live'] } },
                    orderBy: { date: 'desc' }
                });
                if (user.role === 'student') {
                    const student = await prisma_1.prisma.student.findUnique({
                        where: { id: user.studentId },
                        include: { driveSummaries: true }
                    });
                    if (callback)
                        callback({ success: true, data: student });
                }
                else if (user.role === 'coordinator' || user.role === 'spc') {
                    const panels = await prisma_1.prisma.panel.findMany({
                        where: activeDrive ? { driveId: activeDrive.id } : { active: true },
                        include: { role: true, round: true, interviewer: true }
                    });
                    const students = await prisma_1.prisma.student.findMany({
                        where: activeDrive ? { role: { driveId: activeDrive.id } } : {},
                        include: { pendingDecisionByInterviewer: true }
                    });
                    if (callback)
                        callback({ success: true, data: { panels, students } });
                }
                else {
                    // Readonly / interviewer roles
                    const panels = await prisma_1.prisma.panel.findMany({
                        where: activeDrive ? { driveId: activeDrive.id } : { active: true },
                        include: { role: true, round: true }
                    });
                    // Strip currentStudentId and interviewer details to prevent leakage to public display
                    const safePanels = panels.map(p => ({
                        id: p.id,
                        label: p.label,
                        status: p.status,
                        roleId: p.roleId,
                        roundId: p.roundId,
                        active: p.active,
                        role: p.role,
                        round: p.round
                    }));
                    if (callback)
                        callback({ success: true, data: { panels: safePanels } });
                }
            }
            catch (err) {
                if (callback)
                    callback({ success: false, error: err.message });
            }
        });
        socket.on('panel:call_next', async ({ panelId }, callback) => {
            if (user.role !== 'interviewer' && user.role !== 'coordinator') {
                if (callback)
                    return callback({ success: false, error: 'Forbidden' });
                return;
            }
            try {
                const studentId = await action_service_1.actionService.callNext(panelId, user.studentId || socket.id, user.role);
                if (studentId) {
                    if (callback)
                        callback({ success: true, data: { studentId } });
                }
                else {
                    if (callback)
                        callback({ success: false, error: 'Panel busy or queue empty' });
                }
            }
            catch (err) {
                if (callback)
                    callback({ success: false, error: err.message });
            }
        });
        socket.on('panel:record_result', async ({ panelId, studentId, result, notes, rating, tags }, callback) => {
            if (user.role !== 'interviewer' && user.role !== 'coordinator') {
                if (callback)
                    return callback({ success: false, error: 'Forbidden' });
                return;
            }
            try {
                const success = await action_service_1.actionService.recordResult(panelId, studentId, result, notes, rating, tags, user.studentId || socket.id, user.role);
                if (success) {
                    if (callback)
                        callback({ success: true });
                }
                else {
                    if (callback)
                        callback({ success: false, error: 'Failed to record result' });
                }
            }
            catch (err) {
                if (callback)
                    callback({ success: false, error: err.message });
            }
        });
    });
};
exports.setupSockets = setupSockets;
