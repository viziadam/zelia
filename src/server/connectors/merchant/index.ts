import { GoogleApiError, googleMockEnabled } from '@/server/connectors/google';

export type MerchantListQuery = {
  accessToken: string;
  /** The Merchant Center account number. */
  merchantId: string;
  pageToken: string | null;
};

/** One page of Merchant API v1 `products.list` (the processed products with their status). */
export interface MerchantApi {
  readonly id: 'google' | 'mock';
  listProducts(q: MerchantListQuery): Promise<{ raw: unknown; nextPageToken: string | null }>;
}

const ENDPOINT = 'https://merchantapi.googleapis.com/products/v1/accounts';
export const MERCHANT_PAGE_SIZE = 250;

export function createMerchantApi(fetchImpl: typeof fetch = fetch): MerchantApi {
  return {
    id: 'google',
    async listProducts({ accessToken, merchantId, pageToken }) {
      const url = new URL(`${ENDPOINT}/${encodeURIComponent(merchantId)}/products`);
      url.searchParams.set('pageSize', String(MERCHANT_PAGE_SIZE));
      if (pageToken) url.searchParams.set('pageToken', pageToken);
      let res: Response;
      try {
        res = await fetchImpl(url, {
          headers: { authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(60_000),
        });
      } catch {
        throw new GoogleApiError('network');
      }
      const body = (await res.json().catch(() => null)) as {
        nextPageToken?: unknown;
        error?: { status?: string };
      } | null;
      if (res.ok)
        return {
          raw: body,
          nextPageToken:
            typeof body?.nextPageToken === 'string' && body.nextPageToken
              ? body.nextPageToken
              : null,
        };
      if (res.status === 429 || body?.error?.status === 'RESOURCE_EXHAUSTED')
        throw new GoogleApiError('quota', res.status);
      if (res.status === 401 || res.status === 403) throw new GoogleApiError('auth', res.status);
      throw new GoogleApiError('http', res.status);
    },
  };
}

/**
 * Fixture for tests and development, in the shape of the real response. `skus` are the offer ids to report
 * (the shop's own SKUs, so the admin list can link to real products): the first is approved, the second is
 * disapproved for a broken image, the third is demoted for a missing GTIN, the rest are approved.
 */
export function createMockMerchantApi(
  opts: { skus?: () => Promise<string[]>; pageSize?: number } = {},
): MerchantApi & { calls: number } {
  const api = {
    id: 'mock' as const,
    calls: 0,
    async listProducts({ pageToken }: MerchantListQuery) {
      api.calls += 1;
      const skus = (await opts.skus?.()) ?? [];
      const offers = skus.length ? skus : ['MOCK-1', 'MOCK-2', 'MOCK-3', 'MOCK-4'];
      const size = opts.pageSize ?? MERCHANT_PAGE_SIZE;
      const start = pageToken ? Number(pageToken) : 0;
      const slice = offers.slice(start, start + size);
      const products = slice.map((offerId, k) => {
        const i = start + k;
        const issues =
          i === 1
            ? [
                {
                  code: 'image_link_broken',
                  severity: 'DISAPPROVED',
                  attribute: 'image_link',
                  description: 'Invalid image [image_link]',
                  resolution: 'merchant_action',
                  documentation: 'https://support.google.com/merchants/answer/6098295',
                },
              ]
            : i === 2
              ? [
                  {
                    code: 'missing_gtin',
                    severity: 'DEMOTED',
                    attribute: 'gtin',
                    description: 'Missing value [gtin]',
                    resolution: 'merchant_action',
                    documentation: 'https://support.google.com/merchants/answer/6219078',
                  },
                ]
              : [];
        return {
          name: `accounts/1/products/ro~RO~${offerId}`,
          offerId,
          contentLanguage: 'ro',
          feedLabel: 'RO',
          productStatus: {
            destinationStatuses: [
              {
                reportingContext: 'SHOPPING_ADS',
                approvedCountries: i === 1 ? [] : ['RO'],
                disapprovedCountries: i === 1 ? ['RO'] : [],
              },
            ],
            itemLevelIssues: issues,
          },
        };
      });
      const next = start + size < offers.length ? String(start + size) : null;
      return { raw: { products }, nextPageToken: next };
    },
  };
  return api;
}

export function getMerchantApi(): MerchantApi {
  if (!googleMockEnabled()) return createMerchantApi();
  return createMockMerchantApi({
    skus: async () => {
      const { prisma } = await import('@/server/db');
      const rows = await prisma.product.findMany({
        where: { status: 'ACTIVE' },
        orderBy: { sku: 'asc' },
        take: 8,
        select: { sku: true },
      });
      return rows.map((r) => r.sku);
    },
  });
}
