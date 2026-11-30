import express from 'express';
import request from 'supertest';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { catalogRoutes } from '../src/routes/catalogRoutes';
import { errorHandler } from '../src/middleware/errorHandler';
import { createRateLimiter } from '../src/middleware/rateLimiter';

vi.mock('../src/controllers/catalog.controller', () => {
  const respond = (_req: Request, res: Response) =>
    res.json({ success: true });
  return {
    featuredProducts: respond,
    getCategory: respond,
    getProduct: respond,
    listCategories: respond,
    listProducts: respond,
    newProducts: respond,
    quoteProduct: respond,
    searchSuggestions: respond,
  };
});

describe('rate limiter responses', () => {
  it('returns a structured API error when a limit is exceeded', async () => {
    const app = express();
    app.use(
      createRateLimiter({
        windowMs: 60_000,
        limit: 1,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
      }),
    );
    app.get('/limited', (_req, res) => {
      res.json({ success: true });
    });
    app.use(errorHandler);

    const allowed = await request(app).get('/limited');
    const blocked = await request(app).get('/limited');

    expect(allowed.status).toBe(200);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please try again later.',
        details: null,
      },
    });
  });

  it('allows catalog reads beyond the former 120-request cap', async () => {
    const app = express();
    app.use('/api', catalogRoutes);
    let response: request.Response | undefined;

    for (let attempt = 0; attempt < 121; attempt += 1) {
      response = await request(app).get('/api/categories');
    }

    expect(response?.status).toBe(200);
  });
});
