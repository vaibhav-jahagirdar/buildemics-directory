import type { PublicProfile } from '@buildemics/contracts/profile';
import { pool } from '../db/pool.js';

export const publicCardProjectJoin = `
  LEFT JOIN LATERAL (
    SELECT jsonb_build_object('kind', w.kind, 'title', w.title, 'researchQuestion', w.research_question, 'resultOrDeliverable', w.result_or_deliverable,
      'contribution', w.contribution, 'description', w.description,
      'artifactKinds', ARRAY(SELECT DISTINCT l.kind FROM public_student_project_links l WHERE l.project_id = w.id)) AS project
    FROM public_student_projects w WHERE p.card_show_work AND w.profile_user_id = p.user_id
    ORDER BY w.is_card_featured DESC, w.sort_order, w.id
    LIMIT 1
  ) work ON true
`;

export async function getPublicProfile(slug: string): Promise<PublicProfile | null> {
  // A single statement keeps all sections on the same snapshot and reads only public views.
  const { rows: [row] } = await pool.query<{ profile: PublicProfile }>(
    `SELECT jsonb_build_object(
      'slug', p.slug, 'displayName', p.display_name, 'headline', p.headline,
      'institutionName', p.institution_name, 'gradeLevel', p.grade_level, 'degreeName', p.degree_name,
      'majors', p.majors, 'subjects', p.subjects, 'skills', p.skills, 'careerInterests', p.career_interests,
      'isBuildemicsResearcher', p.is_buildemics_researcher, 'cardProject', work.project,
      'profileLinks', COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', l.kind, 'label', l.label, 'url', l.url) ORDER BY l.label, l.url)
        FROM public_student_profile_links l WHERE l.profile_user_id = p.user_id), '[]'::jsonb),
      'projects', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'kind', w.kind, 'title', w.title, 'description', w.description, 'contribution', w.contribution,
          'researchQuestion', w.research_question, 'resultOrDeliverable', w.result_or_deliverable,
          'topics', w.topics, 'completedOn', w.completed_on, 'isCardFeatured', w.is_card_featured,
          'links', COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', l.kind, 'label', l.label, 'url', l.url) ORDER BY l.label, l.url)
            FROM public_student_project_links l WHERE l.project_id = w.id), '[]'::jsonb)
        ) ORDER BY w.sort_order, w.id) FROM public_student_projects w WHERE w.profile_user_id = p.user_id), '[]'::jsonb),
      'achievements', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'kind', a.kind, 'title', a.title, 'description', a.description, 'issuerOrEvent', a.issuer_or_event,
          'result', a.result, 'occurredOn', a.occurred_on, 'evidenceUrl', a.evidence_url
        ) ORDER BY a.occurred_on DESC NULLS LAST, a.title)
        FROM public_student_achievements a WHERE a.profile_user_id = p.user_id), '[]'::jsonb)
    ) AS profile FROM public_student_profiles p ${publicCardProjectJoin} WHERE p.slug = $1`, [slug],
  );
  return row?.profile ?? null;
}
