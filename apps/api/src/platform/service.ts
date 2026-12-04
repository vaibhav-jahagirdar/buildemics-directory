import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { ApiError } from '../api-error.js';
import { pool } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';

type PlatformRole = 'owner' | 'admin';
const permittedRoles = {
  manageStaff: ['owner'],
  manageResearcherBadge: ['owner', 'admin'],
} satisfies Record<string, readonly PlatformRole[]>;
type PlatformPermission = keyof typeof permittedRoles;

export async function platformRole(userId: string, client?: PoolClient): Promise<PlatformRole | null> {
  const { rows: [member] } = await (client ?? pool).query<{ role: PlatformRole }>(
    `SELECT role FROM platform_memberships WHERE user_id = $1${client ? ' FOR SHARE' : ''}`,
    [userId],
  );
  return member?.role ?? null;
}

async function requirePlatformPermission(userId: string, permission: PlatformPermission, client?: PoolClient) {
  const role = await platformRole(userId, client);
  const allowed: readonly PlatformRole[] = permittedRoles[permission];
  if (!role || !allowed.includes(role)) throw new ApiError('FORBIDDEN');
}

function withMembershipTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  return withTransaction(async (client) => {
    // Invitation redemption, reissue, and revocation must see each other's committed state.
    await client.query('LOCK TABLE platform_memberships IN SHARE ROW EXCLUSIVE MODE');
    return work(client);
  });
}

function inviteHash(code: string): Buffer {
  return createHash('sha256').update(code).digest();
}

export async function listPlatformAccess(actorId: string) {
  await requirePlatformPermission(actorId, 'manageStaff');
  const [members, invites] = await Promise.all([
    pool.query<{ user_id: string; email: string; granted_at: Date }>(
      `SELECT user_id, invite_email AS email, granted_at FROM platform_memberships
       WHERE role = 'admin' ORDER BY granted_at DESC`,
    ),
    pool.query<{ id: string; email: string; expires_at: Date }>(
      `SELECT id, email, expires_at FROM platform_admin_invites AS invite
       WHERE accepted_at IS NULL AND cancelled_at IS NULL AND expires_at > now()
         AND EXISTS (SELECT 1 FROM platform_memberships WHERE user_id = invite.invited_by AND role = 'owner')
       ORDER BY created_at DESC`,
    ),
  ]);
  return { admins: members.rows, invitations: invites.rows };
}

export async function inviteAdmin(actorId: string, email: string) {
  const code = randomBytes(32).toString('base64url');
  return withMembershipTransaction(async (client) => {
    await requirePlatformPermission(actorId, 'manageStaff', client);
    const member = await client.query('SELECT 1 FROM platform_memberships WHERE invite_email = $1', [email]);
    if (member.rowCount) throw new ApiError('CONFLICT', 'This email already has admin access.');

    await client.query(
      `UPDATE platform_admin_invites SET cancelled_at = now()
       WHERE email = $1 AND cancelled_at IS NULL AND accepted_at IS NULL`, [email],
    );
    const { rows: [invitation] } = await client.query<{ id: string; email: string; expires_at: Date }>(
      `INSERT INTO platform_admin_invites (email, token_hash, invited_by, expires_at)
       VALUES ($1, $2, $3, now() + interval '7 days') RETURNING id, email, expires_at`,
      [email, inviteHash(code), actorId],
    );
    if (!invitation) throw new Error('Could not create an admin invitation.');
    return { invitation, code };
  });
}

export async function acceptAdminInvite(userId: string, email: string, code: string) {
  return withMembershipTransaction(async (client) => {
    if (await platformRole(userId, client)) throw new ApiError('CONFLICT', 'This account already has platform access.');
    const { rows: [invitation] } = await client.query<{ invited_by: string | null }>(
      `UPDATE platform_admin_invites AS invite SET accepted_at = now()
       WHERE token_hash = $1 AND email = $2 AND expires_at > now()
         AND accepted_at IS NULL AND cancelled_at IS NULL
         AND EXISTS (SELECT 1 FROM platform_memberships WHERE user_id = invite.invited_by AND role = 'owner')
       RETURNING invited_by`, [inviteHash(code), email],
    );
    if (!invitation) throw new ApiError('FORBIDDEN', 'This invitation is unavailable for your signed-in email.');
    const member = await client.query('SELECT 1 FROM platform_memberships WHERE invite_email = $1', [email]);
    if (member.rowCount) throw new ApiError('CONFLICT', 'This email already has admin access.');

    await client.query(
      `INSERT INTO platform_memberships (user_id, role, invite_email, granted_by)
       VALUES ($1, 'admin', $2, $3)`, [userId, email, invitation.invited_by],
    );
  });
}

export async function cancelAdminInvite(actorId: string, inviteId: string) {
  return withMembershipTransaction(async (client) => {
    await requirePlatformPermission(actorId, 'manageStaff', client);
    const updated = await client.query(
      `UPDATE platform_admin_invites SET cancelled_at = now()
       WHERE id = $1 AND accepted_at IS NULL AND cancelled_at IS NULL`, [inviteId],
    );
    if (!updated.rowCount) throw new ApiError('NOT_FOUND', 'Pending invitation not found.');
  });
}

export async function revokeAdmin(actorId: string, memberId: string) {
  return withMembershipTransaction(async (client) => {
    await requirePlatformPermission(actorId, 'manageStaff', client);
    const { rows: [member] } = await client.query<{ invite_email: string }>(
      `DELETE FROM platform_memberships WHERE user_id = $1 AND role = 'admin' RETURNING invite_email`, [memberId],
    );
    if (!member) throw new ApiError('NOT_FOUND', 'Admin account not found.');
    await client.query(
      `UPDATE platform_admin_invites SET cancelled_at = now()
       WHERE email = $1 AND accepted_at IS NULL AND cancelled_at IS NULL`, [member.invite_email],
    );
  });
}

export async function setResearcherBadge(actorId: string, slug: string, isResearcher: boolean) {
  return withTransaction(async (client) => {
    await requirePlatformPermission(actorId, 'manageResearcherBadge', client);
    const updated = await client.query(
      'UPDATE user_profiles SET is_buildemics_researcher = $1 WHERE slug = $2', [isResearcher, slug],
    );
    if (!updated.rowCount) throw new ApiError('NOT_FOUND', 'Student profile not found.');
  });
}
