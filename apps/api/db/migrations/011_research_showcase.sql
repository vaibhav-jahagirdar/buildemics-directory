ALTER TABLE projects
  ADD COLUMN research_question text CHECK (profile_text_is_valid(research_question, 360));

CREATE OR REPLACE VIEW public_student_projects AS
SELECT p.id, p.profile_user_id, p.kind, p.title, p.description, p.contribution,
  p.topics, p.completed_on, p.sort_order, p.is_card_featured, p.research_question
FROM projects AS p
JOIN public_student_profiles AS profile ON profile.user_id = p.profile_user_id
WHERE p.is_public;
