-- Store only refresh-token digests; rotation preserves a fixed family expiry.
CREATE TABLE refresh_tokens (
  token_hash TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at INTEGER,
  replaced_by_token_hash TEXT
);

CREATE INDEX refresh_tokens_family_idx
  ON refresh_tokens(family_id, revoked_at);

CREATE INDEX refresh_tokens_expiry_idx
  ON refresh_tokens(expires_at);
