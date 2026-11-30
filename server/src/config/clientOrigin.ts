const SITE_APEX_ORIGIN = 'https://daintybloome.com';
const SITE_WWW_ORIGIN = 'https://www.daintybloome.com';

export function normalizeClientOrigin(
  clientUrl: string,
  isProduction: boolean,
): string {
  const origin = new URL(clientUrl).origin;
  return isProduction && origin === SITE_APEX_ORIGIN ? SITE_WWW_ORIGIN : origin;
}
