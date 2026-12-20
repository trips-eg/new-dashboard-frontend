import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { PillSwitchComponent } from '../ui/controls';
import { P, StaffSession } from '../core/session';
import { Tone } from '../core/enums';
import { apiDate, fmtDateTime, fmtNum, parseDate } from '../core/format';
import { BarsComponent, KpiTileComponent, ShareBarComponent } from 'src/app/demo/pages/staff-analytics/staff-ui';
import { BASE, SHARED_STYLES, TogetherTabsComponent } from './together.component';
import { COMPANY_REQUEST_STATUSES, TogetherAnalytics, TogetherAnalyticsDay, TogetherApi, TogetherCompanyRequest } from './together-api';

/**
 * Trips Together (6 Dec 2026): «تحليلات الجروبات», how groups bring bookings and what they cost us, and
 * «طلبات الشركات», the «جروب شركة أو جامعة؟» requests the team answers. Both are tabs next to the other Together pages.
 */

/** Whole pounds with separators and «ج». */
function money(text: StaffText, v: number | null | undefined): string {
  return `${fmtNum(Math.round(Number(v) || 0))} ${text.tr('TOGETHER.egp')}`;
}

/** The share of [part] in [whole] as "42%" (— when there is no whole). */
function pct(part: number | null | undefined, whole: number | null | undefined): string {
  const w = Number(whole) || 0;
  if (!w) return '—';
  return `${fmtNum(Math.round(((Number(part) || 0) / w) * 1000) / 10)}%`;
}

// ======================================================================================================
// a/more/together/analytics: «تحليلات الجروبات»
// ======================================================================================================

type DayMetric = 'groups' | 'joined' | 'bookings' | 'revenue';

