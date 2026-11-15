import { randomUUID } from 'node:crypto';
import type { Account, User } from '#shared/domain/types.js';
import type {
  IamRepository,
  RefreshTokenRecord,
} from '#features/iam/ports/iam-ports.js';
import type { D1Database } from '#runtime/cloudflare/bindings.js';
import { D1Executor, isoNow, type Row } from './d1-common.js';

export class D1IamRepository extends D1Executor implements IamRepository {
  constructor(database: D1Database) {
    super(database);
  }

  async createUser(
    email: string,
    displayName: string,
    passwordHash: string,
  ): Promise<string> {
    const userId = randomUUID();
    await this.run(
      'INSERT INTO users(id,email,display_name,password_hash,created_at) VALUES(?,?,?,?,?)',
      userId,
      email.toLowerCase(),
      displayName,
      passwordHash,
      isoNow(),
    );
    return userId;
  }

  async getUserByEmail(email: string): Promise<Account | null> {
    return this.first<Account>(
      'SELECT * FROM users WHERE email=? COLLATE NOCASE',
      email.toLowerCase(),
    );
  }

  async getUser(userId: string): Promise<User | null> {
    return this.first<User>(
      'SELECT id,email,display_name,created_at FROM users WHERE id=?',
      userId,
    );
  }

  async createRefreshToken(
    tokenHash: string,
    userId: string,
    familyId: string,
    expiresAt: number,
  ): Promise<void> {
    await this.run(
      `INSERT INTO refresh_tokens(
        token_hash,
        family_id,
        user_id,
        expires_at,
        created_at
      ) VALUES(?,?,?,?,?)`,
      tokenHash,
      familyId,
      userId,
      expiresAt,
      isoNow(),
    );
  }

  async findRefreshToken(
    tokenHash: string,
    now: number,
  ): Promise<RefreshTokenRecord | null> {
    const row = await this.first<Row>(
      `SELECT user_id AS userId,family_id AS familyId,expires_at AS expiresAt
        FROM refresh_tokens WHERE token_hash=? AND revoked_at IS NULL AND expires_at>?`,
      tokenHash,
      now,
    );

    if (!row) return null;

    return {
      userId: String(row.userId),
      familyId: String(row.familyId),
      expiresAt: Number(row.expiresAt),
    };
  }

  async rotateRefreshToken(
    tokenHash: string,
    replacementHash: string,
    now: number,
  ): Promise<boolean> {
    const results = await this.database.batch([
      this.statement(
        `UPDATE refresh_tokens SET revoked_at=?,replaced_by_token_hash=?
          WHERE token_hash=? AND revoked_at IS NULL AND expires_at>?`,
        now,
        replacementHash,
        tokenHash,
        now,
      ),
      this.statement(
        `INSERT INTO refresh_tokens(
          token_hash,
          family_id,
          user_id,
          expires_at,
          created_at
        ) SELECT ?,family_id,user_id,expires_at,? FROM refresh_tokens
          WHERE token_hash=? AND revoked_at=? AND replaced_by_token_hash=? AND expires_at>?`,
        replacementHash,
        isoNow(),
        tokenHash,
        now,
        replacementHash,
        now,
      ),
    ]);

    return (results[1]?.meta.changes ?? 0) > 0;
  }

  async revokeRefreshTokenFamily(
    tokenHash: string,
    now: number,
  ): Promise<void> {
    await this.run(
      `UPDATE refresh_tokens SET revoked_at=? WHERE family_id=(
        SELECT family_id FROM refresh_tokens WHERE token_hash=?
      ) AND revoked_at IS NULL`,
      now,
      tokenHash,
    );
  }

  async deleteExpiredRefreshTokens(now: number): Promise<void> {
    await this.run(
      'DELETE FROM refresh_tokens WHERE expires_at<=?',
      now,
    );
  }
}
