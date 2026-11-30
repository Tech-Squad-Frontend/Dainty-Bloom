import { describe, expect, it } from 'vitest';

import { normalizeClientOrigin } from '../src/config/clientOrigin';

describe('client origin normalization', () => {
  it('uses the live www origin when production is configured with the apex', () => {
    expect(normalizeClientOrigin('https://daintybloome.com/', true)).toBe(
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
});
