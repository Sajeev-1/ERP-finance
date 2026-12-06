import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { describeScriptError } from './script-error.js';

describe('describeScriptError', () => {
  it('includes validation details from HTTP exceptions', () => {
    const err = new BadRequestException({ message: 'Password does not meet the password policy', errors: ['must not contain your e-mail name'] });
    expect(describeScriptError(err)).toBe('Password does not meet the password policy (must not contain your e-mail name)');
  });

  it('never prints a database URI', () => {
    const text = describeScriptError(new Error('connect failed: mongodb+srv://user:secret@cluster.example.net/ER-ask'));
    expect(text).not.toContain('secret');
    expect(text).toContain('<redacted-uri>');
  });
});
