import { join } from 'node:path';
import { isLoopbackAddress } from '../shared/loopback.ts';
import { readDotenv } from './env.ts';

export interface DatabaseCheck {
  variable: string;
  status: 'loopback' | 'remote';
}

const URL_VARS = [
  'DATABASE_URL',
  'DB_URL',
  'POSTGRES_URL',
  'MYSQL_URL',
  'MONGODB_URI',
  'REDIS_URL',
];
const HOST_VARS = ['DB_HOST', 'POSTGRES_HOST', 'MYSQL_HOST', 'PGHOST'];

function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  return h === '' || h === 'localhost' || h.endsWith('.localhost') || isLoopbackAddress(h);
}

/**
 * Requirements 3.6-3.8: inspect the target's `.env` for database hosts. Returns only variable
 * names and a status, never the value (which may hold a password).
 */
export async function checkDatabaseEnv(projectRoot: string): Promise<DatabaseCheck[]> {
  const env = await readDotenv(join(projectRoot, '.env'));
  const checks: DatabaseCheck[] = [];
  for (const variable of URL_VARS) {
    const value = env[variable];
    if (!value) continue;
    let host: string;
    try {
      const url = new URL(value);
      host = url.protocol === 'file:' || url.protocol.startsWith('sqlite') ? '' : url.hostname;
    } catch {
      host = value.startsWith('/') || value.startsWith('.') ? '' : value;
    }
    checks.push({ variable, status: isLocalHost(host) ? 'loopback' : 'remote' });
  }
  for (const variable of HOST_VARS) {
    const value = env[variable];
    if (value) checks.push({ variable, status: isLocalHost(value) ? 'loopback' : 'remote' });
  }
  return checks;
}
