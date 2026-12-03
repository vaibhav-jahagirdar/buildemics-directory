import pg from 'pg';

export const pool = new pg.Pool({ connectionTimeoutMillis: 5000 });

pool.on('error', (error) => {
  console.error('An idle PostgreSQL connection failed:', error.message);
});
