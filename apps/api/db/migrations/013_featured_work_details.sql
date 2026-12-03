ALTER TABLE projects ADD COLUMN result_or_deliverable text
  CHECK (profile_text_is_valid(result_or_deliverable, 1200));

ALTER TABLE project_links DROP CONSTRAINT project_links_kind_check;
ALTER TABLE project_links ADD CONSTRAINT project_links_kind_check
  CHECK (kind IN ('repository', 'demo', 'paper', 'poster', 'dataset', 'presentation', 'reference', 'other'));

CREATE OR REPLACE VIEW public_student_projects AS
SELECT p.id, p.profile_user_id, p.kind, p.title, p.description, p.contribution,
  p.topics, p.completed_on, p.sort_order, p.is_card_featured, p.research_question, p.result_or_deliverable
FROM projects AS p
JOIN public_student_profiles AS profile ON profile.user_id = p.profile_user_id
WHERE p.is_public;
