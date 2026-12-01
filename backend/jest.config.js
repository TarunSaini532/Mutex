const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Workaround for Node 22 on Windows returning EPERM from fs.realpathSync.native in virtualized/junctioned paths
if (fs.realpathSync && fs.realpathSync.native) {
  fs.realpathSync.native = fs.realpathSync;
}

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'supersecret';

const envPath = path.join(__dirname, '.env');
const fileEnv = fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath, 'utf8')) : {};

if (!process.env.DATABASE_URL) {
  if (process.env.TEST_DATABASE_URL) {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  } else {
    const baseDbUrl = fileEnv.DATABASE_URL || 'postgresql://root:password@localhost:5432/mutex';
    const parsed = new URL(baseDbUrl);
    const dbName = parsed.pathname.replace(/^\/+/, '');
    parsed.pathname = dbName.endsWith('_test') ? `/${dbName}` : `/${dbName || 'mutex'}_test`;
    process.env.DATABASE_URL = parsed.toString();
  }
}

if (!process.env.REDIS_URL) {
  if (process.env.TEST_REDIS_URL) {
    process.env.REDIS_URL = process.env.TEST_REDIS_URL;
  } else {
    const baseRedisUrl = fileEnv.REDIS_URL || 'redis://localhost:6379';
    const parsed = new URL(baseRedisUrl);
    parsed.pathname = '/15';
    process.env.REDIS_URL = parsed.toString();
  }
}

/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  globalSetup: '<rootDir>/tests/globalSetup.js',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  cacheDirectory: '<rootDir>/.jest-cache',
};
