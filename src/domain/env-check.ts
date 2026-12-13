/** Checks a production `.env` before deploy (`pnpm check:env`). Pure: takes the variables, returns findings. */

export type EnvFinding = { key: string; level: 'error' | 'warning'; message: string };

const MIN_SECRET = 32;

export function checkProductionEnv(env: Record<string, string | undefined>): EnvFinding[] {
  const out: EnvFinding[] = [];
  const get = (k: string) => (env[k] ?? '').trim();
  const error = (key: string, message: string) => out.push({ key, level: 'error', message });
  const warn = (key: string, message: string) => out.push({ key, level: 'warning', message });

  const domain = get('DOMAIN');
  if (!domain) error('DOMAIN', 'set the shop domain (Caddy gets the HTTPS certificate for it)');
  else if (domain === 'localhost' || /[/:\s]/.test(domain))
    error('DOMAIN', 'must be the bare public domain, e.g. shop.example.ro');

  const appUrl = get('APP_URL');
  if (!appUrl) error('APP_URL', 'set the public address, e.g. https://shop.example.ro');
  else {
    try {
      const u = new URL(appUrl);
      if (u.protocol !== 'https:') error('APP_URL', 'must use https');
      else if (domain && u.hostname !== domain)
        error('APP_URL', 'must be on the same domain as DOMAIN');
    } catch {
      error('APP_URL', 'is not a valid URL');
    }
  }

  if (get('AUTH_SECRET').length < MIN_SECRET)
    error('AUTH_SECRET', `needs at least ${MIN_SECRET} characters (openssl rand -base64 32)`);

  const key = get('APP_ENCRYPTION_KEY');
  if (!key) error('APP_ENCRYPTION_KEY', 'set it (openssl rand -base64 32)');
  else if (!/^[A-Za-z0-9+/]+={0,2}$/.test(key) || Buffer.from(key, 'base64').length !== 32)
    error('APP_ENCRYPTION_KEY', 'must be 32 bytes, base64-encoded (openssl rand -base64 32)');

  const pg = get('POSTGRES_PASSWORD');
  if (!pg) error('POSTGRES_PASSWORD', 'set a database password');
  else if (pg === 'shop' || pg.length < 12)
    error(
      'POSTGRES_PASSWORD',
      'the development password is not allowed; use 12+ random characters',
    );

  const brand = get('BRAND_NAME');
  if (!brand || brand.includes('{{')) warn('BRAND_NAME', 'still the placeholder shop name');
  const adminHint = ' (here or in the admin Settings / Integrations)';
  for (const k of [
    'STRIPE_SECRET_KEY',
    'STRIPE_WEBHOOK_SECRET',
    'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY',
  ])
    if (!get(k)) warn(k, `card payments are off until it is set${adminHint}`);
  for (const k of ['SMTP_HOST', 'MAIL_FROM'])
    if (!get(k)) warn(k, `no e-mail is sent until it is set${adminHint}`);
  return out;
}
