import type { PoolClient } from 'pg';
import { pool } from './pool.js';

export async function withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let active = false;
  let discardClient = true;

  try {
    await client.query('BEGIN');
    active = true;
    discardClient = false;

    const result = await work(client);
    const { command } = await client.query('COMMIT');
    active = false;
    // PostgreSQL can report ROLLBACK here if work caught a failed SQL statement.
    if (command !== 'COMMIT') throw new Error('PostgreSQL did not commit the transaction.');
    return result;
  } catch (error) {
    if (active) {
      try {
        await client.query('ROLLBACK');
      } catch {
        discardClient = true;
      }
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}
