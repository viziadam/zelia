export type ScreenshotTarget = {
  path: string;
  name: string;
  auth?: 'admin' | 'customer';
  /** Types this into the (visible) search box and waits for suggestions before the shot. */
  typeSearch?: string;
  /** Product pages (path after the locale prefix) whose "add to cart" is clicked first. */
  addProducts?: string[];
  /** Clicks the tab/button with this accessible name before the shot. */
  click?: string;
  /** Prepares data (e.g. switches a feature on) before the page is opened; undone by `after`. */
  before?: () => Promise<void>;
  /** Undoes `before`, even when the shot fails. */
  after?: () => Promise<void>;
  /** Arbitrary page interaction before the shot. */
  steps?: (page: import('playwright').Page) => Promise<void>;
};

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

SCREENSHOT_TARGETS['S1.4'] = [
  { path: '/cautare?q=geanta', name: 'search-results-ro' },
  { path: '/hu/kereses?q=taska', name: 'search-results-hu' },
  { path: '/en/search?q=bag', name: 'search-results-en' },
  { path: '/cautare?q=xyzabc', name: 'search-empty' },
  { path: '/', name: 'search-suggestions', typeSearch: 'troler' },
];

const CART_ITEMS = [
  '/p/troler-polipropilena-albastru-s-ppb088-alb-s',
  '/p/geanta-cosmetica-de-calatorie-negru-cosm1-neg',
];
SCREENSHOT_TARGETS['S1.5'] = [
  { path: '/cos', name: 'cart-empty' },
  { path: '/cos', name: 'cart-ro', addProducts: CART_ITEMS },
  { path: '/hu/kosar', name: 'cart-hu' },
  { path: '/en/cart', name: 'cart-en' },
  {
    path: '/p/troler-polipropilena-albastru-s-ppb088-alb-s',
    name: 'product-added',
    addProducts: [CART_ITEMS[0]!],
  },
];

SCREENSHOT_TARGETS['S1.6'] = [
  {
    path: '/finalizare-comanda',
    name: 'checkout-ro',
    addProducts: [CART_ITEMS[0]!, CART_ITEMS[1]!],
  },
  { path: '/hu/penztar', name: 'checkout-hu' },
  { path: '/en/checkout', name: 'checkout-en' },
];

SCREENSHOT_TARGETS['S1.9'] = [
  { path: '/cont/autentificare', name: 'login-ro' },
  { path: '/cont/inregistrare', name: 'register-ro' },
  { path: '/cont', name: 'account-ro', auth: 'customer' },
  { path: '/cont/comenzi', name: 'orders-ro', auth: 'customer' },
  { path: '/cont/adrese', name: 'addresses-ro', auth: 'customer' },
  { path: '/cont/favorite', name: 'favorites-ro', auth: 'customer' },
  { path: '/cont/setari', name: 'settings-ro', auth: 'customer' },
  { path: '/hu/fiok/belepes', name: 'login-hu' },
  { path: '/en/account/register', name: 'register-en' },
];

// "{{firstProductId}}" is replaced with the id of the first seeded product.
SCREENSHOT_TARGETS['S1.10'] = [
  { path: '/admin/products', name: 'admin-products', auth: 'admin' },
  { path: '/admin/products/new', name: 'admin-product-new', auth: 'admin' },
  { path: '/admin/products/{{firstProductId}}', name: 'admin-product-basic', auth: 'admin' },
  {
    path: '/admin/products/{{firstProductId}}',
    name: 'admin-product-pricing',
    auth: 'admin',
    click: 'Ár és árrés',
  },
  {
    path: '/admin/products/{{firstProductId}}',
    name: 'admin-product-images',
    auth: 'admin',
    click: 'Képek',
  },
];

SCREENSHOT_TARGETS['S1.11'] = [
  { path: '/admin/products/import', name: 'admin-import-empty', auth: 'admin' },
  {
    path: '/admin/products/import',
    name: 'admin-import-dry-run',
    auth: 'admin',
    steps: async (page) => {
      const csv = [
        'sku;brand;price;name_ro;name_hu;categories',
        'SHOT-1;Zellia;129,99;Rucsac de oraș;Városi hátizsák;backpacks',
        'SHOT-2;Zellia;nu e număr;Geantă greșită;;backpacks',
        'SHOT-3;Zellia;49,90;Portofel;;nu-exista',
        ';Zellia;10;Fără SKU;;',
      ].join('\r\n');
      await page.getByLabel(/CSV-fájl/).setInputFiles({
        name: 'products.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(csv, 'utf8'),
      });
      await page.getByRole('button', { name: 'Fájl beolvasása' }).click();
      await page.getByRole('heading', { name: 'Oszlopok leképezése' }).waitFor();
      await page.getByRole('button', { name: 'Próbafuttatás' }).click();
      await page.getByTestId('import-summary').waitFor();
    },
  },
];

// "{{categoryId:<key>}}" / "{{attributeId:<key>}}" resolve to the id of the seeded row with that key.
SCREENSHOT_TARGETS['S1.12'] = [
  { path: '/admin/categories', name: 'admin-categories', auth: 'admin' },
  { path: '/admin/categories/new', name: 'admin-category-new', auth: 'admin' },
  {
    path: '/admin/categories/{{categoryId:backpacks}}',
    name: 'admin-category-edit',
    auth: 'admin',
  },
  { path: '/admin/attributes', name: 'admin-attributes', auth: 'admin' },
  { path: '/admin/attributes/{{attributeId:color}}', name: 'admin-attribute-edit', auth: 'admin' },
];

// "{{orderId:<tag>}}" creates (and afterwards removes) a demo order, see DEMO_ORDERS in screenshots.ts.
SCREENSHOT_TARGETS['S1.13'] = [
  // detail pages first: they create the demo orders that the list and the search then show
  { path: '/admin/orders/{{orderId:cod}}', name: 'admin-order-cod', auth: 'admin' },
  { path: '/admin/orders/{{orderId:shipped}}', name: 'admin-order-shipped', auth: 'admin' },
  { path: '/admin/orders?q=shot', name: 'admin-orders', auth: 'admin' },
  { path: '/admin/search?q=Popa', name: 'admin-search', auth: 'admin' },
];

SCREENSHOT_TARGETS['S1.14'] = ['store', 'vat', 'shipping', 'pricing', 'cabin', 'email'].map(
  (tab) => ({
    path: `/admin/settings/${tab}`,
    name: `admin-settings-${tab}`,
    auth: 'admin' as const,
  }),
);

SCREENSHOT_TARGETS['S1.15'] = [
  { path: '/admin/integrations', name: 'admin-integrations', auth: 'admin' },
  { path: '/admin/orders/{{orderId:cod}}', name: 'admin-order-supplier', auth: 'admin' },
  { path: '/admin', name: 'admin-dashboard', auth: 'admin' },
];

SCREENSHOT_TARGETS['S1.16'] = [
  { path: '/pagini/formular-de-retragere', name: 'withdrawal-form' },
  { path: '/pagini/politica-cookies', name: 'cookies-page' },
  { path: '/pagini/contact', name: 'contact' },
  { path: '/admin/settings/store', name: 'admin-tracking', auth: 'admin' },
  {
    // Last: drops the consent cookie so the banner shows with its settings expanded.
    path: '/',
    name: 'cookie-banner',
    steps: async (page) => {
      await page.context().clearCookies();
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Setări', exact: false }).first().click();
    },
  },
];

SCREENSHOT_TARGETS['S1.17'] = [
  {
    path: '/admin/redirects',
    name: 'admin-redirects',
    auth: 'admin',
    steps: async (page) => {
      // One example row (created once, so the second viewport shows the clean table).
      const row = page.getByRole('cell', { name: '/hu/regi-taska', exact: true });
      if ((await row.count()) === 0) {
        await page.getByLabel('Régi cím').fill('/hu/regi-taska');
        await page.getByLabel('Új cím').fill('/hu/taskak');
        await page.getByRole('button', { name: 'Mentés' }).click();
        await row.waitFor();
      }
    },
  },
];

SCREENSHOT_TARGETS['S1.18'] = [
  { path: '/admin/settings/backup', name: 'admin-backup', auth: 'admin' },
];

SCREENSHOT_TARGETS['S2.1'] = [
  { path: '/admin/promotions', name: 'admin-promotions', auth: 'admin' },
  { path: '/admin/promotions/new', name: 'admin-promotion-new', auth: 'admin' },
  { path: '/p/geanta-sport-weekend-45-l-negru-wknd45-neg', name: 'product-on-promotion' },
  { path: '/genti-sport', name: 'category-with-promotion' },
];

SCREENSHOT_TARGETS['S2.2'] = [
  { path: '/admin/coupons', name: 'admin-coupons', auth: 'admin' },
  { path: '/admin/coupons/new', name: 'admin-coupon-new', auth: 'admin' },
  {
    path: '/cos',
    name: 'cart-coupon-refused',
    addProducts: [CART_ITEMS[1]!],
    steps: async (page) => {
      await page.getByRole('textbox', { name: 'Cod de reducere' }).fill('welcome10');
      await page.getByRole('button', { name: 'Aplică' }).click();
      await page.getByTestId('coupon-error').waitFor();
    },
  },
  {
    path: '/cos',
    name: 'cart-with-coupon',
    addProducts: [CART_ITEMS[0]!],
    steps: async (page) => {
      await page.getByRole('textbox', { name: 'Cod de reducere' }).fill('welcome10');
      await page.getByRole('button', { name: 'Aplică' }).click();
      await page.getByTestId('coupon-applied').waitFor();
    },
  },
];

const setTiers = (enabled: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`UPDATE "VolumeDiscountTier" SET enabled = $1`, [enabled]);
};

SCREENSHOT_TARGETS['S2.3'] = [
  { path: '/admin/volume-discounts', name: 'admin-volume-discounts', auth: 'admin' },
  {
    path: '/p/troler-polipropilena-albastru-s-ppb088-alb-s',
    name: 'product-volume-bands',
    before: setTiers(true),
    after: setTiers(false),
  },
  {
    path: '/cos',
    name: 'cart-volume',
    addProducts: [CART_ITEMS[0]!],
    before: setTiers(true),
    after: setTiers(false),
  },
];

