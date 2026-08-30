"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authMiddleware = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
    throw new Error('FATAL: JWT_SECRET environment variable is missing.');
}
const authMiddleware = (allowedRoles) => {
    return (req, res, next) => {
        const authHeader = req.headers.authorization;
        if (!authHeader) {
            return res.status(401).json({ error: 'Missing authorization header' });
        }
        const token = authHeader.split(' ')[1];
        try {
            const payload = jsonwebtoken_1.default.verify(token, JWT_SECRET);
            if (!allowedRoles.includes(payload.role)) {
                return res.status(403).json({ error: 'Forbidden: Insufficient role' });
            }
            // Strict scoping for students: a student can only ever act on or view their own ID
            if (payload.role === 'student' && req.params.studentId) {
                if (payload.studentId !== req.params.studentId) {
                    return res.status(403).json({ error: 'Forbidden: Cannot access other student data' });
                }
            }
            // Also check body if studentId is passed there (e.g., POST/PUT requests)
            if (payload.role === 'student' && req.body && req.body.studentId) {
                if (payload.studentId !== req.body.studentId) {
                    return res.status(403).json({ error: 'Forbidden: Cannot access other student data' });
                }
            }
            // Strict scoping for interviewer
            if (payload.role === 'interviewer' && req.params.panelId) {
                if (payload.panelId !== req.params.panelId) {
                    return res.status(403).json({ error: 'Forbidden: Cannot access other panel data' });
                }
            }
            if (payload.role === 'interviewer' && req.body && req.body.panelId) {
                if (payload.panelId !== req.body.panelId) {
                    return res.status(403).json({ error: 'Forbidden: Cannot access other panel data' });
                }
            }
            // Attach payload to request
            req.user = payload;
            next();
        }
        catch (err) {
            return res.status(401).json({ error: 'Invalid token' });
        }
    };
};
exports.authMiddleware = authMiddleware;
