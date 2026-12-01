const dotenv = require('dotenv');

module.exports = async function globalSetup() {
  dotenv.config();

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('Jest isolation guard: DATABASE_URL is not set.');
  }

  let dbName;
  try {
    const parsedDb = new URL(dbUrl);
    dbName = parsedDb.pathname.replace(/^\/+/, '');
  } catch {
    throw new Error(`Jest isolation guard: Invalid DATABASE_URL "${dbUrl}".`);
  }

  if (!dbName.endsWith('_test')) {
    throw new Error(
      `Jest isolation guard: Refusing to run destructive tests against database "${dbName}". Database name must end with "_test" (e.g. mutex_test).`
    );
  }

  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    throw new Error(
      'Jest isolation guard: REDIS_URL is not set. Specify a dedicated Redis DB index (e.g. redis://localhost:6379/15).'
    );
  }

  let redisDbIndex;
  try {
    const parsedRedis = new URL(redisUrl);
    redisDbIndex = parsedRedis.pathname.replace(/^\/+/, '');
  } catch {
    throw new Error(`Jest isolation guard: Invalid REDIS_URL "${redisUrl}".`);
  }

  if (!/^[1-9]\d*$/.test(redisDbIndex)) {
    throw new Error(
      `Jest isolation guard: Refusing to flush default Redis DB "${redisDbIndex || '0'}". REDIS_URL must specify a dedicated non-zero DB index such as /15.`
    );
  }
};