const SHOT_TOPBAR = 'Nou: pungi de organizare la -20% această săptămână';
const addTopbarLine = async () => {
  const { db } = await import('../e2e/support/admin-users');
  const id = 'shot-topbar-line';
  await db.query(`DELETE FROM "TopbarMessage" WHERE id = $1`, [id]);
  await db.query(`INSERT INTO "TopbarMessage" (id, position, enabled) VALUES ($1, 0, true)`, [id]);
  await db.query(
    `INSERT INTO "TopbarMessageTranslation" ("messageId", locale, text) VALUES ($1, 'ro', $2)`,
    [id, SHOT_TOPBAR],
  );
};
const removeTopbarLine = async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "TopbarMessage" WHERE id = 'shot-topbar-line'`);
};

SCREENSHOT_TARGETS['S2.4'] = [
  { path: '/admin/homepage', name: 'admin-homepage', auth: 'admin' },
  {
    path: '/admin/homepage',
    name: 'admin-homepage-hero',
    auth: 'admin',
    steps: async (page) => {
      await page.getByRole('link', { name: 'Nyitó banner (hero)' }).click();
      await page.getByRole('heading', { name: 'Bannerek' }).waitFor();
    },
  },
  {
    path: '/admin/homepage',
    name: 'admin-homepage-usp',
    auth: 'admin',
    steps: async (page) => {
      await page.getByRole('link', { name: 'Előnyök sáv' }).click();
      await page.getByTestId('usp-item').first().waitFor();
    },
  },
  { path: '/admin/homepage/topbar', name: 'admin-topbar', auth: 'admin' },
  { path: '/', name: 'home-custom-topbar', before: addTopbarLine, after: removeTopbarLine },
];

SCREENSHOT_TARGETS['S2.5'] = [
  { path: '/cont/puncte', name: 'account-points', auth: 'customer' },
  {
    path: '/cos',
    name: 'cart-points-applied',
    auth: 'customer',
    // the cart belongs to the account and would carry over to the next viewport
    after: async () => {
      const { db } = await import('../e2e/support/admin-users');
      await db.query(
        `DELETE FROM "Cart" WHERE "customerId" IN (SELECT id FROM "Customer" WHERE email LIKE 'screenshots-%')`,
      );
    },
    addProducts: [CART_ITEMS[0]!],
    steps: async (page) => {
      await page.getByRole('spinbutton', { name: 'Puncte de folosit' }).fill('300');
      await page.getByRole('button', { name: 'Folosește' }).click();
      await page.getByTestId('points-applied').waitFor();
    },
  },
  { path: '/admin/loyalty', name: 'admin-loyalty', auth: 'admin' },
  {
    path: '/admin/loyalty',
    name: 'admin-loyalty-account',
    auth: 'admin',
    steps: async (page) => {
      await page.getByRole('link', { name: 'Ana Popescu' }).first().click();
      await page.getByTestId('ledger').waitFor();
    },
  },
];

const S26_TOKEN = 'screenshots-confirm-token-abcdefghijkl';
const s26Db = async () => (await import('../e2e/support/admin-users')).db;

SCREENSHOT_TARGETS['S2.6'] = [
  { path: '/', name: 'home-newsletter' },
  {
    path: '/',
    name: 'footer-subscribed',
    steps: async (page) => {
      const form = page.getByTestId('newsletter-form-footer');
      await form.scrollIntoViewIfNeeded();
      await form.getByLabel('Adresa ta de e-mail').fill('maria.ionescu@exemplu.ro');
      await form.getByRole('button', { name: 'Abonează-te' }).click();
      await form.getByText('Verifică-ți e-mailul').waitFor();
    },
    // the shot subscribes a made-up address; remove it again
    after: async () => {
      const db = await s26Db();
      await db.query(`DELETE FROM "NewsletterSubscriber" WHERE email = 'maria.ionescu@exemplu.ro'`);
    },
  },
  {
    path: `/newsletter/confirmare?token=${S26_TOKEN}`,
    name: 'confirm',
    before: async () => {
      const db = await s26Db();
      const { createHash } = await import('node:crypto');
      await db.query(
        `INSERT INTO "NewsletterSubscriber" (id, email, status, locale, "doubleOptInToken", "consentAt", source)
         VALUES (gen_random_uuid()::text, 'screenshots-confirm@example.test', 'PENDING', 'ro', $1, now(), 'footer')
         ON CONFLICT (email) DO UPDATE SET status = 'PENDING', "doubleOptInToken" = $1`,
        [createHash('sha256').update(S26_TOKEN).digest('hex')],
      );
    },
    after: async () => {
      const db = await s26Db();
      await db.query(
        `DELETE FROM "NewsletterSubscriber" WHERE email = 'screenshots-confirm@example.test'`,
      );
    },
  },
  {
    path: '/admin/newsletter',
    name: 'admin-newsletter',
    auth: 'admin',
    before: async () => {
      const db = await s26Db();
      await db.query(
        `INSERT INTO "NewsletterSubscriber" (id, email, status, locale, "consentAt", "confirmedAt", source) VALUES
          (gen_random_uuid()::text, 'screenshots-a@example.test', 'ACTIVE', 'ro', now() - interval '3 days', now() - interval '3 days', 'footer'),
          (gen_random_uuid()::text, 'screenshots-b@example.test', 'ACTIVE', 'hu', now() - interval '2 days', now() - interval '2 days', 'homepage'),
          (gen_random_uuid()::text, 'screenshots-c@example.test', 'PENDING', 'ro', now() - interval '1 hour', NULL, 'checkout'),
          (gen_random_uuid()::text, 'screenshots-d@example.test', 'UNSUBSCRIBED', 'en', now() - interval '9 days', now() - interval '9 days', 'account')
         ON CONFLICT (email) DO NOTHING`,
      );
    },
    after: async () => {
      const db = await s26Db();
      await db.query(
        `DELETE FROM "NewsletterSubscriber" WHERE email LIKE 'screenshots-%@example.test'`,
      );
    },
  },
];

const S27_ITEM_PREFIX = 'screenshots-review-';
const s27Db = async () => (await import('../e2e/support/admin-users')).db;

/** A delivered order with one reviewable line, so the write page has something to show. */
async function s27SeedOrder(): Promise<string> {
  const { createHmac, randomUUID } = await import('node:crypto');
  const db = await s27Db();
  const orderId = randomUUID();
  const itemId = `${S27_ITEM_PREFIX}${randomUUID().slice(0, 8)}`;
  const product = (
    await db.query<{ id: string }>(`SELECT id FROM "Product" WHERE sku = 'AERO40-NEG'`)
  ).rows[0]!;
  await db.query(
    `INSERT INTO "Order" (id, "publicId", status, locale, email, phone, "shipFirstName", "shipLastName", "shipCounty", "shipCity",
       "shipStreet", "shipPostalCode", "vatMode", "subtotalBani", "totalBani", "paymentMethod", "paymentStatus",
       "shippingMethodCode", "shippingMethodName", "deliveredAt", "termsAcceptedAt", "updatedAt")
     VALUES ($1, $2, 'DELIVERED', 'ro', 'screenshots-review@example.test', '+40721000111', 'Maria', 'Ionescu', 'Cluj', 'Cluj-Napoca',
       'Strada Test 1', '400114', 'HU_SUBJECT_EXEMPT', 18000, 20000, 'COD', 'COD', 'courier', 'Curier', now() - interval '8 days', now(), now())`,
    [orderId, `screenshots-review-${orderId.slice(0, 8)}`],
  );
  await db.query(
    `INSERT INTO "OrderItem" (id, "orderId", "productId", sku, name, "variantLabel", quantity, "unitPriceBani", "lineTotalBani")
     VALUES ($1, $2, $3, 'AERO40-NEG', 'Rucsac Aero 40 L impermeabil', 'Negru', 1, 18000, 18000)`,
    [itemId, orderId, product.id],
  );
  const mac = createHmac('sha256', process.env.AUTH_SECRET!)
    .update(`review:${itemId}`)
    .digest('base64url');
  return `${itemId}.${mac}`;
}

const s27Cleanup = async () => {
  const db = await s27Db();
  await db.query(
    `DELETE FROM "Review" WHERE "orderItemId" LIKE '${S27_ITEM_PREFIX}%' OR body LIKE 'screenshots-%'`,
  );
  await db.query(`DELETE FROM "Order" WHERE email = 'screenshots-review@example.test'`);
};

SCREENSHOT_TARGETS['S2.7'] = [
  { path: '/p/rucsac-aero-40-l-impermeabil-negru-aero40-neg', name: 'product-reviews' },
  { path: '/cautare?q=rucsac+aero', name: 'search-stars' },
  {
    path: '/recenzie',
    name: 'write-review',
    before: s27Cleanup,
    after: s27Cleanup,
    steps: async (page) => {
      const token = await s27SeedOrder();
      await page.goto(`${new URL(page.url()).origin}/recenzie?token=${encodeURIComponent(token)}`);
      await page.getByLabel('4 din 5', { exact: true }).check({ force: true });
      await page.getByLabel('Titlu (opțional)').fill('Foarte practic');
      await page
        .getByLabel('Recenzia ta')
        .fill('Încape mult și are buzunare bine gândite. Îl recomand.');
      await page.getByText('4 din 5', { exact: true }).last().waitFor();
    },
  },
  {
    path: '/admin/reviews',
    name: 'admin-reviews',
    auth: 'admin',
    before: async () => {
      await s27Cleanup();
      const { randomUUID } = await import('node:crypto');
      const db = await s27Db();
      const product = (
        await db.query<{ id: string }>(`SELECT id FROM "Product" WHERE sku = 'AERO40-NEG'`)
      ).rows[0]!;
      await db.query(
        `INSERT INTO "Review" (id, "productId", rating, title, body, locale, "authorName", status)
         VALUES ($1, $3, 5, 'Foarte practic', 'screenshots-Încape mult și are buzunare bine gândite.', 'ro', 'Maria Ionescu', 'PENDING'),
                ($2, $3, 2, NULL, 'screenshots-Fermoarul s-a blocat după două săptămâni.', 'ro', 'Radu Stan', 'PENDING')`,
        [randomUUID(), randomUUID(), product.id],
      );
    },
    after: s27Cleanup,
  },
];

SCREENSHOT_TARGETS['S2.8'] = [{ path: '/admin/feeds', name: 'admin-feeds', auth: 'admin' }];

// ───────────── S2.9: customers and returns ─────────────

const S29_EMAIL = 'screenshots-s29@example.test';
const s29Ids = { customer: '', order: '', ret: '' };

const s29Cleanup = async () => {
  const db = await s27Db();
  await db.query(`DELETE FROM "Order" WHERE email = $1`, [S29_EMAIL]);
  await db.query(`DELETE FROM "Customer" WHERE email = $1`, [S29_EMAIL]);
};

/** A customer with a delivered order of two trolleys, one of them claimed back and received. */
const s29Seed = async () => {
  await s29Cleanup();
  const { randomUUID } = await import('node:crypto');
  const db = await s27Db();
  const customer = randomUUID();
  const order = randomUUID();
  const item = randomUUID();
  const ret = randomUUID();
  Object.assign(s29Ids, { customer, order, ret });
  await db.query(
    `INSERT INTO "Customer" (id, email, "firstName", "lastName", locale, tags, "newsletterOptIn", "updatedAt")
     VALUES ($1, $2, 'Ioana', 'Popescu', 'ro', '{vip,cadou}', true, now())`,
    [customer, S29_EMAIL],
  );
  await db.query(
    `INSERT INTO "Order" (id, "publicId", status, "customerId", locale, email, phone, "shipFirstName", "shipLastName", "shipCounty",
       "shipCity", "shipStreet", "shipPostalCode", "vatMode", "subtotalBani", "totalBani", "paymentMethod", "paymentStatus",
       "shippingMethodCode", "shippingMethodName", "termsAcceptedAt", "deliveredAt", "updatedAt")
     VALUES ($1, $2, 'RETURN_IN_PROGRESS', $3, 'ro', $4, '+40721000111', 'Ioana', 'Popescu', 'Cluj', 'Cluj-Napoca',
       'Strada Memorandumului 10', '400114', 'HU_SUBJECT_EXEMPT', 35000, 37000, 'COD', 'COD', 'courier', 'Curier', now(), now(), now())`,
    [order, `screenshots-s29-${order}`, customer, S29_EMAIL],
  );
  await db.query(
    `INSERT INTO "OrderItem" (id, "orderId", sku, name, "variantLabel", quantity, "unitPriceBani", "lineTotalBani")
     VALUES ($1, $2, 'PPB088-ALB-S', 'Troler polipropilenă', 'Albastru · S', 2, 17500, 35000)`,
    [item, order],
  );
  await db.query(
    `INSERT INTO "ReturnRequest" (id, "orderId", status, reason, note) VALUES ($1, $2, 'RECEIVED', 'Prea mare pentru bagajul de cabină', 'Colet primit în depozit.')`,
    [ret, order],
  );
  await db.query(
    `INSERT INTO "ReturnItem" (id, "returnId", "orderItemId", quantity) VALUES ($1, $2, $3, 1)`,
    [randomUUID(), ret, item],
  );
};

const s29Go =
  (path: () => string): ScreenshotTarget['steps'] =>
  async (page) => {
    await page.goto(`${new URL(page.url()).origin}${path()}`);
    await page.waitForLoadState('networkidle');
  };

SCREENSHOT_TARGETS['S2.9'] = [
  {
    path: '/admin/returns?q=screenshots-s29',
    name: 'admin-returns',
    auth: 'admin',
    before: s29Seed,
    after: s29Cleanup,
  },
  {
    path: '/admin/returns',
    name: 'admin-return-detail',
    auth: 'admin',
    before: s29Seed,
    after: s29Cleanup,
    steps: s29Go(() => `/admin/returns/${s29Ids.ret}`),
  },
  {
    path: '/admin/orders',
    name: 'admin-order-returns',
    auth: 'admin',
    before: s29Seed,
    after: s29Cleanup,
    steps: s29Go(() => `/admin/orders/${s29Ids.order}`),
  },
  {
    path: '/admin/customers?q=screenshots-s29',
    name: 'admin-customers',
    auth: 'admin',
    before: s29Seed,
    after: s29Cleanup,
  },
  {
    path: '/admin/customers',
    name: 'admin-customer-detail',
    auth: 'admin',
    before: s29Seed,
    after: s29Cleanup,
    steps: s29Go(() => `/admin/customers/${s29Ids.customer}`),
  },
];

// ───────────── S3.1: supplier feed ─────────────

const s31: {
  server?: import('node:http').Server;
  sku: string;
  product?: { id: string; supplierSku: string | null; supplierStock: number };
  before?: { adapterId: string; config: unknown; encryptedCredentials: string | null } | null;
} = { sku: 'FEED-SCREENSHOT' };

/** A tiny local feed (one known SKU, one unknown) and a product mapped to it; restored afterwards. */
const s31Seed = async () => {
  const db = await s27Db();
  const { createServer } = await import('node:http');
  s31.before =
    (
      await db.query(
        `SELECT "adapterId", config, "encryptedCredentials" FROM "IntegrationConnection" WHERE type = 'SUPPLIER'`,
      )
    ).rows[0] ?? null;
  s31.product = (
    await db.query(`SELECT id, "supplierSku", "supplierStock" FROM "Product" ORDER BY sku LIMIT 1`)
  ).rows[0];
  await db.query(`UPDATE "Product" SET "supplierSku" = $2, "supplierStock" = 3 WHERE id = $1`, [
    s31.product!.id,
    s31.sku,
  ]);
  s31.server = createServer((_req, res) => {
    res.setHeader('content-type', 'text/csv');
    res.end(`sku;quantity;price\n${s31.sku};18;54900\nSKU-NECUNOSCUT-7;4;9900\n`);
  });
  await new Promise<void>((r) => s31.server!.listen(0, '127.0.0.1', r));
};

const s31Cleanup = async () => {
  const db = await s27Db();
  if (s31.server) await new Promise((r) => s31.server!.close(r));
  s31.server = undefined;
  if (s31.product)
    await db.query(`UPDATE "Product" SET "supplierSku" = $2, "supplierStock" = $3 WHERE id = $1`, [
      s31.product.id,
      s31.product.supplierSku,
      s31.product.supplierStock,
    ]);
  if (s31.before)
    await db.query(
      `UPDATE "IntegrationConnection" SET "adapterId" = $1, config = $2, "encryptedCredentials" = $3 WHERE type = 'SUPPLIER'`,
      [s31.before.adapterId, JSON.stringify(s31.before.config), s31.before.encryptedCredentials],
    );
  else await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'SUPPLIER'`);
};

