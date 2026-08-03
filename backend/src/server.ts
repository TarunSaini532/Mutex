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

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// Setup API Routes
app.use('/api/setup', setupRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/actions', actionRoutes);
app.use('/api/interviewer', interviewerRoutes);


const server = http.createServer(app);

// Setup Socket.io
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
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
