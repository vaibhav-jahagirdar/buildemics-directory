CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE student_directory_documents (
  user_id uuid PRIMARY KEY REFERENCES user_profiles(user_id) ON DELETE CASCADE,
  publication_time timestamptz NOT NULL,
  public_text text NOT NULL,
  keywords tsvector NOT NULL,
  embedding vector(1536),
  embedding_model text,
  pending_job_id uuid,
  requested_model text,
  next_dispatch_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((embedding IS NULL) = (embedding_model IS NULL)),
  CHECK ((pending_job_id IS NULL) = (requested_model IS NULL))
);

CREATE INDEX directory_keywords ON student_directory_documents USING gin (keywords);
CREATE INDEX directory_pending_embeddings ON student_directory_documents (next_dispatch_at, user_id);

CREATE FUNCTION refresh_student_directory_document(profile_id uuid) RETURNS void LANGUAGE sql AS $$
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
      array_to_string(p.subjects, ' '), w.titles)), 'A') ||
    setweight(to_tsvector('english', concat_ws(' ', p.degree_name, p.institution_name, array_to_string(p.majors, ' '),
      w.context)), 'B')
  FROM public_student_profiles p
  LEFT JOIN LATERAL (
    SELECT string_agg(project.title, ' ' ORDER BY project.sort_order, project.id) AS titles,
      string_agg(concat_ws(' ', initcap(project.kind) || ':', project.title, left(project.description, 900),
        left(project.contribution, 500), 'Topics:', array_to_string(project.topics, ', ')),
        E'\n' ORDER BY project.sort_order, project.id) AS context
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

CREATE FUNCTION remove_unpublished_directory_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.directory_consent OR NEW.published_at IS NULL THEN
    DELETE FROM student_directory_documents WHERE user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER remove_unpublished_directory_document AFTER UPDATE OF directory_consent, published_at
  ON user_profiles FOR EACH ROW EXECUTE FUNCTION remove_unpublished_directory_document();