SCREENSHOT_TARGETS['S3.1'] = [
  {
    path: '/admin/integrations',
    name: 'admin-supplier-feed',
    auth: 'admin',
    before: s31Seed,
    after: s31Cleanup,
    steps: async (page) => {
      await page.waitForLoadState('networkidle');
      const form = page.getByRole('form', { name: 'Beszállító (Zellia)' });
      await form.getByLabel('Mód').selectOption('feed');
      const port = (s31.server!.address() as import('node:net').AddressInfo).port;
      await form.getByLabel('Feed címe (URL)').fill(`http://127.0.0.1:${port}/feed.csv`);
      await form.getByLabel('Elválasztó').selectOption(';');
      await form.getByLabel('Ár mezője (nem kötelező)').fill('price');
      await form.getByRole('button', { name: 'Mentés' }).click();
      await form.getByText('A beállítások mentve.').waitFor();
      await page.getByRole('button', { name: 'Szinkron most' }).click();
      await page.getByTestId('feed-result').waitFor();
      await page.getByTestId('feed-unmatched').locator('summary').click();
    },
  },
];

// ───────────── S3.2: Shoprenter API ─────────────

const s32: {
  mock?: Awaited<
    ReturnType<(typeof import('../tests/mocks/shoprenter/server'))['startShoprenterMock']>
  >;
  product?: {
    id: string;
    supplierSku: string | null;
    supplierStock: number;
    supplierPriceNetHuf: number | null;
  };
  before?: { adapterId: string; config: unknown; encryptedCredentials: string | null } | null;
} = {};

const s32Seed = async () => {
  const db = await s27Db();
  const { startShoprenterMock } = await import('../tests/mocks/shoprenter/server');
  s32.before =
    (
      await db.query(
        `SELECT "adapterId", config, "encryptedCredentials" FROM "IntegrationConnection" WHERE type = 'SUPPLIER'`,
      )
    ).rows[0] ?? null;
  s32.product = (
    await db.query(
      `SELECT id, "supplierSku", "supplierStock", "supplierPriceNetHuf" FROM "Product" ORDER BY sku LIMIT 1`,
    )
  ).rows[0];
  await db.query(
    `UPDATE "Product" SET "supplierSku" = 'SHOP-DEMO-1', "supplierStock" = 2 WHERE id = $1`,
    [s32.product!.id],
  );
  s32.mock = await startShoprenterMock({ rateLimitPerSec: 10_000 });
  s32.mock.setProducts([
    { sku: 'SHOP-DEMO-1', stock1: 27, price: '31900.0000' },
    { sku: 'SHOP-DEMO-2', stock1: 4, price: '9900.0000' },
  ]);
};

const s32Cleanup = async () => {
  const db = await s27Db();
  await s32.mock?.close();
  s32.mock = undefined;
  if (s32.product)
    await db.query(
      `UPDATE "Product" SET "supplierSku" = $2, "supplierStock" = $3, "supplierPriceNetHuf" = $4 WHERE id = $1`,
      [
        s32.product.id,
        s32.product.supplierSku,
        s32.product.supplierStock,
        s32.product.supplierPriceNetHuf,
      ],
    );
  if (s32.before)
    await db.query(
      `UPDATE "IntegrationConnection" SET "adapterId" = $1, config = $2, "encryptedCredentials" = $3 WHERE type = 'SUPPLIER'`,
      [s32.before.adapterId, JSON.stringify(s32.before.config), s32.before.encryptedCredentials],
    );
  else await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'SUPPLIER'`);
};

SCREENSHOT_TARGETS['S3.2'] = [
  {
    path: '/admin/integrations',
    name: 'admin-supplier-shoprenter',
    auth: 'admin',
    before: s32Seed,
    after: s32Cleanup,
    steps: async (page) => {
      await page.waitForLoadState('networkidle');
      const mock = s32.mock!;
      const form = page.getByRole('form', { name: 'Beszállító (Zellia)' });
      await form.getByLabel('Mód').selectOption('shoprenter');
      await form.getByLabel('Bolt neve').fill('zellia');
      await form.getByLabel('Client ID').fill(mock.clientId);
      await form.getByLabel('Client secret').fill(mock.clientSecret);
      await form.getByLabel('„Feladva” állapotok').fill('shipped');
      await form.getByRole('button', { name: 'Mentés' }).click();
      await form.getByText('A beállítások mentve.').waitFor();
      const db = await s27Db();
      await db.query(
        `UPDATE "IntegrationConnection" SET config = jsonb_set(config, '{shoprenter,testBaseUrl}', to_jsonb($1::text)) WHERE type = 'SUPPLIER'`,
        [mock.baseUrl],
      );
      await db.query(
        `UPDATE "IntegrationConnection" SET config = jsonb_set(config, '{shoprenter,shopName}', to_jsonb($1::text)) WHERE type = 'SUPPLIER'`,
        [mock.shopName],
      );
      await page.reload({ waitUntil: 'networkidle' });
      await form.getByRole('button', { name: 'Kapcsolat tesztelése' }).click();
      await page.getByTestId('test-result').waitFor();
      await page.getByRole('button', { name: 'Szinkron most' }).click();
      await page.getByTestId('feed-result').waitFor();
    },
  },
];

// ───────────── S3.3: invoicing ─────────────

const s33: {
  mock?: Awaited<
    ReturnType<(typeof import('../tests/mocks/invoicing/server'))['startInvoicingMock']>
  >;
  existed?: boolean;
} = {};

const s33Seed = async () => {
  const db = await s27Db();
  const { startInvoicingMock } = await import('../tests/mocks/invoicing/server');
  s33.existed =
    (await db.query(`SELECT 1 FROM "IntegrationConnection" WHERE type = 'INVOICING'`)).rowCount ===
    1;
  s33.mock = await startInvoicingMock();
};

const s33Cleanup = async () => {
  const db = await s27Db();
  await s33.mock?.close();
  s33.mock = undefined;
  // Only the demo order that was invoiced for the shot is put back.
  await db.query(
    `DELETE FROM "OrderEvent" WHERE message IN ('invoice_issued','invoice: sent','invoice_failed')`,
  );
  await db.query(
    `UPDATE "Order" SET "invoiceId" = NULL, "invoiceNumber" = NULL, "invoiceUrl" = NULL, "invoiceIssuedAt" = NULL, "invoiceCancelledAt" = NULL, "invoiceCancelNumber" = NULL WHERE "invoiceId" IS NOT NULL`,
  );
  if (s33.existed)
    await db.query(
      `UPDATE "IntegrationConnection" SET "adapterId" = 'noop', config = '{}', "encryptedCredentials" = NULL WHERE type = 'INVOICING'`,
    );
  else await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'INVOICING'`);
};

const s33Configure = async (page: import('playwright').Page) => {
  await page.waitForLoadState('networkidle');
  const form = page.getByRole('form', { name: 'Számlázó' });
  await form.getByLabel('Számlázó szolgáltató').selectOption('szamlazz');
  await form.getByLabel('API-kulcs').fill(s33.mock!.apiKey);
  await form.getByLabel('Számlaszám előtag').fill('ZEL');
  await form.getByRole('button', { name: 'Mentés' }).click();
  await form.getByText('A beállítások mentve.').waitFor();
  const db = await s27Db();
  await db.query(
    `UPDATE "IntegrationConnection" SET config = jsonb_set(config, '{testBaseUrl}', to_jsonb($1::text)) WHERE type = 'INVOICING'`,
    [s33.mock!.baseUrl],
  );
};

SCREENSHOT_TARGETS['S3.3'] = [
  {
    path: '/admin/integrations',
    name: 'admin-invoicing-card',
    auth: 'admin',
    before: s33Seed,
    steps: async (page) => {
      await s33Configure(page);
      await page.reload({ waitUntil: 'networkidle' });
      const form = page.getByRole('form', { name: 'Számlázó' });
      await form.getByRole('button', { name: 'Kapcsolat tesztelése' }).click();
      await page.getByTestId('invoicing-test-result').waitFor();
    },
  },
  {
    path: '/admin/orders/{{orderId:cod}}',
    name: 'admin-order-invoice',
    auth: 'admin',
    after: s33Cleanup,
    steps: async (page) => {
      await page.getByRole('button', { name: 'Számla kiállítása' }).click();
      await page.getByTestId('invoice-number').waitFor();
    },
  },
];

// ───────────── S3.4: dashboard ─────────────

SCREENSHOT_TARGETS['S3.4'] = [
  { path: '/admin', name: 'admin-dashboard', auth: 'admin' },
  { path: '/admin/settings/vat', name: 'admin-tax-limits', auth: 'admin' },
];

// ───────────── S3.5: reports ─────────────

const s35: { orderId?: string } = {};

const s35Seed = async () => {
  const db = await s27Db();
  const { seedOrder } = await import('../e2e/support/orders');
  const o = await seedOrder('shot', 'rpt', {
    method: 'COD',
    status: 'SHIPPED',
    paymentStatus: 'COD',
  });
  s35.orderId = o.id;
  await db.query(
    `UPDATE "Order" SET "createdAt" = '2033-03-09T10:00:00Z', "shippedAt" = '2033-03-10T10:00:00Z' WHERE id = $1`,
    [o.id],
  );
  await db.query(
    `UPDATE "OrderItem" SET quantity = 3, "unitPriceBani" = 6000, "lineTotalBani" = 18000, "supplierPriceHuf" = 4000,
       "packagingSnapshot" = '[{"material":"Carton","grams":300},{"material":"plastic","grams":20}]'::jsonb
     WHERE "orderId" = $1`,
    [o.id],
  );
};

const s35Cleanup = async () => {
  const db = await s27Db();
  if (s35.orderId) await db.query(`DELETE FROM "Order" WHERE id = $1`, [s35.orderId]);
  s35.orderId = undefined;
};

SCREENSHOT_TARGETS['S3.5'] = [
  {
    path: '/admin/reports?tab=epr&month=2033-03',
    name: 'admin-report-epr',
    auth: 'admin',
    before: s35Seed,
  },
  { path: '/admin/reports?tab=sales&month=2033-03', name: 'admin-report-sales', auth: 'admin' },
  { path: '/admin/reports?tab=margin&month=2033-03', name: 'admin-report-margin', auth: 'admin' },
  { path: '/admin/reports?tab=tax', name: 'admin-report-tax', auth: 'admin' },
  {
    path: '/admin/reports?tab=loyalty',
    name: 'admin-report-loyalty',
    auth: 'admin',
    after: s35Cleanup,
  },
];

// ───────────── S3.6: translations view and admin in English ─────────────

const s36: { bannerId?: string } = {};

const s36Seed = async () => {
  const db = await s27Db();
  s36.bannerId = `shot-trl-${Date.now().toString(36)}`;
  await db.query(`INSERT INTO "Banner" (id, position, enabled) VALUES ($1, 99, false)`, [
    s36.bannerId,
  ]);
  await db.query(
    `INSERT INTO "BannerTranslation" ("bannerId", locale, title) VALUES ($1, 'ro', 'Doar în română')`,
    [s36.bannerId],
  );
};

const s36Cleanup = async () => {
  const db = await s27Db();
  if (s36.bannerId) await db.query(`DELETE FROM "Banner" WHERE id = $1`, [s36.bannerId]);
  s36.bannerId = undefined;
};

const switchToEnglish = async (page: import('playwright').Page) => {
  // The admin account is shared by both viewport passes, so the second one is English already.
  const heading = page.getByRole('heading', { level: 1, name: 'Translations' });
  if (!(await heading.isVisible())) {
    await page.getByRole('button', { name: 'Felhasználói menü' }).click();
    await page.getByRole('menuitem', { name: 'English' }).click();
  }
  await heading.waitFor();
  await page.waitForLoadState('networkidle');
};

SCREENSHOT_TARGETS['S3.6'] = [
  {
    path: '/admin/translations?type=banners',
    name: 'admin-translations-banners',
    auth: 'admin',
    before: s36Seed,
    after: s36Cleanup,
  },
  { path: '/admin/translations?type=products', name: 'admin-translations-products', auth: 'admin' },
  {
    path: '/admin/translations?type=products&missing=1',
    name: 'admin-translations-en',
    auth: 'admin',
    steps: switchToEnglish,
  },
];

// ───────────── S4.2: content editors ─────────────

SCREENSHOT_TARGETS['S4.2'] = [
  { path: '/admin/content', name: 'admin-content-hub', auth: 'admin' },
  { path: '/admin/content/pages', name: 'admin-content-pages', auth: 'admin' },
  {
    path: '/admin/content/pages',
    name: 'admin-content-page-editor',
    auth: 'admin',
    steps: async (page) => {
      await page.getByTestId('page-about').getByRole('link').click();
      await page.waitForURL(/\/admin\/content\/pages\/.+/);
      await page.getByTestId('ro.body-preview').waitFor();
    },
  },
  { path: '/admin/content/texts?ns=footer', name: 'admin-content-texts', auth: 'admin' },
  {
    path: '/admin/content/emails/order_confirmation',
    name: 'admin-content-email-editor',
    auth: 'admin',
    steps: async (page) => {
      await page.getByTestId('email-preview-frame').waitFor();
    },
  },
  { path: '/admin/translations?type=pages', name: 'admin-translations-pages', auth: 'admin' },
];

// ───────────── S4.3: legal additions ─────────────

SCREENSHOT_TARGETS['S4.3'] = [
  { path: '/pagini/retur-si-rambursare', name: 'returns-page-ro' },
  { path: '/pagini/formular-de-retragere', name: 'withdrawal-page-ro' },
  { path: '/hu/oldalak/visszakuldes-es-visszateritees', name: 'returns-page-hu' },
  {
    path: '/cont/comenzi',
    name: 'account-order-withdraw',
    auth: 'customer',
    steps: async (page) => {
      await page.locator('a[href*="/cont/comenzi/"]').first().click();
      await page.waitForURL(/\/cont\/comenzi\/.+/);
      await page.getByTestId('withdraw-section').scrollIntoViewIfNeeded();
    },
  },
  {
    path: '/finalizare-comanda',
    name: 'checkout-withdrawal-info',
    addProducts: ['/p/geanta-cosmetica-de-calatorie-negru-cosm1-neg'],
  },
  { path: '/admin/settings/returns', name: 'admin-settings-returns', auth: 'admin' },
];

