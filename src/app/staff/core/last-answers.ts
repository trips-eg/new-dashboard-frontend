import { Observable, Subscription } from 'rxjs';
import { storedMarket } from './market-store';

/**
 * What the lists and the home showed last, in memory only, so opening them again shows it at once while the new one
 * loads (27 Dec 2026, as in the Partners app). Per account and market; emptied on signing in or out; never written in the browser.
 */
export class LastAnswers {
  private static readonly maxAge = 15 * 60_000;
  private static readonly max = 30;
  private static readonly kept = new Map<string, { at: number; value: unknown }>();

  /** The account too: another browser tab may have signed in as someone else. */
  private static owned(key: string): string {
    let account = '';
    try {
      account = JSON.parse(sessionStorage.getItem('user') ?? localStorage.getItem('user') ?? '{}')?.username ?? '';
    } catch {
      /* no account to name */
    }
    return `${account}|${storedMarket()}|${key}`;
  }

  static read<T>(key: string): { at: number; value: T } | null {
    const k = this.owned(key);
    const s = this.kept.get(k);
    if (!s) return null;
    if (Date.now() - s.at > this.maxAge) {
      this.kept.delete(k);
      return null;
    }
    return s as { at: number; value: T };
  }

  static write(key: string, value: unknown): void {
    const k = this.owned(key);
    this.kept.delete(k);
    this.kept.set(k, { at: Date.now(), value });
    if (this.kept.size > this.max) this.kept.delete(this.kept.keys().next().value as string);
  }

  static clear(): void {
    this.kept.clear();
  }
}

/** One card's numbers: its own request, so a slow or failed one doesn't hold the others. */
export class CardData<T> {
  value: T | null = null;
  loading = false;
  failed = false;
  private sub?: Subscription;

  /** Shows the last answer for [key] at once, and reads it again when it is older than [freshFor]. */
  load(key: string, read: () => Observable<T>, freshFor = 20_000): void {
    this.sub?.unsubscribe();
    const last = LastAnswers.read<T>(key);
    this.value = last?.value ?? null;
    this.failed = false;
    this.loading = !last || Date.now() - last.at >= freshFor;
    if (!this.loading) return;
    this.sub = read().subscribe({
      next: (v) => {
        this.value = v;
        this.loading = false;
        LastAnswers.write(key, v);
      },
      error: () => {
        this.failed = true;
        this.loading = false;
      }
    });
  }

  destroy(): void {
    this.sub?.unsubscribe();
  }
}
