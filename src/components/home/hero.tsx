'use client';

import Image from 'next/image';
import { Pause, Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { PlaceholderImage } from '@/components/shop/placeholder-image';
import { buttonClasses } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useClientValue } from '@/lib/use-client-value';
import type { HeroSlide } from '@/server/home';

type Props = { slides: HeroSlide[]; secondary: { label: string; href: HeroSlide['href'] } | null };

const INTERVAL_MS = 6000;

/** 1–3 slides: text + 4:5 image. Auto-advances unless paused or reduced motion is on (SPEC 4.2). */
export function Hero({ slides, secondary }: Props) {
  const t = useTranslations('home');
  const [index, setIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false); // the pause button
  const [hovered, setHovered] = useState(false); // pointer or focus inside
  const paused = userPaused || hovered;
  // Assume reduced motion until the media query can be read on the client.
  const reduce = useClientValue(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    true,
  );
  const many = slides.length > 1;
  useEffect(() => {
    if (!many || paused || reduce) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % slides.length), INTERVAL_MS);
    return () => clearInterval(id);
  }, [many, paused, reduce, slides.length]);

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t('slidesLabel')}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setHovered(true)}
      onBlurCapture={() => setHovered(false)}
      className="container-shop py-8 md:py-12"
    >
      {slides.map((s, i) =>
        i !== index ? null : (
          <div
            key={s.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} / ${slides.length}`}
            className="grid items-center gap-8 md:grid-cols-2 md:gap-12"
          >
            <div className="order-2 flex flex-col items-start gap-4 md:order-1">
              {s.eyebrow ? <p className="text-eyebrow text-text-muted">{s.eyebrow}</p> : null}
              <h1 className="text-display-xl">{s.title}</h1>
              {s.text ? <p className="max-w-md text-body-lg text-text-muted">{s.text}</p> : null}
              <div className="mt-2 flex flex-wrap gap-3">
                {s.href && s.cta ? (
                  <Link href={s.href} className={buttonClasses({ size: 'lg' })}>
                    {s.cta}
                  </Link>
                ) : null}
                {secondary ? (
                  <Link
                    href={secondary.href!}
                    className={buttonClasses({ size: 'lg', variant: 'secondary' })}
                  >
                    {secondary.label}
                  </Link>
                ) : null}
              </div>
            </div>
            <div className="relative order-1 mx-auto aspect-[4/5] w-full max-w-md overflow-hidden rounded-lg bg-surface-sand md:order-2 md:max-w-none">
              {s.imageUrl ? (
                <Image
                  src={s.imageUrl}
                  alt={s.imageAlt}
                  fill
                  priority={i === 0}
                  sizes="(min-width:768px) 45vw, 90vw"
                  unoptimized={s.imageUrl.endsWith('.svg')}
                  className="object-contain p-[12%]"
                />
              ) : (
                <div className="absolute inset-0 p-[12%]">
                  <PlaceholderImage />
                </div>
              )}
            </div>
          </div>
        ),
      )}
      {many ? (
        <div className="mt-6 flex items-center gap-3">
          <ul className="flex items-center gap-1">
            {slides.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-label={t('slideDot', { n: i + 1 })}
                  aria-current={i === index ? 'true' : undefined}
                  onClick={() => setIndex(i)}
                  className="inline-flex size-8 items-center justify-center"
                >
                  <span
                    className={cn(
                      'block h-1.5 rounded-pill transition-all duration-base',
                      i === index ? 'w-6 bg-primary' : 'w-1.5 bg-border-control',
                    )}
                  />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            aria-label={userPaused ? t('play') : t('pause')}
            onClick={() => setUserPaused((p) => !p)}
            className="inline-flex size-8 items-center justify-center rounded-pill hover:bg-surface-sand"
          >
            {userPaused ? (
              <Play aria-hidden strokeWidth={1.5} className="size-4" />
            ) : (
              <Pause aria-hidden strokeWidth={1.5} className="size-4" />
            )}
          </button>
        </div>
      ) : null}
    </section>
  );
}
