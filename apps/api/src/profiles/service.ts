import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { ProfileDraft, ProfileEditorState, ProfileLink, Publication, PublicProfile } from '@buildemics/contracts/profile';
import { ApiError } from '../api-error.js';
import { pool } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';

type PublicationRow = { directory_consent: boolean; slug: string | null; published_at: Date | null; is_buildemics_researcher: boolean };
type DraftRow = { content: ProfileDraft; revision: number; updated_at: Date };

const publicationColumns = 'directory_consent, slug, published_at, is_buildemics_researcher';
const nullable = (text: string) => text || null;

function publication(row?: PublicationRow): Publication {
  return {
    consent: row?.directory_consent ?? false,
    slug: row?.slug ?? null,
    publishedAt: row?.published_at?.toISOString() ?? null,
    isBuildemicsResearcher: row?.is_buildemics_researcher ?? false,
  };
}

function publicLinks(links: readonly ProfileLink<string>[]) {
  return links.filter(({ isPublic }) => isPublic).map(({ kind, label, url }) => ({ kind, label, url }));
}

function preview(content: ProfileDraft, state: Publication): PublicProfile {
  const publicProjects = content.projects.filter(({ isPublic }) => isPublic);
  const featured = publicProjects.find(({ isCardFeatured }) => isCardFeatured) ?? publicProjects[0];
  return {
    slug: state.slug,
    displayName: content.displayName,
    headline: content.headline,
    institutionName: content.showInstitution ? nullable(content.institutionName) : null,
    gradeLevel: content.showGradeLevel ? content.gradeLevel : null,
    degreeName: nullable(content.degreeName),
    majors: content.majors,
    subjects: content.subjects,
    skills: content.skills,
    careerInterests: content.careerInterests,
    isBuildemicsResearcher: state.isBuildemicsResearcher,
    profileLinks: publicLinks(content.profileLinks),
    cardProject: featured && content.cardPreferences?.showWork !== false ? {
      title: featured.title, kind: featured.kind, researchQuestion: nullable(featured.researchQuestion ?? ''),
      contribution: nullable(featured.contribution), description: nullable(featured.description),
      resultOrDeliverable: nullable(featured.resultOrDeliverable ?? ''),
      artifactKinds: [...new Set(featured.links.filter(({ isPublic }) => isPublic).map(({ kind }) => kind))],
    } : null,
    projects: publicProjects.map((project) => ({
      kind: project.kind, title: project.title, description: nullable(project.description),
      contribution: nullable(project.contribution), researchQuestion: nullable(project.researchQuestion ?? ''),
      resultOrDeliverable: nullable(project.resultOrDeliverable ?? ''), topics: project.topics, completedOn: nullable(project.completedOn),
      isCardFeatured: project.isCardFeatured, links: publicLinks(project.links),
    })),
    achievements: content.achievements.filter(({ isPublic }) => isPublic).map((item) => ({
      kind: item.kind, title: item.title, description: nullable(item.description),
      issuerOrEvent: nullable(item.issuerOrEvent), result: nullable(item.result),
      occurredOn: nullable(item.occurredOn), evidenceUrl: nullable(item.evidenceUrl),
    })),
  };
}

export async function getEditor(userId: string): Promise<ProfileEditorState> {
  const { rows: [row] } = await pool.query<PublicationRow & DraftRow>(
    `SELECT p.directory_consent, p.slug, p.published_at, p.is_buildemics_researcher, d.content, d.revision, d.updated_at
     FROM users AS u
     LEFT JOIN user_profiles AS p ON p.user_id = u.id
     LEFT JOIN student_profile_drafts AS d ON d.user_id = u.id
     WHERE u.id = $1`, [userId],
  );
  const state = publication(row);
  return {
    publication: state,
    draft: row?.content ? { content: row.content, revision: row.revision, updatedAt: row.updated_at.toISOString() } : null,
    preview: row?.content ? preview(row.content, state) : null,
  };
}

export async function saveDraft(userId: string, content: ProfileDraft, revision: number): Promise<ProfileEditorState> {
  const payload = JSON.stringify(content);
  const saved = revision === 0
    ? await pool.query(
      `INSERT INTO student_profile_drafts (user_id, content) VALUES ($1, $2::jsonb)
       ON CONFLICT (user_id) DO NOTHING`, [userId, payload],
    )
    : await pool.query(
      `UPDATE student_profile_drafts SET content = $2::jsonb, revision = revision + 1, updated_at = now()
       WHERE user_id = $1 AND revision = $3`, [userId, payload, revision],
    );
  if (!saved.rowCount) throw new ApiError('CONFLICT', 'This draft changed in another tab. Reload before saving again.');
  return getEditor(userId);
}

