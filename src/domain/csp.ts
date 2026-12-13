/** Content-Security-Policy for pages: scripts run only with the per-request nonce. */

/** A fresh, unpredictable value for one request (128 random bits, base64). */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

const STRIPE_SCRIPT = 'https://js.stripe.com';
const STRIPE_FRAMES = ['https://js.stripe.com', 'https://hooks.stripe.com'];
const STRIPE_CONNECT = ['https://api.stripe.com', 'https://m.stripe.network'];
// Google Analytics 4 (after statistics/marketing consent) and the Meta Pixel (after marketing consent).
const ANALYTICS_CONNECT = [
  'https://www.googletagmanager.com',
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
  'https://www.facebook.com',
  'https://connect.facebook.net',
];
const TRACKER_IMAGES = [
  'https://www.google-analytics.com',
  'https://www.googletagmanager.com',
  'https://www.facebook.com',
];

/**
 * Builds the policy for one request. `'strict-dynamic'` lets the nonce'd bundles load what they need (Stripe.js,
 * the tracker scripts the consent banner enables) while a script injected by an attacker has no nonce and is
 * blocked. Styles still allow inline `style` attributes (UI libraries set them); that is not a script risk.
 * Images may come from any https host (supplier photos).
 */
export function buildCsp({ nonce, dev }: { nonce: string; dev: boolean }): string {
  const directives: [string, string[]][] = [
    ['default-src', ["'self'"]],
    [
      'script-src',
      [
        "'self'",
        `'nonce-${nonce}'`,
        "'strict-dynamic'",
        STRIPE_SCRIPT,
        ...(dev ? ["'unsafe-eval'"] : []),
      ],
    ],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'data:', 'blob:', 'https:', ...TRACKER_IMAGES]],
    ['font-src', ["'self'", 'data:']],
    [
      'connect-src',
      ["'self'", ...STRIPE_CONNECT, ...ANALYTICS_CONNECT, ...(dev ? ['ws:', 'wss:'] : [])],
    ],
    ['frame-src', STRIPE_FRAMES],
    ['frame-ancestors', ["'self'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
    ['object-src', ["'none'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}
