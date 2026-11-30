const SITE_APEX_ORIGIN = 'https://daintybloome.com';
const SITE_WWW_ORIGIN = 'https://www.daintybloome.com';
const LOCAL_FRONTEND_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://[::1]:3000',
];

export function normalizeClientOrigin(
  clientUrl: string,
  isProduction: boolean,
): string {
  const url = new URL(clientUrl);
  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (isProduction && isLoopback) return SITE_WWW_ORIGIN;
  return isProduction && url.origin === SITE_APEX_ORIGIN
    ? SITE_WWW_ORIGIN
    : url.origin;
}

export function getAllowedClientOrigins(
  clientUrl: string,
  additionalOrigins: string[],
  isProduction: boolean,
): string[] {
  const configuredOrigin = new URL(clientUrl);
  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(
    configuredOrigin.hostname,
  );
  return [
    ...new Set([
      normalizeClientOrigin(clientUrl, isProduction),
      ...(!isProduction || !isLoopback ? [configuredOrigin.origin] : []),
      ...(isProduction ? [SITE_APEX_ORIGIN, SITE_WWW_ORIGIN] : []),
      ...(!isProduction ? LOCAL_FRONTEND_ORIGINS : []),
      ...additionalOrigins.map((origin) => new URL(origin).origin),
    ]),
  ];
}

export function isAllowedClientOrigin(
  requestUrl: string,
  allowedOrigins: readonly string[],
): boolean {
  try {
    return allowedOrigins.includes(new URL(requestUrl).origin);
  } catch {
    return false;
  }
}
