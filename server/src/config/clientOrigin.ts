const SITE_APEX_ORIGIN = 'https://daintybloome.com';
const SITE_WWW_ORIGIN = 'https://www.daintybloome.com';

export function normalizeClientOrigin(
  clientUrl: string,
  isProduction: boolean,
): string {
  const origin = new URL(clientUrl).origin;
  return isProduction && origin === SITE_APEX_ORIGIN ? SITE_WWW_ORIGIN : origin;
}

export function getAllowedClientOrigins(
  clientUrl: string,
  additionalOrigins: string[],
  isProduction: boolean,
): string[] {
  return [
    ...new Set([
      normalizeClientOrigin(clientUrl, isProduction),
      new URL(clientUrl).origin,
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