// ───────────── S4.4: shipping for the real flow ─────────────
// Needs demo data: the first two seeded orders carry a GLS tracking number, and delivered COD orders
// exist in 2032-05 (the screenshot run prepares and removes them, see the S4.4 progress note).

SCREENSHOT_TARGETS['S4.4'] = [
  {
    path: '/cont/comenzi',
    name: 'account-order-gls-tracking',
    auth: 'customer',
    steps: async (page) => {
      await page.locator('a[href*="/cont/comenzi/"]').first().click();
      await page.waitForURL(/\/cont\/comenzi\/.+/);
    },
  },
  { path: '/admin/reports?tab=cod&month=2032-05', name: 'admin-cod-reconciliation', auth: 'admin' },
  { path: '/admin/settings/shipping', name: 'admin-settings-shipping', auth: 'admin' },
];

// ───────────── S4.5: performance (trimmed fonts, lazy desktop header parts, lazy mobile menu) ─────────────

SCREENSHOT_TARGETS['S4.5'] = [
  { path: '/', name: 'home-ro' },
  { path: '/genti', name: 'category-ro' },
  { path: '/p/geanta-de-umar-lina-piele-ecologica-negru-lina-neg', name: 'product-ro' },
  {
    path: '/cos',
    name: 'cart-ro',
    addProducts: ['/p/geanta-cosmetica-de-calatorie-negru-cosm1-neg'],
  },
  {
    path: '/',
    name: 'home-menu-open-ro',
    steps: async (page) => {
      const menu = page.getByRole('button', { name: 'Meniu', exact: true });
      if (await menu.isVisible()) {
        await menu.click();
        await page.getByRole('dialog').waitFor();
      }
    },
  },
];

SCREENSHOT_TARGETS['S5.1'] = [
  { path: '/admin/settings/seo', name: 'admin-seo-templates', auth: 'admin' },
  { path: '/', name: 'home-ro' },
];

SCREENSHOT_TARGETS['S5.2'] = [
  { path: '/admin/settings/store', name: 'admin-store-presence', auth: 'admin' },
];

SCREENSHOT_TARGETS['S5.3'] = [
  { path: '/admin/seo/404', name: 'admin-seo-404', auth: 'admin' },
  { path: '/admin/settings/seo', name: 'admin-settings-seo-indexing', auth: 'admin' },
];

const S54_TEXT =
  'Geantă de umăr: alegerea potrivită pentru oraș și călătorii scurte.\n\nGențile de umăr din colecția noastră sunt ușoare, încăpătoare și se potrivesc cu ținute de zi cu zi.';
const withCategoryContent = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  const travel = (await db.query<{ id: string }>(`SELECT id FROM "Category" WHERE key = 'travel'`))
    .rows[0]!.id;
  await db.query(`UPDATE "Category" SET "relatedCategoryIds" = $1 WHERE key = 'shoulder-bags'`, [
    on ? [travel] : [],
  ]);
  await db.query(
    `UPDATE "CategoryTranslation" SET "categoryBottomText" = $1, "popularSearches" = $2
      WHERE locale = 'ro' AND "categoryId" = (SELECT id FROM "Category" WHERE key = 'shoulder-bags')`,
    [on ? S54_TEXT : null, on ? ['geantă de umăr piele', 'geantă crossbody'] : []],
  );
};

SCREENSHOT_TARGETS['S5.4'] = [
  {
    path: '/genti/genti-de-umar',
    name: 'category-content-ro',
    before: withCategoryContent(true),
    after: withCategoryContent(false),
    steps: async (page) => {
      await page.locator('details summary').last().click();
    },
  },
  {
    path: '/p/geanta-de-umar-lina-piele-ecologica-negru-lina-neg',
    name: 'product-more-in-category-ro',
    before: withCategoryContent(true),
    after: withCategoryContent(false),
  },
];

const S55_GUIDE_ID = 'shot-guide';
const S55_AIRLINE_ID = 'shot-airline';
const withGuides = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "Guide" WHERE id = $1`, [S55_GUIDE_ID]);
  await db.query(`DELETE FROM "AirlineCabinSize" WHERE id = $1`, [S55_AIRLINE_ID]);
  await db.query(`DELETE FROM "Setting" WHERE key = 'guides.airlinePages'`);
  if (!on) return;
  await db.query(
    `INSERT INTO "Guide" (id, published, "publishedAt", author, "relatedProductIds", "updatedAt")
     VALUES ($1, true, now(), 'Echipa editorială', ARRAY[(SELECT id FROM "Product" WHERE sku = 'PPB088-NEG-S')], now())`,
    [S55_GUIDE_ID],
  );
  await db.query(
    `INSERT INTO "GuideTranslation" (id, "guideId", locale, slug, title, excerpt, body)
     VALUES ('shot-guide-ro', $1, 'ro', 'cum-alegi-un-troler-de-cabina', 'Cum alegi un troler de cabină',
       'Dimensiuni, greutate și materiale: ce contează când zbori cu bagaj de mână.',
       '<p>Un troler de cabină bun este ușor, rezistent și respectă dimensiunile companiei aeriene.</p><h2>Dimensiuni</h2><p>Verifică înălțimea, lățimea și adâncimea înainte de a cumpăra.</p><h2>Materiale</h2><ul><li>Polipropilenă: ușoară și rezistentă</li><li>Poliester: flexibilă</li></ul>')`,
    [S55_GUIDE_ID],
  );
  await db.query(
    `INSERT INTO "AirlineCabinSize" (id, airline, "bagType", "maxHeightCm", "maxWidthCm", "maxDepthCm", "maxWeightKg", position, enabled)
     VALUES ($1, 'Wizz Air', 'bagaj de cabină', 55, 40, 23, 10, 998, true)`,
    [S55_AIRLINE_ID],
  );
  await db.query(
    `INSERT INTO "Setting" (key, value, encrypted, "updatedAt") VALUES ('guides.airlinePages', 'true'::jsonb, false, now())`,
  );
};

SCREENSHOT_TARGETS['S5.5'] = [
  {
    path: '/ghiduri/cum-alegi-un-troler-de-cabina',
    name: 'guide-ro',
    before: withGuides(true),
    after: withGuides(false),
  },
  {
    path: '/ghiduri/bagaj-de-mana-wizz-air',
    name: 'airline-ro',
    before: withGuides(true),
    after: withGuides(false),
  },
  {
    path: '/admin/guides',
    name: 'admin-guides',
    auth: 'admin',
    before: withGuides(true),
    after: withGuides(false),
  },
  { path: '/admin/guides/new', name: 'admin-guide-new', auth: 'admin' },
];

// A fixture report: the screenshot checks the layout, not a live crawl (that is covered by the e2e run).
const S56_RUN_ID = 'shot-audit-run';
const withAuditRun = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "SeoAuditRun" WHERE id = $1`, [S56_RUN_ID]);
  if (!on) return;
  const report = {
    score: 82,
    counts: { error: 2, warning: 5, info: 3 },
    summary: [
      { rule: 'link_broken', severity: 'error', count: 1 },
      { rule: 'h1_missing', severity: 'error', count: 1 },
      { rule: 'description_missing', severity: 'warning', count: 3 },
      { rule: 'title_length', severity: 'warning', count: 2 },
      { rule: 'description_length', severity: 'info', count: 3 },
    ],
    pages: [
      {
        path: '/genti/genti-de-umar',
        locale: 'ro',
        score: 65,
        findings: [
          { rule: 'link_broken', severity: 'error', detail: '/p/vechi' },
          { rule: 'title_length', severity: 'warning', detail: '72' },
        ],
      },
      {
        path: '/hu/taskak',
        locale: 'hu',
        score: 75,
        findings: [{ rule: 'h1_missing', severity: 'error', detail: null }],
      },
      {
        path: '/pagini/contact',
        locale: 'ro',
        score: 90,
        findings: [{ rule: 'description_missing', severity: 'warning', detail: null }],
      },
    ],
  };
  await db.query(
    `INSERT INTO "SeoAuditRun" (id, "startedAt", "finishedAt", status, trigger, "pagesChecked", score, report)
     VALUES ($1, now() + interval '1 day', now() + interval '1 day', 'DONE', 'scheduled', 60, 82, $2::jsonb)`,
    [S56_RUN_ID, JSON.stringify(report)],
  );
};

SCREENSHOT_TARGETS['S5.6'] = [
  {
    path: '/admin/seo/audit',
    name: 'admin-seo-audit',
    auth: 'admin',
    before: withAuditRun(true),
    after: withAuditRun(false),
  },
];

// Fixture histogram counts for the speed tab (S5.7): the screenshot checks the layout, not live visits.
const withRumFixture = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "RumBucket" WHERE id LIKE 'shot-rum-%'`);
  if (!on) return;
  const rows: [string, string, string, number, number][] = [
    ['LCP', 'home', 'mobile', 3, 120],
    ['LCP', 'home', 'mobile', 5, 40],
    ['LCP', 'product', 'mobile', 5, 80],
    ['LCP', 'product', 'mobile', 7, 60],
    ['LCP', 'category', 'desktop', 2, 90],
    ['INP', 'product', 'mobile', 2, 70],
    ['INP', 'product', 'mobile', 3, 20],
    ['CLS', 'home', 'mobile', 1, 130],
    ['CLS', 'product', 'mobile', 4, 60],
    ['TTFB', 'home', 'mobile', 2, 150],
  ];
  let n = 0;
  for (const [metric, pageType, device, bucket, count] of rows) {
    for (let d = 0; d < 14; d += 1) {
      n += 1;
      await db.query(
        `INSERT INTO "RumBucket" (id, day, metric, "pageType", device, bucket, count)
         VALUES ($1, (now() at time zone 'utc')::date - $2::int, $3, $4, $5, $6, $7)
         ON CONFLICT DO NOTHING`,
        [`shot-rum-${n}`, d, metric, pageType, device, bucket, Math.max(1, count - d * 2)],
      );
    }
  }
};

SCREENSHOT_TARGETS['S5.7'] = [
  {
    path: '/admin/seo/speed',
    name: 'admin-seo-speed',
    auth: 'admin',
    before: withRumFixture(true),
    after: withRumFixture(false),
  },
];

// A connected Google account with chosen sources (S6.1). The mock stands in for Google
// (`GOOGLE_OAUTH_MOCK=1 pnpm screenshots S6.1`); the stored row only holds fake credentials.
const withGoogleConnection = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  const { encryptSecret } = await import('../src/server/crypto');
  await db.query(`DELETE FROM "IntegrationConnection" WHERE type = 'GOOGLE'`);
  if (!on) return;
  const sealed = encryptSecret(
    JSON.stringify({
      clientId: 'screenshot-client-1234567.apps.googleusercontent.com',
      clientSecret: 'screenshot-secret',
      refreshToken: 'mock-refresh-token',
    }),
  );
  const config = {
    selection: { gscSite: 'sc-domain:zellia.ro', ga4Property: '123456789', merchantId: '' },
    scopes: [
      'openid',
      'email',
      'https://www.googleapis.com/auth/webmasters.readonly',
      'https://www.googleapis.com/auth/analytics.readonly',
      'https://www.googleapis.com/auth/content',
    ],
    email: 'owner@example.test',
    connectedAt: new Date().toISOString(),
  };
  await db.query(
    `INSERT INTO "IntegrationConnection" (id, type, "adapterId", "encryptedCredentials", config, enabled, "updatedAt")
     VALUES ('shot-google', 'GOOGLE', 'google', $1, $2, true, now())`,
    [sealed, JSON.stringify(config)],
  );
};

SCREENSHOT_TARGETS['S6.1'] = [
  {
    path: '/admin/integrations',
    name: 'admin-integrations-google',
    auth: 'admin',
    before: withGoogleConnection(true),
    after: withGoogleConnection(false),
  },
];

// The Google card with collected Search Console data (S6.2): a few fixture rows next to the fake connection.
const withSearchData = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await withGoogleConnection(on)();
  await db.query(`DELETE FROM "SearchQueryDaily" WHERE id LIKE 'shot-gsc-%'`);
  await db.query(`DELETE FROM "Setting" WHERE key = 'gsc.lastRunDay'`);
  if (!on) return;
  for (let d = 1; d <= 30; d += 1)
    await db.query(
      `INSERT INTO "SearchQueryDaily" (id, date, page, query, country, device, locale, clicks, impressions, ctr, position)
       VALUES ($1, (now() at time zone 'utc')::date - $2::int, '/genti', 'geanta de mana', 'ROU', 'MOBILE', 'ro', 3, 120, 250, 740)`,
      [`shot-gsc-${d}`, d],
    );
  await db.query(
    `UPDATE "IntegrationConnection" SET config = jsonb_set(config, '{selection,gscSite}', '"sc-domain:zellia.ro"') WHERE type = 'GOOGLE'`,
  );
};

SCREENSHOT_TARGETS['S6.2'] = [
  {
    path: '/admin/integrations',
    name: 'admin-integrations-gsc',
    auth: 'admin',
    before: withSearchData(true),
    after: withSearchData(false),
  },
];

// The Google card with collected GA4 data next to Search Console data (S6.3).
const withGa4Data = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await withSearchData(on)();
  await db.query(`DELETE FROM "MetricDaily" WHERE id LIKE 'shot-ga4-%'`);
  await db.query(`DELETE FROM "Setting" WHERE key = 'ga4.lastRunDay'`);
  if (!on) return;
  for (let d = 1; d <= 30; d += 1)
    await db.query(
      `INSERT INTO "MetricDaily" (id, date, source, metric, dims, "dimsKey", locale, value)
       VALUES ($1, (now() at time zone 'utc')::date - $2::int, 'ga4', 'sessions', '{"channel":"organic","landing":"/"}', 'channel=organic|landing=/', 'ro', 40)`,
      [`shot-ga4-${d}`, d],
    );
};

SCREENSHOT_TARGETS['S6.3'] = [
  {
    path: '/admin/integrations',
    name: 'admin-integrations-ga4',
    auth: 'admin',
    before: withGa4Data(true),
    after: withGa4Data(false),
  },
];

// The Speed tab with Chrome UX Report and PageSpeed fixtures next to the own measurement (S6.4).
const withSpeedData = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "MetricDaily" WHERE id LIKE 'shot-speed-%'`);
  if (!on) return;
  const insert = async (
    id: string,
    source: string,
    metric: string,
    dims: Record<string, string>,
    value: number,
  ) =>
    db.query(
      `INSERT INTO "MetricDaily" (id, date, source, metric, dims, "dimsKey", locale, value)
       VALUES ($1, (now() at time zone 'utc')::date - 1, $2, $3, $4::jsonb, $5, '', $6)`,
      [
        id,
        source,
        metric,
        JSON.stringify(dims),
        Object.entries(dims)
          .map(([k, v]) => `${k}=${v}`)
          .join('|'),
        value,
      ],
    );
  const crux = {
    phone: { LCP: 2300, INP: 180, CLS: 80 },
    desktop: { LCP: 1500, INP: 90, CLS: 20 },
  };
  for (const [ff, vals] of Object.entries(crux))
    for (const [m, v] of Object.entries(vals))
      await insert(`shot-speed-crux-${ff}-${m}`, 'crux', m, { scope: 'origin', formFactor: ff }, v);
  const psi = [
    ['/', 'mobile', 97, 1900, 120, 0],
    ['/', 'desktop', 99, 800, 20, 0],
    ['/cos', 'mobile', 96, 2000, 150, 10],
  ] as const;
  for (const [page, strategy, perf, lcp, tbt, cls] of psi)
    for (const [m, v] of Object.entries({ perf, lcp, tbt, cls }))
      await insert(
        `shot-speed-psi-${page.length}-${strategy}-${m}`,
        'psi',
        m,
        { page, strategy },
        v,
      );
};

