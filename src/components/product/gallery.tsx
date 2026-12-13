'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useRef, useState, type MouseEvent } from 'react';
import { PlaceholderImage } from '@/components/shop/placeholder-image';
import { cn } from '@/lib/cn';

export type GalleryImage = { url: string; alt: string };

const isSvg = (u: string) => u.endsWith('.svg');

/**
 * Thumbnails + a snap-scrolling stage: swipe on touch screens, thumbnails and arrows elsewhere, hover
 * zoom on desktop and a full-screen view on click (SPEC 4.4).
 */
export function ProductGallery({ images, badge }: { images: GalleryImage[]; badge?: string }) {
  const t = useTranslations('product.gallery');
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const total = images.length;

  const goTo = (i: number, smooth = true) => {
    const n = Math.max(0, Math.min(total - 1, i));
    setIndex(n);
    const el = stage.current;
    if (el) el.scrollTo({ left: n * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
  };

  const onScroll = () => {
    const el = stage.current;
    if (!el || !el.clientWidth) return;
    setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  const zoomMove = (e: MouseEvent<HTMLElement>) => {
    const img = e.currentTarget.querySelector('img');
    if (!img) return;
    const r = e.currentTarget.getBoundingClientRect();
    img.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
  };

  const thumb = (img: GalleryImage, i: number) => (
    <li key={img.url + i}>
      <button
        type="button"
        aria-label={t('showImage', { n: i + 1 })}
        aria-current={i === index ? 'true' : undefined}
        onClick={() => goTo(i)}
        className={cn(
          'relative block aspect-[4/5] w-full overflow-hidden rounded-md bg-surface-sand',
          i === index
            ? 'outline-2 outline-offset-2 outline-primary'
            : 'opacity-80 hover:opacity-100',
        )}
      >
        <Image
          src={img.url}
          alt=""
          fill
          sizes="88px"
          unoptimized={isSvg(img.url)}
          className="object-contain p-1"
        />
      </button>
    </li>
  );

  return (
    <div
      className="grid gap-3 lg:grid-cols-[88px_1fr]"
      role="group"
      aria-roledescription="carousel"
      aria-label={t('label')}
    >
      {total > 1 ? (
        <ul
          aria-label={t('thumbnails')}
          className="order-2 hidden gap-2 self-start lg:order-1 lg:flex lg:flex-col"
        >
          {images.map(thumb)}
        </ul>
      ) : null}

      <div className="relative order-1 self-start lg:order-2">
        <div
          ref={stage}
          onScroll={onScroll}
          className="flex snap-x snap-mandatory overflow-x-auto rounded-lg [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {images.length ? (
            images.map((img, i) => (
              <div
                key={img.url + i}
                role="group"
                aria-roledescription="slide"
                aria-label={t('slide', { n: i + 1, total })}
                onMouseMove={zoomMove}
                className="group relative aspect-[4/5] w-full shrink-0 snap-center overflow-hidden bg-surface-sand"
              >
                <button
                  type="button"
                  aria-label={t('zoom')}
                  onClick={() => setFull(true)}
                  className="absolute inset-0 z-[1] cursor-zoom-in"
                />
                <Image
                  src={img.url}
                  alt={img.alt}
                  fill
                  priority={i === 0}
                  sizes="(min-width:1024px) 45vw, 100vw"
                  unoptimized={isSvg(img.url)}
                  className="object-contain p-[6%] transition-transform duration-slow ease-standard lg:group-hover:scale-[1.8]"
                />
              </div>
            ))
          ) : (
            <div className="aspect-[4/5] w-full bg-surface-sand p-[12%]">
              <PlaceholderImage />
            </div>
          )}
        </div>
        {badge ? (
          <span className="absolute top-3 left-3 z-[2] rounded-sm bg-accent-clay px-2 py-1 text-caption font-semibold text-surface">
            {badge}
          </span>
        ) : null}
        <button
          type="button"
          aria-label={t('zoom')}
          onClick={() => setFull(true)}
          className="absolute right-3 bottom-3 z-[2] hidden size-10 items-center justify-center rounded-pill bg-surface shadow-sm lg:inline-flex"
        >
          <Expand aria-hidden strokeWidth={1.5} className="size-4" />
        </button>
        {total > 1 ? (
          <>
            <p
              aria-hidden
              className="absolute bottom-3 left-3 z-[2] rounded-pill bg-surface px-2.5 py-1 text-caption lg:hidden"
            >
              {index + 1} / {total}
            </p>
            <ul
              aria-hidden
              className="absolute inset-x-0 bottom-3 z-[2] hidden justify-center gap-1.5"
            >
              {images.map((_, i) => (
                <li
                  key={i}
                  className={cn(
                    'size-1.5 rounded-pill',
                    i === index ? 'bg-primary' : 'bg-border-control',
                  )}
                />
              ))}
            </ul>
          </>
        ) : null}
      </div>

      <Dialog.Root open={full} onOpenChange={setFull}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[60] bg-primary/80" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-0 z-[61] flex items-center justify-center p-4 outline-none"
          >
            <Dialog.Title className="sr-only">{t('fullscreen')}</Dialog.Title>
            <div className="relative h-full w-full max-w-4xl rounded-lg bg-surface-sand">
              {images[index] ? (
                <Image
                  src={images[index]!.url}
                  alt={images[index]!.alt}
                  fill
                  sizes="100vw"
                  unoptimized={isSvg(images[index]!.url)}
                  className="object-contain p-6"
                />
              ) : null}
            </div>
            <Dialog.Close
              aria-label={t('close')}
              className="absolute top-4 right-4 inline-flex size-11 items-center justify-center rounded-pill bg-surface"
            >
              <X aria-hidden strokeWidth={1.5} className="size-5" />
            </Dialog.Close>
            {total > 1 ? (
              <>
                <button
                  type="button"
                  aria-label={t('previous')}
                  disabled={index === 0}
                  onClick={() => goTo(index - 1, false)}
                  className="absolute left-4 inline-flex size-11 items-center justify-center rounded-pill bg-surface disabled:opacity-40"
                >
                  <ChevronLeft aria-hidden strokeWidth={1.5} className="size-5" />
                </button>
                <button
                  type="button"
                  aria-label={t('next')}
                  disabled={index === total - 1}
                  onClick={() => goTo(index + 1, false)}
                  className="absolute right-4 inline-flex size-11 items-center justify-center rounded-pill bg-surface disabled:opacity-40"
                >
                  <ChevronRight aria-hidden strokeWidth={1.5} className="size-5" />
                </button>
              </>
            ) : null}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
