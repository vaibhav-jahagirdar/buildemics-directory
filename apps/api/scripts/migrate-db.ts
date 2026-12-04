import { readdir, readFile } from 'node:fs/promises';
import { pool } from '../src/db/pool.js';

const migrations = new URL('../../db/migrations/', import.meta.url);

async function migrate() {
  const password = process.env.BUILDEMICS_RUNTIME_PGPASSWORD;
  if (!password) throw new Error('Set BUILDEMICS_RUNTIME_PGPASSWORD for the runtime role.');

  const files = (await readdir(migrations)).filter((file) => /^\d{3}_[a-z0-9_]+\.sql$/.test(file)).sort();
  if (files.length === 0) throw new Error('No database migrations were found.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(726149, 1)');
    await client.query(`
      CREATE SCHEMA IF NOT EXISTS deployment;
      CREATE TABLE IF NOT EXISTS deployment.schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const { rows } = await client.query<{ name: string }>('SELECT name FROM deployment.schema_migrations');
    const applied = new Set(rows.map(({ name }) => name));
    for (const file of files) {
      if (applied.has(file)) continue;
      await client.query(await readFile(new URL(file, migrations), 'utf8'));
      await client.query('INSERT INTO deployment.schema_migrations (name) VALUES ($1)', [file]);
    }

    const { rowCount } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'buildemics_app'");
    const { rows: [role] } = await client.query<{ statement: string }>(
      "SELECT format('%s ROLE buildemics_app LOGIN PASSWORD %L', $1::text, $2::text) AS statement",
      [rowCount ? 'ALTER' : 'CREATE', password],
    );
    if (!role) throw new Error('PostgreSQL did not return a runtime role statement.');
    await client.query(role.statement);
    await client.query(`
      GRANT USAGE ON SCHEMA public TO buildemics_app;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO buildemics_app;
      GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO buildemics_app;
      CREATE SCHEMA IF NOT EXISTS pgboss;
      GRANT USAGE, CREATE ON SCHEMA pgboss TO buildemics_app;
    `);
    await client.query('COMMIT');
    console.log(`Database schema ready (${files.length} tracked migrations).`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

try {
  await migrate();
} catch (error) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : 'unknown';
  console.error('Database migration failed. PostgreSQL error code:', code);
  process.exitCode = 1;
} finally {
  await pool.end();
}
