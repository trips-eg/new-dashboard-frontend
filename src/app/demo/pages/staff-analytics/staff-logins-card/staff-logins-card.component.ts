import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { LoginPlatformCount, LoginStats, StaffAnalyticsService } from '../staff-analytics.service';
import { fmtNum } from '../staff-ui';

type Quick = 'all' | 'today' | 'week' | 'month' | 'last30' | 'custom';

/**
 * Customer sign-ins by Android and iPhone next to "Due to vendors" on the admin home (29 Nov 2026): the period's
 * sign-ins and customers, and today's. 30 Nov: quick ranges and From–To inside the card (no new screen), today's
 * customers, and old days counted from the sessions customers opened (the phone split before recording is approximate).
 */
@Component({
  selector: 'app-staff-logins-card',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-logins-card.component.html'
})
export class StaffLoginsCardComponent implements OnInit {
  private readonly api = inject(StaffAnalyticsService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly quicks: { key: Quick; label: string }[] = [
    { key: 'all', label: 'APP.loginsAllTime' },
    { key: 'today', label: 'APP.loginsQuickToday' },
    { key: 'week', label: 'APP.loginsQuick7' },
    { key: 'month', label: 'APP.loginsQuickMonth' },
    { key: 'last30', label: 'APP.loginsQuick30' },
    { key: 'custom', label: 'APP.loginsPeriod' }
  ];
  quick: Quick = 'all';
  from = '';
  to = '';
  error = '';
  loading = true;
  failed = false;
  stats?: LoginStats;
  readonly todayIso = isoDay(new Date());
  readonly fmtNum = fmtNum;

  private request?: Subscription;

  ngOnInit(): void {
    const d = new Date();
    this.to = isoDay(d);
    this.from = isoDay(new Date(d.getFullYear(), d.getMonth(), 1));
    this.load();
  }

  pick(q: Quick): void {
    this.quick = q;
    this.error = '';
    if (q !== 'custom') this.load();
  }

  apply(): void {
    if (!this.from || !this.to) return void (this.error = 'APP.rangeBothDays');
    if (this.to < this.from) return void (this.error = 'APP.rangeEndBeforeStart');
    this.error = '';
    this.load();
  }

  /** The From–To of the chosen chip; null both for all time. */
  private range(): [string | null, string | null] {
    const today = new Date();
    const back = (days: number) => isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - days));
    switch (this.quick) {
      case 'today':
        return [this.todayIso, this.todayIso];
      case 'week':
        return [back(6), this.todayIso];
      case 'month':
        return [isoDay(new Date(today.getFullYear(), today.getMonth(), 1)), this.todayIso];
      case 'last30':
        return [back(29), this.todayIso];
      case 'custom':
        return [this.from, this.to];
      default:
        return [null, null];
    }
  }

  load(): void {
    this.request?.unsubscribe();
    this.loading = true;
    this.failed = false;
    const [from, to] = this.range();
    this.request = this.api
      .logins(from, to)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.stats = s;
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

  /** Android and iPhone always (zeros too); the website and unknown phones under them when there are some. */
  get rows(): { key: string; label: string; icon: string; row: LoginPlatformCount }[] {
    const by = (p: string): LoginPlatformCount =>
      this.stats?.platforms?.find((x) => x.platform === p) ?? { platform: p, logins: 0, users: 0, today: 0, todayUsers: 0 };
    const rows = [
      { key: 'android', label: 'APP.loginsAndroid', icon: 'ti ti-brand-android', row: by('android') },
      { key: 'ios', label: 'APP.loginsIos', icon: 'ti ti-brand-apple', row: by('ios') }
    ];
    const extra: [string, string, string][] = [
      ['web', 'APP.loginsWeb', 'ti ti-world'],
      ['unknown', 'APP.loginsUnknown', 'ti ti-device-mobile-question']
    ];
    for (const [key, label, icon] of extra) {
      const r = by(key);
      if (r.logins > 0 || r.today > 0) rows.push({ key, label, icon, row: r });
    }
    return rows;
  }

  private day(s: string | null | undefined): string | null {
    if (!s) return null;
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d.toLocaleDateString('en-GB');
  }

  get since(): string | null {
    return this.day(this.stats?.since);
  }

  get exactSince(): string | null {
    return this.day(this.stats?.exactSince);
  }
}

function isoDay(d: Date): string {
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
