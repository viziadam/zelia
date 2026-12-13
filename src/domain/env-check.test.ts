import { describe, expect, it } from 'vitest';
import { checkProductionEnv } from './env-check';

const good = {
  DOMAIN: 'shop.example.ro',
  APP_URL: 'https://shop.example.ro',
  AUTH_SECRET: 'x'.repeat(44),
  APP_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  POSTGRES_PASSWORD: 'a-long-random-database-password',
  BRAND_NAME: 'Zellia Shop',
};

const problems = (env: Record<string, string | undefined>) =>
  checkProductionEnv(env)
    .filter((p) => p.level === 'error')
    .map((p) => p.key);

describe('checkProductionEnv', () => {
  it('accepts a complete production configuration', () => {
    expect(problems(good)).toEqual([]);
  });
  it('requires every key', () => {
    expect(problems({})).toEqual(
      expect.arrayContaining([
        'DOMAIN',
        'APP_URL',
        'AUTH_SECRET',
        'APP_ENCRYPTION_KEY',
        'POSTGRES_PASSWORD',
      ]),
    );
  });
  it('rejects development defaults', () => {
    expect(problems({ ...good, DOMAIN: 'localhost' })).toContain('DOMAIN');
    expect(problems({ ...good, POSTGRES_PASSWORD: 'shop' })).toContain('POSTGRES_PASSWORD');
    expect(problems({ ...good, APP_URL: 'http://shop.example.ro' })).toContain('APP_URL');
  });
  it('checks the encryption key is 32 bytes of base64 and the auth secret is long enough', () => {
    expect(problems({ ...good, APP_ENCRYPTION_KEY: 'short' })).toContain('APP_ENCRYPTION_KEY');
    expect(problems({ ...good, AUTH_SECRET: 'tooshort' })).toContain('AUTH_SECRET');
  });
  it('requires the domain and APP_URL to match', () => {
    expect(problems({ ...good, APP_URL: 'https://other.example.ro' })).toContain('APP_URL');
  });
  it('only warns about optional integrations and the placeholder brand', () => {
    const all = checkProductionEnv({ ...good, BRAND_NAME: '{{BRAND}}' });
    expect(all.filter((p) => p.level === 'error')).toEqual([]);
    const warned = all.filter((p) => p.level === 'warning').map((p) => p.key);
    expect(warned).toEqual(
      expect.arrayContaining(['BRAND_NAME', 'STRIPE_SECRET_KEY', 'SMTP_HOST']),
    );
  });
});
