import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { demoShowcase, profiles } from '../demo/directory.mjs';
import { pool } from '../dist/src/db/pool.js';
import { emptyProfile } from '../dist/src/generation/model.js';
import { publishDraft, saveDraft, setConsent } from '../dist/src/profiles/service.js';

export function assertLocalDatabase() {
  if (!['127.0.0.1', 'localhost', '::1'].includes(process.env.PGHOST) || process.env.PGSERVICE) {
    throw new Error('The demo scripts require the local Buildemics PostgreSQL database.');
  }
}

export function demoUserId(id) {
  const hash = createHash('sha256').update('buildemics.directory.demo.v1:' + id).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export async function seedDirectory() {
  assertLocalDatabase();
  const slugs = new Map();
  for (const item of profiles) {
    const identity = demoUserId(item.id);
    await pool.query('INSERT INTO users (supabase_user_id) VALUES ($1) ON CONFLICT (supabase_user_id) DO NOTHING', [identity]);
    const { rows: [existing] } = await pool.query(
      `SELECT u.id, p.slug, p.published_at, d.revision FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN student_profile_drafts d ON d.user_id = u.id WHERE u.supabase_user_id = $1`, [identity],
    );
    let slug = existing.slug;
    if (!existing.published_at) {
      const draft = await saveDraft(existing.id, {
        ...emptyProfile(), displayName: item.name, headline: item.title, subjects: [item.subject], skills: [item.skill],
        gradeLevel: item.grade, showGradeLevel: true,
        projects: [{ kind: item.kind, title: item.title, description: item.description, contribution: '', topics: [item.skill],
          completedOn: '', isPublic: true, isCardFeatured: true, links: [], ...demoShowcase[item.id] }],
      }, existing.revision ?? 0);
      await setConsent(existing.id, true);
      ({ slug } = await publishDraft(existing.id, draft.draft.revision));
    }
    await pool.query('UPDATE user_profiles SET is_buildemics_researcher = $2 WHERE user_id = $1 AND is_buildemics_researcher <> $2',
      [existing.id, item.badge]);
    slugs.set(item.id, slug);
  }
  return slugs;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(`Seeded ${(await seedDirectory()).size} synthetic student profiles.`); }
  finally { await pool.end(); }
}
