import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export type Row = Record<string, unknown>;
export const ID_PATTERN = /^[0-9a-fA-F-]{36}$/;

export function asRow(value: unknown): Row | null {
  return value && typeof value === 'object' ? (value as Row) : null;
}

export function asRows(value: unknown[]): Row[] {
  return value.map(asRow).filter((row): row is Row => row !== null);
}

export function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00');
}

export function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function resolveMigrationsDir(): string {
  const candidates = [
    process.env.LP_MIGRATIONS_DIR,
    path.resolve(process.cwd(), 'backend/migrations'),
    path.resolve(process.cwd(), 'migrations'),
    path.resolve(import.meta.dirname, '../../../../../../backend/migrations'),
    path.resolve(import.meta.dirname, '../../../../../migrations'),
    path.resolve(import.meta.dirname, '../../../../migrations'),
  ].filter((c): c is string => typeof c === 'string' && c.length > 0);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `Không tìm thấy thư mục migration trong các đường dẫn: ${candidates.join(', ')}`,
  );
}

export function initializeDatabaseSchema(
  database: DatabaseSync,
  customMigrationsDir?: string,
): void {
  const migrationsDir = customMigrationsDir ?? resolveMigrationsDir();

  // Tạo bảng theo dõi migration
  database.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = asRows(database.prepare('SELECT name FROM _migrations').all());
  const applied = new Set(appliedRows.map((row) => String(row.name)));

  // Baseline đối với database đã tạo từ trước khi có bảng _migrations
  const existingTables = new Set(
    asRows(database.prepare("SELECT name FROM sqlite_master WHERE type='table'").all())
      .map((row) => String(row.name)),
  );

  if (existingTables.has('users') && applied.size === 0) {
    database.prepare('INSERT INTO _migrations(name, applied_at) VALUES(?, ?)').run(
      '0001_initial.sql',
      nowIso(),
    );
    applied.add('0001_initial.sql');

    const uploadColumns = new Set(
      asRows(database.prepare('PRAGMA table_info(uploads)').all()).map((row) =>
        String(row.name),
      ),
    );

    if (uploadColumns.has('analysis_attempt_id')) {
      database.prepare('INSERT INTO _migrations(name, applied_at) VALUES(?, ?)').run(
        '0002_analysis_attempt_leases.sql',
        nowIso(),
      );
      applied.add('0002_analysis_attempt_leases.sql');
    }

    if (existingTables.has('refresh_tokens')) {
      database.prepare('INSERT INTO _migrations(name, applied_at) VALUES(?, ?)').run(
        '0003_refresh_tokens.sql',
        nowIso(),
      );
      applied.add('0003_refresh_tokens.sql');
    }
  }

  // Đọc danh sách file migration theo thứ tự tên file
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of migrationFiles) {
    if (applied.has(file)) {
      continue;
    }

    const filePath = path.join(migrationsDir, file);
    const sql = fs.readFileSync(filePath, 'utf8');

    database.exec('BEGIN IMMEDIATE');
    try {
      database.exec(sql);
      database.prepare('INSERT INTO _migrations(name, applied_at) VALUES(?, ?)').run(
        file,
        nowIso(),
      );
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw new Error(`Lỗi khi thực thi migration ${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Đảm bảo các job queued/processing luôn có attempt id
  const queuedWithoutAttempt = asRows(
    database.prepare(
      "SELECT id FROM uploads WHERE analysis_attempt_id='' AND status IN ('queued','processing')",
    ).all(),
  );
  const assignAttempt = database.prepare(
    "UPDATE uploads SET analysis_attempt_id=? WHERE id=? AND analysis_attempt_id=''",
  );
  for (const row of queuedWithoutAttempt) {
    assignAttempt.run(randomUUID(), String(row.id));
  }
}
