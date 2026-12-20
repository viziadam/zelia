import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { BackupCard } from '@/components/admin/settings/backup-card';
import { CabinTable } from '@/components/admin/settings/cabin-forms';
import { EmailForm } from '@/components/admin/settings/email-form';
import { PricingForm } from '@/components/admin/settings/pricing-form';
import {
  MiscForm,
  PaymentOptionForm,
  ShippingMethodForm,
  StripeForm,
} from '@/components/admin/settings/shipping-forms';
import { ReturnsForm } from '@/components/admin/settings/returns-form';
import { IndexingForm, SeoTemplatesForm } from '@/components/admin/settings/seo-form';
import { PresenceForm, StoreForm, TrackingForm } from '@/components/admin/settings/store-form';
import { TaxLimitsForm } from '@/components/admin/settings/tax-limits-form';
import { VatForm } from '@/components/admin/settings/vat-form';
import { getTaxLimits } from '@/server/admin/dashboard';
import { getSettingsView } from '@/server/admin/settings';
import { getIndexNowKey } from '@/server/seo/indexnow';
import { listBackups } from '@/server/backup';
import { requireAdmin } from '@/server/admin-guard';

const TABS = [
  'store',
  'vat',
  'shipping',
  'returns',
  'seo',
  'pricing',
  'cabin',
  'email',
  'backup',
] as const;
type Tab = (typeof TABS)[number];

export default async function SettingsPage({ params }: { params: Promise<{ tab: string }> }) {
  const me = await requireAdmin({ area: 'settings' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const { tab } = await params;
  if (!(TABS as readonly string[]).includes(tab)) notFound();
  const current = tab as Tab;
  const view = await getSettingsView();
  const asRate = (r: { rate: number; date: Date; source: string } | null) =>
    r ? { rate: r.rate, date: r.date.toISOString(), source: r.source } : null;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-h3">{t('settings.title')}</h1>
      <nav aria-label={t('settings.title')} className="flex flex-wrap gap-2">
        {TABS.map((key) => (
          <Link
            key={key}
            href={`/admin/settings/${key}`}
            aria-current={key === current ? 'page' : undefined}
            className={
              'inline-flex h-9 items-center rounded-full border px-3.5 text-body-sm ' +
              (key === current
                ? 'border-primary bg-primary text-surface'
                : 'border-border-control bg-surface hover:bg-surface-sand')
            }
          >
            {t(`settings.tabs.${key}`)}
          </Link>
        ))}
      </nav>

      {current === 'store' ? (
        <>
          <StoreForm values={view.store} />
          <PresenceForm values={view.presence} />
          <TrackingForm values={view.tracking} />
        </>
      ) : null}
      {current === 'vat' ? (
        <>
          <VatForm values={view.vat} />
          <TaxLimitsForm values={await getTaxLimits()} />
        </>
      ) : null}
      {current === 'shipping' ? (
        <div className="flex flex-col gap-4">
          {view.shipping.map((m) => (
            <ShippingMethodForm key={m.id} method={m} />
          ))}
          {view.payments.map((p) => (
            <PaymentOptionForm key={p.id} option={p} />
          ))}
          <StripeForm values={view.stripe} />
          <MiscForm values={view.misc} />
        </div>
      ) : null}
      {current === 'seo' ? (
        <>
          <SeoTemplatesForm templates={view.seo.templates} storeName={view.store.brandName} />
          <IndexingForm
            values={view.indexing}
            indexNowConfigured={(await getIndexNowKey()) !== null}
          />
        </>
      ) : null}
      {current === 'returns' ? <ReturnsForm values={view.returns} /> : null}
      {current === 'pricing' ? (
        <PricingForm
          values={view.pricing}
          bnr={{ hufRon: asRate(view.rates.bnr.hufRon), eurRon: asRate(view.rates.bnr.eurRon) }}
        />
      ) : null}
      {current === 'cabin' ? <CabinTable cabins={view.cabins} /> : null}
      {current === 'email' ? <EmailForm values={view.email} /> : null}
      {current === 'backup' ? (
        <BackupCard
          locale={me.locale}
          files={(await listBackups()).map((f) => ({
            name: f.name,
            at: f.at.toISOString(),
            bytes: f.bytes,
          }))}
        />
      ) : null}
    </div>
  );
}
