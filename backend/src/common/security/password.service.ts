import { BadRequestException, Injectable, type OnModuleInit } from '@nestjs/common';
import { argon2id, hash, needsRehash, verify } from 'argon2';
import { randomInt } from 'node:crypto';

const HASH_OPTIONS = { type: argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;
const TEMP_ALPHABET = {
  upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  lower: 'abcdefghijkmnopqrstuvwxyz',
  digit: '23456789',
  symbol: '!@#$%&*?',
};

@Injectable()
export class PasswordService implements OnModuleInit {
  /** Verified against when the e-mail is unknown, so response time does not reveal which accounts exist. */
  private dummyHash = '';

  async onModuleInit(): Promise<void> {
    this.dummyHash = await hash('timing-equalisation-dummy-password', HASH_OPTIONS);
  }

  hash(password: string): Promise<string> {
    return hash(password, HASH_OPTIONS);
  }

  async verify(passwordHash: string | null | undefined, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash || this.dummyHash, password);
    } catch {
      return false;
    }
  }

  needsRehash(passwordHash: string): boolean {
    try {
      return needsRehash(passwordHash, HASH_OPTIONS);
    } catch {
      return false;
    }
  }

  /** Throws a 400 describing every unmet rule. */
  assertPolicy(password: string, minLength: number, context: { email?: string; fullName?: string } = {}): void {
    const problems: string[] = [];
    if (password.length < minLength) problems.push(`at least ${minLength} characters`);
    if (password.length > 128) problems.push('at most 128 characters');
    if (!/[A-Z]/.test(password)) problems.push('an uppercase letter');
    if (!/[a-z]/.test(password)) problems.push('a lowercase letter');
    if (!/\d/.test(password)) problems.push('a digit');
    if (!/[^A-Za-z0-9]/.test(password)) problems.push('a symbol');
    const local = context.email?.split('@')[0]?.toLowerCase();
    if (local && local.length >= 4 && password.toLowerCase().includes(local)) {
      problems.push('must not contain your e-mail name');
    }
    if (problems.length) {
      throw new BadRequestException({
        message: 'Password does not meet the password policy',
        code: 'WEAK_PASSWORD',
        errors: problems.map((p) => (p.startsWith('must') ? p : `must contain ${p}`)),
      });
    }
  }

  generateTemporary(length = 14): string {
    const all = Object.values(TEMP_ALPHABET).join('');
    const pick = (set: string) => set[randomInt(set.length)];
    const chars = [pick(TEMP_ALPHABET.upper), pick(TEMP_ALPHABET.lower), pick(TEMP_ALPHABET.digit), pick(TEMP_ALPHABET.symbol)];
    while (chars.length < length) chars.push(pick(all));
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  }
}
