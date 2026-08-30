"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDriveResults = exports.updateDriveStatus = exports.assignInterviewers = exports.createInterviewersBulk = exports.createStaff = exports.bulkImportStudents = exports.syncPanels = exports.createPanel = exports.syncRounds = exports.createRound = exports.updateRole = exports.createRole = exports.createDrive = exports.getAllDrives = exports.getActiveDrive = void 0;
const prisma_1 = require("../prisma");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const crypto_1 = __importDefault(require("crypto"));
const aiSummary_service_1 = require("../services/aiSummary.service");
const action_service_1 = require("../services/action.service");
const checkDriveNotLiveOrEnded = async (driveId) => {
    const drive = await prisma_1.prisma.drive.findUnique({ where: { id: driveId } });
    if (!drive || drive.driveStatus !== 'setup') {
        throw new Error('Drive is no longer in setup phase. Operation forbidden.');
    }
};
const checkDriveNotEnded = async (driveId) => {
    const drive = await prisma_1.prisma.drive.findUnique({ where: { id: driveId } });
    if (!drive || drive.driveStatus === 'ended') {
        throw new Error('Drive has ended. Operation forbidden.');
    }
    return drive;
};
const handleAdditiveSync = async (driveId) => {
    const drive = await prisma_1.prisma.drive.findUnique({ where: { id: driveId } });
    if (drive?.driveStatus === 'live') {
        await action_service_1.actionService.applyAdditiveStateDiff(driveId);
    }
};
const getActiveDrive = async (req, res) => {
    try {
        const activeDrive = await prisma_1.prisma.drive.findFirst({
            where: { driveStatus: { in: ['setup', 'live', 'ended'] } },
            orderBy: { date: 'desc' }
        });
        return res.status(200).json({ success: true, data: activeDrive });
    }
    catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};
exports.getActiveDrive = getActiveDrive;
const getAllDrives = async (req, res) => {
    try {
        const drives = await prisma_1.prisma.drive.findMany({
            orderBy: { date: 'desc' },
            include: {
                _count: {
                    select: { roles: true, rounds: true, panels: true, interviewers: true }
                },
                roles: {
                    include: {
                        students: { select: { status: true } }
                    }
                }
            }
        });
        const drivesWithStats = drives.map(drive => {
            let totalStudents = 0;
            let shortlistedCount = 0;
            drive.roles.forEach(role => {
                totalStudents += role.students.length;
                shortlistedCount += role.students.filter(s => s.status === 'shortlisted').length;
            });
            // don't send all students down
            const rolesWithoutStudents = drive.roles.map(({ students, ...r }) => r);
            return {
                ...drive,
                roles: rolesWithoutStudents,
                _count: {
                    ...drive._count,
                    students: totalStudents,
                    shortlisted: shortlistedCount
                }
            };
        });
        return res.status(200).json({ success: true, data: drivesWithStats });
    }
    catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};
