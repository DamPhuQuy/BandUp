import { AppError } from '../../../shared/errors.js';
import type {
  AccessTokenService,
  IamRepository,
  PasswordHasher,
  TokenService,
} from '../ports/iam-ports.js';
import type { User } from '../../../shared/domain/types.js';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export interface AuthResult {
  user: User;
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
}

export interface CurrentUserResult {
  user: User;
  csrfToken: string;
}

export class AuthService {
  private readonly dummyHash: Promise<string>;

  constructor(
    private readonly repository: IamRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly accessTokens: AccessTokenService,
    private readonly refreshTokenTtlSeconds: number,
  ) {
    this.dummyHash = passwords.hash('studywell-dummy-password-value');
  }

  async register(
    input: { email: string; displayName: string; password: string },
  ): Promise<AuthResult> {
    const email = input.email.trim().toLowerCase();
    const displayName = input.displayName.trim().slice(0, 60);
    if (
      !validEmail(email) || !displayName || input.password.length < 10 ||
      input.password.length > 128
    ) {
      throw new AppError(
        'Nhập email hợp lệ, tên hiển thị và mật khẩu từ 10 đến 128 ký tự.',
        400,
        'invalid_registration',
      );
    }

    let userId: string;
    try {
      userId = await this.repository.createUser(
        email,
        displayName,
        await this.passwords.hash(input.password),
      );
    } catch (error) {
      if (String(error).includes('UNIQUE constraint failed: users.email')) {
        throw new AppError(
          'Không thể tạo tài khoản bằng thông tin này. Hãy kiểm tra email.',
          409,
          'email_unavailable',
        );
      }
      throw error;
    }

    return this.createTokens(userId);
  }

  async login(input: { email: string; password: string }): Promise<AuthResult> {
    const email = input.email.trim().toLowerCase();
    if (input.password.length > 128 || !validEmail(email)) {
      await this.passwords.verify('invalid-login-value', await this.dummyHash);
      throw new AppError('Email hoặc mật khẩu chưa đúng.', 401, 'invalid_credentials');
    }

    const account = await this.repository.getUserByEmail(email);
    if (!account) {
      await this.passwords.verify(input.password, await this.dummyHash);
      throw new AppError('Email hoặc mật khẩu chưa đúng.', 401, 'invalid_credentials');
    }

    if (!await this.passwords.verify(input.password, account.password_hash)) {
      throw new AppError('Email hoặc mật khẩu chưa đúng.', 401, 'invalid_credentials');
    }

    return this.createTokens(account.id);
  }

  async current(rawToken: string | undefined): Promise<CurrentUserResult | null> {
    if (!rawToken) return null;

    const claims = await this.accessTokens.verify(rawToken);
    if (!claims) return null;

    const user = await this.repository.getUser(claims.subject);
    if (!user) return null;

    return {
      user,
      csrfToken: claims.csrfToken,
    };
  }

  async refresh(rawToken: string | undefined): Promise<AuthResult | null> {
    if (!rawToken) return null;

    const now = Math.floor(Date.now() / 1000);
    const tokenHash = this.tokens.digest(rawToken);
    const storedToken = await this.repository.findRefreshToken(tokenHash, now);
    if (!storedToken) {
      await this.repository.revokeRefreshTokenFamily(tokenHash, now);
      return null;
    }

    const user = await this.repository.getUser(storedToken.userId);
    if (!user) {
      await this.repository.revokeRefreshTokenFamily(tokenHash, now);
      return null;
    }

    const replacementToken = this.tokens.randomToken();
    const csrfToken = this.tokens.csrfToken();
    const accessToken = await this.accessTokens.issue(
      user.id,
      csrfToken,
      now + ACCESS_TOKEN_TTL_SECONDS,
    );
    const replacementHash = this.tokens.digest(replacementToken);
    const rotated = await this.repository.rotateRefreshToken(
      tokenHash,
      replacementHash,
      now,
    );

    if (!rotated) {
      await this.repository.revokeRefreshTokenFamily(tokenHash, now);
      return null;
    }

    return {
      user,
      accessToken,
      refreshToken: replacementToken,
      csrfToken,
    };
  }

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    await this.revokeRefreshToken(rawRefreshToken);
  }

  async revokeRefreshToken(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;

    await this.repository.revokeRefreshTokenFamily(
      this.tokens.digest(rawToken),
      Math.floor(Date.now() / 1000),
    );
  }

  private async createTokens(userId: string): Promise<AuthResult> {
    const user = await this.repository.getUser(userId);
    if (!user) {
      throw new AppError('Không thể tạo phiên đăng nhập.', 500, 'user_missing');
    }

    const now = Math.floor(Date.now() / 1000);
    const refreshToken = this.tokens.randomToken();
    const csrfToken = this.tokens.csrfToken();
    const accessToken = await this.accessTokens.issue(
      user.id,
      csrfToken,
      now + ACCESS_TOKEN_TTL_SECONDS,
    );

    await this.repository.createRefreshToken(
      this.tokens.digest(refreshToken),
      user.id,
      this.tokens.randomToken(),
      now + this.refreshTokenTtlSeconds,
    );

    return {
      user,
      accessToken,
      refreshToken,
      csrfToken,
    };
  }
}

function validEmail(email: string): boolean {
  if (email.length > 254 || email.split('@').length !== 2) return false;
  const [local, domain] = email.split('@');
  return Boolean(local && domain && domain.includes('.') && !/\s/.test(email));
}
