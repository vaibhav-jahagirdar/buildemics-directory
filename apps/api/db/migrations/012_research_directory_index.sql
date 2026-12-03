CREATE OR REPLACE FUNCTION refresh_student_directory_document(profile_id uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO student_directory_documents (user_id, publication_time, public_text, keywords)
  SELECT p.user_id, p.published_at,
    concat_ws(E'\n',
      'Headline: ' || p.headline,
      'Subjects: ' || array_to_string(p.subjects, ', '),
      'Skills: ' || array_to_string(p.skills, ', '),
      'Majors: ' || array_to_string(p.majors, ', '),
      nullif(w.context, '')),
    setweight(to_tsvector('simple', p.display_name), 'A') ||
    setweight(to_tsvector('english', concat_ws(' ', p.headline, array_to_string(p.skills, ' '),
      array_to_string(p.subjects, ' '), w.titles, w.questions)), 'A') ||
    setweight(to_tsvector('english', concat_ws(' ', array_to_string(p.majors, ' '), w.details)), 'B')
  FROM public_student_profiles p
  LEFT JOIN LATERAL (
    SELECT string_agg(project.title, ' ' ORDER BY project.sort_order, project.id) AS titles,
      string_agg(project.research_question, ' ' ORDER BY project.sort_order, project.id) AS questions,
      string_agg(concat_ws(' ', left(project.description, 900), left(project.contribution, 500),
        array_to_string(project.topics, ' ')), ' ' ORDER BY project.sort_order, project.id) AS details,
      string_agg(concat_ws(' ', initcap(project.kind) || ':', project.title,
        CASE WHEN project.research_question IS NOT NULL THEN 'Research question: ' || project.research_question END,
        left(project.description, 900), left(project.contribution, 500), 'Topics:', array_to_string(project.topics, ', ')),
        E'\n' ORDER BY project.is_card_featured DESC, project.sort_order, project.id) AS context
    FROM public_student_projects project WHERE project.profile_user_id = p.user_id
  ) w ON true
  WHERE p.user_id = profile_id
  ON CONFLICT (user_id) DO UPDATE SET
    publication_time = EXCLUDED.publication_time, public_text = EXCLUDED.public_text, keywords = EXCLUDED.keywords,
    embedding = CASE WHEN student_directory_documents.public_text = EXCLUDED.public_text THEN student_directory_documents.embedding END,
    embedding_model = CASE WHEN student_directory_documents.public_text = EXCLUDED.public_text THEN student_directory_documents.embedding_model END,
    pending_job_id = NULL, requested_model = NULL, next_dispatch_at = now()
$$;

SELECT refresh_student_directory_document(user_id) FROM public_student_profiles;
