import { pool } from '../src/db/pool.js';

interface DatabaseConnection {
  database: string;
  role: string;
}

try {
  const { rows: [result] } = await pool.query<DatabaseConnection>('SELECT current_database() AS database, current_user AS role');
  if (!result) throw new Error('PostgreSQL returned no connection details.');
  console.log(`Connected to PostgreSQL database ${result.database} as ${result.role}.`);
} catch (error) {
  console.error(`PostgreSQL connection failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
