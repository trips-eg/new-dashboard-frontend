import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, Subscription, debounceTime, firstValueFrom } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { PillSwitchComponent, SwitchRowComponent } from '../ui/controls';
import { StaffDialogs } from '../ui/dialogs';
import { P, StaffSession } from '../core/session';
import { ApiPage } from '../core/query';
import { mediaUrl } from '../core/staff-http';
import { Tone } from '../core/enums';
import { apiDate, fmtDate, fmtDateTime, fmtNum, parseDate } from '../core/format';
import { FieldComponent } from '../forms/form-kit';
import { KpiTileComponent } from 'src/app/demo/pages/staff-analytics/staff-ui';
import {
  TogetherApi,
  TogetherAuditRow,
  TogetherGroup,
  TogetherGroupRow,
  TogetherMember,
  TogetherMessage,
  TogetherReport,
  TogetherResolveAction,
  TogetherSettings,
  TogetherDiscountTier,
  TogetherAiUsage,
  TOGETHER_AI_MODELS,
  TOGETHER_CARD_PLACES,
  TogetherCardPlace,
  TogetherStats
} from './together-api';
import { IdeasForm, TogetherIdeasComponent, ideasBody, ideasForm } from './together-ideas';

/** One kind's group discount as typed: the first level and the levels above it. */
type OfferRule = { on: boolean; people: string; percent: string; tiers: { people: string; percent: string }[] };

/**
 * Trips Together for Trips' team (1 Dec 2026): customer group chats to plan a trip with friends. The numbers, the
 * groups, one group's page with its members, plan, reports and messages, the reports queue, the settings (the on/off
 * switch) and the audit log. Opening a group and every action on it is logged by the backend.
 */

export const BASE = '/a/more/together';

export const SHARED_STYLES = `
  .tg-tabs { display: flex; gap: 4px; overflow-x: auto; margin: 0 0 14px; padding: 4px; border-radius: 14px; background: var(--ts-surface); border: 1px solid var(--ts-line); scrollbar-width: none; }
  .tg-tabs a { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 10px; color: var(--ts-ink-muted); font-weight: 600; font-size: 13.5px; white-space: nowrap; text-decoration: none; }
  .tg-tabs a:hover { background: var(--ts-hover); color: var(--ts-ink); }
  .tg-tabs a.is-active { background: var(--ts-selected); color: var(--ts-ink); }
  .tg-badge { min-width: 20px; padding: 0 6px; border-radius: 999px; background: var(--ts-danger); color: #fff; font-size: 11.5px; line-height: 20px; text-align: center; }
  .tg-badge--new { background: var(--ts-blue, #1f6feb); }
  .tg-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; margin-bottom: 12px; }
  .tg-bar .ts-field { margin: 0; min-width: 150px; }
  .tg-bar .tg-grow { flex: 1 1 240px; }
  .tg-note { font-size: 12.5px; color: var(--ts-ink-faint); margin: 8px 2px; }
  .tg-note--warn { color: var(--ts-danger, #c0392b); }
  .tg-table-wrap { overflow-x: auto; background: var(--ts-surface); border: 1px solid var(--ts-line); border-radius: 14px; }
  .tg-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  .tg-table th { text-align: start; font-weight: 600; font-size: 12.5px; color: var(--ts-ink-muted); background: var(--ts-subtle); padding: 10px 12px; border-bottom: 1px solid var(--ts-line); white-space: nowrap; }
  .tg-table td { padding: 10px 12px; border-bottom: 1px solid var(--ts-line-table); vertical-align: middle; }
  .tg-table tr:last-child td { border-bottom: 0; }
  .tg-table tr.is-reported td { background: var(--ts-danger-soft); }
  .tg-table td small { display: block; color: var(--ts-ink-faint); font-size: 12px; }
  .tg-nowrap { white-space: nowrap; }
  .tg-link { color: var(--ts-blue); font-weight: 600; cursor: pointer; background: none; border: 0; padding: 0; text-decoration: none; }
  .tg-link:hover { text-decoration: underline; }
  .tg-link--danger { color: var(--ts-danger-ink); }
  .tg-link + .tg-link { margin-inline-start: 12px; }
  .tg-pager { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 10px 2px; font-size: 13px; color: var(--ts-ink-muted); }
  .tg-pager div { display: flex; gap: 6px; }
  .tg-banner { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: 14px; margin-bottom: 12px; font-size: 13.5px; }
  .tg-banner--warn { background: var(--ts-pend-bg); color: var(--ts-pend-ink); border: 1px solid var(--ts-pend-line); }
  .tg-banner--danger { background: var(--ts-danger-soft); color: var(--ts-danger-ink); border: 1px solid var(--ts-danger-line); }
  .tg-banner i { font-size: 18px; margin-top: 1px; }
  .tg-banner a { font-weight: 600; }
`;

/** Tone of a group status pill. */
function statusTone(s: string | null | undefined): Tone {
  return s === 'closed' ? 'danger' : s === 'booked' ? 'ok' : 'info';
}

