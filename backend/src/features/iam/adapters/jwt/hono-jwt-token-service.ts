import { sign, verify } from 'hono/jwt';
import type { AccessTokenClaims, AccessTokenService } from '#features/iam/ports/iam-ports.js';

const ISSUER = 'studywell';
const AUDIENCE = 'studywell-web';
const TOKEN_USE = 'access';

interface AccessTokenPayload {
  [key: string]: unknown;
  sub: string;
  csrf: string;
  exp: number;
  iat: number;
  iss: string;
  aud: string;
  jti: string;
  token_use: string;
}

export class HonoJwtTokenService implements AccessTokenService {
  constructor(private readonly secret: string) {}

  async issue(
    userId: string,
    csrfToken: string,
    expiresAt: number,
  ): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    const payload: AccessTokenPayload = {
      sub: userId,
      csrf: csrfToken,
      exp: expiresAt,
      iat: now,
      iss: ISSUER,
      aud: AUDIENCE,
      jti: crypto.randomUUID(),
      token_use: TOKEN_USE,
    };

    return sign(payload, this.secret, 'HS256');
  }

  async verify(token: string): Promise<AccessTokenClaims | null> {
    try {
      const payload = await verify(
        token,
        this.secret,
        {
          alg: 'HS256',
          iss: ISSUER,
          aud: AUDIENCE,
        },
      ) as Partial<AccessTokenPayload>;

      if (
        typeof payload.sub !== 'string' ||
        typeof payload.csrf !== 'string' ||
        payload.token_use !== TOKEN_USE
      ) {
        return null;
      }

      return {
        subject: payload.sub,
        csrfToken: payload.csrf,
      };
    } catch {
      return null;
    }
  }
}
