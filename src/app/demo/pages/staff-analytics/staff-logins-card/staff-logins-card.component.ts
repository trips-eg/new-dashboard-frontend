import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { LoginPlatformCount, LoginStats, StaffAnalyticsService } from '../staff-analytics.service';
import { fmtNum } from '../staff-ui';

/**
 * Customer sign-ins by Android and iPhone next to "Due to vendors" on the admin home (29 Nov 2026): today's and the
 * total, all time or for a From–To period, with the distinct customers. Counted by the backend at each sign-in
 * (password, Google, Apple); token renewals and staff sign-ins are not counted.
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

  mode: 'all' | 'period' = 'all';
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

  setMode(m: 'all' | 'period'): void {
    if (m === this.mode) return;
    this.mode = m;
    this.error = '';
    if (m === 'all') this.load();
  }

  apply(): void {
    if (!this.from || !this.to) return void (this.error = 'APP.rangeBothDays');
    if (this.to < this.from) return void (this.error = 'APP.rangeEndBeforeStart');
    this.error = '';
    this.load();
  }

  load(): void {
    this.request?.unsubscribe();
    this.loading = true;
    this.failed = false;
    const period = this.mode === 'period';
    this.request = this.api
      .logins(period ? this.from : null, period ? this.to : null)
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

  /** Android and iPhone always (zeros too); web or unknown only when there are some. */
  get rows(): { key: string; label: string; icon: string; row: LoginPlatformCount }[] {
    const by = (p: string): LoginPlatformCount =>
      this.stats?.platforms?.find((x) => x.platform === p) ?? { platform: p, logins: 0, users: 0, today: 0 };
    return [
      { key: 'android', label: 'APP.loginsAndroid', icon: 'ti ti-brand-android', row: by('android') },
      { key: 'ios', label: 'APP.loginsIos', icon: 'ti ti-brand-apple', row: by('ios') }
    ];
  }

  get since(): string | null {
    const s = this.stats?.since;
    if (!s) return null;
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d.toLocaleDateString('en-GB');
  }
}

function isoDay(d: Date): string {
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
