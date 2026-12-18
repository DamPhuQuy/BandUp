--liquibase formatted sql

--changeset studywell:0001-initial
--preconditions onFail:MARK_RAN onError:HALT
--precondition-sql-check expectedResult:0 SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'users'
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users(LOWER(email));

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  token_hash TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at BIGINT,
  replaced_by_token_hash TEXT
);
CREATE INDEX IF NOT EXISTS refresh_tokens_family_idx ON refresh_tokens(family_id, revoked_at);
CREATE INDEX IF NOT EXISTS refresh_tokens_expiry_idx ON refresh_tokens(expires_at);

CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  display_title TEXT NOT NULL DEFAULT '',
  stored_path TEXT NOT NULL UNIQUE,
  media_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('queued','processing','needs_review','complete','failed')),
  analysis_method TEXT,
  analysis_version TEXT NOT NULL DEFAULT '',
  preview_pending INTEGER NOT NULL DEFAULT 0 CHECK(preview_pending IN (0,1)),
  error_code TEXT,
  analysis_attempt_id TEXT NOT NULL DEFAULT '',
  analysis_lease_until BIGINT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS uploads_owner_idx ON uploads(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS uploads_analysis_recovery_idx ON uploads(status, analysis_lease_until);

CREATE TABLE IF NOT EXISTS stimuli (
  id TEXT PRIMARY KEY,
  upload_id TEXT NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  source_ref_json TEXT NOT NULL,
  UNIQUE(upload_id, position)
);

CREATE TABLE IF NOT EXISTS item_sets (
  id TEXT PRIMARY KEY,
  upload_id TEXT NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
  stimulus_id TEXT NOT NULL REFERENCES stimuli(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  source_ref_json TEXT NOT NULL DEFAULT '{}',
  UNIQUE(upload_id, position)
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  upload_id TEXT NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
  item_set_id TEXT NOT NULL REFERENCES item_sets(id) ON DELETE CASCADE,
  number TEXT NOT NULL,
  position INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  options_json TEXT NOT NULL,
  answer_text TEXT,
  skill TEXT NOT NULL,
  task_type TEXT NOT NULL,
  review_status TEXT NOT NULL CHECK(review_status IN ('needs_review','approved')),
  source_ref_json TEXT NOT NULL,
  UNIQUE(upload_id, position)
);
CREATE INDEX IF NOT EXISTS items_owner_filter_idx
  ON items(upload_id, review_status, skill, task_type);

CREATE TABLE IF NOT EXISTS practice_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  upload_id TEXT NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
  skill TEXT NOT NULL,
  task_type TEXT NOT NULL,
  current_index INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('in_progress','complete')),
  created_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS practice_owner_idx ON practice_sessions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS practice_session_items (
  session_id TEXT NOT NULL REFERENCES practice_sessions(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  PRIMARY KEY(session_id, item_id),
  UNIQUE(session_id, position)
);

CREATE TABLE IF NOT EXISTS attempts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES practice_sessions(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  submitted_answer TEXT NOT NULL,
  is_correct INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE(session_id, item_id)
);
