CREATE TABLE platform_memberships (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'admin')),
  invite_email text UNIQUE,
  granted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  CHECK (invite_email = lower(btrim(invite_email)) AND char_length(invite_email) BETWEEN 3 AND 254),
  CHECK ((role = 'owner' AND invite_email IS NULL) OR (role = 'admin' AND invite_email IS NOT NULL))
);

CREATE TABLE platform_admin_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
  token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  invited_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
  accepted_at timestamptz,
  cancelled_at timestamptz,
  CHECK (accepted_at IS NULL OR cancelled_at IS NULL)
);

CREATE UNIQUE INDEX platform_admin_one_pending_invite_per_email
  ON platform_admin_invites (email) WHERE accepted_at IS NULL AND cancelled_at IS NULL;
