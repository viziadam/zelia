import type { AdminArea } from '@/domain/admin-permissions';

export type NavItem = { key: string; href: string; area: AdminArea; icon: string };
export type NavGroup = { key: string | null; items: NavItem[] };

/** Admin sidebar (design-terv p12). `key` doubles as the translation key under `nav.*`. */
export const ADMIN_NAV: NavGroup[] = [
  {
    key: null,
    items: [
      { key: 'dashboard', href: '/admin', area: 'dashboard', icon: 'layout-dashboard' },
      { key: 'orders', href: '/admin/orders', area: 'orders', icon: 'receipt' },
      { key: 'returns', href: '/admin/returns', area: 'orders', icon: 'undo' },
      { key: 'products', href: '/admin/products', area: 'products', icon: 'package' },
      { key: 'categories', href: '/admin/categories', area: 'categories', icon: 'folder-tree' },
      {
        key: 'attributes',
        href: '/admin/attributes',
        area: 'attributes',
        icon: 'sliders-horizontal',
      },
      { key: 'customers', href: '/admin/customers', area: 'customers', icon: 'users' },
    ],
  },
  {
    key: 'marketingGroup',
    items: [
      { key: 'coupons', href: '/admin/coupons', area: 'marketing', icon: 'ticket' },
      { key: 'promotions', href: '/admin/promotions', area: 'marketing', icon: 'percent' },
      {
        key: 'volumeDiscounts',
        href: '/admin/volume-discounts',
        area: 'marketing',
        icon: 'layers',
      },
      { key: 'homepage', href: '/admin/homepage', area: 'marketing', icon: 'layout-template' },
      { key: 'newsletter', href: '/admin/newsletter', area: 'marketing', icon: 'mail' },
      { key: 'feeds', href: '/admin/feeds', area: 'marketing', icon: 'rss' },
    ],
  },
  {
    key: 'serviceGroup',
    items: [
      { key: 'loyalty', href: '/admin/loyalty', area: 'loyalty', icon: 'gift' },
      { key: 'reviews', href: '/admin/reviews', area: 'reviews', icon: 'star' },
      { key: 'content', href: '/admin/content', area: 'content', icon: 'file-text' },
      { key: 'redirects', href: '/admin/redirects', area: 'content', icon: 'corner-down-right' },
      { key: 'translations', href: '/admin/translations', area: 'content', icon: 'languages' },
    ],
  },
  {
    key: 'growthGroup',
    items: [
      { key: 'growthOverview', href: '/admin/growth', area: 'growth', icon: 'bar-chart' },
      {
        key: 'recommendations',
        href: '/admin/growth/recommendations',
        area: 'growth',
        icon: 'lightbulb',
      },
      {
        key: 'opportunities',
        href: '/admin/growth/opportunities',
        area: 'growth',
        icon: 'scan-search',
      },
      {
        key: 'weeklyReport',
        href: '/admin/growth/seo-report',
        area: 'growth',
        icon: 'file-text',
      },
      { key: 'calendar', href: '/admin/growth/calendar', area: 'growth', icon: 'calendar' },
      { key: 'segments', href: '/admin/growth/segments', area: 'growth', icon: 'users' },
      { key: 'strategy', href: '/admin/growth/strategy', area: 'growth', icon: 'compass' },
      { key: 'campaigns', href: '/admin/growth/campaigns', area: 'growth', icon: 'ticket' },
      { key: 'factory', href: '/admin/growth/content', area: 'growth', icon: 'file-text' },
      { key: 'social', href: '/admin/growth/social', area: 'growth', icon: 'share' },
      { key: 'ads', href: '/admin/growth/ads', area: 'growth', icon: 'megaphone' },
      {
        key: 'campaignReport',
        href: '/admin/growth/campaign-report',
        area: 'growth',
        icon: 'bar-chart',
      },
      { key: 'seo', href: '/admin/seo', area: 'growth', icon: 'trending-up' },
      { key: 'guides', href: '/admin/guides', area: 'growth', icon: 'file-text' },
      { key: 'aiSettings', href: '/admin/growth/ai', area: 'growth', icon: 'sparkles' },
    ],
  },
  {
    key: 'systemGroup',
    items: [
      { key: 'reports', href: '/admin/reports', area: 'reports', icon: 'bar-chart' },
      { key: 'integrations', href: '/admin/integrations', area: 'integrations', icon: 'plug' },
      { key: 'settings', href: '/admin/settings', area: 'settings', icon: 'settings' },
      { key: 'audit', href: '/admin/audit', area: 'audit', icon: 'scroll-text' },
    ],
  },
];

/** First path segment after /admin -> nav item (used by the generic placeholder page and permission checks). */
export const SECTION_TO_ITEM = new Map<string, NavItem>(
  ADMIN_NAV.flatMap((g) => g.items)
    .filter((i) => i.href !== '/admin')
    .map((i) => [i.href.replace('/admin/', ''), i]),
);

export function visibleNav(canAccessArea: (a: AdminArea) => boolean): NavGroup[] {
  return ADMIN_NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => canAccessArea(i.area)),
  })).filter((g) => g.items.length > 0);
}
