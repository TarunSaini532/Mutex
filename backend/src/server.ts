import express from 'express';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import { Server } from 'socket.io';
import { setupSockets } from './socket';
import { prisma } from './prisma';
import setupRoutes from './routes/setup.routes';
import authRoutes from './routes/auth.routes';
import actionRoutes from './routes/action.routes';
import interviewerRoutes from './routes/interviewer.routes';
import studentRoutes from './routes/student.routes';
import { redis } from './redis';

dotenv.config();

const allowedOrigins = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(',').map((origin) => origin.trim()).filter(Boolean)
  : ['http://localhost:3000', 'http://127.0.0.1:3000'];
const corsOrigin = allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins;

const app = express();
app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(express.json());

// Setup API Routes
app.use('/api/setup', setupRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/actions', actionRoutes);
app.use('/api/interviewer', interviewerRoutes);
app.use('/api/student', studentRoutes);

app.get('/health', async (req, res) => {
  try {
    // Check Postgres
    await prisma.$queryRaw`SELECT 1`;
    // Check Redis
    await redis.ping();
    res.status(200).json({ status: 'ok', postgres: 'connected', redis: 'connected' });
  } catch {
    // Do not leak internal error details (connection strings, hostnames, stack traces)
    res.status(503).json({ status: 'error', error: 'Service Unavailable' });
  }
});

const server = http.createServer(app);

// Setup Socket.io
const io = new Server(server, {
  cors: {
    origin: corsOrigin,
    methods: ['GET', 'POST'],
    credentials: true
  }
});
setupSockets(io);

// Setup Database
const PORT = process.env.PORT || 3001;

if (process.env.NODE_ENV !== 'test') {
  prisma.$connect().then(() => {
    console.log('Connected to PostgreSQL via Prisma');
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  }).catch(err => {
    console.error('Failed to connect to PostgreSQL', err);
  });
}

export { app, server, io };
