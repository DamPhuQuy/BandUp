import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { promisify } from 'node:util';
import type { PasswordHasher, TokenService } from '#features/iam/ports/iam-ports.js';

const scrypt = promisify(scryptCallback) as unknown as (
  password: string | Buffer,
  salt: Buffer,
  keylen: number,
  options: ScryptOptions,
) => Promise<Buffer>;
const SCRYPT_N = 2 ** 15;
const SCRYPT_R = 8;
const SCRYPT_P = 3;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

export class ScryptPasswordHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16);
    const digest = await scrypt(password, salt, 32, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: SCRYPT_MAXMEM,
    }) as Buffer;
    return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${
      digest.toString('hex')
    }`;
  }

  async verify(password: string, encoded: string): Promise<boolean> {
    try {
      const [algorithm, nText, rText, pText, saltHex, digestHex] = encoded.split('$');
      const n = Number(nText);
      const r = Number(rText);
      const p = Number(pText);
      if (
        algorithm !== 'scrypt' || !saltHex || !digestHex || n > 2 ** 17 || r > 16 || p > 8 ||
        n < 2 || r < 1 || p < 1
      ) {
        return false;
      }
      const salt = Buffer.from(saltHex, 'hex');
      const expected = Buffer.from(digestHex, 'hex');
      if (salt.length !== 16 || expected.length === 0 || expected.length > 128) return false;
      const actual = await scrypt(password, salt, expected.length, {
        N: n,
        r,
        p,
        maxmem: SCRYPT_MAXMEM,
      }) as Buffer;
      return actual.length === expected.length && timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }
}

export class CryptoTokenService implements TokenService {
  randomToken(): string {
    return randomBytes(32).toString('base64url');
  }

  digest(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }

  csrfToken(): string {
    return randomBytes(32).toString('base64url');
  }
}
