'use client';

import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Button, Input, Select } from '@/components/ui';
import { createRedirectAction, deleteRedirectAction } from '@/server/admin/redirects-actions';

type Row = { id: string; fromPath: string; toPath: string; statusCode: number; hits: number };

export function RedirectsManager({ rows }: { rows: Row[] }) {
  const t = useAdminT();
  const { onSubmit, pending, message, err, start, router } = useSettingsForm(createRedirectAction, {
    reset: true,
  });
  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={onSubmit} aria-label={t('redirects.new')}>
        <SettingsCard title={t('redirects.new')} hint={t('redirects.newHint')}>
          <FormStatus message={message} />
          <div className="grid gap-4 md:grid-cols-3">
            <Input
              label={t('redirects.from')}
              name="from"
              placeholder="/hu/regi-oldal"
              error={err('from')}
              required
            />
            <Input
              label={t('redirects.to')}
              name="to"
              placeholder="/hu/uj-oldal"
              error={err('to')}
              required
            />
            <Select
              label={t('redirects.status')}
              name="status"
              defaultValue="301"
              error={err('status')}
            >
              <option value="301">{t('redirects.s301')}</option>
              <option value="302">{t('redirects.s302')}</option>
              <option value="307">307</option>
              <option value="308">308</option>
            </Select>
          </div>
          <SaveButton pending={pending} />
        </SettingsCard>
      </form>

      <section className="rounded-lg border border-border-subtle bg-surface">
        {rows.length === 0 ? (
          <p className="p-6 text-body-sm text-text-muted">{t('redirects.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left text-body-sm">
              <thead className="border-b border-border-subtle text-text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('redirects.from')}</th>
                  <th className="px-4 py-3 font-medium">{t('redirects.to')}</th>
                  <th className="px-4 py-3 font-medium">{t('redirects.status')}</th>
                  <th className="px-4 py-3 font-medium">{t('redirects.hits')}</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-border-subtle last:border-0">
                    <td className="px-4 py-3 font-mono break-all">{r.fromPath}</td>
                    <td className="px-4 py-3 font-mono break-all">{r.toPath}</td>
                    <td className="px-4 py-3">{r.statusCode}</td>
                    <td className="px-4 py-3">{r.hits}</td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        aria-label={`${t('redirects.delete')} ${r.fromPath}`}
                        onClick={() =>
                          start(async () => {
                            await deleteRedirectAction(r.id);
                            router.refresh();
                          })
                        }
                      >
                        {t('redirects.delete')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
