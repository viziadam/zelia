export type ScreenshotTarget = { path: string; name: string };

/** Pages to capture per slice (Romanian default locale has no URL prefix). */
export const SCREENSHOT_TARGETS: Record<string, ScreenshotTarget[]> = {
  'S0.3': [{ path: '/dev/ui', name: 'dev-ui' }],
};
SCREENSHOT_TARGETS['S0.4'] = [
  { path: '/', name: 'home-ro' },
  { path: '/hu', name: 'home-hu' },
  { path: '/en', name: 'home-en' },
];