export async function setConsent(userId: string, consent: boolean): Promise<Publication> {
  const { rows: [row] } = await pool.query<PublicationRow>(
    `INSERT INTO user_profiles (user_id, directory_consent) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET directory_consent = EXCLUDED.directory_consent,
       published_at = CASE WHEN EXCLUDED.directory_consent THEN user_profiles.published_at ELSE NULL END
     RETURNING ${publicationColumns}`, [userId, consent],
  );
  return publication(row);
}

function createSlug(name: string): string {
  const prefix = name.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-+$/, '');
  return `${prefix || 'student'}-${randomBytes(5).toString('hex')}`;
}

async function replaceContent(client: PoolClient, userId: string, draft: ProfileDraft): Promise<void> {
  // Removing an old project also removes its old project links.
  await client.query('DELETE FROM projects WHERE profile_user_id = $1', [userId]);
  await client.query('DELETE FROM profile_links WHERE profile_user_id = $1', [userId]);
  await client.query('DELETE FROM profile_achievements WHERE profile_user_id = $1', [userId]);

  for (const [order, project] of draft.projects.entries()) {
    const { rows: [row] } = await client.query<{ id: string }>(
      `INSERT INTO projects (profile_user_id, kind, title, description, contribution, topics,
                              completed_on, sort_order, is_public, is_card_featured, research_question, result_or_deliverable)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
      [userId, project.kind, project.title, nullable(project.description), nullable(project.contribution), project.topics,
        nullable(project.completedOn), order, project.isPublic, project.isCardFeatured, nullable(project.researchQuestion ?? ''), nullable(project.resultOrDeliverable ?? '')],
    );
    if (!row) throw new Error('Project insert returned no row.');
    for (const link of project.links) {
      await client.query(
        'INSERT INTO project_links (project_id, kind, label, url, is_public) VALUES ($1, $2, $3, $4, $5)',
        [row.id, link.kind, link.label, link.url, link.isPublic],
      );
    }
  }
  for (const link of draft.profileLinks) {
    await client.query(
      'INSERT INTO profile_links (profile_user_id, kind, label, url, is_public) VALUES ($1, $2, $3, $4, $5)',
      [userId, link.kind, link.label, link.url, link.isPublic],
    );
  }
  for (const item of draft.achievements) {
    await client.query(
      `INSERT INTO profile_achievements (profile_user_id, kind, title, description, issuer_or_event,
                                        result, occurred_on, evidence_url, is_public)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [userId, item.kind, item.title, nullable(item.description), nullable(item.issuerOrEvent),
        nullable(item.result), nullable(item.occurredOn), nullable(item.evidenceUrl), item.isPublic],
    );
  }
}

export async function publishDraft(userId: string, revision: number): Promise<Publication> {
  return withTransaction(async (client) => {
    // Consent changes lock the same profile row, including when revoking an already published profile.
    const { rows: [current] } = await client.query<PublicationRow>(
      `SELECT ${publicationColumns} FROM user_profiles WHERE user_id = $1 FOR UPDATE`, [userId],
    );
    if (!current?.directory_consent) throw new ApiError('CONFLICT', 'Turn on directory consent before publishing.');

    const { rows: [draft] } = await client.query<DraftRow>(
      'SELECT content, revision FROM student_profile_drafts WHERE user_id = $1 FOR UPDATE', [userId],
    );
    if (!draft || draft.revision !== revision) throw new ApiError('CONFLICT', 'Reload and review the latest saved draft before publishing.');
    const data = draft.content;
    if (!data.displayName || !data.headline) throw new ApiError('VALIDATION_ERROR', 'Add a display name and headline before publishing.');

    const { rows: [updated] } = await client.query<PublicationRow>(
      `UPDATE user_profiles SET display_name = $2, slug = $3, headline = $4, institution_name = $5,
       grade_level = $6, degree_name = $7, majors = $8, subjects = $9, skills = $10, career_interests = $11,
       show_institution = $12, show_grade_level = $13, published_at = now(),
       card_show_institution = $14, card_show_grade_level = $15, card_show_work = $16, card_skills = $17
       WHERE user_id = $1 RETURNING ${publicationColumns}`,
      [userId, data.displayName, current.slug ?? createSlug(data.displayName), data.headline, nullable(data.institutionName),
        data.gradeLevel, nullable(data.degreeName), data.majors, data.subjects, data.skills, data.careerInterests,
        data.showInstitution, data.showGradeLevel, data.cardPreferences?.showInstitution ?? true,
        data.cardPreferences?.showGradeLevel ?? true, data.cardPreferences?.showWork ?? true, data.cardPreferences?.skills ?? null],
    );
    await replaceContent(client, userId, data);
    await client.query('SELECT refresh_student_directory_document($1)', [userId]);
    return publication(updated);
  });
}
