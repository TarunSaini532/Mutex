"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.io = exports.server = exports.app = void 0;
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const cors_1 = __importDefault(require("cors"));
const dotenv_1 = __importDefault(require("dotenv"));
const socket_io_1 = require("socket.io");
const socket_1 = require("./socket");
const prisma_1 = require("./prisma");
const setup_routes_1 = __importDefault(require("./routes/setup.routes"));
const auth_routes_1 = __importDefault(require("./routes/auth.routes"));
const action_routes_1 = __importDefault(require("./routes/action.routes"));
const interviewer_routes_1 = __importDefault(require("./routes/interviewer.routes"));
const student_routes_1 = __importDefault(require("./routes/student.routes"));
const redis_1 = require("./redis");
dotenv_1.default.config();
const FRONTEND_ORIGIN = process.env.FRONTEND_URL || 'http://localhost:3000';
const app = (0, express_1.default)();
exports.app = app;
app.use((0, cors_1.default)({ origin: FRONTEND_ORIGIN, credentials: true }));
app.use(express_1.default.json());
// Setup API Routes
app.use('/api/setup', setup_routes_1.default);
app.use('/api/auth', auth_routes_1.default);
app.use('/api/actions', action_routes_1.default);
app.use('/api/interviewer', interviewer_routes_1.default);
app.use('/api/student', student_routes_1.default);
app.get('/health', async (req, res) => {
    try {
        // Check Postgres
        await prisma_1.prisma.$queryRaw `SELECT 1`;
        // Check Redis
        await redis_1.redis.ping();
        res.status(200).json({ status: 'ok', postgres: 'connected', redis: 'connected' });
    }
    catch {
        // Do not leak internal error details (connection strings, hostnames, stack traces)
        res.status(503).json({ status: 'error', error: 'Service Unavailable' });
    }
});
const server = http_1.default.createServer(app);
exports.server = server;
// Setup Socket.io
const io = new socket_io_1.Server(server, {
    cors: {
        origin: FRONTEND_ORIGIN,
        methods: ['GET', 'POST'],
        credentials: true
    }
});
exports.io = io;
(0, socket_1.setupSockets)(io);
// Setup Database
const PORT = process.env.PORT || 3001;
if (process.env.NODE_ENV !== 'test') {
    prisma_1.prisma.$connect().then(() => {
        console.log('Connected to PostgreSQL via Prisma');
        server.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });
    }).catch(err => {
        console.error('Failed to connect to PostgreSQL', err);
    });
}
