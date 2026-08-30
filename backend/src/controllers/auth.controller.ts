import { Request, Response } from 'express';
import { prisma } from '../prisma';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is missing.');
}

export const loginStaff = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Email and password are required' });
    }

    const staff = await prisma.staffUser.findUnique({ where: { email } });
    if (!staff) {
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }

    const isMatch = await bcrypt.compare(password, staff.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { 
        id: staff.id,
        role: staff.role, 
        panelId: staff.assignedPanelId 
      },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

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
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const loginStudent = async (req: Request, res: Response) => {
  try {
    const { rollNo, password } = req.body;
    if (!rollNo || !password) {
      return res.status(400).json({ success: false, error: 'Roll number and PIN are required' });
    }

    const student = await prisma.student.findFirst({
      where: { rollNo },
      include: { credential: true }
    });

    if (!student || !student.credential) {
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }

    const isMatch = await bcrypt.compare(password, student.credential.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { 
        role: 'student', 
        studentId: student.id 
      },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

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
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const loginInterviewer = async (req: Request, res: Response) => {
  try {
    const { name, password } = req.body;
    if (!name || !password) {
      return res.status(400).json({ success: false, error: 'Name and password are required' });
    }

    const interviewer = await prisma.interviewer.findFirst({
      where: { name }
    });

    if (!interviewer) {
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }

    const isMatch = await bcrypt.compare(password, interviewer.credentialHash);
    if (!isMatch) {
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }

    // Look up panel assignment server-side, never trust client input
    const panel = await prisma.panel.findFirst({
      where: { interviewerId: interviewer.id, active: true }
    });

    if (!panel) {
      return res.status(403).json({ success: false, error: 'No active panel assigned to this interviewer' });
    }

    const token = jwt.sign(
      { 
        role: 'interviewer', 
        interviewerId: interviewer.id,
        panelId: panel.id
      },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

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
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const verifyMe = async (req: Request, res: Response) => {
  // authMiddleware already verified the token if they reach here
  return res.status(200).json({ success: true, data: (req as any).user });
};
