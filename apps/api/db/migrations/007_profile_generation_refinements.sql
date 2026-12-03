ALTER TABLE profile_generation_runs
  ADD UNIQUE (user_id, id),
  ADD COLUMN parent_run_id uuid,
  ADD COLUMN refinement_note text CHECK (char_length(refinement_note) BETWEEN 1 AND 1500),
  ADD COLUMN previous_response_id text CHECK (char_length(previous_response_id) BETWEEN 1 AND 256),
  ADD COLUMN provider_response_id text CHECK (char_length(provider_response_id) BETWEEN 1 AND 256),
  ADD CONSTRAINT generation_parent_same_owner FOREIGN KEY (user_id, parent_run_id)
    REFERENCES profile_generation_runs (user_id, id) DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT generation_refinement_parent CHECK (
    (parent_run_id IS NOT NULL OR (refinement_note IS NULL AND previous_response_id IS NULL))
    AND parent_run_id IS DISTINCT FROM id
  ),
  ADD CONSTRAINT generation_response_requires_result CHECK (provider_response_id IS NULL OR result IS NOT NULL);

CREATE INDEX generation_runs_parent ON profile_generation_runs (user_id, parent_run_id)
  WHERE parent_run_id IS NOT NULL;

ALTER TABLE profile_generation_sources
  DROP CONSTRAINT profile_generation_sources_check,
  ADD COLUMN copied_from_source_id uuid REFERENCES profile_generation_sources(id) DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT generation_source_payload CHECK ((
    (kind IN ('resume', 'document') AND ((object_key IS NOT NULL) <> (copied_from_source_id IS NOT NULL))
      AND filename IS NOT NULL AND size_bytes IS NOT NULL AND file_sha256 IS NOT NULL AND raw_text IS NULL AND source_url IS NULL)
    OR (kind = 'text' AND object_key IS NULL AND copied_from_source_id IS NULL AND filename IS NULL AND size_bytes IS NULL
      AND file_sha256 IS NULL AND source_url IS NULL AND (raw_text IS NOT NULL OR purged_at IS NOT NULL))
    OR (kind = 'link' AND object_key IS NULL AND copied_from_source_id IS NULL AND filename IS NULL AND size_bytes IS NULL
      AND file_sha256 IS NULL AND ((raw_text IS NOT NULL AND source_url IS NOT NULL) OR purged_at IS NOT NULL))
  ) IS TRUE);

CREATE INDEX generation_sources_copy ON profile_generation_sources (copied_from_source_id)
  WHERE copied_from_source_id IS NOT NULL;

CREATE FUNCTION enforce_generation_source_copy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.copied_from_source_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM profile_generation_runs r
    JOIN profile_generation_sources prior ON prior.run_id = r.parent_run_id
    JOIN profile_generation_extractions e ON e.source_id = prior.id
    WHERE r.id = NEW.run_id AND prior.id = NEW.copied_from_source_id AND prior.kind = NEW.kind
      AND prior.filename = NEW.filename AND prior.file_sha256 = NEW.file_sha256 AND prior.size_bytes = NEW.size_bytes
      AND e.raw_text IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'A reused PDF must come from the parent run and have an extraction' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER generation_source_copy BEFORE INSERT OR UPDATE OF copied_from_source_id, run_id, kind, filename, file_sha256, size_bytes
  ON profile_generation_sources FOR EACH ROW EXECUTE FUNCTION enforce_generation_source_copy();
