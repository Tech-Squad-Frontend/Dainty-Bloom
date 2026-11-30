import rateLimit from 'express-rate-limit';
import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError';

export function createRateLimiter(
  options: Parameters<typeof rateLimit>[0],
): RequestHandler {
  const middleware = rateLimit({
    ...options,
    handler:
      options?.handler ??
      ((_req, _res, next) => {
        next(
          new AppError(
            'Too many requests. Please try again later.',
            429,
            'RATE_LIMITED',
          ),
        );
      }),
  });
  return Object.assign(middleware, {
    routeProtection: { kind: 'rateLimit' as const },
  });
}
