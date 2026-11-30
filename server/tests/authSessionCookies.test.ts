import type { CookieOptions, Response } from 'express';
import { describe, expect, it } from 'vitest';
import { User } from '../src/models/User';
import { setAuthCookies } from '../src/services/auth.service';

describe('staff session cookies', () => {
  it('uses a rolling six-hour refresh cookie for staff accounts', () => {
    const cookies: Array<{
      name: string;
      options?: CookieOptions;
    }> = [];
    const response = {
      clearCookie: () => undefined,
      cookie: (name: string, _value: string, options?: CookieOptions) => {
        cookies.push({ name, options });
        return undefined;
      },
    } as unknown as Response;
    const staffUser = new User({
      name: 'Test Admin',
      email: 'admin@example.test',
      passwordHash: 'test-password-hash',
      role: 'admin',
    });

    setAuthCookies(response, staffUser);

    expect(
      cookies.find((cookie) => cookie.name === 'daintyRefreshToken')?.options
        ?.maxAge,
    ).toBe(6 * 60 * 60 * 1000);
  });
});
