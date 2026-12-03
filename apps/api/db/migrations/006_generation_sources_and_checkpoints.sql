ALTER TABLE profile_generation_runs
  ADD COLUMN stage text NOT NULL DEFAULT 'queued' CHECK (stage IN ('queued', 'extracting', 'generating', 'verifying', 'finished')),
  ADD COLUMN prompt_version text,
  ADD COLUMN omitted_claims integer NOT NULL DEFAULT 0 CHECK (omitted_claims >= 0);
UPDATE profile_generation_runs SET stage = 'finished' WHERE finished_at IS NOT NULL;
ALTER TABLE profile_generation_runs ADD CONSTRAINT generation_stage_matches_completion
  CHECK ((stage = 'finished') = (finished_at IS NOT NULL));

CREATE TABLE profile_generation_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES profile_generation_runs(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 12),
  kind text NOT NULL CHECK (kind IN ('resume', 'document', 'text', 'link')),
  filename text CHECK (char_length(filename) BETWEEN 1 AND 255),
  context_note text CHECK (char_length(context_note) <= 500),
  object_key text UNIQUE,
  size_bytes integer CHECK (size_bytes BETWEEN 5 AND 5242880),
  file_sha256 bytea CHECK (octet_length(file_sha256) = 32),
  raw_text text CHECK (char_length(raw_text) <= 12000),
  source_url text CHECK (profile_url_is_valid(source_url)),
  purged_at timestamptz,
  deleted_from_storage_at timestamptz,
  UNIQUE (run_id, position),
  CHECK ((
    (kind IN ('resume', 'document') AND object_key IS NOT NULL AND filename IS NOT NULL
      AND size_bytes IS NOT NULL AND file_sha256 IS NOT NULL AND raw_text IS NULL AND source_url IS NULL)
    OR (kind = 'text' AND object_key IS NULL AND filename IS NULL AND size_bytes IS NULL AND file_sha256 IS NULL
      AND source_url IS NULL AND (raw_text IS NOT NULL OR purged_at IS NOT NULL))
    OR (kind = 'link' AND object_key IS NULL AND filename IS NULL AND size_bytes IS NULL AND file_sha256 IS NULL
      AND ((raw_text IS NOT NULL AND source_url IS NOT NULL) OR purged_at IS NOT NULL))
  ) IS TRUE),
  CHECK (purged_at IS NULL OR (raw_text IS NULL AND source_url IS NULL AND context_note IS NULL))
);

CREATE UNIQUE INDEX generation_one_resume ON profile_generation_sources (run_id) WHERE kind = 'resume';
CREATE UNIQUE INDEX generation_one_text ON profile_generation_sources (run_id) WHERE kind = 'text';
CREATE UNIQUE INDEX generation_unique_link ON profile_generation_sources (run_id, source_url) WHERE kind = 'link';

-- Preserve jobs submitted before the per-document schema, including their original object keys.
INSERT INTO profile_generation_sources (id, run_id, position, kind, filename, object_key, size_bytes, file_sha256, deleted_from_storage_at)
SELECT id, id, 0, 'resume', 'Resume.pdf', pdf_object_key, pdf_size_bytes, pdf_sha256, pdf_deleted_at
FROM profile_generation_runs WHERE pdf_object_key IS NOT NULL;
INSERT INTO profile_generation_sources (run_id, position, kind, raw_text)
SELECT id, 4, 'text', source_text FROM profile_generation_runs WHERE source_text IS NOT NULL;
INSERT INTO profile_generation_sources (run_id, position, kind, source_url, raw_text)
SELECT r.id, l.ordinal + 4, 'link', l.url, l.url FROM profile_generation_runs r
CROSS JOIN LATERAL unnest(r.source_links) WITH ORDINALITY AS l(url, ordinal);

ALTER TABLE profile_generation_runs
  DROP COLUMN pdf_object_key, DROP COLUMN pdf_size_bytes, DROP COLUMN pdf_sha256,
  DROP COLUMN pdf_deleted_at, DROP COLUMN source_text, DROP COLUMN source_links;

CREATE TABLE profile_generation_extractions (
  source_id uuid PRIMARY KEY REFERENCES profile_generation_sources(id) ON DELETE CASCADE,
  parser_version text NOT NULL,
  raw_text text CHECK (char_length(raw_text) <= 60000),
  clean_text text CHECK (char_length(clean_text) <= 12000),
  clean_sha256 bytea NOT NULL CHECK (octet_length(clean_sha256) = 32),
  truncated boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((raw_text IS NULL) = (clean_text IS NULL))
);

CREATE TABLE profile_generation_model_responses (
  run_id uuid NOT NULL REFERENCES profile_generation_runs(id) ON DELETE CASCADE,
  phase text NOT NULL CHECK (phase IN ('generate', 'verify')),
  deployment text NOT NULL,
  request_context text,
  response_body bytea,
  response_sha256 bytea NOT NULL CHECK (octet_length(response_sha256) = 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (run_id, phase),
  CHECK ((request_context IS NULL) = (response_body IS NULL))
);

CREATE INDEX generation_pending_by_user ON profile_generation_runs (user_id) WHERE finished_at IS NULL;

ALTER TABLE profile_generation_sources ADD CONSTRAINT generation_source_slot CHECK (
  (kind = 'resume' AND position = 0) OR (kind = 'document' AND position BETWEEN 1 AND 3)
  OR (kind = 'text' AND position = 4) OR (kind = 'link' AND position BETWEEN 5 AND 12)
);
ALTER TABLE profile_generation_sources ADD UNIQUE (run_id, id);
CREATE TABLE profile_generation_evidence (
  run_id uuid NOT NULL REFERENCES profile_generation_runs(id) ON DELETE CASCADE,
  field_path text NOT NULL CHECK (char_length(field_path) BETWEEN 1 AND 120),
  source_id uuid NOT NULL,
  PRIMARY KEY (run_id, field_path, source_id),
  FOREIGN KEY (run_id, source_id) REFERENCES profile_generation_sources(run_id, id) ON DELETE CASCADE
);

CREATE FUNCTION require_generation_sources() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM profile_generation_runs WHERE id = NEW.id AND finished_at IS NULL)
    AND NOT EXISTS (SELECT 1 FROM profile_generation_sources WHERE run_id = NEW.id) THEN
    RAISE EXCEPTION 'An unfinished generation run needs at least one source' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER generation_requires_sources
  AFTER INSERT ON profile_generation_runs DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION require_generation_sources();

CREATE FUNCTION enforce_generation_object_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.object_key IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM profile_generation_runs r WHERE r.id = NEW.run_id
      AND NEW.object_key = 'buildemics/private/uploads/' || r.user_id::text || '/' || NEW.id::text
  ) THEN
    RAISE EXCEPTION 'Invalid generation object key scope' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER generation_object_scope BEFORE INSERT OR UPDATE OF id, run_id, object_key
  ON profile_generation_sources FOR EACH ROW EXECUTE FUNCTION enforce_generation_object_scope();
