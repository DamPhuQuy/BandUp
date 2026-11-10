import type { Account, User } from '../../../shared/domain/types.js';
import type { Awaitable } from '../../../shared/async.js';

export interface RefreshTokenRecord {
  userId: string;
  familyId: string;
  expiresAt: number;
}

export interface AccessTokenClaims {
  subject: string;
  csrfToken: string;
}

export interface IamRepository {
  createUser(
    email: string,
    displayName: string,
    passwordHash: string,
  ): Awaitable<string>;

  getUserByEmail(email: string): Awaitable<Account | null>;

  getUser(userId: string): Awaitable<User | null>;

  createRefreshToken(
    tokenHash: string,
    userId: string,
    familyId: string,
    expiresAt: number,
  ): Awaitable<void>;

  findRefreshToken(
    tokenHash: string,
    now: number,
  ): Awaitable<RefreshTokenRecord | null>;

  rotateRefreshToken(
    tokenHash: string,
    replacementHash: string,
    now: number,
  ): Awaitable<boolean>;

  revokeRefreshTokenFamily(
    tokenHash: string,
    now: number,
  ): Awaitable<void>;

  deleteExpiredRefreshTokens(now: number): Awaitable<void>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;

  verify(
    password: string,
    encoded: string,
  ): Promise<boolean>;
}

export interface TokenService {
  randomToken(): string;

  digest(token: string): string;

  csrfToken(): string;
}

export interface AccessTokenService {
  issue(
    userId: string,
    csrfToken: string,
    expiresAt: number,
  ): Promise<string>;

  verify(token: string): Promise<AccessTokenClaims | null>;
}