SCREENSHOT_TARGETS['S6.4'] = [
  {
    path: '/admin/seo/speed',
    name: 'admin-seo-speed-compare',
    auth: 'admin',
    before: withSpeedData(true),
    after: withSpeedData(false),
  },
  { path: '/admin/integrations', name: 'admin-integrations-speed-key', auth: 'admin' },
];

// Growth overview with fixture search data, a sale annotation and orders (S6.5).
const withOverviewData = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "SearchQueryDaily" WHERE id LIKE 'shot-ov-%'`);
  await db.query(`DELETE FROM "MetricDaily" WHERE id LIKE 'shot-ov-%'`);
  await db.query(`DELETE FROM "Promotion" WHERE id = 'shot-ov-promo'`);
  if (!on) return;
  const today = `(now() at time zone 'Europe/Bucharest')::date`;
  const queries = ['geanta cabina', 'rucsac laptop', 'troler 55 cm', 'valiza mare'];
  for (let ago = 1; ago <= 56; ago += 1)
    for (const [i, q] of queries.entries()) {
      const locale = i === 3 ? 'hu' : 'ro';
      const clicks = Math.max(0, 12 - i * 3 + (ago % 5) - (ago > 28 ? 4 : 0));
      await db.query(
        `INSERT INTO "SearchQueryDaily" (id, date, page, query, country, device, locale, clicks, impressions, ctr, position)
         VALUES ($1, ${today} - $2::int, $3, $4, 'rou', 'mobile', $5, $6, $7, 0, $8)`,
        [
          `shot-ov-${ago}-${i}`,
          ago,
          `/${q.split(' ')[0]}`,
          q,
          locale,
          clicks,
          clicks * 18 + 40,
          400 + i * 350,
        ],
      );
    }
  for (let ago = 1; ago <= 56; ago += 1)
    await db.query(
      `INSERT INTO "MetricDaily" (id, date, source, metric, dims, "dimsKey", locale, value)
       VALUES ($1, ${today} - $2::int, 'ga4', 'sessions', '{"channel":"organic","landing":"/"}', 'channel=organic|landing=/', 'ro', $3)`,
      [`shot-ov-${ago}`, ago, 60 + (ago % 9)],
    );
  await db.query(
    `INSERT INTO "Promotion" (id, type, value, "startsAt", enabled) VALUES ('shot-ov-promo', 'PERCENT', 1500, now() - interval '12 days', true)`,
  );
  await db.query(
    `INSERT INTO "PromotionTranslation" ("promotionId", locale, name) VALUES ('shot-ov-promo', 'ro', 'Winter sale -15%')`,
  );
};

SCREENSHOT_TARGETS['S6.5'] = [
  {
    path: '/admin/growth?days=28&locale=all',
    name: 'admin-growth-overview',
    auth: 'admin',
    before: withOverviewData(true),
    after: withOverviewData(false),
  },
];

// The morning summary page with a drop in organic clicks (S6.6).
const withDigestData = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "SearchQueryDaily" WHERE id LIKE 'shot-dg-%'`);
  if (!on) return;
  const today = `(now() at time zone 'Europe/Bucharest')::date`;
  for (let ago = 1; ago <= 14; ago += 1)
    await db.query(
      `INSERT INTO "SearchQueryDaily" (id, date, page, query, country, device, locale, clicks, impressions, ctr, position)
       VALUES ($1, ${today} - $2::int, '/geanta', 'geanta cabina', 'rou', 'mobile', 'ro', $3, 900, 0, 600)`,
      [`shot-dg-${ago}`, ago, ago <= 7 ? 6 : 14],
    );
};

SCREENSHOT_TARGETS['S6.6'] = [
  {
    path: '/admin/growth/digest',
    name: 'admin-growth-digest',
    auth: 'admin',
    before: withDigestData(true),
    after: withDigestData(false),
  },
];

// The Merchant tab with a fixture snapshot of product statuses and problems (S6.7).
const withMerchantSnapshot = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "Setting" WHERE key = 'merchant.snapshot'`);
  if (!on) return;
  const skus = (await db.query(`SELECT sku FROM "Product" ORDER BY sku LIMIT 3`)).rows.map(
    (r: { sku: string }) => r.sku,
  );
  const issue = (code: string, severity: string, attribute: string, description: string) => ({
    code,
    severity,
    attribute,
    description,
    resolution: 'merchant_action',
    documentation: 'https://support.google.com/merchants/answer/6098295',
  });
  const value = {
    day: new Date().toISOString().slice(0, 10),
    summary: { total: 42, approved: 37, demoted: 2, disapproved: 2, pending: 1, productErrors: 2 },
    products: [
      {
        offerId: skus[0] ?? 'SKU-1',
        locale: 'ro',
        status: 'disapproved',
        issues: [
          issue('image_link_broken', 'disapproved', 'image_link', 'Invalid image [image_link]'),
        ],
      },
      {
        offerId: skus[1] ?? 'SKU-2',
        locale: 'ro',
        status: 'demoted',
        issues: [issue('missing_gtin', 'demoted', 'gtin', 'Missing value [gtin]')],
      },
      { offerId: skus[2] ?? 'SKU-3', locale: 'ro', status: 'pending', issues: [] },
    ],
  };
  await db.query(
    `INSERT INTO "Setting" (key, value, "updatedAt") VALUES ('merchant.snapshot', $1::jsonb, now())`,
    [JSON.stringify(value)],
  );
};

SCREENSHOT_TARGETS['S6.7'] = [
  {
    path: '/admin/seo/merchant',
    name: 'admin-seo-merchant',
    auth: 'admin',
    before: withMerchantSnapshot(true),
    after: withMerchantSnapshot(false),
  },
];

// AI jobs of this month for the cost report (S7.1).
const withAiJobs = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "AiJob" WHERE id LIKE 'shot-ai-%'`);
  if (!on) return;
  const rows: [string, string, string, number, number, string][] = [
    ['1', 'meta', 'claude-sonnet-5-5', 1_480_000, 0, 'SUCCEEDED'],
    ['2', 'translation', 'claude-sonnet-5-5', 3_120_000, 1, 'SUCCEEDED'],
    ['3', 'quality_check', 'claude-haiku-5-5', 64_000, 1, 'SUCCEEDED'],
    ['4', 'seo_daily', 'claude-sonnet-5-5', 910_000, 2, 'SUCCEEDED'],
    ['5', 'meta', 'claude-sonnet-5-5', 12_000, 2, 'FAILED'],
  ];
  for (const [id, kind, model, cost, ago, status] of rows)
    await db.query(
      `INSERT INTO "AiJob" (id, kind, model, effort, mode, status, "promptVersion", "inputHash",
         "tokensIn", "tokensOut", "cacheReadTokens", "cacheWriteTokens", "costMicroUsd", "createdAt", "finishedAt")
       VALUES ($1, $2, $3, 'medium', 'BATCH', $4::"AiJobStatus", 1, $1, 2400, 1800, 9000, 0, $5,
         now() - ($6::int || ' days')::interval, now())`,
      [`shot-ai-${id}`, kind, model, status, cost, ago],
    );
};

SCREENSHOT_TARGETS['S7.1'] = [
  {
    path: '/admin/growth/ai',
    name: 'admin-growth-ai',
    auth: 'admin',
    before: withAiJobs(true),
    after: withAiJobs(false),
  },
  { path: '/admin/integrations', name: 'admin-integrations-anthropic', auth: 'admin' },
];

