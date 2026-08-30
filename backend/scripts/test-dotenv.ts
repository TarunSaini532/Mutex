import dotenv from 'dotenv';
const result = dotenv.config();
console.log('Dotenv result:', result);
console.log('process.env.JWT_SECRET:', process.env.JWT_SECRET);
