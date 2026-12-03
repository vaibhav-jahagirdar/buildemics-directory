import { z } from 'zod';
import type { DirectoryCard, DirectoryPage } from '@buildemics/contracts/directory';
import { publicCardProjectJoin } from '../profiles/public.js';
import { pool } from '../db/pool.js';
import { embedDirectoryQuery } from './embeddings.js';

const queryText = (max: number) => z.string().trim().max(max).refine((value) => !value.includes('\u0000')).default('');
export const directoryQuery = z.object({
  q: queryText(180),
  skill: queryText(100),
  subject: queryText(100),
  project: queryText(160),
  grade: z.union([z.literal(''), z.string().regex(/^(?:[1-9]|1[0-2])$/)]).default(''),
  page: z.string().regex(/^[1-9]\d{0,3}$/).default('1').transform(Number),
});

const pageSize = 18;
const selectedColumns = `p.slug, p.display_name AS "displayName", p.headline, p.card_institution_name AS "institutionName",
  p.card_grade_level AS "gradeLevel", p.card_skills AS skills, p.is_buildemics_researcher AS "isBuildemicsResearcher",
  work.project`;

const eligible = `
  ($1 = '' OR EXISTS (SELECT 1 FROM unnest(p.skills) s(value) WHERE lower(s.value) = lower($1)))
  AND ($2 = '' OR EXISTS (SELECT 1 FROM unnest(p.subjects) s(value) WHERE lower(s.value) = lower($2)))
  AND ($3::smallint IS NULL OR p.grade_level = $3)
  AND ($4 = '' OR EXISTS (SELECT 1 FROM public_student_projects project
    WHERE project.profile_user_id = p.user_id AND strpos(lower(project.title), lower($4)) > 0))
`;

export async function searchDirectory(input: z.output<typeof directoryQuery>, embed = embedDirectoryQuery,
  mode: 'keyword' | 'vector' | 'hybrid' = 'hybrid',
): Promise<DirectoryPage> {
  const { q, skill, subject, grade, project, page } = input;
  const params = [skill, subject, grade ? Number(grade) : null, project, (page - 1) * pageSize, pageSize + 1];
  const vector = q && mode !== 'keyword' ? await embed(q) : null;
  const { rows } = q
    ? await pool.query<DirectoryCard>(
      `WITH q AS (
        SELECT plainto_tsquery('english', $7) AS full, plainto_tsquery('simple', $7) AS literal,
          coalesce(to_tsquery('simple', string_agg(quote_literal(term), ' | ')), ''::tsquery) AS partial,
          coalesce(array_agg(term), '{}'::text[]) AS terms
        FROM unnest(tsvector_to_array(to_tsvector('english', $7))) t(term)
        WHERE term NOT IN ('student', 'peopl', 'someon', 'show', 'find', 'research', 'project', 'work', 'studi', 'investig')
      ), candidates AS NOT MATERIALIZED (
        SELECT p.user_id, p.display_name, p.skills, p.subjects, d.keywords, d.embedding, d.embedding_model
        FROM public_student_profiles p JOIN student_directory_documents d
          ON d.user_id = p.user_id AND d.publication_time = p.published_at
        WHERE ${eligible}
      ), lexical AS (
        SELECT user_id, tier, row_number() OVER (ORDER BY tier DESC, score DESC, user_id) AS rank
        FROM (
          SELECT c.user_id,
            CASE
              WHEN profile_text_key(c.display_name) = profile_text_key($7) THEN 3
              WHEN EXISTS (SELECT 1 FROM unnest(c.skills || c.subjects) tag WHERE profile_text_key(tag) = profile_text_key($7))
                OR EXISTS (SELECT 1 FROM public_student_projects w WHERE w.profile_user_id = c.user_id
                  AND profile_text_key(w.title) = profile_text_key($7)) THEN 2
              WHEN c.keywords @@ q.full OR c.keywords @@ q.literal OR cardinality(q.terms) = 1 THEN 1
              ELSE 0
            END AS tier,
            4 * ts_rank_cd(c.keywords, q.full) + ts_rank_cd(c.keywords, q.literal) + ts_rank_cd(c.keywords, q.partial) AS score
          FROM candidates c CROSS JOIN q
          WHERE $10::boolean AND (c.keywords @@ q.full OR c.keywords @@ q.literal
            OR profile_text_key(c.display_name) = profile_text_key($7)
            OR (c.keywords @@ q.partial AND (
              SELECT count(*) FROM unnest(q.terms) AS words(term)
              WHERE words.term = ANY(tsvector_to_array(c.keywords))
            ) >= least(cardinality(q.terms), 2)))
        ) matched
        ORDER BY tier DESC, score DESC, user_id LIMIT 180
      ), semantic AS (
        SELECT c.user_id, row_number() OVER (ORDER BY c.embedding <=> $8::vector, c.user_id) AS rank
        FROM candidates c
        WHERE $8::vector IS NOT NULL AND c.embedding_model = $9 AND (c.embedding <=> $8::vector) <= 0.60
        ORDER BY c.embedding <=> $8::vector, c.user_id LIMIT 180
      ), hits AS (
        SELECT coalesce(l.user_id, s.user_id) AS user_id,
          greatest(coalesce(l.tier, 0), CASE WHEN s.user_id IS NOT NULL THEN 1 ELSE 0 END) AS tier,
          coalesce(1.0 / (60 + l.rank), 0) + coalesce(1.0 / (60 + s.rank), 0) AS score
        FROM lexical l FULL JOIN semantic s USING (user_id)
      )
      SELECT ${selectedColumns}
      FROM hits JOIN public_student_profiles p USING (user_id)
      ${publicCardProjectJoin}
      ORDER BY hits.tier DESC, (hits.tier > 0 AND p.is_buildemics_researcher) DESC,
        hits.score DESC, lower(p.display_name), p.user_id
      OFFSET $5 LIMIT $6`, [...params, q, vector ? JSON.stringify(vector.vector) : null, vector?.model ?? null, mode !== 'vector'],
    )
    : await pool.query<DirectoryCard>(
      `SELECT ${selectedColumns} FROM public_student_profiles p ${publicCardProjectJoin}
       WHERE ${eligible}
       ORDER BY p.is_buildemics_researcher DESC, lower(p.display_name), p.user_id OFFSET $5 LIMIT $6`, params,
    );
  return { students: rows.slice(0, pageSize), page, hasNextPage: rows.length > pageSize };
}