// Brand voice with a few editor corrections (S7.2).
const withVoiceFeedback = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "EditFeedback" WHERE id LIKE 'shot-fb-%'`);
  if (!on) return;
  await db.query(
    `INSERT INTO "EditFeedback" (id, "entityRef", channel, locale, "before", "after", "createdAt")
     VALUES ('shot-fb-1', 'shot-1', 'meta', 'ro', 'Descoperă colecția noastră unică', 'Rucsacuri pentru oraș, gata de drum', now()),
            ('shot-fb-2', 'shot-2', 'product_copy', 'hu', 'Egyedi minőség', 'Strapabíró, vízálló anyag, 3 év garancia', now())`,
  );
};

SCREENSHOT_TARGETS['S7.2'] = [
  {
    path: '/admin/growth/ai/voice',
    name: 'admin-growth-ai-voice',
    auth: 'admin',
    before: withVoiceFeedback(true),
    after: withVoiceFeedback(false),
  },
];

// Recommendation inbox, results and the daily summary (S7.4).
const withRecommendations = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "Recommendation" WHERE id LIKE 'shot-rec-%'`);
  await db.query(`DELETE FROM "Setting" WHERE key = 'growth.summary.hu'`);
  if (!on) return;
  const t = (
    await db.query(
      `SELECT id, "productId", "seoDescription" FROM "ProductTranslation" WHERE locale = 'ro' ORDER BY id LIMIT 1`,
    )
  ).rows[0];
  const meta = (text: string) =>
    JSON.stringify({
      kind: 'product',
      id: t.productId,
      locale: 'ro',
      field: 'seoDescription',
      text,
    });
  const rows: [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    object,
    string,
    number | null,
  ][] = [
    [
      '1',
      'missing_meta_description',
      'seo',
      'low',
      'Missing meta description: city backpack',
      'The page has no description, so Google picks a random snippet of the page.',
      'new',
      JSON.parse(
        meta(
          'Rucsac impermeabil pentru oraș, 22 L, 0,6 kg. Compartiment pentru laptop, livrare în 2 zile.',
        ),
      ),
      'More clicks from the search results page',
      null,
    ],
    [
      '2',
      'meta_rewrite',
      'seo',
      'medium',
      'Rewrite the meta title: weekend bag',
      'The click-through rate is 1.2% at position 4.1; pages at this position usually get about 6%.',
      'new',
      JSON.parse(meta('Geantă de weekend din poliester, 35 L: ușoară, cu curea reglabilă.')),
      'CTR +2 percentage points',
      null,
    ],
    [
      '3',
      'redirect_404',
      'seo',
      'low',
      'Redirect /ro/rucsac-vechi to /ro',
      'The address was requested 42 times last week and does not exist.',
      'new',
      { fromPath: '/ro/rucsac-vechi', toPath: '/ro' },
      'Fewer lost visitors',
      null,
    ],
    [
      '4',
      'email_campaign',
      'email',
      'high',
      'Winter sale e-mail to the newsletter list',
      'Seasonal peak next week; the last campaign had a 31% open rate.',
      'new',
      { subject: 'Iarna vine cu reduceri' },
      'About 40 orders',
      null,
    ],
    [
      '5',
      'missing_meta_description',
      'seo',
      'low',
      'Missing meta description: cabin suitcase',
      'The page has no description.',
      'applied',
      JSON.parse(meta('Valiză de cabină 38 L, 2,6 kg, aprobată pentru zboruri low-cost.')),
      'More clicks from the search results page',
      5,
    ],
  ];
  for (const [n, type, area, risk, title, rationale, status, proposed, impact, agoDays] of rows) {
    await db.query(
      `INSERT INTO "Recommendation" (id, area, type, risk, title, rationale, proposed, status, "expectedImpact", "appliedAt", "measureAt", "decidedBy", "before", "applied")
       VALUES ($1, $2, $3, $4::"RecommendationRisk", $5, $6, $7, $8::"RecommendationStatus", $9,
         CASE WHEN $10::int IS NULL THEN NULL ELSE now() - ($10::int * interval '1 day') END,
         CASE WHEN $10::int IS NULL THEN NULL ELSE now() + ((28 - $10::int) * interval '1 day') END,
         CASE WHEN $10::int IS NULL THEN NULL ELSE 'autopilot' END,
         CASE WHEN $10::int IS NULL THEN NULL ELSE '{"value": null}'::jsonb END,
         CASE WHEN $10::int IS NULL THEN NULL ELSE '{"value": "applied"}'::jsonb END)`,
      [
        `shot-rec-${n}`,
        area,
        type,
        risk,
        title,
        rationale,
        JSON.stringify(proposed),
        status,
        impact,
        agoDays,
      ],
    );
  }
  await db.query(
    `INSERT INTO "Setting" (key, value, "updatedAt") VALUES ('growth.summary.hu', $1, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [
      JSON.stringify({
        day: new Date().toISOString().slice(0, 10),
        text: 'A kattintások az előző 28 naphoz képest 12%-kal nőttek. A megjelenések szinte változatlanok, így a találati arány javult. A legtöbb forgalmat a hátizsák-kategória hozta. Négy javaslat vár a döntésedre, köztük egy kis kockázatú meta-leírás. Ma érdemes ezekkel kezdeni.',
      }),
    ],
  );
};

SCREENSHOT_TARGETS['S7.4'] = [
  {
    path: '/admin/growth/recommendations',
    name: 'admin-growth-recommendations',
    auth: 'admin',
    before: withRecommendations(true),
    after: withRecommendations(false),
  },
  {
    path: '/admin/growth/recommendations?view=results',
    name: 'admin-growth-recommendations-results',
    auth: 'admin',
    before: withRecommendations(true),
    after: withRecommendations(false),
  },
  {
    path: '/admin/growth',
    name: 'admin-growth-summary',
    auth: 'admin',
    before: withRecommendations(true),
    after: withRecommendations(false),
  },
  { path: '/admin/growth/ai', name: 'admin-growth-ai-autopilot', auth: 'admin' },
];

const withTranslationDrafts = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "TranslationDraft" WHERE id LIKE 'shot-draft-%'`);
  if (!on) return;
  const p = (await db.query(`SELECT id FROM "Product" ORDER BY sku DESC LIMIT 2`)).rows;
  const rows: [string, string, string, string, string | null, string | null, string, object[]][] = [
    [
      'shot-draft-1',
      p[0].id,
      'hu',
      'Rucsac de oraș impermeabil',
      'Városi vízálló hátizsák',
      '<p>Rucsac <strong>impermeabil</strong> din poliester, cu compartiment pentru laptop.</p>',
      'Vízálló városi hátizsák poliészterből, laptoptartó rekesszel.',
      [],
    ],
    [
      'shot-draft-2',
      p[1].id,
      'en',
      'Valiză de cabină rigidă',
      'Hard cabin suitcase',
      '<p>Valiză <em>rigidă</em>, 38 L, aprobată pentru zboruri low-cost.</p>',
      'Hard cabin case, 38 L, approved for low-cost flights.',
      [{ code: 'ai_cliche', severity: 'warning', detail: 'game-changer' }],
    ],
  ];
  for (const [id, entityId, locale, roName, name, roLong, long, issues] of rows) {
    await db.query(
      `INSERT INTO "TranslationDraft" (id, entity, "entityId", locale, "sourceLocale", source, name, "descriptionLong", status, issues)
       VALUES ($1, 'product', $2, $3::"Locale", 'ro', $4::jsonb, $5, $6, 'ready', $7::jsonb)`,
      [
        id,
        entityId,
        locale,
        JSON.stringify({ name: roName, descriptionShort: null, descriptionLong: roLong }),
        name,
        long,
        JSON.stringify(issues),
      ],
    );
  }
};

SCREENSHOT_TARGETS['S7.5'] = [
  {
    path: '/admin/translations/drafts',
    name: 'admin-translation-drafts',
    auth: 'admin',
    before: withTranslationDrafts(true),
    after: withTranslationDrafts(false),
  },
  {
    path: '/admin/translations?type=products',
    name: 'admin-translations-products',
    auth: 'admin',
    before: withTranslationDrafts(true),
    after: withTranslationDrafts(false),
  },
];

const withOpportunityData = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "SearchQueryDaily" WHERE id LIKE 'shot-opp-%'`);
  await db.query(`DELETE FROM "NotFoundLog" WHERE id LIKE 'shot-opp-%'`);
  if (!on) return;
  const rows: [string, string, number, number, number][] = [
    ['/p/rucsac-aero-40-l-impermeabil-aero40-neg', 'rucsac impermeabil 40 l', 6, 1800, 340],
    ['/geanti-laptop', 'geanta laptop 15 inch', 4, 640, 820],
    ['/trolere', 'troler cabina low cost', 22, 950, 410],
    ['/p/troler-polipropilena-negru-s-ppb088-neg-s', 'troler cabina low cost', 3, 260, 950],
    ['/hu/p/rucsac-aero-40-l-impermeabil-aero40-neg', 'vízálló hátizsák', 1, 420, 700],
  ];
  let n = 0;
  for (const [page, query, clicks, impressions, position] of rows) {
    await db.query(
      `INSERT INTO "SearchQueryDaily" (id, date, page, query, country, device, locale, clicks, impressions, ctr, position)
       VALUES ($1, (now() at time zone 'Europe/Bucharest')::date - 3, $2, $3, 'rou', 'mobile', $4, $5, $6, 0, $7)`,
      [
        `shot-opp-${++n}`,
        page,
        query,
        page.startsWith('/hu') ? 'hu' : 'ro',
        clicks,
        impressions,
        position,
      ],
    );
  }
  await db.query(
    `INSERT INTO "NotFoundLog" (id, path, count) VALUES ('shot-opp-nf', '/p/rucsac-aero-40-l-impermeabil', 17)`,
  );
};

SCREENSHOT_TARGETS['S8.1'] = [
  {
    path: '/admin/growth/opportunities',
    name: 'admin-growth-opportunities',
    auth: 'admin',
    before: withOpportunityData(true),
    after: withOpportunityData(false),
  },
  {
    path: '/admin/growth/opportunities?rule=cannibalization',
    name: 'admin-growth-opportunities-filtered',
    auth: 'admin',
    before: withOpportunityData(true),
    after: withOpportunityData(false),
  },
];

const withSeoSuggestions = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "Recommendation" WHERE id LIKE 'shot-seo-%'`);
  if (!on) return;
  const t = (
    await db.query(
      `SELECT "productId" FROM (SELECT "productId" FROM "ProductTranslation" WHERE locale = 'ro' ORDER BY id LIMIT 1) x`,
    )
  ).rows[0];
  const ev = (key: string, rule: string) => JSON.stringify({ key, rule });
  const rows: [string, string, string, string, string, string, object, string][] = [
    [
      'shot-seo-1',
      'seo',
      'meta_rewrite',
      'medium',
      'Meta-leírás javítása: Rucsac Aero 40 l, impermeabil',
      '„rucsac impermeabil 40 l”: 1800 megjelenés, CTR 0,33% a 2,65% várható helyett. A javaslat 3 változatból az első, amelyik átment a minőségkapun.',
      {
        kind: 'product',
        id: t.productId,
        locale: 'ro',
        field: 'seoDescription',
        text: 'Rucsac impermeabil de 40 l pentru oraș și drumeții scurte: compartiment pentru laptop, buzunare practice și livrare în toată România.',
      },
      ev('ctr_gap:/p/rucsac-aero', 'ctr_gap'),
    ],
    [
      'shot-seo-2',
      'content',
      'category_text',
      'medium',
      'Kategóriaszöveg bővítése: Trolere de cabină',
      'Az oldal az első oldal mögött áll (átlagpozíció 8,2), 640 megjelenéssel.',
      {
        kind: 'category',
        id: 'x',
        locale: 'ro',
        text: 'Cum alegi un troler de cabină: verifică regulile companiei aeriene, greutatea goală și tipul de rotile. Modelele din această categorie sunt gândite pentru zboruri scurte.',
      },
      ev('near_first_page:/trolere', 'near_first_page'),
    ],
    [
      'shot-seo-3',
      'seo',
      'internal_link',
      'medium',
      'Belső link: Troler cabină → Set 3 trolere',
      '„troler cabina low cost”-ra több saját oldal verseng.',
      { fromUrl: '/trolere', toUrl: '/p/set-3-trolere-abs', anchor: 'set de trolere' },
      ev('cannibalization:ro:troler', 'cannibalization'),
    ],
    [
      'shot-seo-4',
      'content',
      'guide_idea',
      'medium',
      'Útmutató-ötlet: Cum alegi trolerul de cabină pentru low-cost',
      'Az oldal az első oldal mögött áll (átlagpozíció 9,5), 260 megjelenéssel.',
      {
        title: 'Cum alegi trolerul de cabină pentru low-cost',
        outline: ['Dimensiunile permise', 'Greutatea', 'Rotile și mâner', 'Cum îl împachetezi'],
        queries: ['troler cabina low cost'],
        locale: 'ro',
      },
      ev('near_first_page:/p/troler', 'near_first_page'),
    ],
  ];
  for (const [id, area, type, risk, title, rationale, proposed, evidence] of rows) {
    await db.query(
      `INSERT INTO "Recommendation" (id, area, type, risk, title, rationale, proposed, evidence, status, source, "expectedImpact")
       VALUES ($1, $2, $3, $4::"RecommendationRisk", $5, $6, $7::jsonb, $8::jsonb, 'new', 'ai', '~40 extra kattintás / 28 nap')`,
      [id, area, type, risk, title, rationale, JSON.stringify(proposed), evidence],
    );
  }
};

SCREENSHOT_TARGETS['S8.2'] = [
  {
    path: '/admin/growth/recommendations',
    name: 'admin-growth-recommendations-ai',
    auth: 'admin',
    before: withSeoSuggestions(true),
    after: withSeoSuggestions(false),
  },
  {
    path: '/admin/growth/opportunities?rule=ctr_gap',
    name: 'admin-growth-opportunities-generate',
    auth: 'admin',
  },
];

