"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.queueService = exports.redis = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const ioredis_1 = __importDefault(require("ioredis"));
const ioredis_mock_1 = __importDefault(require("ioredis-mock"));
// Use mock only if USE_MOCK_REDIS is set explicitly
const isTest = process.env.USE_MOCK_REDIS === 'true';
exports.redis = isTest ? new ioredis_mock_1.default() : new ioredis_1.default(process.env.REDIS_URL || 'redis://localhost:6379');
// Define scripts
const loadScript = (filename) => {
    return fs_1.default.readFileSync(path_1.default.join(__dirname, 'scripts', filename), 'utf8');
};
exports.redis.defineCommand('callNext', {
    numberOfKeys: 1,
    lua: loadScript('callNext.lua'),
});
exports.redis.defineCommand('unparkToFront', {
    numberOfKeys: 1,
    lua: loadScript('unparkToFront.lua'),
});
exports.redis.defineCommand('reassignPanelRole', {
    numberOfKeys: 1,
    lua: loadScript('reassignPanelRole.lua'),
});
exports.redis.defineCommand('togglePause', {
    numberOfKeys: 1,
    lua: loadScript('togglePause.lua'),
});
exports.redis.defineCommand('recordResultCascade', {
    numberOfKeys: 2,
    lua: loadScript('recordResultCascade.lua'),
});
exports.redis.defineCommand('manualOverride', {
    numberOfKeys: 2,
    lua: loadScript('manualOverride.lua'),
});
exports.queueService = {
    async callNext(panelId, interviewerId) {
        if (isTest) {
            const pKey = `panel:${panelId}`;
            const status = await exports.redis.hget(pKey, 'status');
            if (status !== 'idle')
                return null;
            const role = await exports.redis.hget(pKey, 'role');
            const round = await exports.redis.hget(pKey, 'round');
            if (!role || !round)
                return null;
            const qKey = `waiting:${role}:${round}`;
            // ZPOPMIN equivalent in ioredis-mock since zpopmin might not be supported:
            const members = await exports.redis.zrange(qKey, 0, 0);
            if (members && members.length > 0) {
                const studentId = members[0];
                await exports.redis.zrem(qKey, studentId);
                await exports.redis.hset(pKey, 'status', 'busy');
                await exports.redis.hset(pKey, 'currentStudentId', studentId);
                return studentId;
            }
            return null;
        }
        const result = await exports.redis.callNext(`panel:${panelId}`, interviewerId);
        return typeof result === 'string' ? result : null;
    },
    async manualOverride(panelId, queueKey, studentId, queueType) {
        if (isTest) {
            const pKey = `panel:${panelId}`;
            const status = await exports.redis.hget(pKey, 'status');
            if (status !== 'idle')
                return 'ERR_PANEL_BUSY';
            if (queueType === 'waiting') {
                const score = await exports.redis.zscore(queueKey, studentId);
                if (!score)
                    return 'ERR_STUDENT_NOT_WAITING';
                await exports.redis.zrem(queueKey, studentId);
            }
            else {
                const isMember = await exports.redis.sismember(queueKey, studentId);
                if (!isMember)
                    return 'ERR_STUDENT_NOT_WAITING';
                await exports.redis.srem(queueKey, studentId);
            }
            await exports.redis.hset(pKey, 'status', 'busy', 'currentStudentId', studentId);
            return 'OK';
        }
        const result = await exports.redis.manualOverride(`panel:${panelId}`, queueKey, studentId, queueType);
        return result;
    },
    async togglePause(panelId) {
        if (isTest) {
            const pKey = `panel:${panelId}`;
            const status = await exports.redis.hget(pKey, 'status');
            if (status === 'busy')
                return 'busy';
            const newStatus = status === 'paused' ? 'idle' : 'paused';
            await exports.redis.hset(pKey, 'status', newStatus);
            return newStatus;
        }
        const result = await exports.redis.togglePause(`panel:${panelId}`);
        return result;
    },
    async unparkToFront(role, round, studentId) {
        await exports.redis.unparkToFront(`waiting:${role}:${round}`, studentId);
    },
    async reassignPanelRole(panelId, newRole, newRound) {
        const result = await exports.redis.reassignPanelRole(`panel:${panelId}`, newRole, newRound);
        return !!result;
    },
    async recordResultCascade(panelId, expectedStudentId, result, nextRoundQueueKey, interviewerId) {
        if (isTest) {
            const pKey = `panel:${panelId}`;
            const currentStudentId = await exports.redis.hget(pKey, 'currentStudentId');
            if (currentStudentId !== expectedStudentId)
                return false;
            if (interviewerId) {
                await exports.redis.sadd(`student:${expectedStudentId}:seenBy`, interviewerId);
            }
            await exports.redis.hset(pKey, 'status', 'idle');
            await exports.redis.hdel(pKey, 'currentStudentId');
            if (result === 'pass' && nextRoundQueueKey) {
                await exports.redis.zadd(nextRoundQueueKey, Date.now(), expectedStudentId);
            }
            return true;
        }
        const res = await exports.redis.recordResultCascade(`panel:${panelId}`, nextRoundQueueKey || '', expectedStudentId, result, interviewerId);
        return !!res;
    },
    async addStudentToBack(role, round, studentId) {
        await exports.redis.zadd(`waiting:${role}:${round}`, Date.now(), studentId);
    },
    async initializePanel(panelId, role, round) {
        await exports.redis.hmset(`panel:${panelId}`, {
            role,
            round,
            status: 'idle'
        });
    },
    async clearRedis() {
        await exports.redis.flushdb();
    },
    async getPanelStatus(panelId) {
        return exports.redis.hgetall(`panel:${panelId}`);
    }
};
