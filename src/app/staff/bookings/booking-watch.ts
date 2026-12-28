import { Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { Subject, Subscription, take } from 'rxjs';
import { StaffText } from '../ui/kit';
import { P, StaffSession } from '../core/session';
import { StaffHttp } from '../core/staff-http';
import { chime, readyChime } from './chime';

/** How often an open dashboard asks whether the bookings changed (a small question, not the list itself). */
export const BOOKINGS_CHECK_MS = 30_000;
const SOUND_KEY = 'bookings.sound';
const RANG_KEY = 'bookings.rang';

export interface BookingsPulse {
  signature: string;
  items: { id: number; reference: string; receipt: boolean; mine: boolean }[];
}

/**
 * 28 Dec 2026, the owner: the bookings refresh by themselves, with a sound when a booking or a receipt comes. Runs on
 * every page while someone who sees bookings is signed in, in a tab left in the background too: that is when the sound
 * is needed. An open bookings list listens to `changed`.
 */
@Injectable({ providedIn: 'root' })
export class BookingWatch {
  private readonly http = inject(StaffHttp);
  private readonly session = inject(StaffSession);
  private readonly toast = inject(ToastrService);
  private readonly router = inject(Router);
  private readonly text = inject(StaffText);
  private readonly zone = inject(NgZone);

  /** Something in the caller's bookings changed: a new one, a payment, a cancellation. */
  readonly changed = new Subject<void>();
  sound = localStorage.getItem(SOUND_KEY) !== 'off';

  private timer?: ReturnType<typeof setInterval>;
  private req?: Subscription;
  private signature: string | null = null;
  /** What was already there or already announced: `r12` a receipt, `b12` a completed booking. */
  private readonly seen = new Set<string>();
  private readonly onVisible = () => document.visibilityState === 'visible' && this.check();

  start(): void {
    this.stop();
    if (!this.session.can(P.bookingView)) return;
    readyChime();
    this.check();
    this.zone.runOutsideAngular(() => (this.timer = setInterval(() => this.check(), BOOKINGS_CHECK_MS)));
    document.addEventListener('visibilitychange', this.onVisible);
  }

  /** Signed out, or another account: the next start takes what it finds as already known. */
  stop(): void {
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.req?.unsubscribe();
    this.signature = null;
    this.seen.clear();
  }

  setSound(on: boolean): void {
    this.sound = on;
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
    if (on) chime(false);
  }

  private check(): void {
    if (this.req && !this.req.closed) return;
    this.zone.run(() => {
      this.req = this.http.get<BookingsPulse>('/api/staff/bookings/pulse').subscribe({ next: (p) => this.read(p), error: () => undefined });
    });
  }

  private read(p: BookingsPulse): void {
    const first = this.signature === null;
    const news = (p.items ?? []).filter((i) => !this.known(i) && !i.mine);
    for (const i of p.items ?? []) this.seen.add(`${i.receipt ? 'r' : 'b'}${i.id}`);
    const changed = !first && p.signature !== this.signature;
    this.signature = p.signature;
    if (changed) this.changed.next();
    if (!first && news.length) this.announce(news);
  }

  /** A receipt that was reviewed is the same booking, not a new one. */
  private known(i: BookingsPulse['items'][number]): boolean {
    return this.seen.has(`b${i.id}`) || this.seen.has(`r${i.id}`);
  }

  private announce(news: BookingsPulse['items']): void {
    const receipts = news.filter((i) => i.receipt);
    const one = news.length === 1 ? news[0] : null;
    const message = one
      ? this.text.tr(one.receipt ? 'APP.bkNewReceipt' : 'APP.bkNewBooking', { ref: one.reference })
      : this.text.tr(receipts.length === news.length ? 'APP.bkNewReceipts' : 'APP.bkNewBookings', { n: news.length });
    this.toast
      .info(message, '', { timeOut: 12_000 })
      ?.onTap.pipe(take(1))
      .subscribe(() => this.open(one));
    if (this.sound && this.firstTab(news)) chime(receipts.length > 0);
  }

  private open(one: BookingsPulse['items'][number] | null): void {
    const base = this.session.isVendor ? '/v/bookings' : '/a/bookings';
    this.router.navigate(one ? (one.receipt ? [base, one.id, 'instapay'] : [base, one.id]) : [base]);
  }

  /** The dashboard open in several tabs rings once: the first to see the news. */
  private firstTab(news: BookingsPulse['items']): boolean {
    const key = news.map((i) => `${i.receipt ? 'r' : 'b'}${i.id}`).sort().pop()!;
    try {
      const last: string[] = JSON.parse(localStorage.getItem(RANG_KEY) || '[]');
      if (last.includes(key)) return false;
      localStorage.setItem(RANG_KEY, JSON.stringify([...last, key].slice(-20)));
    } catch {
      // storage refused: every tab rings
    }
    return true;
  }
}
