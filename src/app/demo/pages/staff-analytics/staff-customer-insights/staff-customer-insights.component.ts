import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { CustomerInsights, InsightCustomersPage, Range, StaffAnalyticsService } from '../staff-analytics.service';
import { STAFF_UI, fmtNum, fmtPct } from '../staff-ui';

type ListKind = 'at-risk' | 'no-bookings';

const STEP: Record<string, string> = {
  registered: 'STAFF_UI.STEP_REGISTERED',
  signedIn: 'APP.ciStepSignedIn',
  searched: 'STAFF_UI.STEP_SEARCHED',
  viewed: 'STAFF_UI.STEP_VIEWED',
  started: 'STAFF_UI.STEP_STARTED',
  paid: 'STAFF_UI.STEP_PAID'
};

const PLATFORM: Record<string, { label: string; icon: string }> = {
  android: { label: 'APP.loginsAndroid', icon: 'ti ti-brand-android' },
  ios: { label: 'APP.loginsIos', icon: 'ti ti-brand-apple' },
  web: { label: 'APP.loginsWeb', icon: 'ti ti-world' },
  app: { label: 'APP.ciPlatformApp', icon: 'ti ti-device-mobile' }
};

const METHOD: Record<string, string> = {
  password: 'APP.ciMethodPassword',
  google: 'APP.ciMethodGoogle',
  apple: 'APP.ciMethodApple',
  other: 'APP.ciMethodOther'
};

/**
 * Advanced customer analytics for admins (30 Nov 2026), on the analytics page: active customers a day, a week and a
 * month by phone with stickiness, coming back after registering, the funnel against the period before, regulars who
 * stopped and customers who signed in and never booked (each with its list and a notification to them), when customers
 * use the app, how they sign in, and app versions and phones. One call: GET staff/analytics/customers.
 */
@Component({
  selector: 'app-staff-customer-insights',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ...STAFF_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-customer-insights.component.html'
})
export class StaffCustomerInsightsComponent implements OnChanges {
  @Input({ required: true }) range!: Range;

  private readonly api = inject(StaffAnalyticsService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);

  data?: CustomerInsights;
  loading = true;
  failed = false;
  quietDays = 14;

  list?: InsightCustomersPage;
  listKind?: ListKind;
  listLoading = false;
  notifyOpen = false;
  notifyTitle = '';
  notifyBody = '';
  notifyBusy = false;
  notifyDone = '';

  readonly fmtNum = fmtNum;
  readonly fmtPct = fmtPct;
  /** Saturday first, like the backend's rows. */
  readonly days = ['APP.ciSat', 'APP.ciSun', 'APP.ciMon', 'APP.ciTue', 'APP.ciWed', 'APP.ciThu', 'APP.ciFri'];
  readonly hours = Array.from({ length: 24 }, (_, i) => i);

  private request?: Subscription;

  ngOnChanges(): void {
    this.load();
  }

  load(): void {
    this.request?.unsubscribe();
    this.loading = true;
    this.failed = false;
    this.request = this.api
      .customerInsights(this.range, this.quietDays)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.data = d;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.failed = true;
          this.loading = false;
          this.cdr.markForCheck();
        }
      });
  }

  setQuiet(days: number): void {
    if (days === this.quietDays) return;
    this.quietDays = days;
    if (this.listKind === 'at-risk') this.list = undefined;
    this.load();
  }

  openList(kind: ListKind): void {
    if (this.listKind === kind && this.list) {
      this.listKind = undefined;
      this.list = undefined;
      return;
    }
    this.listKind = kind;
    this.list = undefined;
    this.notifyOpen = false;
    this.notifyDone = '';
    this.listLoading = true;
    this.api
      .insightCustomers(kind, this.quietDays, 200)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.list = p;
          this.listLoading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.listLoading = false;
          this.failed = true;
          this.cdr.markForCheck();
        }
      });
  }

  /** A push to the customers in the list (the ones shown, at most 200), after a confirmation. */
  notify(): void {
    const ids = (this.list?.rows ?? []).map((r) => r.id);
    if (!ids.length || !this.notifyTitle.trim() || !this.notifyBody.trim()) return;
    const ask = this.translate.instant('APP.ciNotifyConfirm', { n: fmtNum(ids.length) });
    if (!window.confirm(ask)) return;
    this.notifyBusy = true;
    this.api.notifyCustomers(ids, this.notifyTitle.trim(), this.notifyBody.trim()).subscribe({
      next: () => {
        this.notifyBusy = false;
        this.notifyOpen = false;
        this.notifyDone = this.translate.instant('APP.ciNotifySent', { n: fmtNum(ids.length) });
        this.notifyTitle = '';
        this.notifyBody = '';
        this.cdr.markForCheck();
      },
      error: () => {
        this.notifyBusy = false;
        this.notifyDone = this.translate.instant('APP.ciNotifyFailed');
        this.cdr.markForCheck();
      }
    });
  }

  // ---- helpers for the template ----

  platform(key: string) {
    return PLATFORM[key] ?? { label: key, icon: 'ti ti-device-mobile' };
  }

  step(key: string): string {
    return STEP[key] ?? key;
  }

  method(key: string): string {
    return METHOD[key] ?? key;
  }

  /** The change against the period before, in percent; null when there was nothing before. */
  change(now: number, before: number): number | null {
    return before ? Math.round(((now - before) * 1000) / before) / 10 : null;
  }

  /** New sign-ups: a number of their own (people who signed in include older customers, so it is not a step). */
  get registered() {
    return (this.data?.funnel ?? []).find((s) => s.key === 'registered');
  }

  /** Signed in → searched → viewed → started → paid. */
  get steps() {
    return (this.data?.funnel ?? []).filter((s) => s.key !== 'registered');
  }

  /** A step as a share of the customers who signed in in the period. */
  share(count: number): number | null {
    const base = this.steps[0]?.count ?? 0;
    return base ? Math.round((count * 1000) / base) / 10 : null;
  }

  dailyValues(): number[] {
    return (this.data?.active?.daily ?? []).map((d) => d.count);
  }

  dailyLabels(): string[] {
    return (this.data?.active?.daily ?? []).map((d) => d.day.slice(8));
  }

  get heatMax(): number {
    return Math.max(1, ...(this.data?.heatmap ?? []).flat());
  }

  heat(v: number): string {
    const a = v / this.heatMax;
    return a === 0 ? 'var(--ts-line)' : `rgba(247, 147, 30, ${(0.12 + a * 0.88).toFixed(2)})`;
  }

  /** The busiest day and hour, said in words under the map. */
  get peak(): { day: string; hour: number } | null {
    const grid = this.data?.heatmap ?? [];
    let best = -1;
    let at: { day: string; hour: number } | null = null;
    grid.forEach((row, d) =>
      row.forEach((v, h) => {
        if (v > best) {
          best = v;
          at = { day: this.days[d], hour: h };
        }
      })
    );
    return best > 0 ? at : null;
  }

  retentionTone(v: number | null): string {
    if (v == null) return '';
    return v >= 40 ? 'is-good' : v >= 20 ? 'is-mid' : 'is-low';
  }

  versions(os: string) {
    return (this.data?.appVersions ?? []).filter((v) => v.platform === os);
  }

  versionShare(os: string, devices: number): number {
    const all = this.versions(os).reduce((a, v) => a + v.devices, 0);
    return all ? devices / all : 0;
  }

  maxOf(list: { count: number }[] | undefined): number {
    return Math.max(1, ...(list ?? []).map((x) => x.count));
  }

  date(s: string | null | undefined): string {
    if (!s) return '—';
    const d = new Date(s);
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-GB');
  }
}
