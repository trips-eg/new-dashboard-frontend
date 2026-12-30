import { Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { CardData } from 'src/app/staff/core/last-answers';
import { NeedsDatesApi } from 'src/app/staff/products/needs-dates-api';
import { NotUpdatedComponent } from 'src/app/staff/ui/kit';
import { isGateAccount, isPartnerAccount } from 'src/app/shared/model/partner';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';
import {
  Departure,
  ModuleStat,
  Overview,
  Ranked,
  RangeKey,
  SeriesPoint,
  StaffAnalyticsService,
  moduleOf,
  presetRange
} from '../staff-analytics.service';
import { ScanSummaryComponent } from 'src/app/staff/scan-summary/scan-summary.component';
import { DueTicketBoxesComponent } from './due-ticket-boxes.component';
import { STAFF_UI, fmtCompact, fmtNum } from '../staff-ui';
import { StaffLoginsCardComponent } from '../staff-logins-card/staff-logins-card.component';

interface VendorHome {
  today: Overview;
  month: Overview;
  departures: Departure[];
}

/**
 * The home of the TRIPS Staff app on the web: the admin's a-home (today, what needs action, charts) or the
 * vendor's MobileVendorHome (who leaves today and the vendor's own numbers). Same /api/staff/analytics calls.
 * 27 Dec 2026, as in the app: the admin's cards no longer wait for each other, the last numbers stay on screen, and a
 * partner's scanner account gets the partner's home with no money on it.
 */
@Component({
  selector: 'app-staff-home',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...STAFF_UI, StaffLoginsCardComponent, NotUpdatedComponent, DueTicketBoxesComponent, ScanSummaryComponent],
  templateUrl: './staff-home.component.html'
})
export class StaffHomeComponent implements OnInit, OnDestroy {
  private readonly api = inject(StaffAnalyticsService);
  private readonly config = inject(ConfigureService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  readonly needsDates = inject(NeedsDatesApi);

  readonly companyId = this.config.vendorId();
  readonly isVendor = isPartnerAccount(this.config.userRoles(), this.companyId);
  readonly canScan = this.config.userPermissions().includes('Permissions.Scanner.View');
  readonly canBookings = this.config.userPermissions().includes('Permissions.Booking.View');
  /** The company's money is not for its scanner account. */
  readonly gate = isGateAccount(this.isVendor, this.config.userPermissions());
  readonly username = this.config.UserName() ?? '';
  /** 21 Dec 2026: the restaurants walkthrough video for the admin, on the Partners site. */
  readonly guideVideoUrl = 'https://partners.trips.eg/guide/restaurants-admin.mp4';

  period: RangeKey = 'month';
  readonly overview = new CardData<Overview>();
  readonly monthly = new CardData<SeriesPoint[]>();
  readonly modules = new CardData<ModuleStat[]>();
  readonly top = new CardData<Ranked[]>();
  readonly daily = new CardData<SeriesPoint[]>();
  readonly vendorHome = new CardData<VendorHome>();
  today = '';

  readonly moduleOf = moduleOf;
  readonly fmtNum = fmtNum;
  readonly fmtCompact = fmtCompact;

  ngOnInit(): void {
    this.setToday();
    this.translate.onLangChange.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.setToday());
    this.load();
    if (!this.isVendor) this.needsDates.loadCount();
  }

  setPeriod(p: RangeKey): void {
    if (p === this.period) return;
    this.period = p;
    this.load();
  }

  load(): void {
    if (this.isVendor) {
      this.vendorHome.load('home|vendor', () =>
        forkJoin({
          today: this.api.overview(presetRange('today')),
          month: this.api.overview(presetRange('month')),
          departures: this.api.departuresToday()
        })
      );
      return;
    }
    this.overview.load(`home|overview|${this.period}`, () => this.api.overview(presetRange(this.period)));
    this.loadMonthly();
    this.loadModules();
    this.loadTop();
    // The tiles' small lines: the last 14 days whatever the period; without them the tiles still show
    const now = new Date();
    const twoWeeks = { key: this.period, from: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13), to: now };
    this.daily.load('home|daily', () => this.api.series(twoWeeks, 'day'));
  }

  readonly retryMonthly = () => this.loadMonthly();
  readonly retryModules = () => this.loadModules();
  readonly retryTop = () => this.loadTop();

  loadMonthly(): void {
    const now = new Date();
    const year = { key: this.period, from: new Date(now.getFullYear() - 1, now.getMonth(), 1), to: now };
    this.monthly.load('home|monthly', () => this.api.series(year, 'month'));
  }

  loadModules(): void {
    this.modules.load(`home|modules|${this.period}`, () => this.api.modules(presetRange(this.period)));
  }

  loadTop(): void {
    this.top.load(`home|top|${this.period}`, () => this.api.ranking(presetRange(this.period), 'top', 5));
  }

  ngOnDestroy(): void {
    for (const card of [this.overview, this.monthly, this.modules, this.top, this.daily, this.vendorHome]) card.destroy();
  }

  private setToday(): void {
    const ar = this.translate.currentLang === 'ar';
    this.today = new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  }

  kpi(o: Overview | undefined, key: string) {
    return o?.kpis?.find((k) => k.key === key);
  }

  spark(points: SeriesPoint[] | null | undefined, field: 'bookings' | 'revenue'): number[] {
    return (points ?? []).map((p) => p[field]);
  }

  labels(points: SeriesPoint[] | null | undefined): string[] {
    return (points ?? []).map((p) => p.label);
  }

  get travellers(): number {
    return (this.vendorHome.value?.departures ?? []).reduce((a, d) => a + (d.travellers || 0), 0);
  }

  get shareParts() {
    return (this.modules.value ?? []).map((m) => ({ label: moduleOf(m.module).key, value: m.revenue, color: moduleOf(m.module).color }));
  }
}
