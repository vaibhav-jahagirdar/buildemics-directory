-- The run ID is also the pg-boss job ID. Do not reference lib-managed queue tables.
CREATE TABLE profile_generation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  request_fingerprint bytea NOT NULL CHECK (octet_length(request_fingerprint) = 32),
  base_draft_revision integer NOT NULL CHECK (base_draft_revision >= 0),

  pdf_object_key text,
  pdf_size_bytes integer CHECK (pdf_size_bytes BETWEEN 1 AND 5242880),
  pdf_sha256 bytea CHECK (octet_length(pdf_sha256) = 32),
  pdf_deleted_at timestamptz,
  source_text text CHECK (char_length(source_text) BETWEEN 1 AND 12000 AND source_text ~ '[^[:space:]]'),
  source_links text[] NOT NULL DEFAULT '{}' CHECK (cardinality(source_links) <= 8),

  result jsonb CHECK (jsonb_typeof(result) = 'object'),
  failure_code text CHECK (failure_code IN (
    'unreadable_pdf', 'pdf_missing', 'pdf_integrity_failed', 'invalid_model_output', 'generation_unavailable'
  )),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,

  UNIQUE (user_id, request_id),
  CHECK (
    (pdf_object_key IS NULL AND pdf_size_bytes IS NULL AND pdf_sha256 IS NULL AND pdf_deleted_at IS NULL)
    OR (pdf_object_key IS NOT NULL AND pdf_size_bytes IS NOT NULL AND pdf_sha256 IS NOT NULL
      AND pdf_object_key = 'buildemics/private/uploads/' || user_id::text || '/' || id::text)
  ),
  CHECK (pdf_deleted_at IS NULL OR finished_at IS NOT NULL),
  CHECK (finished_at IS NOT NULL OR source_text IS NOT NULL OR cardinality(source_links) > 0 OR pdf_object_key IS NOT NULL),
  CHECK (
    (finished_at IS NULL AND result IS NULL AND failure_code IS NULL)
    OR (finished_at IS NOT NULL AND ((result IS NULL) <> (failure_code IS NULL)))
  )
);

CREATE INDEX profile_generation_runs_user_recent ON profile_generation_runs (user_id, created_at DESC, id);
