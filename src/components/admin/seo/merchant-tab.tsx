import Link from 'next/link';
import type { MerchantView } from '@/server/growth/merchant-view';

type T = (key: string, values?: Record<string, string | number>) => string;

const STATUS_STYLE = {
  disapproved: 'bg-accent-clay-soft text-accent-clay-text',
  demoted: 'bg-surface-sand text-text',
  pending: 'bg-surface-sand text-text-muted',
  approved: 'bg-accent-pine-soft text-accent-pine',
} as const;

export function MerchantTab({ view, t }: { view: MerchantView; t: T }) {
  const s = view.summary;
  return (
    <div className="flex flex-col gap-6" data-testid="merchant-tab">
      <p className="max-w-3xl text-body-sm text-text-muted">{t('seo.merchant.intro')}</p>
      {!s ? (
        <p
          className="rounded-lg border border-border-subtle bg-surface p-4 text-body-sm"
          data-testid="merchant-empty"
        >
          {t('seo.merchant.empty')}{' '}
          <Link href="/admin/integrations" className="underline">
            {t('growth.toIntegrations')}
          </Link>
        </p>
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" data-testid="merchant-summary">
            {(['total', 'approved', 'demoted', 'disapproved', 'pending'] as const).map((k) => (
              <li
                key={k}
                className="flex flex-col gap-1 rounded-lg border border-border-subtle bg-surface p-4"
                data-testid={`merchant-${k}`}
              >
                <span className="text-caption text-text-muted uppercase">
                  {t(`seo.merchant.count.${k}`)}
                </span>
                <span className="text-h4 tabular-nums">{s[k]}</span>
              </li>
            ))}
          </ul>
          <p className="text-caption text-text-muted">
            {t('seo.merchant.day', { day: view.day ?? '–' })}
          </p>

          <section aria-labelledby="m-issues" className="flex flex-col gap-2">
            <h2 id="m-issues" className="text-h5">
              {t('seo.merchant.issuesTitle')}
            </h2>
            {view.rows.length ? (
              <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
                <table
                  className="w-full min-w-[44rem] text-left text-body-sm"
                  data-testid="merchant-issues"
                >
                  <thead className="bg-surface-sand text-caption text-text-muted uppercase">
                    <tr>
                      <th scope="col" className="px-4 py-2.5">
                        {t('seo.merchant.col.product')}
                      </th>
                      <th scope="col" className="px-4 py-2.5">
                        {t('seo.merchant.col.status')}
                      </th>
                      <th scope="col" className="px-4 py-2.5">
                        {t('seo.merchant.col.issues')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.rows.map((r) => (
                      <tr
                        key={`${r.offerId}-${r.locale}`}
                        className="border-t border-border-subtle align-top"
                      >
                        <th scope="row" className="px-4 py-2.5 font-normal">
                          {r.productId ? (
                            <Link
                              href={`/admin/products/${r.productId}`}
                              className="underline"
                              data-testid="merchant-product-link"
                            >
                              {r.name ?? r.offerId}
                            </Link>
                          ) : (
                            (r.name ?? r.offerId)
                          )}
                          <span className="block text-caption text-text-muted">{r.offerId}</span>
                        </th>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded-pill px-2 py-0.5 text-caption ${STATUS_STYLE[r.status]}`}
                          >
                            {t(`seo.merchant.status.${r.status}`)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          {r.issues.length ? (
                            <ul className="flex flex-col gap-1">
                              {r.issues.map((i) => (
                                <li key={i.code}>
                                  {i.description}
                                  {i.attribute ? (
                                    <span className="text-text-muted"> · {i.attribute}</span>
                                  ) : null}
                                  {i.documentation ? (
                                    <>
                                      {' '}
                                      <a
                                        href={i.documentation}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="underline"
                                      >
                                        {t('seo.merchant.help')}
                                      </a>
                                    </>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <span className="text-text-muted">{t('seo.merchant.noIssue')}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-body-sm text-text-muted" data-testid="merchant-clean">
                {t('seo.merchant.clean')}
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
