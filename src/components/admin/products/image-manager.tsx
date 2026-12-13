'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button, Input } from '@/components/ui';
import {
  removeImageAction,
  reorderImagesAction,
  setImageAltAction,
} from '@/server/admin/products-actions';

export type ImageRow = { id: string; url: string; alt: string };

export function ImageManager({
  productId,
  images,
}: {
  productId: string | null;
  images: ImageRow[];
}) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const altRef = useRef<HTMLInputElement>(null);

  if (!productId) {
    return <p className="text-body-sm text-text-muted">{t('products.images.saveFirst')}</p>;
  }

  async function upload() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setUploading(true);
    setMessage(null);
    try {
      const body = new FormData();
      body.set('file', file);
      body.set('alt', altRef.current?.value ?? '');
      const res = await fetch(`/api/admin/products/${productId}/images`, { method: 'POST', body });
      if (res.ok) {
        setMessage({ tone: 'ok', text: t('products.images.uploaded') });
        if (fileRef.current) fileRef.current.value = '';
        if (altRef.current) altRef.current.value = '';
        router.refresh();
      } else {
        const code = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? '';
        const known = ['not_image', 'too_large', 'not_found'].includes(code) ? code : 'generic';
        setMessage({ tone: 'error', text: t(`products.images.error.${known}`) });
      }
    } catch {
      setMessage({ tone: 'error', text: t('products.images.error.generic') });
    } finally {
      setUploading(false);
    }
  }

  const move = (index: number, delta: -1 | 1) => {
    const ids = images.map((i) => i.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + delta, 0, moved!);
    start(async () => {
      await reorderImagesAction(productId, ids);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {images.length === 0 ? (
        <p className="text-body-sm text-text-muted">{t('products.images.empty')}</p>
      ) : (
        <ol
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
          aria-label={t('products.images.title')}
        >
          {images.map((img, i) => (
            <li
              key={img.id}
              className="flex flex-col gap-2 rounded-lg border border-border-subtle p-3"
            >
              <div className="relative aspect-square overflow-hidden rounded-md bg-surface-sand">
                <Image
                  src={img.url}
                  alt={img.alt}
                  fill
                  unoptimized
                  sizes="240px"
                  className="object-cover"
                />
              </div>
              {i === 0 ? (
                <p className="text-caption font-semibold text-accent-pine">
                  {t('products.images.main')}
                </p>
              ) : null}
              <Input
                label={t('products.images.alt')}
                defaultValue={img.alt}
                maxLength={200}
                onBlur={(e) => {
                  const value = e.target.value;
                  if (value !== img.alt)
                    start(async () => void (await setImageAltAction(img.id, value)));
                }}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={pending || i === 0}
                  onClick={() => move(i, -1)}
                >
                  {t('products.images.moveUp')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={pending || i === images.length - 1}
                  onClick={() => move(i, 1)}
                >
                  {t('products.images.moveDown')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => {
                    if (!window.confirm(t('products.images.confirmRemove'))) return;
                    start(async () => {
                      await removeImageAction(img.id);
                      router.refresh();
                    });
                  }}
                >
                  {t('products.images.remove')}
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className="flex flex-col gap-3 rounded-lg border border-dashed border-border-control p-4">
        <h3 className="text-h5">{t('products.images.upload')}</h3>
        <label className="flex flex-col gap-1.5 text-body-sm font-medium">
          {t('products.images.file')}
          <input ref={fileRef} type="file" name="file" accept="image/jpeg,image/png,image/webp" />
          <span className="text-caption font-normal text-text-muted">
            {t('products.images.hint')}
          </span>
        </label>
        <Input
          ref={altRef}
          label={t('products.images.alt')}
          hint={t('products.images.altHint')}
          maxLength={200}
        />
        <div>
          <Button type="button" loading={uploading} onClick={upload}>
            {t('products.images.add')}
          </Button>
        </div>
        <p
          role="status"
          className={
            message?.tone === 'error' ? 'text-body-sm text-error' : 'text-body-sm text-success'
          }
        >
          {message?.text ?? ''}
        </p>
      </div>
    </div>
  );
}