const withMeasured = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "Recommendation" WHERE id LIKE 'shot-meas-%'`);
  if (!on) return;
  const outcome = (result: string, clicks: number, pos: number, revert: boolean) => ({
    result,
    days: 28,
    clicksChangePercent: clicks,
    positionChange: pos,
    ctrBefore: 200,
    ctrAfter: Math.round(200 * (1 + clicks / 100)),
    revertSuggested: revert,
    path: '/p/rucsac-aero',
    learned: result !== 'neutral',
  });
  const rows: [string, string, string, object][] = [
    [
      'shot-meas-1',
      'Meta-leírás javítása: Rucsac Aero 40 l',
      'improved',
      outcome('improved', 62, 140, false),
    ],
    [
      'shot-meas-2',
      'Meta-leírás javítása: Troler cabină Nova',
      'worsened',
      outcome('worsened', -34, -420, true),
    ],
    [
      'shot-meas-3',
      'Kategóriaszöveg bővítése: Genți de voiaj',
      'neutral',
      outcome('neutral', 3, 10, false),
    ],
  ];
  for (const [id, title, , o] of rows) {
    await db.query(
      `INSERT INTO "Recommendation" (id, area, type, risk, title, proposed, evidence, status, source, "appliedAt", "measureAt", outcome, "decidedBy")
       VALUES ($1, 'seo', 'meta_rewrite', 'medium'::"RecommendationRisk", $2, '{}'::jsonb, '{}'::jsonb, 'measured', 'ai',
               now() - interval '31 days', now() - interval '3 days', $3::jsonb, 'shot')`,
      [id, title, JSON.stringify(o)],
    );
  }
};

SCREENSHOT_TARGETS['S8.3'] = [
  {
    path: '/admin/growth/recommendations?view=results',
    name: 'admin-growth-results-measured',
    auth: 'admin',
    before: withMeasured(true),
    after: withMeasured(false),
  },
];

const withWeeklyReport = (on: boolean) => async () => {
  const { db } = await import('../e2e/support/admin-users');
  await db.query(`DELETE FROM "Setting" WHERE key = 'growth.weeklyReport'`);
  if (!on) return;
  const report = {
    week: '2026-12-21',
    generatedAt: new Date().toISOString(),
    narrative:
      'A kattintások nőttek az előző héthez képest (+18%). A héten 4 változtatás lépett életbe, főleg meta-átírás. A korábbi változtatások közül 2 javult, 1 romlott. 5 javaslat vár a döntésedre.',
    facts: {
      range: { from: '2026-12-14', to: '2026-12-20' },
      kpis: [
        { key: 'clicks', value: 236, previous: 200, deltaPercent: 18 },
        { key: 'impressions', value: 9120, previous: 8800, deltaPercent: 4 },
        { key: 'ctr', value: 259, previous: 227, deltaPercent: 14 },
        { key: 'position', value: 842, previous: 913, deltaPercent: -8 },
      ],
      applied: [
        { type: 'meta_rewrite', count: 3 },
        { type: 'category_text', count: 1 },
      ],
      outcomes: { improved: 2, neutral: 0, worsened: 1 },
      pending: 5,
      learned: 2,
    },
    todos: [
      { rule: 'ctr_gap', locale: 'ro', url: '/p/rucsac-aero-40l', score: 64 },
      { rule: 'near_first_page', locale: 'ro', url: '/trolere-de-cabina', score: 41 },
      { rule: 'cannibalization', locale: 'ro', url: null, score: 27 },
      { rule: 'weak_meta', locale: 'hu', url: '/hu/p/rucsac-aero-40l', score: 18 },
      { rule: 'missing_alt', locale: null, url: null, score: 9 },
    ],
  };
  await db.query(
    `INSERT INTO "Setting" (key, value, "updatedAt") VALUES ('growth.weeklyReport', $1::jsonb, now())`,
    [JSON.stringify(report)],
  );
};

SCREENSHOT_TARGETS['S8.4'] = [
  {
    path: '/admin/growth/seo-report',
    name: 'admin-growth-seo-report',
    auth: 'admin',
    before: withWeeklyReport(true),
    after: withWeeklyReport(false),
  },
];

SCREENSHOT_TARGETS['S9.1'] = [
  {
    path: '/admin/growth/calendar?month=2026-04',
    name: 'admin-growth-calendar-month',
    auth: 'admin',
  },
  {
    path: '/admin/growth/calendar?view=week&day=2026-11-27',
    name: 'admin-growth-calendar-week',
    auth: 'admin',
  },
];

const s92Db = async () => (await import('../e2e/support/admin-users')).db;

SCREENSHOT_TARGETS['S9.2'] = [
  {
    path: '/admin/growth/segments',
    name: 'admin-growth-segments',
    auth: 'admin',
    before: async () => {
      const db = await s92Db();
      await db.query(
        `INSERT INTO "NewsletterSubscriber" (id, email, status, locale, "consentAt", "confirmedAt", source) VALUES
          ('s92a', 'screenshots-s92a@example.test', 'ACTIVE', 'ro', now() - interval '3 days', now() - interval '3 days', 'footer'),
          ('s92b', 'screenshots-s92b@example.test', 'ACTIVE', 'hu', now() - interval '2 days', now() - interval '2 days', 'footer'),
          ('s92c', 'screenshots-s92c@example.test', 'UNSUBSCRIBED', 'ro', now() - interval '9 days', now() - interval '9 days', 'footer')
         ON CONFLICT (email) DO NOTHING`,
      );
      await db.query(
        `INSERT INTO "Segment" (id, name, definition, "createdAt", "updatedAt")
         VALUES ('s92seg', 'Romanian subscribers', '{"source":"all","locales":["ro"]}'::jsonb, now(), now())
         ON CONFLICT (id) DO NOTHING`,
      );
    },
    after: async () => {
      const db = await s92Db();
      await db.query(`DELETE FROM "Segment" WHERE id = 's92seg'`);
      await db.query(
        `DELETE FROM "NewsletterSubscriber" WHERE email LIKE 'screenshots-s92%@example.test'`,
      );
    },
  },
  {
    path: '/admin/growth/campaigns',
    name: 'admin-growth-campaigns',
    auth: 'admin',
    before: async () => {
      const db = await s92Db();
      await db.query(
        `INSERT INTO "Campaign" (id, name, goal, "startAt", "endAt", channels, "utmCampaign", status, "createdAt", "updatedAt")
         VALUES ('s92camp', 'Black Friday 2026', 'sales', '2026-11-27', '2026-11-30', ARRAY['email','social_fb'], 'black-friday-2026-2026-11', 'planned', now(), now())
         ON CONFLICT (id) DO NOTHING`,
      );
    },
    after: async () => {
      const db = await s92Db();
      await db.query(`DELETE FROM "Campaign" WHERE id = 's92camp'`);
    },
  },
];

const s93Fixture = async () => {
  const db = await s92Db();
  await db.query(
    `INSERT INTO "Campaign" (id, name, goal, "startAt", "endAt", channels, "utmCampaign", status, "createdAt", "updatedAt")
     VALUES ('s93camp', 'Black Friday 2026', 'sales', '2026-11-27', '2026-11-30', ARRAY['email'], 'black-friday-2026-2026-11', 'planned', now(), now())
     ON CONFLICT (id) DO NOTHING`,
  );
  const sku = (
    await db.query(`SELECT sku FROM "Product" WHERE status = 'ACTIVE' ORDER BY sku LIMIT 2`)
  ).rows.map((r: { sku: string }) => r.sku);
  await db.query(
    `INSERT INTO "EmailSend" (id, "campaignId", locale, status, subjects, "subjectIndex", preheader, headline, intro, cta, skus, "aiGenerated", "testSentAt", "updatedAt")
     VALUES ('s93ro', 's93camp', 'ro', 'draft', $1::jsonb, 0, 'O selecție atentă din colecția noastră.', 'Pregătit pentru Black Friday',
             E'Am adunat câteva modele care ne plac în mod deosebit.\\n\\nAlege-l pe cel potrivit pentru următoarea ta călătorie.', 'Vezi selecția', $2::jsonb, true, now(), now())
     ON CONFLICT (id) DO NOTHING`,
    [
      JSON.stringify([
        'Noutăți pentru drumul tău',
        'Pregătit pentru călătorie?',
        'Ce am ales pentru tine',
      ]),
      JSON.stringify(sku),
    ],
  );
  await db.query(
    `INSERT INTO "EmailSend" (id, "campaignId", locale, status, subjects, "subjectIndex", preheader, headline, intro, cta, skus, "aiGenerated", "approvedAt", "scheduledAt", recipients, "brevoListId", "brevoCampaignId", stats, "statsAt", "updatedAt")
     VALUES ('s93hu', 's93camp', 'hu', 'sent', $1::jsonb, 0, 'Gondos válogatás.', 'Készen állsz az utazásra?', 'Összegyűjtöttünk néhány modellt.', 'Megnézem', '[]'::jsonb, true, now() - interval '3 days', now() - interval '2 days', 240, 1, 2,
             '{"sent":240,"delivered":231,"uniqueViews":96,"uniqueClicks":23,"unsubscriptions":3,"hardBounces":4,"softBounces":5}'::jsonb, now(), now())
     ON CONFLICT (id) DO NOTHING`,
    [JSON.stringify(['Újdonságok az utadra'])],
  );
};
const s93Cleanup = async () => {
  const db = await s92Db();
  await db.query(`DELETE FROM "Campaign" WHERE id = 's93camp'`);
};

SCREENSHOT_TARGETS['S9.3'] = [
  {
    path: '/admin/growth/campaigns/s93camp/email?locale=ro',
    name: 'admin-growth-email-draft',
    auth: 'admin',
    before: s93Fixture,
    after: s93Cleanup,
  },
  {
    path: '/admin/growth/campaigns/s93camp/email?locale=hu',
    name: 'admin-growth-email-sent',
    auth: 'admin',
    before: s93Fixture,
    after: s93Cleanup,
  },
  { path: '/admin/integrations', name: 'admin-integrations-brevo', auth: 'admin' },
];

const s94Fixture = async () => {
  const db = await s92Db();
  await db.query(
    `INSERT INTO "Campaign" (id, name, goal, "startAt", "endAt", channels, "utmCampaign", status, "createdAt", "updatedAt")
     VALUES ('s94camp', 'Black Friday 2026', 'sales', '2026-11-27', '2026-11-30', ARRAY['social_fb','social_ig'], 'black-friday-2026-2026-11', 'planned', now(), now())
     ON CONFLICT (id) DO NOTHING`,
  );
  const sku = (
    await db.query(`SELECT sku FROM "Product" WHERE status = 'ACTIVE' ORDER BY sku LIMIT 1`)
  ).rows[0].sku;
  const rows: [string, string, string, string, string, string, string | null][] = [
    [
      's94a',
      'instagram',
      'draft',
      'Un rucsac gândit pentru drumuri lungi: compartimente clare, bretele moi, material rezistent.\n\n#rucsac #calatorie #travel',
      '/placeholders/bag-1.svg',
      'now()',
      null,
    ],
    [
      's94b',
      'facebook',
      'scheduled',
      'Noua colecție este aici. Descoperă modelele care te însoțesc în fiecare călătorie.',
      '/placeholders/bag-2.svg',
      "now() + interval '2 days'",
      null,
    ],
    [
      's94c',
      'instagram',
      'scheduled',
      'Alege culoarea care ți se potrivește.\n\n#geanta #stil',
      '/placeholders/bag-3.svg',
      "now() - interval '5 minutes'",
      'limit',
    ],
    [
      's94d',
      'facebook',
      'published',
      'Mulțumim că ne-ați fost alături în această săptămână!',
      '/placeholders/bag-1.svg',
      "now() - interval '3 days'",
      null,
    ],
  ];
  for (const [id, platform, status, caption, img, at, waiting] of rows)
    await db.query(
      `INSERT INTO "SocialPost" (id, "campaignId", platform, locale, status, sku, caption, "imageUrl", "aiGenerated", "scheduledAt", "publishedAt", "externalId", waiting, metrics, "metricsAt", "updatedAt")
       VALUES ($1, 's94camp', $2, 'ro', $3, $4, $5, $6, true,
               CASE WHEN $3::text = 'draft' THEN NULL ELSE ${at} END,
               CASE WHEN $3::text = 'published' THEN ${at} ELSE NULL END,
               CASE WHEN $3::text = 'published' THEN 'mock_1' ELSE NULL END, $7,
               CASE WHEN $3::text = 'published' THEN '{"reach":1840,"likes":96,"comments":7,"shares":12}'::jsonb ELSE '{}'::jsonb END,
               CASE WHEN $3::text = 'published' THEN now() ELSE NULL END, now())
       ON CONFLICT (id) DO NOTHING`,
      [id, platform, status, sku, caption, img, waiting],
    );
};
const s94Cleanup = async () => {
  const db = await s92Db();
  await db.query(`DELETE FROM "SocialPost" WHERE "campaignId" = 's94camp'`);
  await db.query(`DELETE FROM "Campaign" WHERE id = 's94camp'`);
};

SCREENSHOT_TARGETS['S9.4'] = [
  {
    path: '/admin/growth/social',
    name: 'admin-growth-social',
    auth: 'admin',
    before: s94Fixture,
    after: s94Cleanup,
  },
  { path: '/admin/integrations', name: 'admin-integrations-meta', auth: 'admin' },
];

const s95Fixture = async () => {
  const db = await s92Db();
  const camp = (
    name: string,
    goal: string,
    a: string,
    b: string,
    ch: string[],
    budget: number,
  ) => ({
    name,
    goal,
    startAt: a,
    endAt: b,
    channels: ch,
    budgetRon: budget,
    rationale: 'Pornește de la ce a mers bine luna trecută.',
  });
  const plan = {
    goals: [
      { metric: 'revenue_ron', target: 42000, note: 'Cu 10% peste luna trecută.' },
      { metric: 'orders', target: 95, note: '' },
      { metric: 'subscribers', target: 120, note: 'Din campania de primăvară.' },
    ],
    channels: [
      { channel: 'email', sharePercent: 50, note: 'Publicul propriu, fără cost.' },
      { channel: 'social_ig', sharePercent: 30, note: '' },
      { channel: 'social_fb', sharePercent: 20, note: '' },
    ],
    campaigns: [
      camp(
        'Noutăți de primăvară',
        'awareness',
        '2031-05-02',
        '2031-05-08',
        ['email', 'social_ig'],
        100,
      ),
      camp(
        'Pregătit pentru vacanță',
        'sales',
        '2031-05-09',
        '2031-05-15',
        ['email', 'social_fb', 'social_ig'],
        150,
      ),
      camp('Cei mai iubiți rucsaci', 'repeat', '2031-05-16', '2031-05-22', ['email'], 0),
      camp('Ultimele modele în stoc', 'clearance', '2031-05-23', '2031-05-30', ['social_ig'], 80),
    ],
    budgetRon: 500,
    budgetNote:
      'Canalele proprii acoperă cea mai mare parte; bugetul rămas merge pe postări promovate.',
    weekly: [1, 2, 3, 4].map((week) => ({ week, focus: `Accent pe campania ${week}` })),
  };
  const inputs = {
    month: '2031-05',
    previous: {
      month: '2031-04',
      orders: 86,
      revenueRon: 38500,
      averageOrderRon: 448,
      byChannel: [],
      campaigns: [],
    },
    catalogue: { activeProducts: 300, outOfStock: 12, lowStock: 8, marginPercent: 45 },
    events: [],
    offer: '',
    budgetHintRon: 0,
  };
  await db.query(
    `INSERT INTO "MarketingPlan" (id, month, status, inputs, plan, issues, "updatedAt")
     VALUES ('s95plan', '2031-05', 'draft', $1::jsonb, $2::jsonb, '[]'::jsonb, now())
     ON CONFLICT (id) DO NOTHING`,
    [JSON.stringify(inputs), JSON.stringify(plan)],
  );
};
const s95Cleanup = async () => {
  const db = await s92Db();
  await db.query(`DELETE FROM "MarketingPlan" WHERE id = 's95plan'`);
};

SCREENSHOT_TARGETS['S9.5'] = [
  {
    path: '/admin/growth/strategy',
    name: 'admin-growth-strategy',
    auth: 'admin',
    before: s95Fixture,
    after: s95Cleanup,
  },
];

const s96Fixture = async () => {
  const db = await s92Db();
  const month = new Date().toISOString().slice(0, 7);
  const rows: [string, string, string, string, string, string | null, boolean][] = [
    ['s96a', 'guide', 'draft', 'Cum alegi un bagaj de cabină', 'ro', `${month}-10`, true],
    ['s96b', 'guide', 'draft', 'Rucsac sau geantă de umăr pentru oraș', 'ro', `${month}-14`, true],
    ['s96c', 'guide', 'scheduled', 'Ce să pui într-un bagaj de mână', 'ro', `${month}-20`, true],
    ['s96d', 'email', 'idea', 'Noutăți de primăvară (e-mail)', 'ro', `${month}-12`, false],
    [
      's96e',
      'social_ig',
      'idea',
      'Pregătit pentru vacanță (Instagram)',
      'ro',
      `${month}-17`,
      false,
    ],
  ];
  const body = JSON.stringify({
    title: 'Cum alegi un bagaj de cabină',
    excerpt: 'Un ghid scurt despre ce merită verificat înainte de zbor.',
    body: '<p>Alegerea potrivită începe de la compania aeriană.</p><h2>Ce merită verificat</h2><ul><li>Dimensiunile permise</li><li>Greutatea</li></ul>',
    seoTitle: '',
    seoDescription: '',
  });
  for (const [id, channel, status, title, locale, day, ai] of rows)
    await db.query(
      `INSERT INTO "ContentDraft" (id, channel, status, title, locale, "plannedOn", "aiGenerated", body, "updatedAt")
       VALUES ($1, $2, $3, $4, $5::"Locale", $6::date, $7, $8::jsonb, now())
       ON CONFLICT (id) DO NOTHING`,
      [id, channel, status, title, locale, day, ai, channel === 'guide' ? body : '{}'],
    );
};
const s96Cleanup = async () => {
  const db = await s92Db();
  await db.query(`DELETE FROM "ContentDraft" WHERE id LIKE 's96%'`);
};

SCREENSHOT_TARGETS['S9.6'] = [
  {
    path: '/admin/growth/content',
    name: 'admin-growth-content',
    auth: 'admin',
    before: s96Fixture,
    after: s96Cleanup,
  },
  {
    path: '/admin/growth/content?view=calendar',
    name: 'admin-growth-content-calendar',
    auth: 'admin',
    before: s96Fixture,
    after: s96Cleanup,
  },
  {
    path: '/admin/growth/content/s96a',
    name: 'admin-growth-content-editor',
    auth: 'admin',
    before: s96Fixture,
    after: s96Cleanup,
  },
];

const S97_URL = 'https://zellia.ro/ro/genti-de-calatorie/trolere-de-cabina';
const s97Fixture = async () => {
  const db = await s92Db();
  const search = {
    kind: 'google_search',
    campaignName: 'Primăvara 2031 – Search RO',
    dailyBudgetBani: 5000,
    negatives: ['gratis', 'gratuit', 'second hand', 'folosit', 'diy', 'tutorial', 'reparatie'],
    groups: [
      {
        name: 'Trolere de cabină',
        keywords: [
          { text: 'trolere de cabină', match: 'exact', source: 'catalog' },
          { text: 'troler cabină wizz air', match: 'phrase', source: 'gsc' },
          { text: 'bagaj de mână 40x30x20', match: 'phrase', source: 'gsc' },
        ],
        headlines: [
          'Trolere de cabină',
          'Alege modelul potrivit',
          'Livrare în toată România',
          'Bagaj de mână practic',
          'Comandă online simplu',
        ],
        descriptions: [
          'Modele practice pentru drumuri scurte și lungi.',
          'Detalii clare pe pagina fiecărui produs.',
        ],
        finalUrl: `${S97_URL}?utm_source=google&utm_medium=cpc&utm_campaign=primavara-2031`,
      },
    ],
  };
  const draftIssues = ['dropped_too_long:2', 'text_removed:unverified_percent'];
  const rows: [string, string, string, string, unknown, string[]][] = [
    ['s97a', 'google_search', 'draft', search.campaignName, search, draftIssues],
    [
      's97b',
      'google_pmax',
      'approved',
      'Primăvara 2031 – PMax RO',
      {
        kind: 'google_pmax',
        campaignName: 'Primăvara 2031 – PMax RO',
        dailyBudgetBani: 8000,
        businessName: 'Zellia',
        headlines: ['Genți și trolere', 'Alege modelul tău', 'Livrare în România'],
        longHeadlines: [
          'Genți și trolere practice pentru fiecare drum, cu livrare în toată România',
        ],
        descriptions: [
          'Modele practice pentru fiecare drum.',
          'Detalii clare pe pagina produsului.',
        ],
        finalUrl: `https://zellia.ro/ro?utm_source=google&utm_medium=cpc&utm_campaign=primavara-2031`,
        searchThemes: ['troler cabină', 'rucsac oraș'],
      },
      [],
    ],
  ];
  for (const [id, platform, status, name, structure, issues] of rows)
    await db.query(
      `INSERT INTO "AdProposal" (id, platform, locale, status, name, structure, issues, "approvedBy", "approvedAt", "updatedAt")
       VALUES ($1, $2, 'ro', $3, $4, $5::jsonb, $6::jsonb, NULL, CASE WHEN $3 = 'approved' THEN now() END, now())
       ON CONFLICT (id) DO NOTHING`,
      [id, platform, status, name, JSON.stringify(structure), JSON.stringify(issues)],
    );
};
const s97Cleanup = async () => {
  const db = await s92Db();
  await db.query(`DELETE FROM "AdProposal" WHERE id LIKE 's97%'`);
};

