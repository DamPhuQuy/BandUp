-- Persist analysis attempt identifiers and leases for at-least-once delivery.
ALTER TABLE uploads
  ADD COLUMN analysis_attempt_id TEXT NOT NULL DEFAULT '';

ALTER TABLE uploads
  ADD COLUMN analysis_lease_until INTEGER;

CREATE INDEX uploads_analysis_recovery_idx
  ON uploads(status, analysis_lease_until);
