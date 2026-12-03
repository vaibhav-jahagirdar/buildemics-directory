ALTER TABLE user_profiles
  ADD COLUMN card_show_institution boolean NOT NULL DEFAULT true,
  ADD COLUMN card_show_grade_level boolean NOT NULL DEFAULT true,
  ADD COLUMN card_show_work boolean NOT NULL DEFAULT true,
  ADD COLUMN card_skills text[],
  ADD CONSTRAINT card_skills_are_profile_skills CHECK (
    card_skills IS NULL OR (cardinality(card_skills) <= 4 AND profile_tags_are_valid(card_skills) AND card_skills <@ skills)
  );

CREATE OR REPLACE VIEW public_student_profiles AS
SELECT
  user_id, slug, display_name, headline,
  CASE WHEN show_institution THEN institution_name END AS institution_name,
  CASE WHEN show_grade_level THEN grade_level END AS grade_level,
  degree_name, majors, subjects, skills, career_interests, is_buildemics_researcher, published_at,
  CASE WHEN show_institution AND card_show_institution THEN institution_name END AS card_institution_name,
  CASE WHEN show_grade_level AND card_show_grade_level THEN grade_level END AS card_grade_level,
  card_show_work,
  COALESCE(card_skills, skills[1:4]) AS card_skills
FROM user_profiles
WHERE directory_consent AND published_at IS NOT NULL;
