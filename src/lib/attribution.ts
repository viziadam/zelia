import { readFirstTouch, type FirstTouch } from '@/domain/growth/attribution';

// TODO(owner-decision): first-party sessionStorage without identifiers; the lawyer confirms the legal basis.
const KEY = 'zelia.firstTouch';

/**
 * Keeps the first touch of the session in sessionStorage (no cookie, gone when the tab closes). Later page
 * views never overwrite it. A direct, untagged visit stores nothing.
 */
export function captureFirstTouch(): void {
  try {
    if (sessionStorage.getItem(KEY)) return;
    const touch = readFirstTouch({
      search: location.search,
      referrer: document.referrer,
      ownHost: location.hostname,
    });
    if (touch) sessionStorage.setItem(KEY, JSON.stringify(touch));
  } catch {
    /* storage unavailable: the order is then simply direct */
  }
}

export function readStoredTouch(): FirstTouch | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as FirstTouch) : null;
  } catch {
    return null;
  }
}
