"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyMe = exports.loginInterviewer = exports.loginStudent = exports.loginStaff = void 0;
const prisma_1 = require("../prisma");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
    throw new Error('FATAL: JWT_SECRET environment variable is missing.');
}
const loginStaff = async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ success: false, error: 'Email and password are required' });
        }
        const staff = await prisma_1.prisma.staffUser.findUnique({ where: { email } });
        if (!staff) {
            return res.status(401).json({ success: false, error: 'Invalid credentials' });
        }
        const isMatch = await bcryptjs_1.default.compare(password, staff.passwordHash);
        if (!isMatch) {
            return res.status(401).json({ success: false, error: 'Invalid credentials' });
        }
        const token = jsonwebtoken_1.default.sign({
            id: staff.id,
            role: staff.role,
            panelId: staff.assignedPanelId
        }, JWT_SECRET, { expiresIn: '30d' });
        res.cookie('mutex_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
        });
        return res.status(200).json({
            success: true,
            token,
            data: {
                email: staff.email,
                role: staff.role,
                assignedPanelId: staff.assignedPanelId
            }
        });
    }
    catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};
exports.loginStaff = loginStaff;
const loginStudent = async (req, res) => {
    try {
        const { rollNo, password } = req.body;
        if (!rollNo || !password) {
            return res.status(400).json({ success: false, error: 'Roll number and PIN are required' });
        }
        const student = await prisma_1.prisma.student.findFirst({
            where: { rollNo },
            include: { credential: true }
        });
        if (!student || !student.credential) {
            return res.status(401).json({ success: false, error: 'Invalid credentials' });
        }
        const isMatch = await bcryptjs_1.default.compare(password, student.credential.passwordHash);
        if (!isMatch) {
            return res.status(401).json({ success: false, error: 'Invalid credentials' });
        }
        const token = jsonwebtoken_1.default.sign({
            role: 'student',
            studentId: student.id
        }, JWT_SECRET, { expiresIn: '30d' });
        res.cookie('mutex_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
        });
        return res.status(200).json({
            success: true,
            token,
            data: {
                rollNo: student.rollNo,
                name: student.name,
                studentId: student.id
            }
        });
    }
    catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};
exports.loginStudent = loginStudent;
const loginInterviewer = async (req, res) => {
    try {
        const { name, password } = req.body;
        if (!name || !password) {
            return res.status(400).json({ success: false, error: 'Name and password are required' });
        }
        const interviewer = await prisma_1.prisma.interviewer.findFirst({
            where: { name }
        });
        if (!interviewer) {
            return res.status(401).json({ success: false, error: 'Invalid credentials' });
        }
        const isMatch = await bcryptjs_1.default.compare(password, interviewer.credentialHash);
        if (!isMatch) {
            return res.status(401).json({ success: false, error: 'Invalid credentials' });
        }
        // Look up panel assignment server-side, never trust client input
        const panel = await prisma_1.prisma.panel.findFirst({
            where: { interviewerId: interviewer.id, active: true }
        });
        if (!panel) {
            return res.status(403).json({ success: false, error: 'No active panel assigned to this interviewer' });
        }
        const token = jsonwebtoken_1.default.sign({
            role: 'interviewer',
            interviewerId: interviewer.id,
            panelId: panel.id
        }, JWT_SECRET, { expiresIn: '30d' });
        res.cookie('mutex_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
        });
        return res.status(200).json({
            success: true,
            token,
            data: {
                name: interviewer.name,
                interviewerId: interviewer.id,
                panelId: panel.id
            }
        });
    }
    catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};
exports.loginInterviewer = loginInterviewer;
const verifyMe = async (req, res) => {
    // authMiddleware already verified the token if they reach here
    return res.status(200).json({ success: true, data: req.user });
};
exports.verifyMe = verifyMe;
