import dotenv from 'dotenv';
import { Pool, types, type PoolConfig } from 'pg';

// Domain amounts are numbers; operational dates must remain timezone-free strings.
types.setTypeParser(1700, Number);
types.setTypeParser(1082, (value) => value);
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const poolConfig: PoolConfig = {
  host: process.env.PGHOST || '127.0.0.1',
  port: parseInt(process.env.PGPORT || '5433', 10),
  user: process.env.PGUSER || 'postgres',
  password: process.env.PGPASSWORD || '',
  database: process.env.PGDATABASE || 'pump_system',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
};

export const pool = new Pool(poolConfig);

export const serverConfig = {
  port: parseInt(process.env.PORT || '3000', 10),
  host: process.env.HOST || '127.0.0.1',
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
} as const;

export type ServerConfig = typeof serverConfig;
