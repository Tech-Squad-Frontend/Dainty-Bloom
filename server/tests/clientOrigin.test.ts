import { describe, expect, it } from 'vitest';

import {
  getAllowedClientOrigins,
  isAllowedClientOrigin,
  normalizeClientOrigin,
} from '../src/config/clientOrigin';

describe('client origin normalization', () => {
  it('uses the live www origin when production is configured with the apex', () => {
    expect(normalizeClientOrigin('https://daintybloome.com/', true)).toBe(
      'https://www.daintybloome.com',
    );
    expect(normalizeClientOrigin('http://localhost:3001', true)).toBe(
      'https://www.daintybloome.com',
    );
  });

  it('preserves local and non-production origins', () => {
    expect(normalizeClientOrigin('http://localhost:3001/path', false)).toBe(
      'http://localhost:3001',
    );
    expect(normalizeClientOrigin('https://preview.example.com', true)).toBe(
      'https://preview.example.com',
    );
  });

  it('allows the standard local frontend origin when CLIENT_URL is stale', () => {
    const allowedOrigins = getAllowedClientOrigins(
      'http://localhost:3001',
      [],
      false,
    );

    expect(allowedOrigins).toContain('http://localhost:3000');
    expect(allowedOrigins).toContain('http://127.0.0.1:3000');
    expect(allowedOrigins).toContain('http://[::1]:3000');
  });

  it('keeps additional deployed frontend origins explicit and deduplicated', () => {
    expect(
      getAllowedClientOrigins('https://daintybloome.com', [], true),
    ).toEqual(['https://www.daintybloome.com', 'https://daintybloome.com']);
    expect(
      getAllowedClientOrigins(
        'https://daintybloome.com',
        ['https://daintybloome.com/', 'https://preview.daintybloome.com'],
        true,
      ),
    ).toEqual([
      'https://www.daintybloome.com',
      'https://daintybloome.com',
      'https://preview.daintybloome.com',
    ]);
  });

  it('allows the owned production hostnames when deployed env still says localhost', () => {
    expect(getAllowedClientOrigins('http://localhost:3001', [], true)).toEqual([
      'https://www.daintybloome.com',
      'https://daintybloome.com',
    ]);
  });

  it('checks request origins against the exact allowlist', () => {
    const allowedOrigins = [
      'https://www.daintybloome.com',
      'https://preview.daintybloome.com',
    ];

    expect(
      isAllowedClientOrigin(
        'https://preview.daintybloome.com/admin/login',
        allowedOrigins,
      ),
    ).toBe(true);
    expect(
      isAllowedClientOrigin('https://untrusted.example', allowedOrigins),
    ).toBe(false);
  });
});
