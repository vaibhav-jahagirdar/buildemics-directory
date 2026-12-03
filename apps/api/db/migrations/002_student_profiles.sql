-- Keep case and spelling for display while comparing normalised tag and title keys.
CREATE FUNCTION profile_text_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN lower(btrim(regexp_replace(value, '[[:space:]]+', ' ', 'g')));

CREATE FUNCTION profile_text_is_valid(value text, max_length integer) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN char_length(value) <= max_length AND value ~ '[^[:space:]]';

CREATE FUNCTION profile_tags_are_valid(tags text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN (
  SELECT COALESCE(array_ndims(tags), 1) = 1
    AND COALESCE(bool_and(profile_text_is_valid(tag, 120)), true)
    AND count(*) = count(DISTINCT profile_text_key(tag))
  FROM unnest(tags) AS entries(tag)
);

-- The API must still parse and canonicalise URLs before saving them.
CREATE FUNCTION profile_url_is_valid(value text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN char_length(value) <= 2048
  AND value ~ '^https?://[^/?#@[:space:]]+([/?#][^[:space:]]*)?$';

CREATE TABLE user_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name text CHECK (profile_text_is_valid(display_name, 120)),
  slug text COLLATE "C" UNIQUE CHECK (
    char_length(slug) <= 80 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  headline text CHECK (profile_text_is_valid(headline, 200)),

  institution_name text CHECK (profile_text_is_valid(institution_name, 180)),
  grade_level smallint CHECK (grade_level BETWEEN 1 AND 12),
  degree_name text CHECK (profile_text_is_valid(degree_name, 180)),
  majors text[] NOT NULL DEFAULT '{}' CHECK (profile_tags_are_valid(majors)),
  subjects text[] NOT NULL DEFAULT '{}' CHECK (profile_tags_are_valid(subjects)),
  skills text[] NOT NULL DEFAULT '{}' CHECK (profile_tags_are_valid(skills)),
  career_interests text[] NOT NULL DEFAULT '{}' CHECK (profile_tags_are_valid(career_interests)),

  show_institution boolean NOT NULL DEFAULT false,
  show_grade_level boolean NOT NULL DEFAULT false,
  directory_consent boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  is_buildemics_researcher boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT show_institution_requires_value CHECK (NOT show_institution OR institution_name IS NOT NULL),
  CONSTRAINT show_grade_level_requires_value CHECK (NOT show_grade_level OR grade_level IS NOT NULL),
  CONSTRAINT published_profile_is_ready CHECK (
    published_at IS NULL OR (
      directory_consent AND display_name IS NOT NULL AND headline IS NOT NULL AND slug IS NOT NULL
    )
  )
);

CREATE FUNCTION touch_user_profile() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER user_profiles_touch_updated_at
BEFORE UPDATE ON user_profiles FOR EACH ROW EXECUTE FUNCTION touch_user_profile();

CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_user_id uuid NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('project', 'research')),
  title text NOT NULL CHECK (profile_text_is_valid(title, 180)),
  description text CHECK (profile_text_is_valid(description, 3000)),
  contribution text CHECK (profile_text_is_valid(contribution, 1200)),
  topics text[] NOT NULL DEFAULT '{}' CHECK (profile_tags_are_valid(topics)),
  completed_on date,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  is_public boolean NOT NULL DEFAULT true,
  is_card_featured boolean NOT NULL DEFAULT false,

  CONSTRAINT card_feature_requires_public_project CHECK (NOT is_card_featured OR is_public)
);

CREATE UNIQUE INDEX projects_no_duplicate_title_per_kind
  ON projects (profile_user_id, kind, profile_text_key(title));

CREATE UNIQUE INDEX projects_one_card_feature_per_profile
  ON projects (profile_user_id) WHERE is_card_featured;

CREATE INDEX projects_profile_display_order ON projects (profile_user_id, sort_order, id);

CREATE TABLE profile_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_user_id uuid NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('github', 'linkedin', 'portfolio', 'website', 'other')),
  label text NOT NULL CHECK (profile_text_is_valid(label, 100)),
  url text COLLATE "C" NOT NULL CHECK (profile_url_is_valid(url)),
  is_public boolean NOT NULL DEFAULT false,
  CONSTRAINT profile_links_unique_url UNIQUE (profile_user_id, url)
);

CREATE TABLE project_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (
    kind IN ('repository', 'demo', 'paper', 'poster', 'dataset', 'presentation', 'other')
  ),
  label text NOT NULL CHECK (profile_text_is_valid(label, 100)),
  url text COLLATE "C" NOT NULL CHECK (profile_url_is_valid(url)),
  is_public boolean NOT NULL DEFAULT false,
  CONSTRAINT project_links_unique_url UNIQUE (project_id, url)
);

CREATE TABLE profile_achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_user_id uuid NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (
    kind IN ('hackathon', 'award', 'certification', 'scholarship', 'leadership', 'other')
  ),
  title text NOT NULL CHECK (profile_text_is_valid(title, 180)),
  description text CHECK (profile_text_is_valid(description, 2000)),
  issuer_or_event text CHECK (profile_text_is_valid(issuer_or_event, 180)),
  result text CHECK (profile_text_is_valid(result, 180)),
  occurred_on date,
  evidence_url text CHECK (profile_url_is_valid(evidence_url)),
  is_public boolean NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX profile_achievements_no_duplicate_event
  ON profile_achievements (
    profile_user_id, kind, profile_text_key(title), profile_text_key(issuer_or_event), occurred_on
  ) NULLS NOT DISTINCT;

-- Public queries should use these views so hidden values can't feed search or page metadata.
CREATE VIEW public_student_profiles AS
SELECT
  user_id, slug, display_name, headline,
  CASE WHEN show_institution THEN institution_name END AS institution_name,
  CASE WHEN show_grade_level THEN grade_level END AS grade_level,
  degree_name, majors, subjects, skills, career_interests, is_buildemics_researcher, published_at
FROM user_profiles
WHERE directory_consent AND published_at IS NOT NULL;

CREATE VIEW public_student_projects AS
SELECT p.id, p.profile_user_id, p.kind, p.title, p.description, p.contribution,
  p.topics, p.completed_on, p.sort_order, p.is_card_featured
FROM projects AS p
JOIN public_student_profiles AS profile ON profile.user_id = p.profile_user_id
WHERE p.is_public;

CREATE VIEW public_student_profile_links AS
SELECT l.id, l.profile_user_id, l.kind, l.label, l.url
FROM profile_links AS l
JOIN public_student_profiles AS profile ON profile.user_id = l.profile_user_id
WHERE l.is_public;

CREATE VIEW public_student_project_links AS
SELECT l.id, l.project_id, l.kind, l.label, l.url
FROM project_links AS l
JOIN public_student_projects AS project ON project.id = l.project_id
WHERE l.is_public;

CREATE VIEW public_student_achievements AS
SELECT a.id, a.profile_user_id, a.kind, a.title, a.description, a.issuer_or_event,
  a.result, a.occurred_on, a.evidence_url
FROM profile_achievements AS a
JOIN public_student_profiles AS profile ON profile.user_id = a.profile_user_id
WHERE a.is_public;
