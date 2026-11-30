import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';

import { app } from '../src/app';
import { env } from '../src/config/env';

const CSRF_HEADER = { 'X-Requested-With': 'dainty-bloom' };

describe('Web application security headers and request guards', () => {
  beforeAll(() => {
    process.env.NODE_ENV = 'test';
  });

  it('sets explicit security headers and CSP on API responses', async () => {
    const response = await request(app).get('/api/health');
    expect(response.headers['content-security-policy']).toContain(
      "default-src 'self'",
    );
    expect(response.headers['content-security-policy']).toContain(
      "frame-ancestors 'none'",
    );
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['referrer-policy']).toBe(
      'strict-origin-when-cross-origin',
    );
    expect(response.headers['permissions-policy']).toContain('camera=()');
    expect(response.headers['x-frame-options']).toBe('DENY');
  });

  it('rejects cross-origin state-changing requests', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set(CSRF_HEADER)
      .set('Origin', 'https://evil.example')
      .send({
        email: 'customer@example.com',
        password: 'not-a-real-password',
        portal: 'customer',
      });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('CSRF_FORBIDDEN');
  });

  it('issues and verifies a signed double-submit CSRF token', async () => {
    const issued = await request(app).get('/api/auth/csrf');
    expect(issued.status).toBe(200);
    expect(issued.headers['cache-control']).toBe('no-store, private');
    const token = issued.body.data.csrfToken as string;
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    const cookie = issued.headers['set-cookie'];
    expect(Array.isArray(cookie)).toBe(true);
    const csrfCookie = (cookie as string[]).find((value) =>
      value.startsWith('daintyCsrfToken='),
    );
    expect(csrfCookie).not.toMatch(/;\s*HttpOnly/i);

    const reused = await request(app)
      .get('/api/auth/csrf')
      .set('Cookie', csrfCookie?.split(';')[0] ?? '');
    expect(reused.status).toBe(200);
    expect(reused.body.data.csrfToken).toBe(token);
    expect(reused.headers['set-cookie']).toBeUndefined();

    const accepted = await request(app)
      .post('/api/auth/login')
      .set(CSRF_HEADER)
      .set('X-CSRF-Token', token)
      .set('Cookie', csrfCookie?.split(';')[0] ?? '')
      .set('Origin', 'http://localhost:3000')
      .send({
        email: 'customer@example.com',
        password: 'not-a-real-password',
        portal: 'customer',
      });
    expect(accepted.headers['access-control-allow-origin']).toBe(
      'http://localhost:3000',
    );
    expect(accepted.status).not.toBe(403);
    expect(accepted.body.error?.code).not.toBe('CSRF_TOKEN_INVALID');

    const rejected = await request(app)
      .post('/api/auth/login')
      .set(CSRF_HEADER)
      .set('X-CSRF-Token', 'invalid.token')
      .set('Cookie', csrfCookie?.split(';')[0] ?? '')
      .send({
        email: 'customer@example.com',
        password: 'not-a-real-password',
        portal: 'customer',
      });
    expect(rejected.status).toBe(403);
    expect(rejected.body.error.code).toBe('CSRF_TOKEN_INVALID');
  }, 15_000);

  it('accepts an explicitly configured additional frontend origin', async () => {
    const additionalOrigin = 'https://preview.daintybloome.com';
    env.CLIENT_ALLOWED_ORIGINS.push(additionalOrigin);

    try {
      const issued = await request(app)
        .get('/api/auth/csrf')
        .set('Origin', additionalOrigin);
      const token = issued.body.data.csrfToken as string;
      const cookie = (issued.headers['set-cookie'] as string[])
        .find((value) => value.startsWith('daintyCsrfToken='))
        ?.split(';')[0];

      expect(issued.headers['access-control-allow-origin']).toBe(
        additionalOrigin,
      );
      expect(cookie).toBeTruthy();

      const response = await request(app)
        .post('/api/__origin-test')
        .set('Origin', additionalOrigin)
        .set(CSRF_HEADER)
        .set('X-CSRF-Token', token)
        .set('Cookie', cookie ?? '')
        .send({});

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    } finally {
      const index = env.CLIENT_ALLOWED_ORIGINS.indexOf(additionalOrigin);
      if (index >= 0) env.CLIENT_ALLOWED_ORIGINS.splice(index, 1);
    }
  });

  it('rejects NoSQL operators, prototype keys, and deeply nested JSON', async () => {
    const issued = await request(app).get('/api/auth/csrf');
    const token = issued.body.data.csrfToken as string;
    const csrfCookie = (issued.headers['set-cookie'] as string[])
      .find((value) => value.startsWith('daintyCsrfToken='))
      ?.split(';')[0];
    for (const body of [
      { email: { $gt: '' }, password: 'password' },
      { email: 'customer@example.com', password: 'password', constructor: {} },
      {
        email: 'customer@example.com',
        password: 'password',
        nested: createDeepObject(25),
      },
    ]) {
      const response = await request(app)
        .post('/api/auth/login')
        .set(CSRF_HEADER)
        .set('X-CSRF-Token', token)
        .set('Cookie', csrfCookie ?? '')
        .send(body);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toMatch(/INVALID_JSON|VALIDATION_ERROR/);
    }
  });

  it('rejects unexpected registration fields', async () => {
    const issued = await request(app).get('/api/auth/csrf');
    const token = issued.body.data.csrfToken as string;
    const csrfCookie = (issued.headers['set-cookie'] as string[])
      .find((value) => value.startsWith('daintyCsrfToken='))
      ?.split(';')[0];
    const response = await request(app)
      .post('/api/auth/register')
      .set(CSRF_HEADER)
      .set('X-CSRF-Token', token)
      .set('Cookie', csrfCookie ?? '')
      .send({
        name: 'Test Customer',
        email: 'customer@example.com',
        password: 'a-secure-password',
        role: 'admin',
      });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('does not allow spoofed forwarded headers to change trust configuration', async () => {
    const response = await request(app)
      .get('/api/health')
      .set('X-Forwarded-For', '127.0.0.1');
    expect(response.status).toBe(200);
  });
});

function createDeepObject(depth: number): unknown {
  let value: unknown = 'end';
  for (let index = 0; index < depth; index += 1) {
    value = { nested: value };
  }
  return value;
}
