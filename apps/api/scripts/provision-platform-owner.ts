import { z } from 'zod';
import { pool } from '../src/db/pool.js';
import { withTransaction } from '../src/db/transaction.js';

async function provisionOwner(supabaseUserId: string) {
  return withTransaction(async (client) => {
    await client.query('LOCK TABLE platform_memberships IN SHARE ROW EXCLUSIVE MODE');
    const { rows: [account] } = await client.query<{ id: string; role: string | null }>(
      `SELECT u.id, m.role FROM users u
       LEFT JOIN platform_memberships m ON m.user_id = u.id
       WHERE u.supabase_user_id = $1`, [supabaseUserId],
    );
    if (!account) throw new Error('The designated account must sign in and open the platform portal first.');
    if (account.role === 'owner') return 'This account is already a platform owner.';
    if (account.role) throw new Error('This account already holds a platform role.');

    const owner = await client.query("SELECT 1 FROM platform_memberships WHERE role = 'owner'");
    if (owner.rowCount) throw new Error('The platform already has an owner.');

    await client.query("INSERT INTO platform_memberships (user_id, role) VALUES ($1, 'owner')", [account.id]);
    return 'The first platform owner has been provisioned.';
  });
}

try {
  const identity = z.uuid().safeParse(process.argv[2]);
  if (!identity.success) throw new Error('Pass the designated account’s verified Supabase user UUID.');
  console.log(await provisionOwner(identity.data));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not provision the platform owner.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
