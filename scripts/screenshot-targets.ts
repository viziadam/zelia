export type ScreenshotTarget = { path: string; name: string; auth?: 'admin' };

/** Pages to capture per slice (Romanian default locale has no URL prefix). */
export const SCREENSHOT_TARGETS: Record<string, ScreenshotTarget[]> = {
  'S0.3': [{ path: '/dev/ui', name: 'dev-ui' }],
};
SCREENSHOT_TARGETS['S0.4'] = [
  { path: '/', name: 'home-ro' },
  { path: '/hu', name: 'home-hu' },
  { path: '/en', name: 'home-en' },
];

SCREENSHOT_TARGETS['S0.6'] = [
  { path: '/admin/login', name: 'admin-login' },
  { path: '/admin', name: 'admin-dashboard', auth: 'admin' },
  { path: '/admin/orders', name: 'admin-section-stub', auth: 'admin' },
];
