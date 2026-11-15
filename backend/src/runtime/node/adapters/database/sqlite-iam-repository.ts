import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Account, User } from '#shared/domain/types.js';
import type {
  IamRepository,
  RefreshTokenRecord,
} from '#features/iam/ports/iam-ports.js';
import { asRow, nowIso } from './sqlite-common.js';

export class SqliteIamRepository implements IamRepository {
  constructor(private readonly database: DatabaseSync) {}

  createUser(email: string, displayName: string, passwordHash: string): string {
    const id = randomUUID();
    this.database.prepare(
      'INSERT INTO users(id,email,display_name,password_hash,created_at) VALUES(?,?,?,?,?)',
    ).run(id, email.toLowerCase(), displayName, passwordHash, nowIso());
    return id;
  }

  getUserByEmail(email: string): Account | null {
    const row = asRow(
      this.database.prepare('SELECT * FROM users WHERE email=?').get(email.toLowerCase()),
    );
    return row ? (row as unknown as Account) : null;
  }

  getUser(userId: string): User | null {
    const row = asRow(
      this.database.prepare('SELECT id,email,display_name,created_at FROM users WHERE id=?').get(
        userId,
      ),
    );
    return row ? (row as unknown as User) : null;
  }

  createRefreshToken(
    tokenHash: string,
    userId: string,
    familyId: string,
    expiresAt: number,
  ): void {
    this.database.prepare(
      `INSERT INTO refresh_tokens(
        token_hash,
        family_id,
        user_id,
        expires_at,
        created_at
      ) VALUES(?,?,?,?,?)`,
    ).run(tokenHash, familyId, userId, expiresAt, nowIso());
  }

  findRefreshToken(
    tokenHash: string,
    now: number,
  ): RefreshTokenRecord | null {
    const row = asRow(
      this.database.prepare(
        `SELECT user_id,family_id,expires_at FROM refresh_tokens
          WHERE token_hash=? AND revoked_at IS NULL AND expires_at>?`,
      ).get(tokenHash, now),
    );
    if (!row) return null;

    return {
      userId: String(row.user_id),
      familyId: String(row.family_id),
      expiresAt: Number(row.expires_at),
    };
  }

  rotateRefreshToken(
    tokenHash: string,
    replacementHash: string,
    now: number,
  ): boolean {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const storedToken = this.findRefreshToken(tokenHash, now);
      if (!storedToken) {
        this.database.exec('ROLLBACK');
        return false;
      }

      const revoked = this.database.prepare(
        `UPDATE refresh_tokens SET revoked_at=?,replaced_by_token_hash=?
          WHERE token_hash=? AND revoked_at IS NULL AND expires_at>?`,
      ).run(now, replacementHash, tokenHash, now);

      if (Number(revoked.changes) === 0) {
        this.database.exec('ROLLBACK');
        return false;
      }

      this.database.prepare(
        `INSERT INTO refresh_tokens(
          token_hash,
          family_id,
          user_id,
          expires_at,
          created_at
        ) VALUES(?,?,?,?,?)`,
      ).run(
        replacementHash,
        storedToken.familyId,
        storedToken.userId,
        storedToken.expiresAt,
        nowIso(),
      );

      this.database.exec('COMMIT');
      return true;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  revokeRefreshTokenFamily(tokenHash: string, now: number): void {
    this.database.prepare(
      `UPDATE refresh_tokens SET revoked_at=? WHERE family_id=(
        SELECT family_id FROM refresh_tokens WHERE token_hash=?
      ) AND revoked_at IS NULL`,
    ).run(now, tokenHash);
  }

  deleteExpiredRefreshTokens(now: number): void {
    this.database.prepare('DELETE FROM refresh_tokens WHERE expires_at<=?').run(now);
  }
}
