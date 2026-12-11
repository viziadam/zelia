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

SCREENSHOT_TARGETS['S1.3'] = [
  { path: '/', name: 'home-ro' },
  { path: '/hu', name: 'home-hu' },
  { path: '/en', name: 'home-en' },
];

SCREENSHOT_TARGETS['S1.2'] = [
  { path: '/p/troler-polipropilena-albastru-s-ppb088-alb-s', name: 'product-suitcase' },
  { path: '/hu/p/troler-polipropilena-albastru-s-ppb088-alb-s', name: 'product-suitcase-hu' },
];

SCREENSHOT_TARGETS['S1.1'] = [
  { path: '/genti', name: 'category-genti' },
  { path: '/calatorie/trolere', name: 'category-trolere' },
  {
    path: '/calatorie/trolere?culoare=negru&stoc=1&sortare=pret-crescator',
    name: 'category-filtered',
  },
  { path: '/genti?pret-min=5000', name: 'category-empty' },
];
