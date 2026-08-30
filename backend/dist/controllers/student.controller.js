"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAggregateStats = void 0;
const prisma_1 = require("../prisma");
const redis_1 = require("../redis");
const getAggregateStats = async (req, res) => {
    try {
        const studentId = req.user?.studentId;
        if (!studentId)
            return res.status(401).json({ success: false, error: 'Unauthorized' });
        const student = await prisma_1.prisma.student.findUnique({
            where: { id: studentId },
            include: { role: true, currentRound: true }
        });
        if (!student)
            return res.status(404).json({ success: false, error: 'Student not found' });
        const allStudents = await prisma_1.prisma.student.findMany({
            where: { roleId: student.roleId }
        });
        const total = allStudents.length;
        const shortlisted = allStudents.filter(s => s.status === 'shortlisted').length;
        const rejected = allStudents.filter(s => s.status === 'rejected').length;
        const inProgress = allStudents.filter(s => ['waiting', 'called', 'in_progress', 'on_hold'].includes(s.status)).length;
        const activePanels = await prisma_1.prisma.panel.findMany({
            where: {
                active: true,
                currentStudentId: { not: null },
                round: { roleId: student.roleId }
            },
            include: { round: true }
        });
        let currentRoundName = student.currentRound?.name || 'N/A';
        if (activePanels.length > 0) {
            currentRoundName = activePanels[0].round?.name || currentRoundName;
        }
        let queuePosition = null;
        if (student.status === 'waiting' && student.currentRoundId) {
            const qKey = `waiting:${student.roleId}:${student.currentRoundId}`;
            const rank = await redis_1.redis.zrank(qKey, studentId);
            if (rank !== null) {
                queuePosition = rank + 1;
            }
        }
        return res.json({
            success: true,
            data: {
                total,
                shortlisted,
                rejected,
                inProgress,
                currentRound: currentRoundName,
                roleName: student.role?.name || 'Unknown Role',
                queuePosition
            }
        });
    }
    catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};
exports.getAggregateStats = getAggregateStats;
