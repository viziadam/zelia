'use client';

import { useEffect } from 'react';
import { captureFirstTouch } from '@/lib/attribution';

/** Remembers where the visit came from (S6.3) so the order can carry it. Renders nothing. */
export function AttributionCapture() {
  useEffect(() => captureFirstTouch(), []);
  return null;
}
