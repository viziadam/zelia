/** Header badge count, kept in a plain cookie by the cart actions (see src/server/cart/cart.ts). */
export const CART_COUNT_COOKIE = 'zelia_cart_n';
export const CART_CHANGED_EVENT = 'zelia:cart';

export function readCartCount(): number {
  if (typeof document === 'undefined') return 0;
  const m = document.cookie.match(new RegExp(`(?:^|; )${CART_COUNT_COOKIE}=(\\d{1,4})`));
  return m ? Number(m[1]) : 0;
}

/** Tells the header to re-read the cookie after a cart change. */
export const announceCartChange = () => window.dispatchEvent(new Event(CART_CHANGED_EVENT));
