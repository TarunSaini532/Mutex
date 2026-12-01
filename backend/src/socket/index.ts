import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { AuthPayload } from '../middleware/auth';
import { prisma } from '../prisma';
import { setSocketEmitters, actionService } from '../services/action.service';

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is missing.');
}

const DRIVE_STATUS_RANK: Record<string, number> = { live: 0, setup: 1, ended: 2 };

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
      const payload = jwt.verify(token, JWT_SECRET) as AuthPayload;
      (socket as any).user = payload;
      next();
    } catch {
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', async (socket: Socket) => {
    const user = (socket as any).user as AuthPayload;

    socket.join('drive_room');

    if (user.role === 'student' && user.studentId) {
      socket.join(`student_${user.studentId}`);
    }

    socket.on('sync:full_state', async (arg1, arg2) => {
      const callback = typeof arg1 === 'function' ? arg1 : arg2;
      const requestedDriveId =
        typeof arg1 === 'object' && arg1 !== null && typeof arg1.driveId === 'string'
          ? arg1.driveId
          : undefined;

      try {
        if (user.role === 'student') {
          const student = await prisma.student.findUnique({
            where: { id: user.studentId },
            include: {
              driveSummaries: true,
              role: {
                select: {
                  id: true,
                  name: true,
                  drive: { select: { id: true, name: true, date: true, driveStatus: true } },
                },
              },
              currentRound: { select: { id: true, name: true, roundNumber: true } },
              currentPanel: { select: { id: true, label: true } },
            },
          });
          if (callback) callback({ success: true, data: student });
          return;
        }

        const allDrives = await prisma.drive.findMany({
          orderBy: { date: 'desc' },
          select: {
            id: true,
            name: true,
            date: true,
            driveStatus: true,
            _count: { select: { roles: true, panels: true } },
          },
        });

        allDrives.sort((a, b) => {
          const rankDiff = (DRIVE_STATUS_RANK[a.driveStatus] ?? 9) - (DRIVE_STATUS_RANK[b.driveStatus] ?? 9);
          if (rankDiff !== 0) return rankDiff;
          return new Date(b.date).getTime() - new Date(a.date).getTime();
        });

        const targetDrive =
          (requestedDriveId ? allDrives.find((d) => d.id === requestedDriveId) : undefined) ||
          allDrives.find((d) => d.driveStatus === 'live') ||
          allDrives.find((d) => d.driveStatus === 'setup') ||
          allDrives[0] ||
          null;

        const drivesSummary = allDrives.map((d) => ({
          id: d.id,
          name: d.name,
          date: d.date,
          driveStatus: d.driveStatus,
          roleCount: d._count.roles,
          panelCount: d._count.panels,
        }));

        const driveMeta = targetDrive
          ? {
              id: targetDrive.id,
              name: targetDrive.name,
              date: targetDrive.date,
              driveStatus: targetDrive.driveStatus,
            }
          : null;

        const roles = targetDrive
          ? await prisma.role.findMany({
              where: { driveId: targetDrive.id },
              select: { id: true, name: true },
              orderBy: { name: 'asc' },
            })
          : [];

        const rounds = targetDrive
          ? await prisma.round.findMany({
              where: { driveId: targetDrive.id },
              select: { id: true, roleId: true, roundNumber: true, name: true, isFinal: true },
              orderBy: { roundNumber: 'asc' },
            })
          : [];

        const studentCounts = targetDrive
          ? await prisma.student.groupBy({
              by: ['roleId', 'currentRoundId', 'status'],
              where: { role: { driveId: targetDrive.id } },
              _count: { _all: true },
            })
          : [];

        const queueStatsMap = new Map<
          string,
          {
            roleId: string;
            roundId: string;
            waitingCount: number;
            inProgressCount: number;
            onHoldCount: number;
            shortlistedCount: number;
            rejectedCount: number;
            absentCount: number;
          }
        >();

        for (const row of studentCounts) {
          const key = `${row.roleId}:${row.currentRoundId}`;
          const existing = queueStatsMap.get(key) || {
            roleId: row.roleId,
            roundId: row.currentRoundId,
            waitingCount: 0,
            inProgressCount: 0,
            onHoldCount: 0,
            shortlistedCount: 0,
            rejectedCount: 0,
            absentCount: 0,
          };
          if (row.status === 'waiting') existing.waitingCount += row._count._all;
          else if (row.status === 'in_progress' || row.status === 'called') existing.inProgressCount += row._count._all;
          else if (row.status === 'on_hold') existing.onHoldCount += row._count._all;
          else if (row.status === 'shortlisted') existing.shortlistedCount += row._count._all;
          else if (row.status === 'rejected') existing.rejectedCount += row._count._all;
          else if (row.status === 'absent') existing.absentCount += row._count._all;
          queueStatsMap.set(key, existing);
        }

        const queueStats = Array.from(queueStatsMap.values());

        if (user.role === 'coordinator' || user.role === 'spc') {
          const panels = await prisma.panel.findMany({
            where: targetDrive ? { driveId: targetDrive.id } : { active: true },
            include: { role: true, round: true, interviewer: { select: { id: true, name: true, company: true } } },
            orderBy: { label: 'asc' },
          });
          const students = await prisma.student.findMany({
            where: targetDrive ? { role: { driveId: targetDrive.id } } : {},
            include: { pendingDecisionByInterviewer: { select: { name: true } } },
            orderBy: [{ updatedAt: 'asc' }, { rollNo: 'asc' }],
          });
          if (callback) {
            callback({
              success: true,
              data: { drive: driveMeta, drives: drivesSummary, roles, rounds, queueStats, panels, students },
            });
          }
        } else {
          // Readonly / interviewer roles: strip currentStudentId, students, and interviewer PII
          const panels = await prisma.panel.findMany({
            where: targetDrive ? { driveId: targetDrive.id } : { active: true },
            include: { role: true, round: true },
            orderBy: { label: 'asc' },
          });
          const safePanels = panels.map((p) => ({
            id: p.id,
            driveId: p.driveId,
            label: p.label,
            status: p.status,
            roleId: p.roleId,
            roundId: p.roundId,
            active: p.active,
            role: p.role,
            round: p.round,
          }));
          if (callback) {
            callback({
              success: true,
              data: { drive: driveMeta, drives: drivesSummary, roles, rounds, queueStats, panels: safePanels },
            });
          }
        }
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
      }
    });

    socket.on('panel:call_next', async ({ panelId }, callback) => {
      if (user.role !== 'interviewer' && user.role !== 'coordinator') {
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
      if (user.role !== 'interviewer' && user.role !== 'coordinator') {
        if (callback) return callback({ success: false, error: 'Forbidden' });
        return;
      }
      try {
        const success = await actionService.recordResult(
          panelId,
          studentId,
          result,
          notes,
          rating,
          tags,
          user.studentId || socket.id,
          user.role
        );
        if (callback) {
          callback(success ? { success: true } : { success: false, error: 'Failed to record result' });
        }
      } catch (err: any) {
        if (callback) callback({ success: false, error: err.message });
      }
    });
  });
};
