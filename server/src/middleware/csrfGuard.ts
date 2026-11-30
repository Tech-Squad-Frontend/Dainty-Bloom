import type { RequestHandler } from 'express';

import { AppError } from '../utils/AppError';
import { env } from '../config/env';
import { verifyCsrfToken } from '../services/csrf.service';
import { isAllowedClientOrigin } from '../config/clientOrigin';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const csrfGuard: RequestHandler = (req, _res, next): void => {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  if (req.get('X-Requested-With') !== 'dainty-bloom') {
    next(
      new AppError('CSRF protection header is required', 403, 'CSRF_FORBIDDEN'),
    );
    return;
  }

  const origin = req.get('Origin');
  const referer = req.get('Referer');
  const requestUrl = origin || referer;
  if (
    requestUrl &&
    !isAllowedClientOrigin(requestUrl, env.CLIENT_ALLOWED_ORIGINS)
  ) {
    next(
      new AppError('Cross-origin request is forbidden', 403, 'CSRF_FORBIDDEN'),
    );
    return;
  }

  const headerToken = req.get('X-CSRF-Token');
  const cookieToken = req.cookies?.daintyCsrfToken as string | undefined;
  if (
    !headerToken ||
    !cookieToken ||
    headerToken !== cookieToken ||
    !verifyCsrfToken(headerToken)
  ) {
    next(new AppError('CSRF token is invalid', 403, 'CSRF_TOKEN_INVALID'));
    return;
  }

  next();
};
Object.assign(csrfGuard, { routeProtection: { kind: 'csrf' as const } });
