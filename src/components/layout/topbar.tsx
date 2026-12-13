'use client';

import { useEffect, useState } from 'react';

/** Single-line announcement bar; several messages rotate every 5 seconds. */
export function Topbar({ messages, label }: { messages: string[]; label: string }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (messages.length < 2) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % messages.length), 5000);
    return () => clearInterval(id);
  }, [messages.length]);
  return (
    <div role="region" aria-label={label} className="bg-primary text-surface">
      <p className="container-shop flex min-h-8 items-center justify-center py-1.5 text-center text-caption">
        {messages[index]}
      </p>
    </div>
  );
}
