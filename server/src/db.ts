import pg from 'pg';
import { config } from './config.js';

const { Pool } = pg;

export const pool = new Pool(
  config.db.connectionString
    ? {
        connectionString: config.db.connectionString,
        max: config.db.max,
      }
    : {
        host: config.db.host,
        port: config.db.port,
        database: config.db.name,
        user: config.db.user,
        password: config.db.password,
        max: config.db.max,
      },
);

pool.on('error', (err) => {
  console.error('[db] unexpected pool error', err);
});

/** Run a query and return rows. */
export async function query<T = any>(text: string, params?: any[]): Promise<T[]> {
  const res = await pool.query(text, params);
  return res.rows as T[];
}

/** Run a query and return the first row or null. */
export async function queryOne<T = any>(text: string, params?: any[]): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/** Run a callback inside a transaction. */
export async function withTx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Minimal query surface of a pooled client — lets route handlers run their
 * queries on the SAME connection withUser() set the GUC on (pool.query would
 * land on a random connection and lose the identity). */
export type QueryableClient = Pick<pg.PoolClient, 'query'>;

/**
 * Run a callback inside a transaction scoped to `userId` for Row Level Security.
 *
 * `SET LOCAL` only lives for this transaction, and the connection is never handed
 * back to the pool before COMMIT/ROLLBACK (client released in `finally`), so two
 * concurrent requests can't see each other's identity. User-scoped tables in
 * db/schema.sql read `public.app_current_user_id()`, which resolves to this value.
 */
export async function withUser<T>(userId: string, fn: (client: QueryableClient) => Promise<T>): Promise<T> {
  return withTx(async (client) => {
    await client.query('SELECT set_config($1, $2, true)', ['app.current_user_id', userId]);
    return fn(client);
  });
}
