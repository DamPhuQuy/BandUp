--liquibase formatted sql

--changeset studywell:0002-exams
CREATE TABLE exams (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  part_count INTEGER NOT NULL CHECK (part_count BETWEEN 1 AND 300),
  created_at TEXT NOT NULL
);
CREATE INDEX exams_owner_idx ON exams(user_id, created_at DESC);

CREATE TABLE exam_parts (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  stimulus_id TEXT NOT NULL REFERENCES stimuli(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  UNIQUE(exam_id, stimulus_id),
  UNIQUE(exam_id, position)
);
CREATE INDEX exam_parts_stimulus_idx ON exam_parts(stimulus_id);

ALTER TABLE practice_sessions
  ALTER COLUMN upload_id DROP NOT NULL,
  ADD COLUMN exam_id TEXT REFERENCES exams(id) ON DELETE SET NULL,
  ADD COLUMN scope_title TEXT,
  ADD CONSTRAINT practice_source CHECK (
    (upload_id IS NOT NULL AND exam_id IS NULL)
    OR (upload_id IS NULL AND scope_title IS NOT NULL)
  );
CREATE INDEX practice_exam_idx ON practice_sessions(exam_id);
CREATE INDEX practice_session_item_idx ON practice_session_items(item_id);
