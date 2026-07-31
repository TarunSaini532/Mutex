import { authMiddleware } from '../src/middleware/auth';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

describe('Auth Middleware', () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let next: NextFunction;

  beforeEach(() => {
    req = { headers: {}, params: {}, body: {} };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn()
    };
    next = jest.fn();
    process.env.JWT_SECRET = 'secret';
  });

  it('allows student to access their own data', () => {
    const token = jwt.sign({ role: 'student', studentId: 'stu123' }, 'secret');
    req.headers!.authorization = `Bearer ${token}`;
    req.params!.studentId = 'stu123';

    const middleware = authMiddleware(['student']);
    middleware(req as Request, res as Response, next);

    expect(next).toHaveBeenCalled();
  });

  it('blocks student from accessing another student data via params', () => {
    const token = jwt.sign({ role: 'student', studentId: 'stu123' }, 'secret');
    req.headers!.authorization = `Bearer ${token}`;
    req.params!.studentId = 'stu456'; // Trying to access someone else

    const middleware = authMiddleware(['student']);
    middleware(req as Request, res as Response, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: 'Forbidden: Cannot access other student data' });
    expect(next).not.toHaveBeenCalled();
  });

  it('blocks student from passing another studentId in body', () => {
    const token = jwt.sign({ role: 'student', studentId: 'stu123' }, 'secret');
    req.headers!.authorization = `Bearer ${token}`;
    req.body = { studentId: 'stu456' };

    const middleware = authMiddleware(['student']);
    middleware(req as Request, res as Response, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: 'Forbidden: Cannot access other student data' });
    expect(next).not.toHaveBeenCalled();
  });
});
