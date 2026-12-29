import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function buildPoolConfigFromUrl(rawUrl: string): PoolConfig {
  try {
    const parsed = new URL(rawUrl);
    const isLocal =
      parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    // Remove sslmode/supa/pgbouncer params so pg v8 doesn't override rejectUnauthorized: false
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('supa');
    parsed.searchParams.delete('pgbouncer');
    return {
      connectionString: parsed.toString(),
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 5,
      connectionTimeoutMillis: 15000,
    };
  } catch {
    const isLocal =
      rawUrl.includes('localhost') || rawUrl.includes('127.0.0.1');
    return {
      connectionString: rawUrl,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 5,
      connectionTimeoutMillis: 15000,
    };
  }
}

export const createPool = () => {
  if (!global._postgresPool) {
    const sqlHost = process.env['SQL_HOST'];
    const connectionString =
      process.env['DATABASE_URL'] ||
      process.env['POSTGRES_URL'] ||
      process.env['POSTGRES_PRISMA_URL'] ||
      process.env['POSTGRES_URL_NON_POOLING'] ||
      process.env['SUPABASE_DB_URL'];

    const pgHost = process.env['POSTGRES_POOLER_HOST'] || process.env['POSTGRES_HOST'];
    const pgUserRaw = process.env['POSTGRES_USER'];
    const pgPassword = process.env['POSTGRES_PASSWORD'];
    const pgDatabase = process.env['POSTGRES_DATABASE'];
    const supabaseRef = process.env['SUPABASE_PROJECT_REF'];

    if (sqlHost) {
      // AI Studio / Cloud SQL structured env vars
      global._postgresPool = new Pool({
        host: sqlHost,
        user: process.env['SQL_USER'],
        password: process.env['SQL_PASSWORD'],
        database: process.env['SQL_DB_NAME'],
        max: 10,
        connectionTimeoutMillis: 15000,
      });
    } else if (connectionString) {
      // Vercel + Supabase PostgreSQL connection string (SSL compatible with pooler)
      global._postgresPool = new Pool(buildPoolConfigFromUrl(connectionString));
    } else if (pgHost && pgUserRaw && pgPassword && pgDatabase) {
      // Fallback for structured Vercel Postgres / Supabase env vars
      const usingPooler = pgHost.includes('pooler.supabase.com');
      const user =
        usingPooler && pgUserRaw === 'postgres' && supabaseRef
          ? `postgres.${supabaseRef}`
          : pgUserRaw;
      global._postgresPool = new Pool({
        host: pgHost,
        port: usingPooler ? 6543 : 5432,
        user,
        password: pgPassword,
        database: pgDatabase,
        ssl: { rejectUnauthorized: false },
        max: 5,
        connectionTimeoutMillis: 15000,
      });
    } else {
      // Lazy empty pool fallback (avoids crashing on module import)
      global._postgresPool = new Pool({
        max: 5,
        connectionTimeoutMillis: 15000,
      });
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
export { pool };