exports.getAllDrives = getAllDrives;
const createDrive = async (req, res) => {
    try {
        const { date } = req.body;
        // Only prevent creation if there is a LIVE drive currently running
        const existingLive = await prisma_1.prisma.drive.findFirst({
            where: { driveStatus: 'live' }
        });
        if (existingLive) {
            return res.status(400).json({ success: false, error: 'A live drive already exists. You must end it before creating a new one.' });
        }
        const drive = await prisma_1.prisma.drive.create({
            data: { date: new Date(date) }
        });
        return res.status(201).json({ success: true, data: drive });
    }
    catch (error) {
        if (error.code === 'P2002') {
            return res.status(400).json({ success: false, error: 'A live or setup drive already exists.' });
        }
        return res.status(500).json({ success: false, error: error.message });
    }
};
exports.createDrive = createDrive;
const createRole = async (req, res) => {
    try {
        const { driveId, name } = req.body;
        await checkDriveNotLiveOrEnded(driveId);
        const role = await prisma_1.prisma.role.create({
            data: { driveId, name }
        });
        return res.status(201).json({ success: true, data: role });
    }
    catch (error) {
        if (error.code === 'P2003') {
            return res.status(400).json({ success: false, error: 'Foreign key constraint failed: driveId does not exist.' });
        }
        return res.status(400).json({ success: false, error: error.message });
    }
};
exports.createRole = createRole;
const updateRole = async (req, res) => {
    try {
        const id = req.params.id;
        const { name, driveId } = req.body;
        if (!driveId) {
            return res.status(400).json({ success: false, error: 'driveId is required' });
        }
        await checkDriveNotLiveOrEnded(driveId);
        const role = await prisma_1.prisma.role.update({ where: { id }, data: { name } });
        return res.status(200).json({ success: true, data: role });
    }
    catch (error) {
        return res.status(400).json({ success: false, error: error.message });
    }
};
exports.updateRole = updateRole;
const createRound = async (req, res) => {
    try {
        const { driveId, roleId, roundNumber, name, isFinal } = req.body;
        const drive = await checkDriveNotEnded(driveId);
        const round = await prisma_1.prisma.round.create({
            data: { driveId, roleId, roundNumber, name, isFinal }
        });
        if (drive.driveStatus === 'live') {
            await prisma_1.prisma.auditLog.create({
                data: {
                    actorType: 'coordinator',
                    actorId: req.user?.id,
                    action: 'add_round',
                    meta: { roundName: name, isFinal }
                }
            });
        }
        await handleAdditiveSync(driveId);
        return res.status(201).json({ success: true, data: round });
    }
    catch (error) {
        if (error.code === 'P2003') {
            return res.status(400).json({ success: false, error: 'Foreign key constraint failed: roleId or driveId does not exist.' });
        }
        return res.status(400).json({ success: false, error: error.message });
    }
};
exports.createRound = createRound;
const syncRounds = async (req, res) => {
    try {
        const driveId = req.params.driveId;
        const { rounds, roleId } = req.body;
        const drive = await checkDriveNotEnded(driveId);
        // Fetch existing rounds ordered by roundNumber
        const existing = await prisma_1.prisma.round.findMany({
            where: { driveId, roleId },
            orderBy: { roundNumber: 'asc' }
        });
        const newRounds = [];
        for (let i = 0; i < rounds.length; i++) {
            const isFinal = rounds[i].isFinal;
            const name = rounds[i].name;
            const roundNumber = i + 1;
            if (i < existing.length) {
                const existingRound = existing[i];
                if (drive.driveStatus === 'live') {
                    if (existingRound.name !== name || existingRound.isFinal !== isFinal || existingRound.roundNumber !== roundNumber) {
                        throw new Error('Modifying existing rounds is forbidden while the drive is live.');
                    }
                }
                // Update in-place to preserve ID for panels
                const r = await prisma_1.prisma.round.update({
                    where: { id: existing[i].id },
                    data: { name, isFinal, roundNumber }
                });
                newRounds.push(r);
            }
            else {
                const r = await prisma_1.prisma.round.create({
                    data: { driveId, roleId, roundNumber, name, isFinal }
                });
                newRounds.push(r);
            }
        }
        // Delete any excess rounds
        if (existing.length > rounds.length) {
            throw new Error('Deletion of existing rounds is forbidden during or after the setup phase.');
        }
        await handleAdditiveSync(driveId);
        return res.status(200).json({ success: true, data: newRounds });
    }
    catch (error) {
        return res.status(400).json({ success: false, error: error.message });
    }
};
exports.syncRounds = syncRounds;
const createPanel = async (req, res) => {
    try {
        const { driveId, label, roleId, roundId } = req.body;
        const drive = await checkDriveNotEnded(driveId);
        const panel = await prisma_1.prisma.panel.create({
            data: { driveId, label, roleId, roundId }
        });
        if (drive.driveStatus === 'live') {
            await prisma_1.prisma.auditLog.create({
                data: {
                    actorType: 'coordinator',
                    actorId: req.user?.id,
                    action: 'add_panel',
                    panelId: panel.id,
                    meta: { panelLabel: label }
                }
            });
        }
        await handleAdditiveSync(driveId);
        return res.status(201).json({ success: true, data: panel });
    }
    catch (error) {
        if (error.code === 'P2003') {
            return res.status(400).json({ success: false, error: 'Foreign key constraint failed.' });
        }
        return res.status(400).json({ success: false, error: error.message });
    }
};
exports.createPanel = createPanel;
const syncPanels = async (req, res) => {
    try {
        const driveId = req.params.driveId;
        const { panels, roleId } = req.body;
        const drive = await checkDriveNotEnded(driveId);
        // Fetch existing panels
        const existing = await prisma_1.prisma.panel.findMany({
            where: { driveId, roleId },
            orderBy: { id: 'asc' }
        });
        const newPanels = [];
        for (let i = 0; i < panels.length; i++) {
            const p = panels[i];
            if (i < existing.length) {
                const existingPanel = existing[i];
                if (drive.driveStatus === 'live') {
                    if (existingPanel.label !== p.label || existingPanel.roundId !== p.roundId) {
                        throw new Error('Modifying existing panels is forbidden while the drive is live.');
                    }
                }
                // Update in-place to preserve interviewerId mapping
                const pnl = await prisma_1.prisma.panel.update({
                    where: { id: existing[i].id },
                    data: { roundId: p.roundId, label: p.label }
                });
                newPanels.push(pnl);
            }
            else {
                const pnl = await prisma_1.prisma.panel.create({
                    data: { driveId, roleId, roundId: p.roundId, label: p.label }
                });
                newPanels.push(pnl);
            }
        }
        if (existing.length > panels.length) {
            throw new Error('Deletion of existing panels is forbidden during or after the setup phase.');
        }
        await handleAdditiveSync(driveId);
        return res.status(200).json({ success: true, data: newPanels });
    }
    catch (error) {
        return res.status(400).json({ success: false, error: error.message });
    }
};
exports.syncPanels = syncPanels;
const bulkImportStudents = async (req, res) => {
    try {
        const { driveId, students } = req.body; // array of { rollNo, name, roleId, currentRoundId }
        if (!driveId) {
            return res.status(400).json({ success: false, error: 'driveId is required' });
        }
        const drive = await checkDriveNotEnded(driveId);
        if (!Array.isArray(students)) {
            return res.status(400).json({ success: false, error: 'Expected students array' });
        }
        const results = [];
        // Pre-generate pins and hashes outside of the transaction closure
        const prepared = await Promise.all(students.map(async (s) => {
            const pin = crypto_1.default.randomInt(100000, 999999).toString();
            const hash = await bcryptjs_1.default.hash(pin, 10);
            return {
                studentData: {
                    rollNo: String(s.rollNo),
                    name: String(s.name),
                    email: s.email ? String(s.email) : null,
                    supersetId: s.supersetId ? String(s.supersetId) : null,
                    roleId: String(s.roleId),
                    currentRoundId: String(s.currentRoundId)
                },
                pin,
                hash
            };
        }));
        // Create all students via an interactive transaction so they succeed or fail together
        const createdStudents = await prisma_1.prisma.$transaction(prepared.map(p => prisma_1.prisma.student.create({
            data: {
                ...p.studentData,
                credential: {
                    create: {
                        passwordHash: p.hash
                    }
                }
            }
        })));
        for (let i = 0; i < createdStudents.length; i++) {
            results.push({
                id: createdStudents[i].id,
                rollNo: createdStudents[i].rollNo,
                name: createdStudents[i].name,
                pin: prepared[i].pin
            });
        }
        if (req.query.format === 'csv') {
            const csvLines = ['id,rollNo,name,pin'];
            results.forEach(r => {
                // Enclose in quotes to handle names with commas
                csvLines.push(`${r.id},"${r.rollNo}","${r.name}",${r.pin}`);
            });
            const csvString = csvLines.join('\n');
            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', 'attachment; filename="students_pins.csv"');
            return res.status(201).send(csvString);
        }
        if (drive.driveStatus === 'live') {
            const auditLogs = createdStudents.map(student => ({
                actorType: 'coordinator',
                actorId: req.user?.id,
                action: 'add_student',
                studentId: student.id,
                meta: { rollNo: student.rollNo, name: student.name }
            }));
            await prisma_1.prisma.auditLog.createMany({
                data: auditLogs
            });
        }
        await handleAdditiveSync(driveId);
        return res.status(201).json({ success: true, data: results });
    }
    catch (error) {
        if (error.code === 'P2003') {
            return res.status(400).json({ success: false, error: 'Foreign key constraint failed. Ensure roleId and currentRoundId are valid for all students.' });
        }
        return res.status(400).json({ success: false, error: error.message });
    }
};
exports.bulkImportStudents = bulkImportStudents;
const createStaff = async (req, res) => {
    try {
        const { email, password, role, assignedPanelId } = req.body;
        if (!email || !password || !role) {
            return res.status(400).json({ success: false, error: 'Email, password, and role are required' });
        }
        // Domain validation: StaffUser accounts (coordinator, spc) must use Chitkara institutional emails.
        // NOTE: This restriction does NOT apply to Interviewer accounts — interviewers are external
        // guests from visiting companies and will never have @chitkara.edu.in emails, by design.
        const ALLOWED_DOMAIN = '@chitkara.edu.in';
        if (!email.toLowerCase().endsWith(ALLOWED_DOMAIN)) {
            return res.status(400).json({
                success: false,
                error: `Staff accounts must use a Chitkara institutional email (ending in ${ALLOWED_DOMAIN}).`
            });
        }
        const hash = await bcryptjs_1.default.hash(password, 10);
        const staff = await prisma_1.prisma.staffUser.create({
            data: {
                email,
                passwordHash: hash,
                role,
                assignedPanelId: assignedPanelId || null
            }
        });
        return res.status(201).json({ success: true, data: { id: staff.id, email: staff.email, role: staff.role } });
    }
    catch (error) {
        if (error.code === 'P2002') {
            return res.status(400).json({ success: false, error: 'Email already exists' });
        }
        return res.status(500).json({ success: false, error: error.message });
    }
};
exports.createStaff = createStaff;
const createInterviewersBulk = async (req, res) => {
    try {
        const { driveId, interviewers } = req.body; // array of { driveId, name, company, password }
        if (!driveId) {
            return res.status(400).json({ success: false, error: 'driveId is required' });
        }
        await checkDriveNotLiveOrEnded(driveId);
        if (!Array.isArray(interviewers)) {
            return res.status(400).json({ success: false, error: 'Expected interviewers array' });
        }
        const results = [];
        const prepared = await Promise.all(interviewers.map(async (i) => {
            const hash = await bcryptjs_1.default.hash(i.password, 10);
            return {
                interviewerData: {
                    driveId: String(i.driveId),
                    name: String(i.name),
                    company: String(i.company),
                    credentialHash: hash
                }
            };
        }));
        const created = await prisma_1.prisma.$transaction(prepared.map(p => prisma_1.prisma.interviewer.create({
            data: p.interviewerData
        })));
        for (let i = 0; i < created.length; i++) {
            results.push({
                id: created[i].id,
                driveId: created[i].driveId,
                name: created[i].name,
                company: created[i].company
            });
        }
        await handleAdditiveSync(driveId);
        return res.status(201).json({ success: true, data: results });
    }
    catch (error) {
        return res.status(400).json({ success: false, error: error.message });
    }
};
exports.createInterviewersBulk = createInterviewersBulk;
const assignInterviewers = async (req, res) => {
    try {
        const driveId = req.params.driveId;
        const { assignments } = req.body; // array of { panelId, interviewerId }
        const drive = await checkDriveNotEnded(driveId);
        const updates = assignments.map((a) => prisma_1.prisma.panel.update({
            where: { id: a.panelId },
            data: { interviewerId: a.interviewerId || null }
        }));
        await prisma_1.prisma.$transaction(updates);
        await handleAdditiveSync(driveId);
        return res.status(200).json({ success: true });
    }
    catch (error) {
        return res.status(400).json({ success: false, error: error.message });
    }
};
exports.assignInterviewers = assignInterviewers;
const updateDriveStatus = async (req, res) => {
    try {
        const id = req.params.id;
        const { driveStatus } = req.body; // 'setup', 'live', 'ended'
        if (!['setup', 'live', 'ended'].includes(driveStatus)) {
            return res.status(400).json({ success: false, error: 'Invalid driveStatus' });
        }
        if (driveStatus === 'live') {
            // Prevent multiple live drives
            const existingLive = await prisma_1.prisma.drive.findFirst({ where: { driveStatus: 'live' } });
            if (existingLive) {
                if (existingLive.id !== id) {
                    return res.status(400).json({ success: false, error: 'Another drive is currently live. You must end it before starting a new one.' });
                }
                else {
                    return res.status(400).json({ success: false, error: 'Drive is already live.' });
                }
            }
            const roles = await prisma_1.prisma.role.findMany({ where: { driveId: id } });
            for (const role of roles) {
                const finalRounds = await prisma_1.prisma.round.count({ where: { roleId: role.id, isFinal: true } });
                if (finalRounds !== 1) {
                    return res.status(400).json({ success: false, error: `Role ${role.name} must have exactly one final round. Found ${finalRounds}.` });
                }
            }
            // Check for orphaned panels
            const orphanedPanels = await prisma_1.prisma.panel.count({ where: { driveId: id, roundId: null } });
            if (orphanedPanels > 0) {
                return res.status(400).json({ success: false, error: 'Cannot go live: Some panels are orphaned from their rounds. Please revisit the Panels step and save changes.' });
            }
            // Check for unassigned interviewers
            const unassignedInterviewers = await prisma_1.prisma.interviewer.count({
                where: { driveId: id, panels: { none: {} } }
            });
            if (unassignedInterviewers > 0) {
                return res.status(400).json({ success: false, error: 'Cannot go live: Some interviewers are not assigned to any panel. Please revisit the Data Import step and fix mapping.' });
            }
            // Check for unmanned panels
            const unmannedPanels = await prisma_1.prisma.panel.count({
                where: { driveId: id, interviewerId: null }
            });
            if (unmannedPanels > 0) {
                return res.status(400).json({ success: false, error: 'Cannot go live: Some panels do not have an assigned interviewer. Please revisit the Data Import step.' });
            }
        }
        const drive = await prisma_1.prisma.drive.update({
            where: { id },
            data: { driveStatus }
        });
        if (driveStatus === 'live') {
            await action_service_1.actionService.rebuildRedisState();
        }
        if (driveStatus === 'ended') {
            // Find unresolved pending decisions and Auto-reject
            const unresolved = await prisma_1.prisma.student.findMany({
                where: { pendingDecisionByInterviewerId: { not: null } }
            });
            for (const student of unresolved) {
                await prisma_1.prisma.student.update({
                    where: { id: student.id },
                    data: { status: 'rejected', pendingDecisionByInterviewerId: null }
                });
                await prisma_1.prisma.auditLog.create({
                    data: {
                        actorType: 'system',
                        action: 'recordResult',
                        studentId: student.id,
                        meta: { result: 'reject', tags: [], rating: null, note: 'Automatic resolution due to drive end' }
                    }
                });
            }
            // Trigger background job, do not await it
            (0, aiSummary_service_1.generateDriveSummaries)(id).catch(err => {
                console.error('Background AI summary generation failed entirely:', err);
            });
        }
        return res.status(200).json({ success: true, data: drive });
    }
    catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};
exports.updateDriveStatus = updateDriveStatus;
const getDriveResults = async (req, res) => {
    try {
        const id = req.params.id;
        // Only return results if the drive is live or ended.
        const drive = await prisma_1.prisma.drive.findUnique({ where: { id } });
        if (!drive)
            return res.status(404).json({ success: false, error: 'Drive not found' });
        if (drive.driveStatus === 'setup') {
            return res.status(400).json({ success: false, error: 'Results not available for a drive in setup phase' });
        }
        const students = await prisma_1.prisma.student.findMany({
            where: { role: { driveId: id } },
            include: {
                driveSummaries: {
                    where: { driveId: id }
                }
            },
            orderBy: { rollNo: 'asc' }
        });
        const results = students.map(student => ({
            rollNo: student.rollNo,
            name: student.name,
            status: student.status, // "in_progress", "shortlisted", "rejected", "pending", "absent"
            aiSummary: student.driveSummaries[0]?.content || null
        }));
        return res.status(200).json({ success: true, data: results });
    }
    catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
};
exports.getDriveResults = getDriveResults;
