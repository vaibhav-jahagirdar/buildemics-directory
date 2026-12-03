import { z } from 'zod';
import { pool } from '../db/pool.js';
import { profileSlug } from '../profiles/validators.js';

const sitemapBatch = 5000;
export const discoveryQuery = z.object({
  from: profileSlug.optional(),
  until: profileSlug.optional(),
  limit: z.string().regex(/^[1-9]\d{0,4}$/).transform(Number).pipe(z.number().max(49998)).optional(),
}).refine(({ from, until }) => !from || !until || from < until);

export async function listDiscoverableProfiles({ from, until, limit = sitemapBatch }: z.output<typeof discoveryQuery>) {
  const { rows } = await pool.query<{ slug: string; displayName: string; lastModified: Date }>(
    `SELECT slug, display_name AS "displayName", published_at AS "lastModified" FROM public_student_profiles
     WHERE ($1::text IS NULL OR slug COLLATE "C" >= $1) AND ($2::text IS NULL OR slug COLLATE "C" < $2)
     ORDER BY slug COLLATE "C" LIMIT $3`, [from ?? null, until ?? null, limit + 1],
  );
  return { profiles: rows.slice(0, limit), hasMore: rows.length > limit };
}

export async function listSitemapBoundaries() {
  const { rows } = await pool.query<{ slug: string }>(
    `SELECT slug FROM (
       SELECT slug, row_number() OVER (ORDER BY slug COLLATE "C") AS position FROM public_student_profiles
     ) published
     WHERE position > 1 AND (position - 1) % $1::int = 0
     ORDER BY position`, [sitemapBatch],
  );
  return { boundaries: rows.map(({ slug }) => slug) };
}
