/**
 * The market the dashboard works on (2 Dec 2026, the Saudi market), kept in the browser. Its own file with no imports:
 * the HTTP interceptor reads it on every request.
 */
export type MarketCode = 'EG' | 'SA';

export const MARKET_STORAGE_KEY = 'trips.market';
export const MARKET_HEADER = 'X-Trips-Market';

/** The chosen market: "SA", or Egypt (also when nothing was chosen, or storage is blocked). */
export function storedMarket(): MarketCode {
  try {
    return localStorage.getItem(MARKET_STORAGE_KEY) === 'SA' ? 'SA' : 'EG';
  } catch {
    return 'EG';
  }
}

export function storeMarket(code: MarketCode): void {
  try {
    localStorage.setItem(MARKET_STORAGE_KEY, code);
  } catch {
    /* private mode: requests fall back to Egypt */
  }
}