/** The sub-pages of Trips Together (numbers, groups, reports, audit, settings). */
@Component({
  selector: 'ts-together-tabs',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="tg-tabs" [attr.aria-label]="'TOGETHER.title' | translate">
      <a [routerLink]="base" routerLinkActive="is-active" [routerLinkActiveOptions]="{ exact: true }">{{ 'TOGETHER.tabNumbers' | translate }}</a>
      <a [routerLink]="base + '/groups'" routerLinkActive="is-active">{{ 'TOGETHER.tabGroups' | translate }}</a>
      <a [routerLink]="base + '/reports'" routerLinkActive="is-active">
        {{ 'TOGETHER.tabReports' | translate }}<span *ngIf="openReports" class="tg-badge">{{ openReports }}</span>
      </a>
      <a [routerLink]="base + '/analytics'" routerLinkActive="is-active">{{ 'TOGETHER.tabAnalytics' | translate }}</a>
      <a [routerLink]="base + '/companies'" routerLinkActive="is-active">
        {{ 'TOGETHER.tabCompanies' | translate }}<span *ngIf="api.newCompanies() as n" class="tg-badge tg-badge--new" [title]="'TOGETHER.cr_new' | translate">{{ n }}</span>
      </a>
      <a [routerLink]="base + '/audit'" routerLinkActive="is-active">{{ 'TOGETHER.tabAudit' | translate }}</a>
      <a *ngIf="canSettings" [routerLink]="base + '/settings'" routerLinkActive="is-active">{{ 'TOGETHER.tabSettings' | translate }}</a>
    </nav>
  `,
  styles: [SHARED_STYLES]
})
export class TogetherTabsComponent implements OnInit {
  private readonly session = inject(StaffSession);
  readonly base = BASE;
  @Input() openReports: number | null = null;
  /** The «جديد» company requests count (fetched once, then kept fresh by the analytics and company-requests pages). */
  readonly api = inject(TogetherApi);
  ngOnInit(): void {
    this.api.loadNewCompanies();
  }
  get canSettings(): boolean {
    return this.session.can(P.togetherSettings);
  }
}

// ======================================================================================================
// One report, with the team's decision (used by the reports queue and the group page)
// ======================================================================================================

@Component({
  selector: 'ts-together-report',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT],
  template: `
    <div class="tg-report" [class.is-open]="r.status === 'open'">
      <div class="tg-report__head">
        <ts-pill [tone]="r.status === 'open' ? 'danger' : r.status === 'resolved' ? 'ok' : 'neutral'">{{ 'TOGETHER.report_' + r.status | translate }}</ts-pill>
        <strong>{{ 'TOGETHER.reason_' + r.reason | translate }}</strong>
        <ts-tag *ngIf="r.byFilter" tone="info" icon="ti ti-sparkles">{{ 'TOGETHER.byFilter' | translate }}</ts-tag>
        <span class="ts-muted">· {{ dt(r.createdAt) }}</span>
        <span class="tg-report__grow"></span>
        <a *ngIf="showGroup && canModerate" class="tg-link" [routerLink]="base + '/groups/' + r.groupId">{{ r.groupTitle }}</a>
        <span *ngIf="showGroup && !canModerate">{{ r.groupTitle }}</span>
      </div>
      <p class="tg-report__line">{{ 'TOGETHER.reportedBy' | translate: { name: r.byFilter ? ('TOGETHER.filterName' | translate) : r.reporterName } }}<ng-container *ngIf="r.byFilter && r.note"> · {{ r.note }}</ng-container></p>
      <p *ngIf="r.byFilter && r.status === 'open'" class="tg-report__line ts-muted">{{ 'TOGETHER.filterDismissHint' | translate }}</p>
      <blockquote *ngIf="r.messageId; else wholeGroup" class="tg-report__msg">
        <small>{{ 'TOGETHER.messageBy' | translate: { name: r.messageSenderName || '—' } }}</small>
        <a *ngIf="mediaUrl(r.messageImageUrl) as src" class="tg-pic" [href]="src" target="_blank" rel="noopener"><img [src]="src" [alt]="'SUPPORT.photo' | translate" loading="lazy" /></a>
        <span *ngIf="r.messageText || !r.messageImageUrl">{{ r.messageText || '—' }}</span>
      </blockquote>
      <ng-template #wholeGroup><p class="tg-report__line">{{ 'TOGETHER.wholeGroup' | translate }}</p></ng-template>
      <p *ngIf="r.note" class="tg-report__line">{{ 'TOGETHER.reportNote' | translate }} «{{ r.note }}»</p>
      <div class="tg-report__acts" *ngIf="r.status === 'open' && canModerate">
        <button *ngIf="r.messageId" type="button" class="btn btn-sm btn-outline-secondary" [disabled]="busy" (click)="act('hide_message')">{{ 'TOGETHER.act_hide_message' | translate }}</button>
        <button *ngIf="r.messageSenderUserId" type="button" class="btn btn-sm btn-outline-secondary" [disabled]="busy" (click)="act('remove_member')">{{ 'TOGETHER.act_remove_member' | translate }}</button>
        <button *ngIf="r.messageSenderUserId" type="button" class="btn btn-sm btn-outline-danger" [disabled]="busy" (click)="act('block_account')">{{ 'TOGETHER.act_block_account' | translate }}</button>
        <button type="button" class="btn btn-sm btn-outline-danger" [disabled]="busy" (click)="act('close_group')">{{ 'TOGETHER.act_close_group' | translate }}</button>
        <button type="button" class="btn btn-sm btn-secondary" [disabled]="busy" (click)="act('dismiss')">{{ 'TOGETHER.act_dismiss' | translate }}</button>
      </div>
    </div>
  `,
  styles: [
    SHARED_STYLES,
    `
      .tg-pic { display: block; margin: 4px 0; }
      .tg-pic img { max-width: 240px; max-height: 240px; border-radius: 10px; object-fit: contain; }
      .tg-report { padding: 12px 0; border-bottom: 1px solid var(--ts-line-table); }
      .tg-report:last-child { border-bottom: 0; }
      .tg-report__head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .tg-report__grow { flex: 1; }
      .tg-report__line { margin: 6px 0 0; font-size: 13px; color: var(--ts-ink-muted); }
      .tg-report__msg { margin: 8px 0 0; padding: 8px 12px; border-inline-start: 3px solid var(--ts-danger-line); background: var(--ts-subtle); border-radius: 8px; display: flex; flex-direction: column; gap: 2px; white-space: pre-wrap; }
      .tg-report__msg small { color: var(--ts-ink-faint); }
      .tg-report__acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
    `
  ]
})
export class TogetherReportComponent {
  private readonly api = inject(TogetherApi);
  private readonly text = inject(StaffText);
  private readonly dialogs = inject(StaffDialogs);
  private readonly session = inject(StaffSession);
  readonly base = BASE;
  readonly mediaUrl = mediaUrl;
  @Input({ required: true }) r!: TogetherReport;
  @Input() showGroup = true;
  /** The group after the decision (the queue reloads, the group page shows it). */
  @Output() resolved = new EventEmitter<TogetherGroup>();
  busy = false;

  get canModerate(): boolean {
    return this.session.can(P.togetherModerate);
  }

  dt(v: string | null | undefined): string {
    return fmtDateTime(v, this.text.arabic);
  }

  async act(action: TogetherResolveAction): Promise<void> {
    const name = this.r.messageSenderName || '—';
    let reason: string | null = null;
    if (action === 'close_group') {
      reason = await this.dialogs.ask({
        title: this.text.tr('TOGETHER.closeTitle'),
        label: this.text.tr('TOGETHER.closeReason'),
        initial: this.text.tr('TOGETHER.closeDefault'),
        required: false,
        lines: 3
      });
      if (reason === null) return;
    } else {
      const ok = await this.dialogs.confirm({
        title: this.text.tr('TOGETHER.act_' + action),
        message: this.text.tr('TOGETHER.q_' + action, { name }),
        confirm: this.text.tr('TOGETHER.act_' + action),
        danger: action !== 'dismiss'
      });
      if (!ok) return;
    }
    this.busy = true;
    try {
      const g = await firstValueFrom(this.api.resolve(this.r.id, action, reason || null));
      this.text.showDone(this.text.tr('TOGETHER.resolvedDone'));
      this.resolved.emit(g);
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }
}

// ======================================================================================================
// a/more/together: the numbers
// ======================================================================================================

@Component({
  selector: 'ts-together-overview',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, ...KIT, PillSwitchComponent, KpiTileComponent, TogetherTabsComponent, TogetherReportComponent],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'TOGETHER.title' | translate" [subtitle]="'TOGETHER.subtitle' | translate"></ts-appbar>
      <ts-together-tabs [openReports]="stats?.openReports ?? null"></ts-together-tabs>

      <div *ngIf="settings && !settings.enabled" class="tg-banner tg-banner--warn">
        <i class="ti ti-power" aria-hidden="true"></i>
        <span>
          {{ 'TOGETHER.offBanner' | translate }}
          <a *ngIf="canSettings" [routerLink]="base + '/settings'">{{ 'TOGETHER.offBannerLink' | translate }}</a>
        </span>
      </div>

      <div class="tg-bar">
        <ts-pill-switch [items]="ranges" [selected]="range" (selectedChange)="setRange($event)"></ts-pill-switch>
        <ng-container *ngIf="range === 'custom'">
          <label class="ts-field"><span>{{ 'TOGETHER.from' | translate }}</span><input class="form-control" type="date" [(ngModel)]="from" (change)="load()" /></label>
          <label class="ts-field"><span>{{ 'TOGETHER.to' | translate }}</span><input class="form-control" type="date" [(ngModel)]="to" (change)="load()" /></label>
        </ng-container>
      </div>

      <ts-loading *ngIf="!stats && !error"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="stats as s">
        <div class="ts-kpi-grid">
          <a class="tg-tile" [routerLink]="base + '/groups'"><ts-kpi icon="ti ti-users-group" [label]="'TOGETHER.statGroups' | translate" [value]="n(s.groups)"></ts-kpi></a>
          <a class="tg-tile" [routerLink]="base + '/groups'" [queryParams]="{ status: 'active' }"><ts-kpi icon="ti ti-message-circle" tone="info" [label]="'TOGETHER.statActive' | translate" [value]="n(s.activeGroups)"></ts-kpi></a>
          <a class="tg-tile" [routerLink]="base + '/groups'" [queryParams]="{ status: 'booked' }"><ts-kpi icon="ti ti-ticket" tone="success" [label]="'TOGETHER.statBooked' | translate" [value]="n(s.bookedGroups)"></ts-kpi></a>
          <a class="tg-tile" [routerLink]="base + '/groups'" [queryParams]="{ status: 'closed' }"><ts-kpi icon="ti ti-lock" tone="inactive" [label]="'TOGETHER.statClosed' | translate" [value]="n(s.closedGroups)"></ts-kpi></a>
          <ts-kpi icon="ti ti-messages" [label]="'TOGETHER.statMessages' | translate" [value]="n(s.messages)"></ts-kpi>
          <ts-kpi icon="ti ti-user-plus" [label]="'TOGETHER.statAvgMembers' | translate" [value]="n(s.averageMembers)"></ts-kpi>
          <ts-kpi icon="ti ti-link" [label]="'TOGETHER.statJoinLink' | translate" [value]="n(s.joinedFromLink)"></ts-kpi>
          <ts-kpi icon="ti ti-phone" [label]="'TOGETHER.statJoinPhone' | translate" [value]="n(s.joinedFromPhone)"></ts-kpi>
          <ts-kpi icon="ti ti-send" [label]="'TOGETHER.statPhoneInvites' | translate" [value]="n(s.phoneInvites)"></ts-kpi>
          <a class="tg-tile" [routerLink]="base + '/reports'"><ts-kpi icon="ti ti-flag" [tone]="s.openReports ? 'expense' : 'neutral'" [label]="'TOGETHER.statOpenReports' | translate" [value]="n(s.openReports)"></ts-kpi></a>
          <ts-kpi icon="ti ti-receipt" tone="revenue" [label]="'TOGETHER.statBookings' | translate" [value]="n(s.bookings)" [footnote]="egp(s.bookingsTotal)"></ts-kpi>
        </div>
        <p class="tg-note">{{ 'TOGETHER.statsNote' | translate }}</p>
      </ng-container>

      <ts-card [title]="'TOGETHER.findGroupTitle' | translate" icon="ti ti-search">
        <form class="tg-bar" (ngSubmit)="find()">
          <input class="form-control tg-grow" type="search" name="q" [(ngModel)]="q" [placeholder]="'TOGETHER.findGroupHint' | translate" />
          <button type="submit" class="btn btn-primary">{{ 'TOGETHER.find' | translate }}</button>
        </form>
        <p class="tg-note">{{ 'TOGETHER.moderateNote' | translate }}</p>
      </ts-card>

      <ts-card [title]="'TOGETHER.latestReports' | translate" icon="ti ti-flag">
        <a card-action class="tg-link" [routerLink]="base + '/reports'">{{ 'TOGETHER.allReports' | translate }}</a>
        <ts-error *ngIf="reportsError" [error]="reportsError" (retry)="loadReports()"></ts-error>
        <p *ngIf="reports && !reports.length" class="ts-muted">{{ 'TOGETHER.noOpenReports' | translate }}</p>
        <ts-together-report *ngFor="let r of reports ?? []" [r]="r" (resolved)="loadReports(); load()"></ts-together-report>
      </ts-card>
    </div>
  `,
  styles: [SHARED_STYLES, `.tg-tile { display: block; color: inherit; text-decoration: none; } .tg-tile ts-kpi { display: block; height: 100%; }`]
})
export class TogetherOverviewComponent implements OnInit {
  private readonly api = inject(TogetherApi);
  private readonly text = inject(StaffText);
  private readonly router = inject(Router);
  private readonly session = inject(StaffSession);
  readonly base = BASE;
  stats: TogetherStats | null = null;
  settings: TogetherSettings | null = null;
  reports: TogetherReport[] | null = null;
  error: unknown = null;
  reportsError: unknown = null;
  range = '30';
  from = '';
  to = '';
  q = '';

  get ranges(): { key: string; label: string }[] {
    return [
      { key: 'today', label: this.text.tr('TOGETHER.rangeToday') },
      { key: '7', label: this.text.tr('TOGETHER.range7') },
      { key: '30', label: this.text.tr('TOGETHER.range30') },
      { key: 'custom', label: this.text.tr('TOGETHER.rangeCustom') }
    ];
  }

  get canSettings(): boolean {
    return this.session.can(P.togetherSettings);
  }

  ngOnInit(): void {
    const today = new Date();
    this.to = apiDate(today);
    this.from = apiDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29));
    this.load();
    this.loadReports();
    this.api.settings().subscribe({ next: (s) => (this.settings = s), error: () => (this.settings = null) });
  }

  setRange(key: string): void {
    this.range = key;
    const today = new Date();
    const days = key === 'today' ? 0 : key === '7' ? 6 : key === '30' ? 29 : null;
    if (days != null) {
      this.to = apiDate(today);
      this.from = apiDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - days));
    }
    this.load();
  }

  load(): void {
    this.error = null;
    this.stats = null;
    this.api.stats(this.from || null, this.to || null).subscribe({ next: (s) => (this.stats = s), error: (e) => (this.error = e) });
  }

  loadReports(): void {
    this.reportsError = null;
    this.api.reports('open').subscribe({ next: (r) => (this.reports = r.slice(0, 3)), error: (e) => (this.reportsError = e) });
  }

  find(): void {
    this.router.navigate([BASE + '/groups'], { queryParams: { q: this.q.trim() || null } });
  }

  n(v: number | null | undefined): string {
    return fmtNum(v);
  }

  egp(v: number | null | undefined): string {
    return `${fmtNum(v ?? 0)} ${this.text.tr('APP.egp')}`;
  }
}

// ======================================================================================================
// a/more/together/groups: search, filters and the paged table (reported first)
// ======================================================================================================

