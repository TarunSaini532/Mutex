import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { AuthPayload } from '../middleware/auth';
import { prisma } from '../prisma';
import { setSocketEmitters, actionService } from '../services/action.service';

export const setupSockets = (io: Server) => {
  setSocketEmitters(
    (event: string, payload: any) => {
      io.to('drive_room').emit(event, payload);
    },
    (studentId: string, event: string, payload: any) => {
      io.to(`student_${studentId}`).emit(event, payload);
    }
  );

  io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token) return next(new Error('Authentication error'));
    
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET || 'supersecret') as AuthPayload;
      (socket as any).user = payload;
      next();
    } catch (err) {
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', async (socket: Socket) => {
    const user = (socket as any).user as AuthPayload;
    
    socket.join('drive_room');

    if (user.role === 'student' && user.studentId) {
      socket.join(`student_${user.studentId}`);
    }

    socket.on('sync:full_state', async (callback) => {
      try {
        if (user.role === 'student') {
          const student = await prisma.student.findUnique({ 
            where: { id: user.studentId },
            include: { driveSummaries: true }
          });
          if (callback) callback({ success: true, data: student });
        } else {
          const panels = await prisma.panel.findMany({ where: { active: true } });
          if (callback) callback({ success: true, data: { panels } });
        }
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    socket.on('panel:call_next', async ({ panelId }, callback) => {
      if (user.role !== 'spc' && user.role !== 'coordinator') {
        if (callback) return callback({ success: false, error: 'Forbidden' });
        return;
      }
      try {
        const studentId = await actionService.callNext(panelId, user.studentId || socket.id, user.role);
        if (studentId) {
          if (callback) callback({ success: true, data: { studentId } });
        } else {
          if (callback) callback({ success: false, error: 'Panel busy or queue empty' });
        }
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    socket.on('panel:record_result', async ({ panelId, studentId, result, notes, rating, tags }, callback) => {
      if (user.role !== 'spc' && user.role !== 'coordinator') {
        if (callback) return callback({ success: false, error: 'Forbidden' });
        return;
      }
      try {
        const success = await actionService.recordResult(
          panelId, studentId, result, notes, rating, tags, user.studentId || socket.id, user.role
        );
        if (success) {
          if (callback) callback({ success: true });
        } else {
          if (callback) callback({ success: false, error: 'Failed to record result' });
        }
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
      }
    });
  });
};
