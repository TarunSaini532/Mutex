import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import path from 'path';

// Load .env from backend root
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const secret = process.env.JWT_SECRET || 'supersecret';

const token = jwt.sign(
  { role: 'coordinator' },
  secret,
  { expiresIn: '30d' }
);

console.log('--- Coordinator Token ---');
console.log(token);
console.log('-------------------------');
console.log('Use this token in your Authorization header: Bearer <token>');