@Component({
  selector: 'ts-together-groups',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, ...KIT, TogetherTabsComponent],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'TOGETHER.groupsTitle' | translate"></ts-appbar>
      <ts-together-tabs></ts-together-tabs>

      <div class="tg-bar">
        <label class="ts-field tg-grow">
          <span>{{ 'APP.search' | translate }}</span>
          <input class="form-control" type="search" [(ngModel)]="q" (ngModelChange)="typed$.next()" [placeholder]="'TOGETHER.findGroupHint' | translate" />
        </label>
        <label class="ts-field">
          <span>{{ 'TOGETHER.colStatus' | translate }}</span>
          <select class="form-select" [(ngModel)]="status" (ngModelChange)="search()">
            <option value="">{{ 'TOGETHER.statusAll' | translate }}</option>
            <option *ngFor="let s of statuses" [value]="s">{{ 'TOGETHER.status_' + s | translate }}</option>
          </select>
        </label>
        <label class="ts-field">
          <span>{{ 'TOGETHER.colType' | translate }}</span>
          <select class="form-select" [(ngModel)]="itemType" (ngModelChange)="search()">
            <option value="">{{ 'TOGETHER.typeAll' | translate }}</option>
            <option *ngFor="let t of types" [value]="t">{{ 'TOGETHER.type_' + t | translate }}</option>
          </select>
        </label>
        <label class="ts-field"><span>{{ 'TOGETHER.createdFrom' | translate }}</span><input class="form-control" type="date" [(ngModel)]="from" (change)="search()" /></label>
        <label class="ts-field"><span>{{ 'TOGETHER.to' | translate }}</span><input class="form-control" type="date" [(ngModel)]="to" (change)="search()" /></label>
      </div>

      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ts-loading *ngIf="loading && !page"></ts-loading>
      <ng-container *ngIf="page as p">
        <ts-empty *ngIf="!p.data.length" icon="ti ti-users-group" [message]="'TOGETHER.noGroups' | translate"></ts-empty>
        <div class="tg-table-wrap" *ngIf="p.data.length">
          <table class="tg-table">
            <thead>
              <tr>
                <th>{{ 'TOGETHER.colGroup' | translate }}</th>
                <th>{{ 'TOGETHER.colOwner' | translate }}</th>
                <th>{{ 'TOGETHER.colMembers' | translate }}</th>
                <th>{{ 'TOGETHER.colItem' | translate }}</th>
                <th>{{ 'TOGETHER.colStatus' | translate }}</th>
                <th>{{ 'TOGETHER.colReports' | translate }}</th>
                <th>{{ 'TOGETHER.colLastActivity' | translate }}</th>
                <th>{{ 'TOGETHER.colActions' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let g of p.data" [class.is-reported]="g.openReports > 0">
                <td>
                  <a *ngIf="canModerate; else plainTitle" class="tg-link" [routerLink]="base + '/groups/' + g.id">{{ g.title }}</a>
                  <ng-template #plainTitle><strong>{{ g.title }}</strong></ng-template>
                  <small>#{{ g.id }} · {{ d(g.createdAt) }}</small>
                </td>
                <td>{{ g.ownerName }}</td>
                <td>{{ g.membersCount }}</td>
                <td>
                  {{ g.itemName || '—' }}
                  <small *ngIf="g.itemType">{{ 'TOGETHER.type_' + g.itemType | translate }}</small>
                </td>
                <td><ts-pill [tone]="tone(g.status)">{{ 'TOGETHER.status_' + g.status | translate }}</ts-pill></td>
                <td>
                  <ts-pill *ngIf="g.openReports; else noRep" tone="danger">{{ g.openReports }}</ts-pill>
                  <ng-template #noRep><span class="ts-muted">—</span></ng-template>
                </td>
                <td class="tg-nowrap">{{ dt(g.lastMessageAt || g.createdAt) }}</td>
                <td class="tg-nowrap">
                  <ng-container *ngIf="canModerate; else viewOnly">
                    <a class="tg-link" [routerLink]="base + '/groups/' + g.id">{{ (g.openReports ? 'TOGETHER.review' : 'TOGETHER.open') | translate }}</a>
                    <button *ngIf="g.status !== 'closed'" type="button" class="tg-link tg-link--danger" (click)="close(g)">{{ 'TOGETHER.close' | translate }}</button>
                    <button *ngIf="g.status === 'closed'" type="button" class="tg-link" (click)="reopen(g)">{{ 'TOGETHER.reopen' | translate }}</button>
                  </ng-container>
                  <ng-template #viewOnly><span class="ts-muted">—</span></ng-template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="tg-pager" *ngIf="p.count > 0">
          <span>{{ 'TOGETHER.pageOf' | translate: { from: firstRow(p), to: lastRow(p), count: n(p.count) } }}</span>
          <div>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="loading || pageIndex <= 1" (click)="go(pageIndex - 1)">{{ 'TOGETHER.prev' | translate }}</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="loading || lastRow(p) >= p.count" (click)="go(pageIndex + 1)">{{ 'TOGETHER.next' | translate }}</button>
          </div>
        </div>
      </ng-container>
      <p class="tg-note">{{ (canModerate ? 'TOGETHER.moderateNote' : 'TOGETHER.needsModerate') | translate }}</p>
    </div>
  `,
  styles: [SHARED_STYLES]
})
export class TogetherGroupsComponent implements OnInit, OnDestroy {
  private readonly api = inject(TogetherApi);
  private readonly text = inject(StaffText);
  private readonly dialogs = inject(StaffDialogs);
  private readonly session = inject(StaffSession);
  private readonly route = inject(ActivatedRoute);
  readonly base = BASE;
  readonly statuses = ['reported', 'active', 'booked', 'closed'];
  readonly types = ['trip', 'picnic', 'religion'];
  readonly typed$ = new Subject<void>();
  private sub?: Subscription;
  q = '';
  status = '';
  itemType = '';
  from = '';
  to = '';
  pageIndex = 1;
  readonly pageSize = 20;
  page: ApiPage<TogetherGroupRow> | null = null;
  loading = false;
  error: unknown = null;
  private seq = 0;

  get canModerate(): boolean {
    return this.session.can(P.togetherModerate);
  }

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    this.q = qp.get('q') ?? '';
    this.status = qp.get('status') ?? '';
    this.itemType = qp.get('itemType') ?? '';
    this.sub = this.typed$.pipe(debounceTime(400)).subscribe(() => this.search());
    this.load();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  search(): void {
    this.pageIndex = 1;
    this.load();
  }

  go(i: number): void {
    this.pageIndex = Math.max(1, i);
    this.load();
  }

  load(): void {
    const seq = ++this.seq;
    this.loading = true;
    this.error = null;
    this.api
      .groups({
        q: this.q.trim() || null,
        status: this.status || null,
        itemType: this.itemType || null,
        from: this.from || null,
        to: this.to || null,
        pageIndex: this.pageIndex,
        pageSize: this.pageSize
      })
      .subscribe({
        next: (p) => {
          if (seq !== this.seq) return;
          this.page = p;
          this.loading = false;
        },
        error: (e) => {
          if (seq !== this.seq) return;
          this.error = e;
          this.loading = false;
        }
      });
  }

  async close(g: TogetherGroupRow): Promise<void> {
    const reason = await this.dialogs.ask({
      title: this.text.tr('TOGETHER.closeTitle') + ' · ' + g.title,
      label: this.text.tr('TOGETHER.closeReason'),
      initial: this.text.tr('TOGETHER.closeDefault'),
      required: false,
      lines: 3
    });
    if (reason === null) return;
    try {
      await firstValueFrom(this.api.close(g.id, reason || null));
      this.text.showDone(this.text.tr('TOGETHER.closedDone'));
      this.load();
    } catch (e) {
      this.text.showError(e);
    }
  }

  async reopen(g: TogetherGroupRow): Promise<void> {
    const ok = await this.dialogs.confirm({
      title: this.text.tr('TOGETHER.reopen') + ' · ' + g.title,
      message: this.text.tr('TOGETHER.reopenQ'),
      confirm: this.text.tr('TOGETHER.reopen')
    });
    if (!ok) return;
    try {
      await firstValueFrom(this.api.reopen(g.id));
      this.text.showDone(this.text.tr('TOGETHER.reopenedDone'));
      this.load();
    } catch (e) {
      this.text.showError(e);
    }
  }

  tone(s: string): Tone {
    return statusTone(s);
  }

  firstRow(p: ApiPage<unknown>): number {
    return p.count ? (this.pageIndex - 1) * this.pageSize + 1 : 0;
  }

  lastRow(p: ApiPage<unknown>): number {
    return (this.pageIndex - 1) * this.pageSize + p.data.length;
  }

  n(v: number): string {
    return fmtNum(v);
  }

  d(v: string | null | undefined): string {
    return fmtDate(v, this.text.arabic);
  }

  dt(v: string | null | undefined): string {
    return fmtDateTime(v, this.text.arabic);
  }
}

// ======================================================================================================
// a/more/together/groups/:id: one group (Moderate; the backend logs the opening)
// ======================================================================================================

@Component({
  selector: 'ts-together-group',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, ...KIT, TogetherTabsComponent, TogetherReportComponent],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="g?.group.title || ('TOGETHER.groupTitle' | translate)" [subtitle]="g ? '#' + g.group.id : null"></ts-appbar>
      <ts-together-tabs></ts-together-tabs>
      <ts-loading *ngIf="!g && !error"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>

      <ng-container *ngIf="g as x">
        <div *ngIf="x.group.status === 'closed'" class="tg-banner tg-banner--danger">
          <i class="ti ti-lock" aria-hidden="true"></i>
          <span>
            <strong>{{ 'TOGETHER.closedBanner' | translate }}</strong> {{ x.closedReason || '—' }}
            <small *ngIf="x.closedAt" class="d-block">{{ 'TOGETHER.closedAt' | translate: { date: dt(x.closedAt) } }}</small>
          </span>
        </div>

        <ts-card>
          <div class="tg-head">
            <ts-pill [tone]="tone(x.group.status)">{{ 'TOGETHER.status_' + x.group.status | translate }}</ts-pill>
            <ts-pill *ngIf="x.group.openReports" tone="danger">{{ 'TOGETHER.openReportsN' | translate: { n: x.group.openReports } }}</ts-pill>
          </div>
          <div class="tg-facts">
            <div><span>{{ 'TOGETHER.colOwner' | translate }}</span><b>{{ x.group.ownerName }}</b></div>
            <div><span>{{ 'TOGETHER.colItem' | translate }}</span><b>{{ x.item?.name || x.group.itemName || ('TOGETHER.noItem' | translate) }}<ng-container *ngIf="x.group.itemType"> · {{ 'TOGETHER.type_' + x.group.itemType | translate }}</ng-container></b></div>
            <div><span>{{ 'TOGETHER.created' | translate }}</span><b>{{ dt(x.group.createdAt) }}</b></div>
            <div><span>{{ 'TOGETHER.colLastActivity' | translate }}</span><b>{{ dt(x.group.lastMessageAt || x.group.createdAt) }}</b></div>
            <div><span>{{ 'TOGETHER.messagesCount' | translate }}</span><b>{{ n(x.messagesCount) }}</b></div>
            <div><span>{{ 'TOGETHER.aiGroup' | translate }}</span><b>{{ 'TOGETHER.aiRepliesCost' | translate: { n: n(x.aiReplies || 0), cost: usd(x.aiCostUsd || 0) } }}</b></div>
            <div><span>{{ 'TOGETHER.colMembers' | translate }}</span><b>{{ n(x.group.membersCount) }}</b></div>
            <div>
              <span>{{ 'TOGETHER.inviteCode' | translate }}</span>
              <b>{{ x.inviteCode }} · {{ (inviteLive(x) ? 'TOGETHER.inviteUntil' : 'TOGETHER.inviteExpired') | translate: { date: dt(x.inviteExpiresAt) } }}</b>
            </div>
            <div><span>{{ 'TOGETHER.assistant' | translate }}</span><b>{{ (x.group.assistantEnabled ? 'TOGETHER.on' : 'TOGETHER.off') | translate }}</b></div>
          </div>
        </ts-card>

        <div class="tg-cols">
          <div class="tg-col">
            <!-- members -->
            <ts-card [title]="'TOGETHER.membersN' | translate: { n: x.members.length }" icon="ti ti-users">
              <p *ngIf="!x.members.length" class="ts-muted">{{ 'TOGETHER.noMembers' | translate }}</p>
              <div class="tg-member" *ngFor="let m of x.members">
                <ts-avatar [name]="m.name" [size]="36"></ts-avatar>
                <div class="tg-member__body">
                  <strong>{{ m.name }}</strong>
                  <ts-tag *ngIf="m.isOwner" tone="gold" icon="ti ti-crown">{{ 'TOGETHER.owner' | translate }}</ts-tag>
                  <ts-tag *ngIf="m.accountBlocked" tone="danger" icon="ti ti-ban">{{ 'TOGETHER.accountBlocked' | translate }}</ts-tag>
                  <ts-tag *ngIf="m.writeBlockedUntil" tone="danger" icon="ti ti-message-off">{{ 'TOGETHER.writeBlocked' | translate: { when: dt(m.writeBlockedUntil) } }}</ts-tag>
                  <small>
                    <span dir="ltr">{{ m.phone || '—' }}</span> · {{ 'TOGETHER.joined_' + m.joinedFrom | translate }} · {{ d(m.joinedAt) }}
                    <ng-container *ngIf="m.hiddenFromAssistant"> · {{ 'TOGETHER.hiddenFromAssistant' | translate }}</ng-container>
                  </small>
                </div>
                <div class="tg-member__acts">
                  <button *ngIf="!m.isOwner" type="button" class="tg-link" [disabled]="busy" (click)="makeOwner(m)">{{ 'TOGETHER.makeOwner' | translate }}</button>
                  <button type="button" class="tg-link tg-link--danger" [disabled]="busy" (click)="removeMember(m)">{{ 'TOGETHER.removeMember' | translate }}</button>
                </div>
              </div>
            </ts-card>

            <!-- plan -->
            <ts-card [title]="'TOGETHER.plan' | translate" icon="ti ti-calculator">
              <p *ngIf="!x.plan" class="ts-muted">{{ 'TOGETHER.noPlan' | translate }}</p>
              <ng-container *ngIf="x.plan as pl">
                <div class="tg-facts">
                  <div><span>{{ 'TOGETHER.colItem' | translate }}</span><b>{{ pl.item?.name || '—' }}</b></div>
                  <div><span>{{ 'TOGETHER.colStatus' | translate }}</span><b>{{ 'TOGETHER.plan_' + pl.status | translate }}</b></div>
                  <div><span>{{ 'TOGETHER.people' | translate }}</span><b>{{ 'TOGETHER.adultsChildren' | translate: { a: pl.adults, c: pl.children } }}</b></div>
                  <div><span>{{ 'TOGETHER.prices' | translate }}</span><b>{{ egp(pl.adultPrice) }} / {{ egp(pl.childPrice) }}</b></div>
                  <div><span>{{ 'TOGETHER.total' | translate }}</span><b>{{ egp(pl.total) }}</b></div>
                  <div><span>{{ 'TOGETHER.payer' | translate }}</span><b>{{ pl.payerName || '—' }}</b></div>
                  <div *ngIf="pl.bookingId"><span>{{ 'TOGETHER.booking' | translate }}</span><b><a class="tg-link" [routerLink]="'/a/bookings/' + pl.bookingId">#{{ pl.bookingId }}</a></b></div>
                </div>
                <div class="tg-table-wrap tg-mt" *ngIf="pl.parts.length">
                  <table class="tg-table">
                    <thead>
                      <tr>
                        <th>{{ 'TOGETHER.member' | translate }}</th>
                        <th>{{ 'TOGETHER.people' | translate }}</th>
                        <th>{{ 'TOGETHER.share' | translate }}</th>
                        <th>{{ 'TOGETHER.paidBack' | translate }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr *ngFor="let p of pl.parts">
                        <td>{{ p.name }}</td>
                        <td>{{ 'TOGETHER.adultsChildren' | translate: { a: p.adults, c: p.children } }}</td>
                        <td>{{ egp(p.amount) }}</td>
                        <td>{{ (p.settled ? 'APP.yes' : 'APP.no') | translate }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </ng-container>
            </ts-card>

            <!-- reports -->
            <ts-card [title]="'TOGETHER.reportsN' | translate: { n: x.reports.length }" icon="ti ti-flag">
              <p *ngIf="!x.reports.length" class="ts-muted">{{ 'TOGETHER.noReports' | translate }}</p>
              <ts-together-report *ngFor="let r of x.reports" [r]="r" [showGroup]="false" (resolved)="applied($event); reloadMessages()"></ts-together-report>
            </ts-card>
          </div>

          <div class="tg-col">
            <!-- actions -->
            <ts-card [title]="'TOGETHER.actions' | translate" icon="ti ti-adjustments">
              <div class="tg-acts">
                <button type="button" class="btn btn-outline-secondary" [disabled]="busy" (click)="setAssistant(!x.group.assistantEnabled)">
                  <i class="ti ti-robot"></i> {{ (x.group.assistantEnabled ? 'TOGETHER.assistantOffBtn' : 'TOGETHER.assistantOnBtn') | translate }}
                </button>
                <button type="button" class="btn btn-outline-secondary" [disabled]="busy || !inviteLive(x)" (click)="revoke()"><i class="ti ti-link-off"></i> {{ 'TOGETHER.revoke' | translate }}</button>
                <button *ngIf="x.group.status !== 'closed'" type="button" class="btn btn-outline-danger" [disabled]="busy" (click)="close()"><i class="ti ti-lock"></i> {{ 'TOGETHER.closeTitle' | translate }}</button>
                <button *ngIf="x.group.status === 'closed'" type="button" class="btn btn-outline-secondary" [disabled]="busy" (click)="reopen()"><i class="ti ti-lock-open"></i> {{ 'TOGETHER.reopen' | translate }}</button>
                <button type="button" class="btn btn-outline-danger" [disabled]="busy" (click)="remove()"><i class="ti ti-trash"></i> {{ 'TOGETHER.deleteTitle' | translate }}</button>
                <a class="btn btn-outline-secondary" [routerLink]="base + '/audit'" [queryParams]="{ groupId: x.group.id }"><i class="ti ti-history"></i> {{ 'TOGETHER.auditForGroup' | translate }}</a>
              </div>
              <label class="ts-field tg-mt">
                <span>{{ 'TOGETHER.staffMessage' | translate }}</span>
                <textarea class="form-control" rows="3" maxlength="2000" [(ngModel)]="staffText"></textarea>
              </label>
              <div class="tg-send">
                <small class="ts-muted">{{ 'TOGETHER.staffMessageHint' | translate }}</small>
                <button type="button" class="btn btn-primary" [disabled]="busy || !staffText.trim()" (click)="send()"><i class="ti ti-send"></i> {{ 'TOGETHER.send' | translate }}</button>
              </div>
              <p class="tg-note">{{ 'TOGETHER.actionsNote' | translate }}</p>
            </ts-card>

            <!-- messages (read-only) -->
            <ts-card [title]="'TOGETHER.messages' | translate" [subtitle]="'TOGETHER.messagesNote' | translate" icon="ti ti-messages">
              <button card-action type="button" class="tg-link" [disabled]="msgLoading" (click)="newer()"><i class="ti ti-refresh"></i> {{ 'TOGETHER.refresh' | translate }}</button>
              <ts-error *ngIf="msgError" [error]="msgError" (retry)="reloadMessages()"></ts-error>
              <div class="tg-msgs">
                <button *ngIf="hasOlder" type="button" class="btn btn-sm btn-outline-secondary tg-older" [disabled]="msgLoading" (click)="older()">{{ 'TOGETHER.loadOlder' | translate }}</button>
                <ts-loading *ngIf="msgLoading && !messages.length"></ts-loading>
                <p *ngIf="!msgLoading && !messages.length && !msgError" class="ts-muted">{{ 'TOGETHER.noMessages' | translate }}</p>
                <div *ngFor="let m of messages" class="tg-msg" [ngClass]="'is-' + m.sender" [class.is-removed]="m.removed" [class.is-reported]="reported.has(m.id)">
                  <div class="tg-msg__head">
                    <strong>{{ who(m) }}</strong>
                    <span class="ts-muted">{{ dt(m.createdAt) }}</span>
                    <ts-tag *ngIf="m.removed" tone="danger" icon="ti ti-eye-off">{{ (m.removedBy === 'filter' ? 'TOGETHER.removedByFilter' : 'TOGETHER.removed') | translate }}</ts-tag>
                    <ts-tag *ngIf="reported.has(m.id)" tone="danger" icon="ti ti-flag">{{ 'TOGETHER.reported' | translate }}</ts-tag>
                  </div>
                  <a *ngIf="mediaUrl(m.imageUrl) as src" class="tg-pic" [href]="src" target="_blank" rel="noopener"><img [src]="src" [alt]="'SUPPORT.photo' | translate" loading="lazy" /></a>
                  <div *ngIf="words(m) as w" class="tg-msg__text">{{ w }}</div>
                  <small *ngIf="m.filterReason" class="tg-msg__why">{{ m.filterReason }}</small>
                  <div *ngIf="m.item" class="tg-msg__card"><i class="ti ti-map-pin"></i> {{ m.item.name || '—' }}<ng-container *ngIf="m.item.price != null"> · {{ egp(m.item.price) }}</ng-container></div>
                  <div *ngIf="m.poll as poll" class="tg-msg__card">
                    <b><i class="ti ti-chart-bar"></i> {{ poll.question }}</b>
                    <span *ngFor="let o of poll.options">• {{ o.label || o.item?.name }} · {{ 'TOGETHER.votes' | translate: { n: o.votes } }}</span>
                  </div>
                  <div *ngIf="m.plan as pl" class="tg-msg__card"><i class="ti ti-calculator"></i> {{ pl.item?.name || '—' }} · {{ egp(pl.total) }} · {{ 'TOGETHER.plan_' + pl.status | translate }}</div>
                  <div *ngIf="!m.text && !m.item && !m.poll && !m.plan" class="tg-msg__text ts-muted">{{ 'TOGETHER.kind_' + m.kind | translate }}</div>
                </div>
              </div>
            </ts-card>
          </div>
        </div>
      </ng-container>
    </div>
  `,
  styles: [
    SHARED_STYLES,
    `
      .tg-head { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
      .tg-facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(200px, 100%), 1fr)); gap: 10px 18px; }
      .tg-facts div { display: flex; flex-direction: column; gap: 2px; }
      .tg-facts span { font-size: 12px; color: var(--ts-ink-faint); }
      .tg-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; align-items: start; }
      @media (max-width: 1100px) { .tg-cols { grid-template-columns: 1fr; } }
      .tg-col { display: flex; flex-direction: column; min-width: 0; }
      .tg-mt { margin-top: 12px; }
      .tg-member { display: flex; gap: 10px; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--ts-line-table); }
      .tg-member:last-child { border-bottom: 0; }
      .tg-member__body { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; }
      .tg-member__body small { flex-basis: 100%; color: var(--ts-ink-faint); }
      .tg-member__acts { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
      .tg-member__acts .tg-link + .tg-link { margin: 0; }
      .tg-acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
      .tg-send { display: flex; gap: 10px; align-items: center; justify-content: space-between; }
      .tg-pic { display: block; margin: 6px 0; }
      .tg-pic img { max-width: 260px; max-height: 260px; border-radius: 10px; object-fit: contain; }
      .tg-msgs { display: flex; flex-direction: column; gap: 8px; max-height: 640px; overflow-y: auto; padding: 2px; }
      .tg-older { align-self: center; }
      .tg-msg { padding: 8px 12px; border-radius: 12px; background: var(--ts-subtle); border: 1px solid var(--ts-line); }
      .tg-msg.is-staff { background: var(--ts-k4); border-color: transparent; }
      .tg-msg.is-assistant { background: var(--ts-k2); border-color: transparent; }
      .tg-msg.is-system { background: transparent; border-style: dashed; font-size: 12.5px; }
      .tg-msg.is-removed { border-color: var(--ts-danger-line); background: var(--ts-danger-soft); }
      .tg-msg.is-removed .tg-msg__text { text-decoration: line-through; opacity: 0.8; }
      .tg-msg__why { display: block; margin-top: 4px; color: var(--ts-danger-ink, #b42318); font-size: 12px; }
      .tg-msg.is-reported { box-shadow: inset 3px 0 0 var(--ts-danger); }
      .tg-msg__head { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; font-size: 12.5px; }
      .tg-msg__text { margin-top: 4px; white-space: pre-wrap; word-break: break-word; }
      .tg-msg__card { margin-top: 6px; padding: 6px 10px; border-radius: 8px; background: var(--ts-surface); display: flex; flex-direction: column; gap: 2px; font-size: 13px; }
    `
  ]
})
export class TogetherGroupComponent implements OnInit {
  readonly mediaUrl = mediaUrl;

  /** What the member wrote: a picture's `text` is only a note for older customer apps. */
  words(m: TogetherMessage): string {
    return (m.kind === 'image' ? m.caption : m.text) ?? '';
  }

  usd(v: number | null | undefined): string {
    return (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  private readonly api = inject(TogetherApi);
  private readonly text = inject(StaffText);
  private readonly dialogs = inject(StaffDialogs);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly base = BASE;
  id = 0;
  g: TogetherGroup | null = null;
  error: unknown = null;
  busy = false;
  staffText = '';
  messages: TogetherMessage[] = [];
  hasOlder = false;
  msgLoading = false;
  msgError: unknown = null;
  /** Messages with an open report, marked in the list. */
  reported = new Set<number>();
  private readonly pageSize = 50;

  ngOnInit(): void {
    this.id = Number(this.route.snapshot.paramMap.get('id')) || 0;
    this.load();
    this.reloadMessages();
  }

  load(): void {
    this.error = null;
    this.api.group(this.id).subscribe({ next: (g) => this.applied(g), error: (e) => (this.error = e) });
  }

  applied(g: TogetherGroup): void {
    this.g = g;
    this.reported = new Set(g.reports.filter((r) => r.status === 'open' && r.messageId).map((r) => r.messageId!));
  }

  reloadMessages(): void {
    this.msgLoading = true;
    this.msgError = null;
    this.api.messages(this.id, { pageSize: this.pageSize }).subscribe({
      next: (p) => {
        this.messages = p.messages;
        this.hasOlder = p.hasOlder;
        this.msgLoading = false;
      },
      error: (e) => {
        this.msgError = e;
        this.msgLoading = false;
      }
    });
  }

  older(): void {
    const first = this.messages[0];
    if (!first) return;
    this.msgLoading = true;
    this.api.messages(this.id, { beforeId: first.id, pageSize: this.pageSize }).subscribe({
      next: (p) => {
        const have = new Set(this.messages.map((m) => m.id));
        this.messages = [...p.messages.filter((m) => !have.has(m.id)), ...this.messages];
        this.hasOlder = p.hasOlder;
        this.msgLoading = false;
      },
      error: (e) => {
        this.text.showError(e);
        this.msgLoading = false;
      }
    });
  }

  /** New messages since the last one shown (and the group's header again). */
  newer(): void {
    const last = this.messages[this.messages.length - 1];
    if (!last) return this.reloadMessages();
    this.msgLoading = true;
    this.api.messages(this.id, { afterId: last.id, pageSize: this.pageSize }).subscribe({
      next: (p) => {
        const have = new Set(this.messages.map((m) => m.id));
        this.messages = [...this.messages, ...p.messages.filter((m) => !have.has(m.id))];
        this.msgLoading = false;
      },
      error: (e) => {
        this.text.showError(e);
        this.msgLoading = false;
      }
    });
  }

  private async run(call: () => Promise<TogetherGroup>, done: string): Promise<void> {
    this.busy = true;
    try {
      this.applied(await call());
      this.text.showDone(this.text.tr(done));
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }

  async setAssistant(on: boolean): Promise<void> {
    const ok = await this.dialogs.confirm({
      title: this.text.tr(on ? 'TOGETHER.assistantOnBtn' : 'TOGETHER.assistantOffBtn'),
      message: this.text.tr(on ? 'TOGETHER.assistantOnQ' : 'TOGETHER.assistantOffQ'),
      confirm: this.text.tr(on ? 'TOGETHER.turnOn' : 'TOGETHER.turnOff')
    });
    if (!ok) return;
    await this.run(() => firstValueFrom(this.api.assistant(this.id, on)), 'APP.saved');
  }

  async revoke(): Promise<void> {
    const ok = await this.dialogs.confirm({
      title: this.text.tr('TOGETHER.revoke'),
      message: this.text.tr('TOGETHER.revokeQ'),
      confirm: this.text.tr('TOGETHER.revoke'),
      danger: true
    });
    if (ok) await this.run(() => firstValueFrom(this.api.revokeInvite(this.id)), 'TOGETHER.revokedDone');
  }

  async close(): Promise<void> {
    const reason = await this.dialogs.ask({
      title: this.text.tr('TOGETHER.closeTitle'),
      label: this.text.tr('TOGETHER.closeReason'),
      initial: this.text.tr('TOGETHER.closeDefault'),
      required: false,
      lines: 3
    });
    if (reason === null) return;
    await this.run(() => firstValueFrom(this.api.close(this.id, reason || null)), 'TOGETHER.closedDone');
    this.reloadMessages();
  }

  async reopen(): Promise<void> {
    const ok = await this.dialogs.confirm({ title: this.text.tr('TOGETHER.reopen'), message: this.text.tr('TOGETHER.reopenQ'), confirm: this.text.tr('TOGETHER.reopen') });
    if (!ok) return;
    await this.run(() => firstValueFrom(this.api.reopen(this.id)), 'TOGETHER.reopenedDone');
    this.reloadMessages();
  }

  async remove(): Promise<void> {
    const ok = await this.dialogs.confirm({
      title: this.text.tr('TOGETHER.deleteTitle'),
      message: this.text.tr('TOGETHER.deleteQ'),
      confirm: this.text.tr('TOGETHER.deleteTitle'),
      danger: true
    });
    if (!ok) return;
    this.busy = true;
    try {
      await firstValueFrom(this.api.delete(this.id));
      this.text.showDone(this.text.tr('TOGETHER.deletedDone'));
      this.router.navigate([BASE + '/groups']);
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }

  async makeOwner(m: TogetherMember): Promise<void> {
    const ok = await this.dialogs.confirm({
      title: this.text.tr('TOGETHER.makeOwner'),
      message: this.text.tr('TOGETHER.makeOwnerQ', { name: m.name }),
      confirm: this.text.tr('TOGETHER.makeOwner')
    });
    if (ok) await this.run(() => firstValueFrom(this.api.setOwner(this.id, m.userId)), 'TOGETHER.ownerDone');
  }

  async removeMember(m: TogetherMember): Promise<void> {
    const ok = await this.dialogs.confirm({
      title: this.text.tr('TOGETHER.removeMember'),
      message: this.text.tr('TOGETHER.q_remove_member', { name: m.name }),
      confirm: this.text.tr('TOGETHER.removeMember'),
      danger: true
    });
    if (!ok) return;
    await this.run(() => firstValueFrom(this.api.removeMember(this.id, m.userId)), 'TOGETHER.memberRemovedDone');
    this.newer();
  }

  async send(): Promise<void> {
    const t = this.staffText.trim();
    if (!t) return;
    const ok = await this.dialogs.confirm({ title: this.text.tr('TOGETHER.staffMessage'), message: this.text.tr('TOGETHER.sendQ'), confirm: this.text.tr('TOGETHER.send') });
    if (!ok) return;
    this.busy = true;
    try {
      await firstValueFrom(this.api.staffMessage(this.id, t));
      this.staffText = '';
      this.text.showDone(this.text.tr('TOGETHER.sentDone'));
      this.newer();
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }

  inviteLive(x: TogetherGroup): boolean {
    const d = parseDate(x.inviteExpiresAt);
    return !!d && d.getTime() > Date.now();
  }

  who(m: TogetherMessage): string {
    if (m.sender === 'member') return m.senderName || '—';
    if (m.sender === 'assistant') return m.senderName || this.text.tr('TOGETHER.sender_assistant');
    return this.text.tr('TOGETHER.sender_' + m.sender);
  }

  tone(s: string): Tone {
    return statusTone(s);
  }

  n(v: number | null | undefined): string {
    return fmtNum(v);
  }

  egp(v: number | null | undefined): string {
    return `${fmtNum(v ?? 0)} ${this.text.tr('APP.egp')}`;
  }

  d(v: string | null | undefined): string {
    return fmtDate(v, this.text.arabic);
  }

  dt(v: string | null | undefined): string {
    return fmtDateTime(v, this.text.arabic);
  }
}

// ======================================================================================================
// a/more/together/reports: the reports queue
// ======================================================================================================

@Component({
  selector: 'ts-together-reports',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT, PillSwitchComponent, TogetherTabsComponent, TogetherReportComponent],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'TOGETHER.reportsTitle' | translate"></ts-appbar>
      <ts-together-tabs [openReports]="status === 'open' && rows ? rows.length : null"></ts-together-tabs>
      <div class="tg-bar">
        <ts-pill-switch [items]="statuses" [selected]="status" (selectedChange)="status = $event; load()"></ts-pill-switch>
      </div>
      <ts-loading *ngIf="!rows && !error"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="rows">
        <ts-empty *ngIf="!rows.length" icon="ti ti-flag" [message]="'TOGETHER.noReports' | translate"></ts-empty>
        <ts-card *ngIf="rows.length">
          <ts-together-report *ngFor="let r of rows" [r]="r" (resolved)="load()"></ts-together-report>
        </ts-card>
      </ng-container>
      <p class="tg-note">{{ 'TOGETHER.reportsNote' | translate }}</p>
    </div>
  `,
  styles: [SHARED_STYLES]
})
export class TogetherReportsComponent implements OnInit {
  private readonly api = inject(TogetherApi);
  private readonly text = inject(StaffText);
  status = 'open';
  rows: TogetherReport[] | null = null;
  error: unknown = null;

  get statuses(): { key: string; label: string }[] {
    return ['open', 'resolved', 'dismissed', 'all'].map((k) => ({ key: k, label: this.text.tr('TOGETHER.rep_' + k) }));
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error = null;
    this.rows = null;
    this.api.reports(this.status).subscribe({ next: (r) => (this.rows = r), error: (e) => (this.error = e) });
  }
}

// ======================================================================================================
// a/more/together/settings: the on/off switch and the limits (Settings permission to save)
// ======================================================================================================

@Component({
  selector: 'ts-together-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ...KIT, SwitchRowComponent, PillSwitchComponent, FieldComponent, TogetherTabsComponent, TogetherIdeasComponent],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'TOGETHER.settingsTitle' | translate"></ts-appbar>
      <ts-together-tabs></ts-together-tabs>
      <ts-loading *ngIf="!f && !error"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="f">
        <p *ngIf="!canEdit" class="tg-banner tg-banner--warn"><i class="ti ti-lock" aria-hidden="true"></i><span>{{ 'TOGETHER.readOnlySettings' | translate }}</span></p>

        <ts-card [title]="'TOGETHER.switchCard' | translate" icon="ti ti-power">
          <ts-switch-row
            [title]="'TOGETHER.enabled' | translate"
            [subtitle]="(f.enabled ? 'TOGETHER.enabledOn' : 'TOGETHER.enabledOff') | translate"
            [value]="f.enabled"
            [disabled]="!canEdit"
            (valueChange)="f.enabled = $event"
          ></ts-switch-row>
          <div class="tg-off">
            <b>{{ 'TOGETHER.offHides' | translate }}</b>
            <ul>
              <li>{{ 'TOGETHER.offHide1' | translate }}</li>
              <li>{{ 'TOGETHER.offHide2' | translate }}</li>
              <li>{{ 'TOGETHER.offHide3' | translate }}</li>
              <li>{{ 'TOGETHER.offHide4' | translate }}</li>
            </ul>
            <b>{{ 'TOGETHER.offKeeps' | translate }}</b>
            <ul>
              <li>{{ 'TOGETHER.offKeep1' | translate }}</li>
              <li>{{ 'TOGETHER.offKeep2' | translate }}</li>
              <li>{{ 'TOGETHER.offKeep3' | translate }}</li>
            </ul>
            <p>{{ 'TOGETHER.offLink' | translate }}</p>
          </div>
        </ts-card>

        <ts-card [title]="'TOGETHER.cardPlaces' | translate" [subtitle]="'TOGETHER.cardPlacesNote' | translate" icon="ti ti-layout-bottombar">
          <div class="ts-chips ts-chips--wrap">
            <button
              *ngFor="let p of places"
              type="button"
              class="ts-chip"
              [class.is-selected]="cardPlaces.includes(p)"
              [attr.aria-pressed]="cardPlaces.includes(p)"
              [disabled]="!canEdit"
              (click)="togglePlace(p)"
            >{{ 'TOGETHER.cardPlace_' + p | translate }}</button>
          </div>
          <p *ngIf="!cardPlaces.length" class="tg-note">{{ 'TOGETHER.cardPlacesNone' | translate }}</p>
        </ts-card>

        <ts-card [title]="'TOGETHER.limits' | translate" icon="ti ti-adjustments">
          <div class="ts-two">
            <ts-field name="MaxMembers" [label]="'TOGETHER.maxMembers' | translate" [number]="true" [readonly]="!canEdit" [(value)]="f.maxMembers"></ts-field>
            <ts-field name="InviteDays" [label]="'TOGETHER.inviteDays' | translate" [number]="true" [readonly]="!canEdit" [(value)]="f.inviteDays"></ts-field>
          </div>
          <div class="ts-two">
            <ts-field name="MessagesPerMinute" [label]="'TOGETHER.messagesPerMinute' | translate" [number]="true" [readonly]="!canEdit" [(value)]="f.messagesPerMinute"></ts-field>
            <ts-field name="PhoneInvitesPerHour" [label]="'TOGETHER.phoneInvitesPerHour' | translate" [number]="true" [readonly]="!canEdit" [(value)]="f.phoneInvitesPerHour"></ts-field>
          </div>
        </ts-card>

        <ts-card [title]="'TOGETHER.offers' | translate" [subtitle]="'TOGETHER.offersNote' | translate" icon="ti ti-discount">
          <div class="ts-two">
            <ts-field name="DiscountMinPerPerson" [label]="'TOGETHER.minPerPerson' | translate" [readonly]="!canEdit" [(value)]="minPerPerson"></ts-field>
          </div>
          <p class="tg-note">{{ 'TOGETHER.commissionRule' | translate }}</p>
          <ng-container *ngIf="offers as o"><ng-container *ngFor="let k of offerKinds">
            <ts-switch-row
              [title]="'TOGETHER.offer_' + k | translate"
              [subtitle]="(o[k].on ? 'TOGETHER.offerOnText' : 'TOGETHER.offerOff') | translate: { n: o[k].people, p: o[k].percent }"
              [value]="o[k].on"
              [disabled]="!canEdit"
              (valueChange)="o[k].on = $event"
            ></ts-switch-row>
            <ng-container *ngIf="o[k].on">
              <div class="ts-two">
                <ts-field [name]="k + 'DiscountPeople'" [label]="'TOGETHER.offerPeople' | translate" [number]="true" [readonly]="!canEdit" [(value)]="o[k].people"></ts-field>
                <ts-field [name]="k + 'DiscountPercent'" [label]="'TOGETHER.offerPercent' | translate" [readonly]="!canEdit" [(value)]="o[k].percent"></ts-field>
              </div>
              <div class="tg-tier" *ngFor="let t of o[k].tiers; let i = index">
                <span class="tg-tier__n">{{ 'TOGETHER.tierN' | translate: { n: i + 2 } }}</span>
                <ts-field [name]="k + 'TierPeople' + i" [label]="'TOGETHER.offerPeople' | translate" [number]="true" [readonly]="!canEdit" [(value)]="t.people"></ts-field>
                <ts-field [name]="k + 'TierPercent' + i" [label]="'TOGETHER.offerPercent' | translate" [readonly]="!canEdit" [(value)]="t.percent"></ts-field>
                <button *ngIf="canEdit" type="button" class="tg-link tg-link--danger" [attr.aria-label]="'TOGETHER.tierRemove' | translate" (click)="o[k].tiers.splice(i, 1)"><i class="ti ti-trash" aria-hidden="true"></i></button>
              </div>
              <button *ngIf="canEdit && o[k].tiers.length < 5" type="button" class="btn btn-sm btn-outline-secondary tg-tier-add" (click)="addTier(o[k])">
                <i class="ti ti-plus" aria-hidden="true"></i> {{ 'TOGETHER.tierAdd' | translate }}
              </button>
              <p class="tg-note" *ngIf="ladder(o[k]) as l">{{ l }}</p>
              <p class="tg-note tg-note--warn" *ngIf="overHalf(o[k])">{{ 'TOGETHER.overHalf' | translate }}</p>
            </ng-container>
          </ng-container></ng-container>
          <ng-container *ngIf="freeOuting as free">
          <ts-switch-row
            [title]="'TOGETHER.freeOuting' | translate"
            [subtitle]="(free.on ? 'TOGETHER.freeOutingOnText' : 'TOGETHER.offerOff') | translate: { n: free.people, max: free.max }"
            [value]="free.on"
            [disabled]="!canEdit"
            (valueChange)="free.on = $event"
          ></ts-switch-row>
          <div class="ts-two" *ngIf="free.on">
            <ts-field name="FreeOutingPeople" [label]="'TOGETHER.offerPeople' | translate" [number]="true" [readonly]="!canEdit" [(value)]="free.people"></ts-field>
            <ts-field name="FreeOutingMaxPrice" [label]="'TOGETHER.freeOutingMax' | translate" [readonly]="!canEdit" [(value)]="free.max"></ts-field>
          </div>
          </ng-container>
          <p class="tg-note">{{ 'TOGETHER.offersHint' | translate }}</p>
        </ts-card>

        <ng-container *ngIf="growth as g">
        <ts-card [title]="'TOGETHER.counterCard' | translate" [subtitle]="'TOGETHER.counterNote' | translate" icon="ti ti-users-plus">
          <ts-switch-row
            [title]="'TOGETHER.counterOn' | translate"
            [subtitle]="'TOGETHER.counterOnText' | translate"
            [value]="g.counterOn"
            [disabled]="!canEdit"
            (valueChange)="g.counterOn = $event"
          ></ts-switch-row>
          <ts-field *ngIf="g.counterOn" name="NudgeQuietHours" [label]="'TOGETHER.nudgeHours' | translate" [number]="true" [readonly]="!canEdit" [(value)]="g.nudgeQuietHours"></ts-field>
          <p class="tg-note" *ngIf="g.counterOn">{{ 'TOGETHER.nudgeHint' | translate }}</p>
        </ts-card>

        <ts-card [title]="'TOGETHER.giftCard' | translate" [subtitle]="'TOGETHER.giftNote' | translate" icon="ti ti-gift">
          <ts-switch-row
            [title]="'TOGETHER.giftOn' | translate"
            [subtitle]="(g.giftOn ? 'TOGETHER.giftOnText' : 'TOGETHER.offerOff') | translate: { n: g.giftPeople, v: giftText(g) }"
            [value]="g.giftOn"
            [disabled]="!canEdit"
            (valueChange)="g.giftOn = $event"
          ></ts-switch-row>
          <ng-container *ngIf="g.giftOn">
            <ts-pill-switch [items]="giftTypes" [selected]="g.giftType" (selectedChange)="canEdit && (g.giftType = $any($event))"></ts-pill-switch>
            <div class="ts-two">
              <ts-field name="GiftPeople" [label]="'TOGETHER.giftPeople' | translate" [number]="true" [readonly]="!canEdit" [(value)]="g.giftPeople"></ts-field>
              <ts-field *ngIf="g.giftType === 'amount'" name="GiftAmount" [label]="'TOGETHER.giftAmount' | translate" [readonly]="!canEdit" [(value)]="g.giftAmount"></ts-field>
              <ts-field *ngIf="g.giftType === 'percent'" name="GiftPercent" [label]="'TOGETHER.giftPercent' | translate" [readonly]="!canEdit" [(value)]="g.giftPercent"></ts-field>
            </div>
            <div class="ts-two">
              <ts-field *ngIf="g.giftType === 'percent'" name="GiftMax" [label]="'TOGETHER.giftMax' | translate" [readonly]="!canEdit" [(value)]="g.giftMax"></ts-field>
              <ts-field name="GiftAfterDays" [label]="'TOGETHER.giftAfterDays' | translate" [number]="true" [readonly]="!canEdit" [(value)]="g.giftAfterDays"></ts-field>
              <ts-field name="GiftMaxPerMonth" [label]="'TOGETHER.giftPerMonth' | translate" [number]="true" [readonly]="!canEdit" [(value)]="g.giftMaxPerMonth"></ts-field>
            </div>
            <p class="tg-note">{{ 'TOGETHER.giftHint' | translate }}</p>
          </ng-container>
        </ts-card>

        <ts-card [title]="'TOGETHER.holdCard' | translate" [subtitle]="'TOGETHER.holdNote' | translate" icon="ti ti-clock-hour-4">
          <ts-switch-row
            [title]="'TOGETHER.holdOn' | translate"
            [subtitle]="(g.holdOn ? 'TOGETHER.holdOnText' : 'TOGETHER.offerOff') | translate: { h: g.holdHours, n: g.holdMinPeople }"
            [value]="g.holdOn"
            [disabled]="!canEdit"
            (valueChange)="g.holdOn = $event"
          ></ts-switch-row>
          <ng-container *ngIf="g.holdOn">
            <div class="ts-two">
              <ts-field name="HoldHours" [label]="'TOGETHER.holdHours' | translate" [number]="true" [readonly]="!canEdit" [(value)]="g.holdHours"></ts-field>
              <ts-field name="HoldMinPeople" [label]="'TOGETHER.holdMinPeople' | translate" [number]="true" [readonly]="!canEdit" [(value)]="g.holdMinPeople"></ts-field>
            </div>
            <ts-field name="HoldReminderHours" [label]="'TOGETHER.holdReminder' | translate" [number]="true" [readonly]="!canEdit" [(value)]="g.holdReminderHours"></ts-field>
            <p class="tg-note">{{ 'TOGETHER.holdHint' | translate }}</p>
          </ng-container>
        </ts-card>
        </ng-container>

        <!-- More ideas (6 Dec 2026): twelve switches, each off until the admin turns it on -->
        <ts-together-ideas *ngIf="ideas" [f]="ideas" [canEdit]="canEdit"></ts-together-ideas>

        <ts-card [title]="'TOGETHER.assistant' | translate" [subtitle]="'TOGETHER.assistantPhase' | translate" icon="ti ti-robot">
          <ts-field name="AssistantName" [label]="'TOGETHER.assistantName' | translate" [readonly]="!canEdit" [(value)]="f.assistantName"></ts-field>
          <ts-field name="WelcomeText" [label]="'TOGETHER.welcomeText' | translate" [lines]="4" [readonly]="!canEdit" [(value)]="f.welcomeText"></ts-field>
          <p class="tg-note">{{ 'TOGETHER.welcomeHint' | translate }}</p>
        </ts-card>

        <ts-card [title]="'TOGETHER.ai' | translate" [subtitle]="'TOGETHER.aiNote' | translate" icon="ti ti-sparkles">
          <p *ngIf="!hasKey" class="tg-banner tg-banner--warn"><i class="ti ti-key" aria-hidden="true"></i><span>{{ 'TOGETHER.aiNoKey' | translate }}</span></p>
          <ts-switch-row
            [title]="'TOGETHER.aiEnabled' | translate"
            [subtitle]="(f.aiEnabled ? 'TOGETHER.aiOn' : 'TOGETHER.aiOff') | translate"
            [value]="f.aiEnabled"
            [disabled]="!canEdit"
            (valueChange)="f.aiEnabled = $event"
          ></ts-switch-row>
          <label class="ts-field">
            <span>{{ 'TOGETHER.aiModel' | translate }}</span>
            <select class="form-select" name="AiModel" [disabled]="!canEdit" [(ngModel)]="f.aiModel">
              <option *ngFor="let m of models" [value]="m">{{ 'TOGETHER.aiModel_' + m | translate }}</option>
            </select>
          </label>
          <div class="ts-two">
            <ts-field name="AiDailyCostUsd" [label]="'TOGETHER.aiDailyCost' | translate" [readonly]="!canEdit" [(value)]="f.aiDailyCostUsd"></ts-field>
            <ts-field name="AiRepliesPerGroupPerDay" [label]="'TOGETHER.aiPerGroup' | translate" [number]="true" [readonly]="!canEdit" [(value)]="f.aiRepliesPerGroupPerDay"></ts-field>
          </div>
          <div class="tg-facts" *ngIf="usage as u">
            <div><span>{{ 'TOGETHER.aiToday' | translate }}</span><b>{{ 'TOGETHER.aiTodayValue' | translate: { cost: usd(u.todayCostUsd), cap: usd(u.dailyCapUsd), n: u.todayReplies } }}</b></div>
            <div><span>{{ 'TOGETHER.aiLast14' | translate }}</span><b>{{ 'TOGETHER.aiRepliesCost' | translate: { n: u.totalReplies, cost: usd(u.totalCostUsd) } }}</b></div>
            <div *ngFor="let m of u.models"><span>{{ 'TOGETHER.aiModel_' + m.model | translate }}</span><b>{{ 'TOGETHER.aiRepliesCost' | translate: { n: m.replies, cost: usd(m.costUsd) } }}</b></div>
          </div>
        </ts-card>

        <ts-card [title]="'TOGETHER.filter' | translate" [subtitle]="'TOGETHER.filterNote' | translate" icon="ti ti-shield-check">
          <ts-switch-row
            [title]="'TOGETHER.filterEnabled' | translate"
            [subtitle]="(f.filterEnabled ? 'TOGETHER.filterOn' : 'TOGETHER.filterOff') | translate"
            [value]="f.filterEnabled"
            [disabled]="!canEdit"
            (valueChange)="f.filterEnabled = $event"
          ></ts-switch-row>

          <label class="ts-field">
            <span>{{ 'TOGETHER.aiModel' | translate }}</span>
            <select class="form-select" name="FilterModel" [disabled]="!canEdit" [(ngModel)]="f.filterModel">
              <option *ngFor="let m of models" [value]="m">{{ 'TOGETHER.aiModel_' + m | translate }}</option>
            </select>
          </label>
          <div class="ts-two">
            <ts-field name="FilterStrikes" [label]="'TOGETHER.filterStrikes' | translate" [number]="true" [readonly]="!canEdit" [(value)]="f.filterStrikes"></ts-field>
            <ts-field name="FilterBlockHours" [label]="'TOGETHER.filterHours' | translate" [number]="true" [readonly]="!canEdit" [(value)]="f.filterBlockHours"></ts-field>
          </div>
          <ts-field name="FilterCloseAfter" [label]="'TOGETHER.filterCloseAfter' | translate" [number]="true" [readonly]="!canEdit" [(value)]="f.filterCloseAfter"></ts-field>
          <p class="tg-note">{{ 'TOGETHER.filterCloseAfterHint' | translate }}</p>
          <div class="tg-facts" *ngIf="usage as u">
            <div><span>{{ 'TOGETHER.aiLast14' | translate }}</span><b>{{ 'TOGETHER.filterCounts' | translate: { checks: u.filterChecks || 0, flags: u.filterFlags || 0 } }}</b></div>
          </div>
        </ts-card>

        <ts-card [title]="'TOGETHER.bannedWords' | translate" [subtitle]="'TOGETHER.bannedHint' | translate" icon="ti ti-ban">
          <label class="ts-field">
            <span>{{ 'TOGETHER.bannedCount' | translate: { n: bannedList().length } }}</span>
            <textarea class="form-control" rows="8" [readonly]="!canEdit" [(ngModel)]="f.banned"></textarea>
          </label>
        </ts-card>

        <div class="ts-sticky-foot" *ngIf="canEdit">
          <button type="button" class="btn btn-primary ts-wide-btn" [disabled]="busy" (click)="save()"><i *ngIf="busy" class="pi pi-spin pi-spinner"></i>{{ 'APP.save' | translate }}</button>
        </div>
      </ng-container>
    </div>
  `,
  styles: [
    SHARED_STYLES,
    `
      .tg-off { margin-top: 10px; padding: 12px 14px; border-radius: 12px; background: var(--ts-subtle); font-size: 13px; color: var(--ts-ink-muted); }
      .tg-off ul { margin: 4px 0 10px; padding-inline-start: 18px; }
      .tg-off p { margin: 0; }
      .tg-tier { display: grid; grid-template-columns: auto 1fr 1fr auto; gap: 10px; align-items: end; margin-top: 6px; }
      .tg-tier__n { font-size: 12.5px; font-weight: 700; color: var(--ts-ink-muted); padding-bottom: 12px; }
      .tg-tier .tg-link { padding: 0 6px 12px; font-size: 18px; }
      .tg-tier-add { margin: 8px 0 2px; }
      @media (max-width: 560px) { .tg-tier { grid-template-columns: 1fr 1fr auto; } .tg-tier__n { grid-column: 1 / -1; padding: 0; } }
    `
  ]
})
export class TogetherSettingsComponent implements OnInit {
  private readonly api = inject(TogetherApi);
  private readonly text = inject(StaffText);
  private readonly dialogs = inject(StaffDialogs);
  private readonly session = inject(StaffSession);
  /** The form: numbers as text (as typed), banned words one per line. */
  f: {
    enabled: boolean;
    maxMembers: string;
    inviteDays: string;
    assistantName: string;
    welcomeText: string;
    banned: string;
    messagesPerMinute: string;
    phoneInvitesPerHour: string;
    aiEnabled: boolean;
    aiModel: string;
    aiDailyCostUsd: string;
    aiRepliesPerGroupPerDay: string;
    filterEnabled: boolean;
    filterModel: string;
    filterStrikes: string;
    filterBlockHours: string;
    filterCloseAfter: string;
  } | null = null;
  /** The group discount rules by kind (TogetherSettings.<kind>DiscountOn/People/Percent), numbers as typed. */
  offers: Record<'trip' | 'outing' | 'umrah', OfferRule> | null = null;
  /** The counter and nudge, the organizer's gift and the held discount (3 Dec 2026), numbers as typed. */
  growth: {
    counterOn: boolean; nudgeQuietHours: string;
    giftOn: boolean; giftPeople: string; giftType: 'amount' | 'percent'; giftAmount: string; giftPercent: string; giftMax: string; giftAfterDays: string; giftMaxPerMonth: string;
    holdOn: boolean; holdHours: string; holdMinPeople: string; holdReminderHours: string;
  } | null = null;
  get giftTypes(): { key: string; label: string }[] {
    return [
      { key: 'amount', label: this.text.tr('TOGETHER.giftTypeAmount') },
      { key: 'percent', label: this.text.tr('TOGETHER.giftTypePercent') }
    ];
  }
  /** «أفكار زيادة للجروبات» (6 Dec 2026): the twelve ideas' switches and numbers as typed. */
  ideas: IdeasForm | null = null;
  /** The app pages «خطط مع أصحابك» shows on (22 Dec 2026). */
  cardPlaces: TogetherCardPlace[] = ['trip'];
  readonly places = TOGETHER_CARD_PLACES;
  togglePlace(p: TogetherCardPlace): void {
    this.cardPlaces = this.places.filter((x) => (x === p) !== this.cardPlaces.includes(x));
  }
  /** One adult free on cheap outings. */
  freeOuting: { on: boolean; people: string; max: string } | null = null;
  /** A level worth less than this many pounds per person isn't offered (4 Dec 2026). */
  minPerPerson = '20';
  /** The commission per person the examples under the levels use. */
  readonly exampleCommission = 200;
  readonly offerKinds = ['trip', 'outing', 'umrah'] as const;
  readonly models = TOGETHER_AI_MODELS;
  hasKey = true;
  usage: TogetherAiUsage | null = null;
  private wasEnabled = false;
  error: unknown = null;
  busy = false;

  get canEdit(): boolean {
    return this.session.can(P.togetherSettings);
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error = null;
    this.api.settings().subscribe({ next: (s) => this.fill(s), error: (e) => (this.error = e) });
    this.api.aiUsage(14).subscribe({ next: (u) => (this.usage = u), error: () => (this.usage = null) });
  }

  usd(v: number | null | undefined): string {
    return (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  private fill(s: TogetherSettings): void {
    this.wasEnabled = !!s.enabled;
    this.hasKey = s.aiHasKey !== false;
    this.cardPlaces = this.places.filter((p) => (s.cardPlaces ?? ['trip']).includes(p));
    this.f = {
      enabled: !!s.enabled,
      maxMembers: String(s.maxMembers ?? 20),
      inviteDays: String(s.inviteDays ?? 14),
      assistantName: s.assistantName ?? '',
      welcomeText: s.welcomeText ?? '',
      banned: (s.bannedWords ?? []).join('\n'),
      messagesPerMinute: String(s.messagesPerMinute ?? 20),
      phoneInvitesPerHour: String(s.phoneInvitesPerHour ?? 20),
      aiEnabled: s.aiEnabled !== false,
      aiModel: (TOGETHER_AI_MODELS as readonly string[]).includes(s.aiModel) ? s.aiModel : TOGETHER_AI_MODELS[0],
      aiDailyCostUsd: String(s.aiDailyCostUsd ?? 5),
      aiRepliesPerGroupPerDay: String(s.aiRepliesPerGroupPerDay ?? 20),
      filterEnabled: s.filterEnabled !== false,
      filterModel: (TOGETHER_AI_MODELS as readonly string[]).includes(s.filterModel) ? s.filterModel : 'claude-haiku-5-5',
      filterStrikes: String(s.filterStrikes ?? 2),
      filterBlockHours: String(s.filterBlockHours ?? 24),
      filterCloseAfter: String(s.filterCloseAfter ?? 3)
    };
    const rule = (on: boolean | undefined, people: number | undefined, percent: number | undefined, p: number, tiers: TogetherDiscountTier[] | undefined): OfferRule =>
      ({ on: !!on, people: String(people ?? 4), percent: String(percent ?? p), tiers: (tiers ?? []).map((t) => ({ people: String(t.people), percent: String(t.percent) })) });
    this.offers = {
      trip: rule(s.tripDiscountOn, s.tripDiscountPeople, s.tripDiscountPercent, 25, s.tripDiscountTiers),
      outing: rule(s.outingDiscountOn, s.outingDiscountPeople, s.outingDiscountPercent, 25, s.outingDiscountTiers),
      umrah: rule(s.umrahDiscountOn, s.umrahDiscountPeople, s.umrahDiscountPercent, 25, s.umrahDiscountTiers)
    };
    this.minPerPerson = String(s.discountMinPerPerson ?? 20);
    this.growth = {
      counterOn: s.counterOn !== false,
      nudgeQuietHours: String(s.nudgeQuietHours ?? 48),
      giftOn: !!s.giftOn,
      giftPeople: String(s.giftPeople ?? 4),
      giftType: s.giftType === 'percent' ? 'percent' : 'amount',
      giftAmount: String(s.giftAmount ?? 100),
      giftPercent: String(s.giftPercent ?? 10),
      giftMax: String(s.giftMax ?? 300),
      giftAfterDays: String(s.giftAfterDays ?? 1),
      giftMaxPerMonth: String(s.giftMaxPerMonth ?? 3),
      holdOn: !!s.holdOn,
      holdHours: String(s.holdHours ?? 24),
      holdMinPeople: String(s.holdMinPeople ?? 3),
      holdReminderHours: String(s.holdReminderHours ?? 6)
    };
    this.freeOuting = { on: !!s.freeOutingOn, people: String(s.freeOutingPeople ?? 5), max: String(s.freeOutingMaxPrice ?? 300) };
    this.ideas = ideasForm(s);
  }

  /** A new level: two more people and ten more percent of the commission than the last one (at most half). */
  addTier(rule: OfferRule): void {
    const last = rule.tiers.length ? rule.tiers[rule.tiers.length - 1] : { people: rule.people, percent: rule.percent };
    const people = this.int(last.people);
    const percent = this.dec(last.percent);
    rule.tiers.push({ people: String(isNaN(people) ? 6 : people + 2), percent: String(isNaN(percent) ? 35 : Math.min(50, percent + 10)) });
  }

  /** Pounds per person a percent of [commission] gives, rounded down to 5 like the server (TogetherOffers.PerPerson). */
  perPerson(commission: number, percent: number): number {
    if (!(commission > 0) || !(percent > 0)) return 0;
    return Math.floor((commission * Math.min(percent, 50)) / 100 / 5) * 5;
  }

  /** "For an item where our commission is 200 EGP a person: 4+ ← 50 EGP a person · 6+ ← 70 EGP": what the customer sees. */
  ladder(rule: OfferRule): string {
    const min = this.dec(this.minPerPerson);
    const steps = [{ people: rule.people, percent: rule.percent }, ...rule.tiers]
      .map((t) => ({ n: t.people, v: this.perPerson(this.exampleCommission, this.dec(t.percent)) }))
      .filter((t) => t.v > 0 && !(t.v < min));
    if (!steps.length) return this.text.tr('TOGETHER.exampleNone', { c: this.exampleCommission });
    return this.text.tr('TOGETHER.example', { c: this.exampleCommission }) + ' ' +
      steps.map((t) => this.text.tr('TOGETHER.tierStep', { n: t.n, v: t.v })).join(' · ');
  }

  /** A level above half the commission: the server refuses it. */
  overHalf(rule: OfferRule): boolean {
    return [rule.percent, ...rule.tiers.map((t) => t.percent)].some((p) => this.dec(p) > 50);
  }

  giftText(g: NonNullable<TogetherSettingsComponent['growth']>): string {
    return g.giftType === 'percent'
      ? this.text.tr('TOGETHER.giftPercentText', { p: g.giftPercent, max: g.giftMax })
      : this.text.tr('TOGETHER.giftAmountText', { v: g.giftAmount });
  }

  bannedList(): string[] {
    return [...new Set((this.f?.banned ?? '').split(/\r?\n/).map((w) => w.trim()).filter((w) => w.length > 0))];
  }

  private int(v: string): number {
    const n = Number(String(v ?? '').trim().replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))));
    return Number.isFinite(n) ? Math.round(n) : NaN;
  }

  private dec(v: string): number {
    const n = Number(String(v ?? '').trim().replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace('٫', '.'));
    return Number.isFinite(n) ? n : NaN;
  }

  async save(): Promise<void> {
    const f = this.f;
    const o = this.offers;
    const free = this.freeOuting;
    const g = this.growth;
    const ideas = this.ideas;
    if (!f || !o || !free || !g || !ideas) return;
    const tiers = (r: OfferRule): TogetherDiscountTier[] => r.tiers.map((t) => ({ people: this.int(t.people), percent: this.dec(t.percent) }));
    const body: TogetherSettings = {
      enabled: f.enabled,
      maxMembers: this.int(f.maxMembers),
      inviteDays: this.int(f.inviteDays),
      assistantName: f.assistantName.trim(),
      welcomeText: f.welcomeText.trim(),
      bannedWords: this.bannedList(),
      messagesPerMinute: this.int(f.messagesPerMinute),
      phoneInvitesPerHour: this.int(f.phoneInvitesPerHour),
      aiEnabled: f.aiEnabled,
      aiModel: f.aiModel,
      aiDailyCostUsd: this.dec(f.aiDailyCostUsd),
      aiRepliesPerGroupPerDay: this.int(f.aiRepliesPerGroupPerDay),
      filterEnabled: f.filterEnabled,
      filterModel: f.filterModel,
      filterStrikes: this.int(f.filterStrikes),
      filterBlockHours: this.int(f.filterBlockHours),
      filterCloseAfter: this.int(f.filterCloseAfter),
      tripDiscountOn: o.trip.on,
      tripDiscountPeople: this.int(o.trip.people),
      tripDiscountPercent: this.dec(o.trip.percent),
      outingDiscountOn: o.outing.on,
      outingDiscountPeople: this.int(o.outing.people),
      outingDiscountPercent: this.dec(o.outing.percent),
      umrahDiscountOn: o.umrah.on,
      umrahDiscountPeople: this.int(o.umrah.people),
      umrahDiscountPercent: this.dec(o.umrah.percent),
      freeOutingOn: free.on,
      freeOutingPeople: this.int(free.people),
      freeOutingMaxPrice: this.dec(free.max),
      discountMinPerPerson: this.dec(this.minPerPerson),
      tripDiscountTiers: tiers(o.trip),
      outingDiscountTiers: tiers(o.outing),
      umrahDiscountTiers: tiers(o.umrah),
      counterOn: g.counterOn,
      nudgeQuietHours: this.int(g.nudgeQuietHours),
      giftOn: g.giftOn,
      giftPeople: this.int(g.giftPeople),
      giftType: g.giftType,
      giftAmount: this.dec(g.giftAmount),
      giftPercent: this.dec(g.giftPercent),
      giftMax: this.dec(g.giftMax),
      giftAfterDays: this.int(g.giftAfterDays),
      giftMaxPerMonth: this.int(g.giftMaxPerMonth),
      holdOn: g.holdOn,
      holdHours: this.int(g.holdHours),
      holdMinPeople: this.int(g.holdMinPeople),
      holdReminderHours: this.int(g.holdReminderHours)
    };
    body.cardPlaces = [...this.cardPlaces];
    const ideaFields = ideasBody(ideas);
    Object.assign(body, ideaFields.body);
    const more = [body.discountMinPerPerson, body.nudgeQuietHours, body.giftPeople, body.giftAmount, body.giftPercent, body.giftMax, body.giftAfterDays, body.giftMaxPerMonth,
      body.holdHours, body.holdMinPeople, body.holdReminderHours,
      ...[...body.tripDiscountTiers!, ...body.outingDiscountTiers!, ...body.umrahDiscountTiers!].flatMap((t) => [t.people, t.percent])];
    if ([body.maxMembers, body.inviteDays, body.messagesPerMinute, body.phoneInvitesPerHour, body.aiDailyCostUsd, body.aiRepliesPerGroupPerDay, body.filterStrikes, body.filterBlockHours, body.filterCloseAfter,
      body.tripDiscountPeople, body.tripDiscountPercent, body.outingDiscountPeople, body.outingDiscountPercent, body.umrahDiscountPeople, body.umrahDiscountPercent, body.freeOutingPeople, body.freeOutingMaxPrice, ...more].some((n) => isNaN(n as number))) {
      this.text.showError(this.text.tr('TOGETHER.invalidNumbers'));
      return;
    }
    const p = ideaFields.problem;
    if (p) {
      const idea = this.text.tr('TOGETHER.idea_' + p.idea);
      this.text.showError('noDays' in p
        ? this.text.tr('TOGETHER.ideaNoDays')
        : this.text.tr('TOGETHER.ideaRange', { idea, field: this.text.tr('TOGETHER.' + p.field), min: p.min, max: p.max }));
      return;
    }
    if (body.enabled !== this.wasEnabled) {
      const off = !body.enabled;
      const ok = await this.dialogs.confirm({
        title: this.text.tr(off ? 'TOGETHER.turnOffQ' : 'TOGETHER.turnOnQ'),
        message: this.text.tr(off ? 'TOGETHER.turnOffMsg' : 'TOGETHER.turnOnMsg'),
        confirm: this.text.tr(off ? 'TOGETHER.turnOff' : 'TOGETHER.turnOn'),
        danger: off
      });
      if (!ok) return;
    }
    this.busy = true;
    try {
      const saved = await firstValueFrom(this.api.saveSettings(body));
      this.fill(saved);
      this.text.showDone();
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }
}

// ======================================================================================================
// a/more/together/audit: who opened or did what (?groupId= for one group)
// ======================================================================================================

@Component({
  selector: 'ts-together-audit',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT, TogetherTabsComponent],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'TOGETHER.auditTitle' | translate" [subtitle]="groupId ? ('TOGETHER.auditForId' | translate: { id: groupId }) : null"></ts-appbar>
      <ts-together-tabs></ts-together-tabs>
      <div class="tg-bar" *ngIf="groupId">
        <a class="btn btn-sm btn-outline-secondary" [routerLink]="base + '/audit'">{{ 'TOGETHER.showAll' | translate }}</a>
      </div>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ts-loading *ngIf="loading && !page"></ts-loading>
      <ng-container *ngIf="page as p">
        <ts-empty *ngIf="!p.data.length" icon="ti ti-history" [message]="'TOGETHER.noAudit' | translate"></ts-empty>
        <div class="tg-table-wrap" *ngIf="p.data.length">
          <table class="tg-table">
            <thead>
              <tr>
                <th>{{ 'TOGETHER.colAt' | translate }}</th>
                <th>{{ 'TOGETHER.colStaff' | translate }}</th>
                <th>{{ 'TOGETHER.colAction' | translate }}</th>
                <th>{{ 'TOGETHER.colGroup' | translate }}</th>
                <th>{{ 'TOGETHER.colDetail' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let a of p.data">
                <td class="tg-nowrap">{{ dt(a.at) }}</td>
                <td>{{ a.staffName || '—' }}</td>
                <td>{{ action(a) }}</td>
                <td>
                  <a *ngIf="canModerate; else plain" class="tg-link" [routerLink]="base + '/groups/' + a.groupId">{{ a.groupTitle || '#' + a.groupId }}</a>
                  <ng-template #plain>{{ a.groupTitle || '#' + a.groupId }}</ng-template>
                </td>
                <td>{{ a.detail || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="tg-pager" *ngIf="p.count > 0">
          <span>{{ 'TOGETHER.pageOf' | translate: { from: (pageIndex - 1) * pageSize + 1, to: (pageIndex - 1) * pageSize + p.data.length, count: p.count } }}</span>
          <div>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="loading || pageIndex <= 1" (click)="go(pageIndex - 1)">{{ 'TOGETHER.prev' | translate }}</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="loading || (pageIndex - 1) * pageSize + p.data.length >= p.count" (click)="go(pageIndex + 1)">
              {{ 'TOGETHER.next' | translate }}
            </button>
          </div>
        </div>
      </ng-container>
    </div>
  `,
  styles: [SHARED_STYLES]
})
export class TogetherAuditComponent implements OnInit, OnDestroy {
  private readonly api = inject(TogetherApi);
  private readonly text = inject(StaffText);
  private readonly session = inject(StaffSession);
  private readonly route = inject(ActivatedRoute);
  readonly base = BASE;
  readonly pageSize = 30;
  groupId: number | null = null;
  pageIndex = 1;
  page: ApiPage<TogetherAuditRow> | null = null;
  loading = false;
  error: unknown = null;
  private sub?: Subscription;

  get canModerate(): boolean {
    return this.session.can(P.togetherModerate);
  }

  ngOnInit(): void {
    // the same screen answers ?groupId= and the full log, so follow the query string
    this.sub = this.route.queryParamMap.subscribe((qp) => {
      this.groupId = Number(qp.get('groupId')) || null;
      this.pageIndex = 1;
      this.page = null;
      this.load();
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  go(i: number): void {
    this.pageIndex = Math.max(1, i);
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = null;
    this.api.audit({ groupId: this.groupId, pageIndex: this.pageIndex, pageSize: this.pageSize }).subscribe({
      next: (p) => {
        this.page = p;
        this.loading = false;
      },
      error: (e) => {
        this.error = e;
        this.loading = false;
      }
    });
  }

  action(a: TogetherAuditRow): string {
    const key = 'TOGETHER.a_' + a.action;
    const t = this.text.tr(key);
    return t === key ? a.action : t;
  }

  dt(v: string | null | undefined): string {
    return fmtDateTime(v, this.text.arabic);
  }
}