@Component({
  selector: 'ts-together-analytics',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, ...KIT, PillSwitchComponent, KpiTileComponent, BarsComponent, ShareBarComponent, TogetherTabsComponent],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'TOGETHER.analyticsTitle' | translate" [subtitle]="'TOGETHER.analyticsSubtitle' | translate"></ts-appbar>
      <ts-together-tabs></ts-together-tabs>

      <div class="tg-bar">
        <ts-pill-switch [items]="ranges" [selected]="range" (selectedChange)="setRange($event)"></ts-pill-switch>
        <ng-container *ngIf="range === 'custom'">
          <label class="ts-field"><span>{{ 'TOGETHER.from' | translate }}</span><input class="form-control" type="date" [(ngModel)]="from" (change)="load()" /></label>
          <label class="ts-field"><span>{{ 'TOGETHER.to' | translate }}</span><input class="form-control" type="date" [(ngModel)]="to" (change)="load()" /></label>
        </ng-container>
      </div>

      <ts-loading *ngIf="!a && !error"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="a">
        <div class="ts-kpi-grid">
          <ts-kpi icon="ti ti-users-group" [label]="'TOGETHER.anGroups' | translate" [value]="n(a.groups)"></ts-kpi>
          <ts-kpi icon="ti ti-ticket" tone="success" [label]="'TOGETHER.anGroupsBooked' | translate" [value]="n(a.groupsThatBooked)" [footnote]="'TOGETHER.anOfGroups' | translate: { p: percent(a.bookedPercent) }"></ts-kpi>
          <ts-kpi icon="ti ti-receipt" tone="info" [label]="'TOGETHER.anBookings' | translate" [value]="n(a.bookings)"></ts-kpi>
          <ts-kpi icon="ti ti-user" [label]="'TOGETHER.anPeople' | translate" [value]="n(a.people)" [footnote]="'TOGETHER.anAvgPeople' | translate: { n: n(a.averagePeople) }"></ts-kpi>
          <ts-kpi icon="ti ti-cash" tone="revenue" [label]="'TOGETHER.anRevenue' | translate" [value]="egp(a.revenue)"></ts-kpi>
          <ts-kpi icon="ti ti-coins" [tone]="a.netCommission < 0 ? 'expense' : 'success'" [label]="'TOGETHER.anNetCommission' | translate" [value]="egp(a.netCommission)" [footnote]="'TOGETHER.anOfCommission' | translate: { v: egp(a.commission) }"></ts-kpi>
        </div>

        <div class="tg-grid">
          <ts-card [title]="'TOGETHER.anFunnel' | translate" icon="ti ti-filter">
            <div class="tg-funnel">
              <div class="tg-funnel__row" *ngFor="let s of funnel">
                <span class="tg-funnel__label">{{ s.label | translate }}</span>
                <span class="tg-funnel__track"><span class="tg-funnel__bar" [style.width.%]="s.width" [style.background]="s.color"></span></span>
                <b class="tg-funnel__n">{{ n(s.value) }}</b>
                <small class="tg-funnel__p">{{ s.share }}</small>
              </div>
            </div>
            <p class="tg-note">{{ 'TOGETHER.anFunnelNote' | translate }}</p>
          </ts-card>

          <ts-card [title]="'TOGETHER.anCameIn' | translate" icon="ti ti-door-enter">
            <div class="tg-facts">
              <div><span>{{ 'TOGETHER.anJoined' | translate }}</span><b>{{ n(a.joined) }}</b></div>
              <div><span>{{ 'TOGETHER.anJoinedLink' | translate }}</span><b>{{ n(a.joinedFromLink) }}</b></div>
              <div><span>{{ 'TOGETHER.anJoinedPhone' | translate }}</span><b>{{ n(a.joinedFromPhone) }}</b></div>
              <div><span>{{ 'TOGETHER.anPhoneInvites' | translate }}</span><b>{{ 'TOGETHER.anSentAccepted' | translate: { sent: n(a.phoneInvites), ok: n(a.phoneInvitesAccepted), p: share(a.phoneInvitesAccepted, a.phoneInvites) } }}</b></div>
              <div><span>{{ 'TOGETHER.anLinkOpens' | translate }}</span><b>{{ n(a.linkOpens) }}</b></div>
            </div>
            <ts-share-bar *ngIf="a.linkOpens" [parts]="opens"></ts-share-bar>
            <h4 class="tg-sub">{{ 'TOGETHER.anNewCustomers' | translate }}</h4>
            <div class="tg-facts">
              <div><span>{{ 'TOGETHER.anNewMade' | translate }}</span><b>{{ n(a.newCustomers) }}</b></div>
              <div><span>{{ 'TOGETHER.anNewBooked' | translate }}</span><b>{{ n(a.newCustomersBooked) }} <small>({{ share(a.newCustomersBooked, a.newCustomers) }})</small></b></div>
              <div><span>{{ 'TOGETHER.anNewRevenue' | translate }}</span><b>{{ egp(a.newCustomersRevenue) }}</b></div>
            </div>
            <p class="tg-note">{{ 'TOGETHER.anNewNote' | translate }}</p>
          </ts-card>
        </div>

        <ts-card [title]="'TOGETHER.anMoney' | translate" icon="ti ti-report-money">
          <div class="tg-money">
            <div class="tg-money__row"><span>{{ 'TOGETHER.anRevenue' | translate }}</span><b>{{ egp(a.revenue) }}</b></div>
            <div class="tg-money__row is-main"><span>{{ 'TOGETHER.anCommission' | translate }}</span><b>{{ egp(a.commission) }}</b></div>
            <div class="tg-money__row is-minus" *ngFor="let m of minus"><span>− {{ m.label | translate }}</span><b>{{ egp(m.value) }}</b></div>
            <div class="tg-money__row is-total" [class.is-neg]="a.netCommission < 0"><span>= {{ 'TOGETHER.anNetCommission' | translate }}</span><b>{{ egp(a.netCommission) }}</b></div>
          </div>
          <p class="tg-note">{{ 'TOGETHER.anMoneyNote' | translate }}</p>
        </ts-card>

        <ts-card [title]="'TOGETHER.anByType' | translate" icon="ti ti-category">
          <ts-empty *ngIf="!a.byType.length" icon="ti ti-category" [message]="'TOGETHER.anNothing' | translate"></ts-empty>
          <div class="tg-table-wrap" *ngIf="a.byType.length">
            <table class="tg-table">
              <thead>
                <tr>
                  <th>{{ 'TOGETHER.colType' | translate }}</th>
                  <th>{{ 'TOGETHER.anBookings' | translate }}</th>
                  <th>{{ 'TOGETHER.anPeople' | translate }}</th>
                  <th>{{ 'TOGETHER.anRevenue' | translate }}</th>
                  <th>{{ 'TOGETHER.anCommission' | translate }}</th>
                  <th>{{ 'TOGETHER.anDiscounts' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let t of a.byType">
                  <td><strong>{{ typeLabel(t.itemType) }}</strong></td>
                  <td>{{ n(t.bookings) }}</td>
                  <td>{{ n(t.people) }}</td>
                  <td class="tg-nowrap">{{ egp(t.revenue) }}</td>
                  <td class="tg-nowrap">{{ egp(t.commission) }}</td>
                  <td class="tg-nowrap">{{ egp(t.discounts) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </ts-card>

        <ts-card [title]="'TOGETHER.anIdeas' | translate" [subtitle]="'TOGETHER.anIdeasNote' | translate" icon="ti ti-bulb">
          <ts-empty *ngIf="!a.ideas.length" icon="ti ti-bulb" [message]="'TOGETHER.anNothing' | translate"></ts-empty>
          <div class="tg-table-wrap" *ngIf="a.ideas.length">
            <table class="tg-table">
              <thead>
                <tr>
                  <th>{{ 'TOGETHER.anIdea' | translate }}</th>
                  <th>{{ 'TOGETHER.anBookings' | translate }}</th>
                  <th>{{ 'TOGETHER.anRevenue' | translate }}</th>
                  <th>{{ 'TOGETHER.anCost' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let i of a.ideas">
                  <td><strong>{{ ideaLabel(i.kind) }}</strong></td>
                  <td>{{ n(i.bookings) }}</td>
                  <td class="tg-nowrap">{{ egp(i.revenue) }}</td>
                  <td class="tg-nowrap">{{ egp(i.cost) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </ts-card>

        <div class="tg-grid">
          <ts-card [title]="'TOGETHER.anTopItems' | translate" icon="ti ti-map-pin">
            <ts-empty *ngIf="!a.topItems.length" icon="ti ti-map-pin" [message]="'TOGETHER.anNothing' | translate"></ts-empty>
            <div class="tg-table-wrap" *ngIf="a.topItems.length">
              <table class="tg-table">
                <thead>
                  <tr>
                    <th>{{ 'TOGETHER.colItem' | translate }}</th>
                    <th>{{ 'TOGETHER.anBookings' | translate }}</th>
                    <th>{{ 'TOGETHER.anPeople' | translate }}</th>
                    <th>{{ 'TOGETHER.anRevenue' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let it of a.topItems">
                    <td>{{ it.name || '#' + it.itemId }}<small>{{ 'TOGETHER.type_' + it.itemType | translate }} · #{{ it.itemId }}</small></td>
                    <td>{{ n(it.bookings) }}</td>
                    <td>{{ n(it.people) }}</td>
                    <td class="tg-nowrap">{{ egp(it.revenue) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </ts-card>

          <ts-card [title]="'TOGETHER.anTopGroups' | translate" icon="ti ti-users-group">
            <ts-empty *ngIf="!a.topGroups.length" icon="ti ti-users-group" [message]="'TOGETHER.anNothing' | translate"></ts-empty>
            <div class="tg-table-wrap" *ngIf="a.topGroups.length">
              <table class="tg-table">
                <thead>
                  <tr>
                    <th>{{ 'TOGETHER.colGroup' | translate }}</th>
                    <th>{{ 'TOGETHER.colMembers' | translate }}</th>
                    <th>{{ 'TOGETHER.anBookings' | translate }}</th>
                    <th>{{ 'TOGETHER.anPeople' | translate }}</th>
                    <th>{{ 'TOGETHER.anRevenue' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let g of a.topGroups">
                    <td>
                      <a *ngIf="canModerate; else plain" class="tg-link" [routerLink]="base + '/groups/' + g.groupId">{{ g.title || '#' + g.groupId }}</a>
                      <ng-template #plain><strong>{{ g.title || '#' + g.groupId }}</strong></ng-template>
                      <small>#{{ g.groupId }}</small>
                    </td>
                    <td>{{ n(g.members) }}</td>
                    <td>{{ n(g.bookings) }}</td>
                    <td>{{ n(g.people) }}</td>
                    <td class="tg-nowrap">{{ egp(g.revenue) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </ts-card>
        </div>

        <ts-card [title]="'TOGETHER.anDays' | translate" icon="ti ti-chart-bar">
          <ts-pill-switch [items]="metrics" [selected]="metric" (selectedChange)="metric = $any($event)"></ts-pill-switch>
          <ts-bars class="tg-days-chart" [values]="dayValues" [labels]="dayLabels" [color]="metric === 'revenue' ? 'var(--ts-ok-ink, #157a47)' : 'var(--ts-blue)'"></ts-bars>
          <details class="tg-days-table" *ngIf="a.days.length">
            <summary>{{ 'TOGETHER.anDaysTable' | translate }}</summary>
            <div class="tg-table-wrap">
              <table class="tg-table">
                <thead>
                  <tr>
                    <th>{{ 'TOGETHER.anDay' | translate }}</th>
                    <th>{{ 'TOGETHER.anGroups' | translate }}</th>
                    <th>{{ 'TOGETHER.anJoined' | translate }}</th>
                    <th>{{ 'TOGETHER.anBookings' | translate }}</th>
                    <th>{{ 'TOGETHER.anRevenue' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let d of a.days">
                    <td class="tg-nowrap">{{ dayLabel(d) }}</td>
                    <td>{{ n(d.groups) }}</td>
                    <td>{{ n(d.joined) }}</td>
                    <td>{{ n(d.bookings) }}</td>
                    <td class="tg-nowrap">{{ egp(d.revenue) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </ts-card>

        <a class="tg-banner tg-banner--info" [routerLink]="base + '/companies'">
          <i class="ti ti-building" aria-hidden="true"></i>
          <span>{{ 'TOGETHER.anCompanies' | translate: { n: n(a.companyRequests), fresh: n(a.companyRequestsNew) } }}</span>
        </a>
      </ng-container>
    </div>
  `,
  styles: [
    SHARED_STYLES,
    `
      .tg-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(340px, 100%), 1fr)); gap: 0 16px; }
      .ts-kpi-grid { margin-bottom: 14px; }
      .tg-funnel { display: flex; flex-direction: column; gap: 12px; }
      .tg-funnel__row { display: grid; grid-template-columns: minmax(110px, 30%) 1fr auto 52px; gap: 10px; align-items: center; font-size: 13.5px; }
      .tg-funnel__label { color: var(--ts-ink-muted); }
      .tg-funnel__track { height: 14px; border-radius: 7px; background: var(--ts-subtle); overflow: hidden; }
      .tg-funnel__bar { display: block; height: 100%; border-radius: 7px; min-width: 3px; }
      .tg-funnel__n { font-family: var(--ts-font-latin); }
      .tg-funnel__p { color: var(--ts-ink-faint); text-align: end; font-family: var(--ts-font-latin); }
      .tg-facts { display: grid; gap: 2px; margin-bottom: 10px; }
      .tg-facts div { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; border-bottom: 1px dashed var(--ts-line-table); font-size: 13.5px; }
      .tg-facts div:last-child { border-bottom: 0; }
      .tg-facts span { color: var(--ts-ink-muted); }
      .tg-facts small { color: var(--ts-ink-faint); font-weight: 500; }
      .tg-sub { margin: 14px 0 4px; font-size: 13.5px; font-weight: 700; }
      .tg-money { display: flex; flex-direction: column; max-width: 520px; }
      .tg-money__row { display: flex; justify-content: space-between; gap: 12px; padding: 8px 2px; border-bottom: 1px solid var(--ts-line-table); font-size: 14px; }
      .tg-money__row b { font-family: var(--ts-font-latin); white-space: nowrap; }
      .tg-money__row.is-main b { color: var(--ts-ink); }
      .tg-money__row.is-minus span, .tg-money__row.is-minus b { color: var(--ts-danger-ink); }
      .tg-money__row.is-total { border-bottom: 0; border-top: 2px solid var(--ts-line); font-weight: 700; font-size: 15px; }
      .tg-money__row.is-total b { color: var(--ts-ok-ink, #157a47); }
      .tg-money__row.is-total.is-neg b { color: var(--ts-danger-ink); }
      .tg-days-chart { display: block; margin-top: 12px; }
      .tg-days-table { margin-top: 12px; }
      .tg-days-table summary { cursor: pointer; color: var(--ts-blue); font-weight: 600; font-size: 13.5px; margin-bottom: 8px; }
      .tg-banner--info { background: var(--ts-selected); color: var(--ts-ink); border: 1px solid var(--ts-line); text-decoration: none; margin-top: 14px; }
    `
  ]
})
export class TogetherAnalyticsComponent implements OnInit {
  private readonly api = inject(TogetherApi);
  private readonly text = inject(StaffText);
  private readonly session = inject(StaffSession);
  readonly base = BASE;
  a: TogetherAnalytics | null = null;
  error: unknown = null;
  range = '30';
  from = '';
  to = '';
  metric: DayMetric = 'bookings';

  get ranges(): { key: string; label: string }[] {
    return [
      { key: '7', label: this.text.tr('TOGETHER.range7') },
      { key: '30', label: this.text.tr('TOGETHER.range30') },
      { key: '90', label: this.text.tr('TOGETHER.range90') },
      { key: 'custom', label: this.text.tr('TOGETHER.rangeCustom') }
    ];
  }

  get metrics(): { key: string; label: string }[] {
    return (['bookings', 'revenue', 'groups', 'joined'] as DayMetric[]).map((k) => ({ key: k, label: this.text.tr('TOGETHER.anMetric_' + k) }));
  }

  get canModerate(): boolean {
    return this.session.can(P.togetherModerate);
  }

  ngOnInit(): void {
    this.setDays(29);
    this.load();
  }

  private setDays(days: number): void {
    const today = new Date();
    this.to = apiDate(today);
    this.from = apiDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - days));
  }

  setRange(key: string): void {
    this.range = key;
    const days = key === '7' ? 6 : key === '30' ? 29 : key === '90' ? 89 : null;
    if (days != null) this.setDays(days);
    this.load();
  }

  load(): void {
    this.error = null;
    this.a = null;
    this.api.analytics(this.from || null, this.to || null).subscribe({
      next: (a) => {
        this.a = a;
        this.api.newCompanies.set(a.companyRequestsNew ?? null);
      },
      error: (e) => (this.error = e)
    });
  }

  /** groups → with friends → booked, each as a share of all the groups. */
  get funnel(): { label: string; value: number; width: number; share: string; color: string }[] {
    const a = this.a;
    if (!a) return [];
    const top = Math.max(a.groups, 1);
    return [
      { label: 'TOGETHER.anGroups', value: a.groups, color: 'var(--ts-navy)' },
      { label: 'TOGETHER.anWithFriends', value: a.groupsWithFriends, color: 'var(--ts-blue)' },
      { label: 'TOGETHER.anGroupsBooked', value: a.groupsThatBooked, color: 'var(--ts-ok-ink, #157a47)' }
    ].map((s) => ({ ...s, width: Math.min(100, (s.value / top) * 100), share: pct(s.value, a.groups) }));
  }

  get opens(): { label: string; value: number; color: string }[] {
    const a = this.a;
    if (!a) return [];
    return [
      { label: 'TOGETHER.anAndroid', value: a.linkOpensAndroid, color: '#3ddc84' },
      { label: 'TOGETHER.anIphone', value: a.linkOpensIphone, color: 'var(--ts-navy)' },
      { label: 'TOGETHER.anOther', value: a.linkOpensOther, color: 'var(--ts-ink-faint)' }
    ];
  }

  get minus(): { label: string; value: number }[] {
    const a = this.a;
    if (!a) return [];
    return [
      { label: 'TOGETHER.anDiscounts', value: a.discounts },
      { label: 'TOGETHER.anCreditsPaid', value: a.creditsPaid },
      { label: 'TOGETHER.anCreditsPending', value: a.creditsPending },
      { label: 'TOGETHER.anGifts', value: a.gifts },
      { label: 'TOGETHER.anChallengePrizes', value: a.challengePrizes }
    ];
  }

  get dayValues(): number[] {
    return (this.a?.days ?? []).map((d) => Number(d[this.metric]) || 0);
  }

  get dayLabels(): string[] {
    return (this.a?.days ?? []).map((d) => this.dayLabel(d));
  }

  dayLabel(d: TogetherAnalyticsDay): string {
    const x = parseDate(d.date);
    return x ? `${x.getDate()}/${x.getMonth() + 1}` : String(d.date ?? '');
  }

  typeLabel(t: string): string {
    const key = 'TOGETHER.anType_' + t;
    const v = this.text.tr(key);
    return v === key ? t : v;
  }

  ideaLabel(kind: string): string {
    const key = 'TOGETHER.anIdea_' + kind;
    const v = this.text.tr(key);
    return v === key ? kind : v;
  }

  n(v: number | null | undefined): string {
    return fmtNum(v == null ? 0 : Math.round(v * 10) / 10);
  }

  egp(v: number | null | undefined): string {
    return money(this.text, v);
  }

  percent(v: number | null | undefined): string {
    return `${fmtNum(Math.round((Number(v) || 0) * 10) / 10)}%`;
  }

  share(part: number | null | undefined, whole: number | null | undefined): string {
    return pct(part, whole);
  }
}

// ======================================================================================================
// a/more/together/companies: «طلبات الشركات»
// ======================================================================================================

/** A request's status and the team's note as being edited. */
type Draft = { status: string; staffNote: string; busy: boolean };

@Component({
  selector: 'ts-together-companies',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, ...KIT, PillSwitchComponent, TogetherTabsComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'TOGETHER.companiesTitle' | translate" [subtitle]="'TOGETHER.companiesSubtitle' | translate"></ts-appbar>
      <ts-together-tabs></ts-together-tabs>

      <div *ngIf="companyOff" class="tg-banner tg-banner--warn">
        <i class="ti ti-power" aria-hidden="true"></i>
        <span>
          {{ 'TOGETHER.companiesOff' | translate }}
          <a *ngIf="canSettings" [routerLink]="base + '/settings'">{{ 'TOGETHER.offBannerLink' | translate }}</a>
        </span>
      </div>

      <div class="tg-bar">
        <ts-pill-switch [items]="filters" [selected]="status" (selectedChange)="status = $event; load()"></ts-pill-switch>
      </div>

      <ts-loading *ngIf="!rows && !error"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="rows">
        <ts-empty *ngIf="!rows.length" icon="ti ti-building" [message]="'TOGETHER.companiesNone' | translate"></ts-empty>
        <div class="tg-table-wrap" *ngIf="rows.length">
          <table class="tg-table tg-cr">
            <thead>
              <tr>
                <th>{{ 'TOGETHER.crCompany' | translate }}</th>
                <th>{{ 'TOGETHER.crCustomer' | translate }}</th>
                <th>{{ 'TOGETHER.crPhone' | translate }}</th>
                <th>{{ 'TOGETHER.crPeople' | translate }}</th>
                <th>{{ 'TOGETHER.crWhen' | translate }}</th>
                <th>{{ 'TOGETHER.colItem' | translate }}</th>
                <th>{{ 'TOGETHER.crNotes' | translate }}</th>
                <th>{{ 'TOGETHER.crCreated' | translate }}</th>
                <th>{{ 'TOGETHER.colStatus' | translate }}</th>
                <th>{{ 'TOGETHER.crStaffNote' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of rows; trackBy: byId" [class.is-new]="r.status === 'new'">
                <td>
                  <strong>{{ r.company || '—' }}</strong>
                  <small>{{ 'TOGETHER.crContact' | translate }}: {{ r.contactName || '—' }}</small>
                </td>
                <td>{{ r.customerName || '—' }}<small>#{{ r.userId }}</small></td>
                <td class="tg-nowrap"><a *ngIf="r.phone; else noPhone" class="tg-link" [href]="'tel:' + r.phone" dir="ltr">{{ r.phone }}</a><ng-template #noPhone>—</ng-template></td>
                <td>{{ r.people }}</td>
                <td>{{ r.when || '—' }}</td>
                <td>
                  {{ r.itemName || '—' }}
                  <small *ngIf="r.itemType">{{ 'TOGETHER.type_' + r.itemType | translate }}<ng-container *ngIf="r.itemId"> · #{{ r.itemId }}</ng-container></small>
                </td>
                <td class="tg-cr__notes">{{ r.notes || '—' }}</td>
                <td class="tg-nowrap">{{ dt(r.createdAt) }}</td>
                <td class="tg-cr__status">
                  <select class="form-select form-select-sm" [attr.aria-label]="'TOGETHER.colStatus' | translate" [disabled]="!canModerate || d(r).busy" [(ngModel)]="d(r).status">
                    <option *ngFor="let s of statuses" [value]="s">{{ 'TOGETHER.cr_' + s | translate }}</option>
                  </select>
                  <ts-pill [tone]="tone(r.status)">{{ 'TOGETHER.cr_' + r.status | translate }}</ts-pill>
                  <small *ngIf="r.handledAt">{{ 'TOGETHER.crHandled' | translate: { when: dt(r.handledAt) } }}</small>
                </td>
                <td class="tg-cr__note">
                  <textarea class="form-control form-control-sm" rows="2" [attr.aria-label]="'TOGETHER.crStaffNote' | translate" [readonly]="!canModerate" [(ngModel)]="d(r).staffNote"></textarea>
                  <button *ngIf="canModerate" type="button" class="btn btn-sm btn-primary" [disabled]="d(r).busy || !changed(r)" (click)="save(r)">
                    <i *ngIf="d(r).busy" class="pi pi-spin pi-spinner"></i>{{ 'APP.save' | translate }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="tg-note">{{ 'TOGETHER.companiesNote' | translate }}</p>
      </ng-container>
    </div>
  `,
  styles: [
    SHARED_STYLES,
    `
      .tg-cr tr.is-new td { background: var(--ts-selected); }
      .tg-cr__notes { min-width: 160px; max-width: 260px; white-space: pre-wrap; }
      .tg-cr__status { min-width: 150px; }
      .tg-cr__status select { margin-bottom: 6px; }
      .tg-cr__note { min-width: 200px; }
      .tg-cr__note textarea { margin-bottom: 6px; }
    `
  ]
})
export class TogetherCompaniesComponent implements OnInit {
  private readonly api = inject(TogetherApi);
  private readonly text = inject(StaffText);
  private readonly session = inject(StaffSession);
  readonly base = BASE;
  readonly statuses = COMPANY_REQUEST_STATUSES;
  /** '' = all. */
  status = '';
  rows: TogetherCompanyRequest[] | null = null;
  error: unknown = null;
  /** The idea is off in the settings: the app doesn't show the form. */
  companyOff = false;
  private drafts = new Map<number, Draft>();

  get filters(): { key: string; label: string }[] {
    return [{ key: '', label: this.text.tr('TOGETHER.cr_all') }, ...COMPANY_REQUEST_STATUSES.map((s) => ({ key: s, label: this.text.tr('TOGETHER.cr_' + s) }))];
  }

  get canModerate(): boolean {
    return this.session.can(P.togetherModerate);
  }

  get canSettings(): boolean {
    return this.session.can(P.togetherSettings);
  }

  ngOnInit(): void {
    this.load();
    this.api.settings().subscribe({ next: (s) => (this.companyOff = !s.companyOn), error: () => (this.companyOff = false) });
  }

  load(): void {
    this.error = null;
    this.rows = null;
    const status = this.status;
    this.api.companyRequests(status || null).subscribe({
      next: (r) => {
        this.rows = r;
        this.drafts.clear();
        if (!status) this.api.newCompanies.set(r.filter((x) => x.status === 'new').length);
        else if (status === 'new') this.api.newCompanies.set(r.length);
      },
      error: (e) => (this.error = e)
    });
  }

  byId(_: number, r: TogetherCompanyRequest): number {
    return r.id;
  }

  d(r: TogetherCompanyRequest): Draft {
    let x = this.drafts.get(r.id);
    if (!x) {
      x = { status: r.status, staffNote: r.staffNote ?? '', busy: false };
      this.drafts.set(r.id, x);
    }
    return x;
  }

  changed(r: TogetherCompanyRequest): boolean {
    const x = this.d(r);
    return x.status !== r.status || x.staffNote.trim() !== (r.staffNote ?? '').trim();
  }

  async save(r: TogetherCompanyRequest): Promise<void> {
    const x = this.d(r);
    if (!this.canModerate || x.busy) return;
    x.busy = true;
    try {
      const saved = await firstValueFrom(this.api.updateCompanyRequest(r.id, { status: x.status, staffNote: x.staffNote.trim() || null }));
      const fresh = this.api.newCompanies();
      if (fresh != null) this.api.newCompanies.set(Math.max(0, fresh + (saved.status === 'new' ? 1 : 0) - (r.status === 'new' ? 1 : 0)));
      if (this.rows) {
        // a row that no longer matches the filter leaves the list
        this.rows = this.status && saved.status !== this.status ? this.rows.filter((y) => y.id !== r.id) : this.rows.map((y) => (y.id === r.id ? saved : y));
      }
      this.drafts.delete(r.id);
      this.text.showDone();
    } catch (e) {
      x.busy = false;
      this.text.showError(e);
    }
  }

  tone(s: string): Tone {
    return s === 'new' ? 'info' : s === 'contacted' ? 'pending' : s === 'booked' ? 'ok' : 'neutral';
  }

  dt(v: string | null | undefined): string {
    return fmtDateTime(v, this.text.arabic);
  }
}
