import { Observable, map } from 'rxjs';
import { TranslateLoader } from '@ngx-translate/core';
import { MarketCode, storedMarket } from './market-store';

/**
 * 6 Dec 2026, the owner: every screen of the Saudi market in riyals. Saudi bookings, products, wallets and coupons are
 * kept in riyals already; the texts said «ج.م». With the Saudi market open (switching market reloads the page), the
 * texts are loaded with the riyal in place of the pound.
 *
 * These stay in pounds whatever the market: the platform subscriptions (paid in Egypt), the riyal's rate in pounds on
 * «إطلاق السوق», the per-market fees screen (it names both), the marketing accounts (their own currency) and the
 * market switch itself.
 */
export const POUND_SECTIONS = ['SUB', 'LAUNCH', 'MARKET_FEES', 'MI', 'MARKET_UI'];

const AR: [RegExp, string][] = [
  [/ج\.م/g, 'ر.س'],
  [/بالجنيه المصري/g, 'بالريال السعودي'],
  [/جنيه مصري/g, 'ريال سعودي'],
  [/جنيه واحد/g, 'ريال واحد']
];
const EN: [RegExp, string][] = [[/\bEGP\b/g, 'SAR']];

function swap(value: unknown, rules: [RegExp, string][]): unknown {
  if (typeof value === 'string') return rules.reduce((s, [re, to]) => s.replace(re, to), value);
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = swap(v, rules);
    return out;
  }
  return value;
}

/** The texts of one language for a market: as they are for Egypt; riyals in place of pounds for Saudi Arabia. */
export function inMarketCurrency<T extends Record<string, unknown>>(texts: T, market: MarketCode, lang: string): T {
  if (market !== 'SA' || !texts) return texts;
  const rules = lang.startsWith('ar') ? [...AR, ...EN] : EN;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(texts)) out[k] = POUND_SECTIONS.includes(k) ? v : swap(v, rules);
  return out as T;
}

/** Wraps the app's loader: every language file comes in the open market's currency. */
export class MarketCurrencyLoader implements TranslateLoader {
  constructor(
    private readonly inner: TranslateLoader,
    private readonly market: () => MarketCode = storedMarket
  ) {}

  getTranslation(lang: string): Observable<any> {
    return this.inner.getTranslation(lang).pipe(map((t) => inMarketCurrency(t ?? {}, this.market(), lang)));
  }
}
