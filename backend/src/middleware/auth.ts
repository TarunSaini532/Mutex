import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthPayload {
  role: 'spc' | 'coordinator' | 'student' | 'readonly';
  studentId?: string; // only for student
  panelId?: string; // optionally for spc
}

export const authMiddleware = (allowedRoles: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: 'Missing authorization header' });
    }

    const token = authHeader.split(' ')[1];
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET || 'supersecret') as AuthPayload;
      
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

      // Attach payload to request
      (req as any).user = payload;
      next();
    } catch (err) {
      return res.status(401).json({ error: 'Invalid token' });
    }
  };
};
