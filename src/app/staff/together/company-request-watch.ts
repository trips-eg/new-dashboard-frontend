import { Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { Subscription, take } from 'rxjs';
import { chime, readyChime } from '../bookings/chime';
import { P, StaffSession } from '../core/session';
import { StaffText } from '../ui/kit';
import { TogetherApi, TogetherCompanyRequest } from './together-api';

/** How often an open dashboard asks for the new company requests. */
export const COMPANY_REQUESTS_CHECK_MS = 60_000;
const TOLD_KEY = 'companyRequests.told';
/** The bookings' own switch («الصوت») quiets this one too. */
const SOUND_KEY = 'bookings.sound';

/**
 * 31 Dec 2026, the owner: the admins and the admin team are told about a company's request. Most of the team has no
 * phone signed in to Trips Partners, so the open dashboard says it too: on every page, with a sound, and it stays until
 * it is clicked or closed. A request that came while nobody was signed in is told at the next opening, once per account.
 */
@Injectable({ providedIn: 'root' })
export class CompanyRequestWatch {
  private readonly api = inject(TogetherApi);
  private readonly session = inject(StaffSession);
  private readonly toast = inject(ToastrService);
  private readonly router = inject(Router);
  private readonly text = inject(StaffText);
  private readonly zone = inject(NgZone);

  private timer?: ReturnType<typeof setInterval>;
  private req?: Subscription;
  /** The newest request this tab knows was told: ids only grow. */
  private told = 0;
  private readonly onVisible = () => document.visibilityState === 'visible' && this.check();

  start(): void {
    this.stop();
    if (this.session.isVendor || !this.session.can(P.togetherView)) return;
    this.told = this.stored();
    readyChime();
    this.check();
    this.zone.runOutsideAngular(() => (this.timer = setInterval(() => this.check(), COMPANY_REQUESTS_CHECK_MS)));
    document.addEventListener('visibilitychange', this.onVisible);
  }

  stop(): void {
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.req?.unsubscribe();
  }

  private check(): void {
    if (this.req && !this.req.closed) return;
    this.zone.run(() => {
      this.req = this.api.companyRequests('new').subscribe({ next: (rows) => this.read(rows ?? []), error: () => undefined });
    });
  }

  private read(rows: TogetherCompanyRequest[]): void {
    this.api.newCompanies.set(rows.length);
    const news = rows.filter((r) => r.id > this.told);
    if (!news.length) return;
    this.told = Math.max(...news.map((r) => r.id));
    const firstTab = this.stored() < this.told;
    try {
      if (firstTab) localStorage.setItem(this.key, String(this.told));
    } catch {
      // storage refused: told again at the next opening
    }
    const one = news.length === 1 ? news[0] : null;
    const message = one
      ? this.text.tr('TOGETHER.crNewOne', { company: one.company, n: one.people })
      : this.text.tr('TOGETHER.crNewMany', { n: news.length });
    this.toast
      .info(message, '', { disableTimeOut: true, closeButton: true })
      ?.onTap.pipe(take(1))
      .subscribe(() => this.router.navigate(['/a/more/together/companies']));
    if (firstTab && localStorage.getItem(SOUND_KEY) !== 'off') chime(true);
  }

  /** Two accounts on one computer are each told. */
  private get key(): string {
    return `${TOLD_KEY}.${this.session.username}`;
  }

  private stored(): number {
    return Number(localStorage.getItem(this.key)) || 0;
  }
}