SCREENSHOT_TARGETS['S9.7'] = [
  {
    path: '/admin/growth/ads',
    name: 'admin-growth-ads',
    auth: 'admin',
    before: s97Fixture,
    after: s97Cleanup,
  },
  {
    path: '/admin/growth/ads/s97a',
    name: 'admin-growth-ads-editor',
    auth: 'admin',
    before: s97Fixture,
    after: s97Cleanup,
  },
  {
    path: '/admin/growth/ads/s97b',
    name: 'admin-growth-ads-approved',
    auth: 'admin',
    before: s97Fixture,
    after: s97Cleanup,
  },
];

const s98Fixture = async () => {
  const db = await s92Db();
  await s98Cleanup();
  const ops: [string, string, string, string, string, unknown, string, string][] = [
    [
      's98a',
      'google_ads',
      '1001',
      'Primăvara 2031 – Search RO',
      'set_budget',
      { dailyBudgetBani: 5500, fromBani: 5000 },
      'pending',
      'Weekend, more traffic expected',
    ],
    [
      's98b',
      'google_ads',
      '1001',
      'Primăvara 2031 – Search RO',
      'add_negative',
      { keyword: 'gratis' },
      'pending',
      '',
    ],
    [
      's98c',
      'meta',
      '2001',
      'Primăvara 2031 – Meta RO',
      'pause',
      {},
      'applied',
      'Creative fatigue',
    ],
    ['s98d', 'google_ads', '1002', 'Primăvara 2031 – PMax RO', 'resume', {}, 'rejected', ''],
  ];
  for (const [id, platform, ext, name, kind, params, status, note] of ops)
    await db.query(
      `INSERT INTO "AdOperation" (id, platform, "externalCampaignId", "campaignName", kind, params, status, note, "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8, now())`,
      [id, platform, ext, name, kind, JSON.stringify(params), status, note],
    );
  await db.query(
    `INSERT INTO "Setting" (key, value, encrypted, "updatedAt") VALUES ('growth.ads.capBani', '300000'::jsonb, false, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
  );
  const campaigns: [string, string, number][] = [
    ['google_ads', '1001', 0],
    ['google_ads', '1002', 1],
    ['meta', '2001', 2],
  ];
  const metrics: [string, number][] = [
    ['cost_bani', 3000],
    ['clicks', 40],
    ['impressions', 1200],
    ['conversions', 1],
    ['conversion_value_bani', 12000],
  ];
  for (const [platform, campaign, i] of campaigns)
    for (const day of [1, 2, 3, 4, 5, 6, 7])
      for (const [metric, base] of metrics)
        await db.query(
          `INSERT INTO "MetricDaily" (id, date, source, metric, dims, "dimsKey", value)
           VALUES ($1, (now() at time zone 'Europe/Bucharest')::date - $2::int, 'ads', $3, $4::jsonb, $5, $6)
           ON CONFLICT DO NOTHING`,
          [
            `s98-${platform}-${campaign}-${day}-${metric}`,
            day,
            metric,
            JSON.stringify({ platform, campaign }),
            `platform=${platform}|campaign=${campaign}`,
            base + day * (i + 1) * (metric === 'cost_bani' ? 100 : 1),
          ],
        );
};

const s98Cleanup = async () => {
  const db = await s92Db();
  await db.query(`DELETE FROM "AdOperation" WHERE id LIKE 's98%'`);
  await db.query(`DELETE FROM "MetricDaily" WHERE id LIKE 's98-%'`);
  await db.query(`DELETE FROM "Setting" WHERE key IN ('growth.ads.capBani','growth.ads.stopped')`);
};

SCREENSHOT_TARGETS['S9.8'] = [
  {
    path: '/admin/growth/ads/control',
    name: 'admin-growth-ads-control',
    auth: 'admin',
    before: s98Fixture,
    after: s98Cleanup,
  },
];

const s99Cleanup = async () => {
  const db = await s92Db();
  await db.query(`DELETE FROM "Order" WHERE email LIKE 's99-%@example.test'`);
  await db.query(`DELETE FROM "Campaign" WHERE id LIKE 's99%'`);
  await db.query(`DELETE FROM "MetricDaily" WHERE id LIKE 's99-%'`);
  await db.query(`DELETE FROM "LearningNote" WHERE id LIKE 's99%'`);
};

const s99Fixture = async () => {
  const db = await s92Db();
  await s99Cleanup();
  await db.query(
    `INSERT INTO "Campaign" (id, name, goal, "startAt", "endAt", status, channels, "utmCampaign", "budgetBani", "updatedAt")
     VALUES ('s99c1', 'Primăvara 2031', 'sales', now(), now() + interval '10 days', 'running',
             ARRAY['ads_google','email'], 'primavara-2031', 150000, now()),
            ('s99c2', 'Zilele trolerelor', 'sales', now(), now() + interval '10 days', 'running',
             ARRAY['email'], 'zilele-trolerelor', NULL, now())`,
  );
  const rows: [
    string | null,
    string | null,
    string | null,
    string | null,
    string,
    number,
    number,
  ][] = [
    ['primavara-2031', 'google', 'cpc', 'paid', 'CONFIRMED', 20_000, 0],
    ['primavara-2031', 'google', 'cpc', 'paid', 'DELIVERED', 30_000, 5000],
    ['primavara-2031', 'google', 'cpc', 'paid', 'CANCELLED', 99_000, 0],
    ['primavara-2031', 'brevo', 'email', 'email', 'CONFIRMED', 12_000, 0],
    ['primavara-2031', 'facebook', 'paid_social', 'paid', 'SHIPPED', 8000, 0],
    ['zilele-trolerelor', 'brevo', 'email', 'email', 'CONFIRMED', 26_000, 0],
    ['necunoscut', 'google', 'cpc', 'paid', 'CONFIRMED', 4000, 0],
    [null, null, null, 'direct', 'CONFIRMED', 7000, 0],
  ];
  let n = 0;
  for (const [campaign, source, medium, channel, status, total, refunded] of rows) {
    n++;
    await db.query(
      `INSERT INTO "Order" (id, "publicId", status, locale, email, phone, "shipFirstName", "shipLastName", "shipCounty", "shipCity",
         "shipStreet", "shipPostalCode", "vatMode", "subtotalBani", "totalBani", "refundedBani", "paymentMethod", "paymentStatus",
         "shippingMethodCode", "shippingMethodName", "termsAcceptedAt", "utmCampaign", "utmSource", "utmMedium", channel, "updatedAt")
       VALUES ($1, $2, $3::"OrderStatus", 'ro', $4, '+40721000111', 'Test', 'Client', 'Cluj', 'Cluj-Napoca',
         'Strada Test 1', '400114', 'HU_SUBJECT_EXEMPT', $5, $5, $6, 'COD', 'COD', 'courier', 'Curier', now(), $7, $8, $9, $10, now())`,
      [
        `s99o${n}`,
        `s99-pub-${n}`,
        status,
        `s99-${n}@example.test`,
        total,
        refunded,
        campaign,
        source,
        medium,
        channel,
      ],
    );
  }
  const cost = (id: string, platform: string, campaign: string, name: string, v: number) =>
    db.query(
      `INSERT INTO "MetricDaily" (id, date, source, metric, dims, "dimsKey", value)
       VALUES ($1, (now() at time zone 'Europe/Bucharest')::date, 'ads', 'cost_bani', $2::jsonb, $3, $4)`,
      [
        `s99-${id}`,
        JSON.stringify({ platform, campaign, name }),
        `platform=${platform}|campaign=${campaign}`,
        v,
      ],
    );
  await cost('g', 'google_ads', '1001', 'Primăvara 2031 – Search RO', 9000);
  await cost('m', 'meta', '2001', 'Primăvara 2031 – Meta RO', 3000);
  await cost('x', 'google_ads', '1999', 'Altceva', 1500);
  const month = new Date().toISOString().slice(0, 7);
  await db.query(
    `INSERT INTO "LearningNote" (id, area, insight, evidence) VALUES ('s99n1', 'strategy',
       'In this case Google ads returned 500% of their cost; give them the next test budget before the others.',
       $1::jsonb)`,
    [JSON.stringify({ kind: 'campaign_review', month })],
  );
};

SCREENSHOT_TARGETS['S9.9'] = [
  {
    path: '/admin/growth/campaign-report',
    name: 'admin-growth-campaign-report',
    auth: 'admin',
    before: s99Fixture,
    after: s99Cleanup,
  },
];
