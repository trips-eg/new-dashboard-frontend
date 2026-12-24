import { Component, Input, OnChanges, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { SheetComponent } from '../ui/dialogs';
import { StaffSession } from '../core/session';
import { ApiPage } from '../core/query';
import { apiDate, fmtDateTime, fmtNum } from '../core/format';
import { ItemOperations, OperationFilters, OperationLine, OperationPerson, OperationRow, OperationSummary, OperationsApi, operationLink, operationTone } from './operations-api';

/** The before → after lines of one operation. */
@Component({
  selector: 'ts-operation-lines',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <ul class="op-lines">
      <li *ngFor="let x of shown" [class.is-added]="x.kind === 'added'" [class.is-removed]="x.kind === 'removed'">
        <ng-container [ngSwitch]="x.kind">
          <ng-container *ngSwitchCase="'more'">{{ 'OPS.moreLines' | translate: { n: x.to } }}</ng-container>
          <ng-container *ngSwitchDefault>
            <span class="op-lines__label"><i *ngIf="icon(x) as i" class="ti" [ngClass]="i" aria-hidden="true"></i>{{ x.label }}</span>
            <em *ngIf="x.hidden; else values">{{ 'OPS.hiddenValue' | translate }}</em>
            <ng-template #values>
              <span *ngIf="x.kind === 'changed'" class="op-lines__values">
                <del><bdi>{{ x.from ?? '—' }}</bdi></del>
                <i class="ti op-arrow" [class.ti-arrow-left]="text.arabic" [class.ti-arrow-right]="!text.arabic" [attr.aria-label]="'OPS.to' | translate"></i>
                <strong><bdi>{{ x.to ?? '—' }}</bdi></strong>
              </span>
              <span *ngIf="x.kind !== 'changed' && (x.to ?? x.from) as v" class="op-lines__values"><bdi>{{ v }}</bdi></span>
            </ng-template>
          </ng-container>
        </ng-container>
      </li>
    </ul>
    <span *ngIf="limit && lines.length > limit" class="op-lines__more">{{ 'OPS.moreLines' | translate: { n: lines.length - limit } }}</span>
  `,
  styles: [
    `
      .op-lines { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 13.5px; }
      .op-lines li { display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: baseline; overflow-wrap: anywhere; }
      .op-lines__label { color: var(--ts-ink-muted); }
      .op-lines__label i { margin-inline-end: 4px; font-size: 14px; }
      .is-added .op-lines__label i { color: var(--ts-ok-ink, #2e6b3f); }
      .is-removed .op-lines__label i { color: var(--ts-danger-ink); }
      .op-lines del { color: var(--ts-ink-faint); }
      .op-arrow { margin: 0 6px; font-size: 13px; color: var(--ts-ink-faint); }
      .op-lines__more { display: block; margin-top: 4px; font-size: 12.5px; color: var(--ts-ink-faint); }
    `
  ]
})
export class OperationLinesComponent {
  readonly text = inject(StaffText);
  @Input() lines: OperationLine[] = [];
  /** Show this many (0 = all). */
  @Input() limit = 0;

  get shown(): OperationLine[] {
    return this.limit ? this.lines.slice(0, this.limit) : this.lines;
  }

  icon = (x: OperationLine): string | null => (x.kind === 'added' ? 'ti-plus' : x.kind === 'removed' ? 'ti-minus' : null);
}

/** a-more/operations: «سجل العمليات», the main admin's page. */
@Component({
  selector: 'ts-operations',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, ...KIT, SheetComponent, OperationLinesComponent],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'OPS.title' | translate" [subtitle]="'OPS.subtitle' | translate"></ts-appbar>

      <section class="op-filters" [attr.aria-label]="'OPS.filters' | translate">
        <label class="ts-field op-grow"><span>{{ 'OPS.search' | translate }}</span>
          <input class="form-control" type="search" [placeholder]="'OPS.searchHint' | translate" [(ngModel)]="f.q" (ngModelChange)="typed()" data-q /></label>
        <label class="ts-field"><span>{{ 'OPS.person' | translate }}</span>
          <select class="form-select" [(ngModel)]="f.userId" (ngModelChange)="apply(false)" data-person>
            <option [ngValue]="null">{{ 'OPS.everyone' | translate }}</option>
            <option *ngFor="let p of people" [ngValue]="p.userId">{{ p.userName }}{{ p.companyName ? ' (' + p.companyName + ')' : '' }}</option>
          </select></label>
        <label class="ts-field"><span>{{ 'OPS.team' | translate }}</span>
          <select class="form-select" [(ngModel)]="f.team" (ngModelChange)="f.userId = null; apply()" data-team>
            <option value="">{{ 'OPS.all' | translate }}</option>
            <option value="trips">{{ 'OPS.teamTrips' | translate }}</option>
            <option value="partners">{{ 'OPS.teamPartners' | translate }}</option>
          </select></label>
        <label class="ts-field"><span>{{ 'OPS.action' | translate }}</span>
          <select class="form-select" [(ngModel)]="f.action" (ngModelChange)="apply(false)" data-action>
            <option value="">{{ 'OPS.all' | translate }}</option>
            <option *ngFor="let a of summary?.actions ?? []" [value]="a.key">{{ a.name }}</option>
          </select></label>
        <label class="ts-field"><span>{{ 'OPS.area' | translate }}</span>
          <select class="form-select" [(ngModel)]="f.area" (ngModelChange)="apply()" data-area>
            <option value="">{{ 'OPS.all' | translate }}</option>
            <option *ngFor="let a of summary?.areas ?? []" [value]="a.key">{{ a.name }}</option>
          </select></label>
        <label class="ts-field"><span>{{ 'OPS.from' | translate }}</span><input class="form-control" type="date" [(ngModel)]="f.from" (ngModelChange)="period = ''; apply()" data-from /></label>
        <label class="ts-field"><span>{{ 'OPS.toDate' | translate }}</span><input class="form-control" type="date" [(ngModel)]="f.to" (ngModelChange)="period = ''; apply()" data-to /></label>
      </section>
      <div class="op-periods" role="group" [attr.aria-label]="'OPS.period' | translate">
        <button *ngFor="let p of periods" type="button" class="op-chip" [class.is-on]="period === p" [attr.aria-pressed]="period === p" [attr.data-period]="p" (click)="setPeriod(p)">
          {{ 'OPS.p_' + p | translate }}
        </button>
        <button *ngIf="filtered" type="button" class="btn btn-link btn-sm" (click)="clear()" data-clear>{{ 'OPS.clear' | translate }}</button>
      </div>

      <div class="op-people" *ngIf="people.length">
        <button *ngFor="let p of visiblePeople" type="button" class="op-person" [class.is-on]="f.userId === p.userId" [attr.aria-pressed]="f.userId === p.userId" [attr.data-person-card]="p.userId" (click)="pick(p)">
          <span class="op-person__head"><ts-avatar [name]="p.userName" [size]="36"></ts-avatar>
            <span><strong>{{ p.userName }}</strong><small>{{ p.companyName || ((p.isPartner ? 'OPS.partner' : 'OPS.teamTrips') | translate) }}</small></span>
            <b class="ts-num">{{ num(p.total) }}</b></span>
          <span class="op-person__counts">
            <span class="is-ok">{{ 'OPS.nCreated' | translate: { n: num(p.created) } }}</span>
            <span class="is-info">{{ 'OPS.nUpdated' | translate: { n: num(p.updated) } }}</span>
            <span class="is-danger">{{ 'OPS.nDeleted' | translate: { n: num(p.deleted) } }}</span>
            <span *ngIf="p.other">{{ 'OPS.nOther' | translate: { n: num(p.other) } }}</span>
          </span>
        </button>
        <button *ngIf="people.length > cards" type="button" class="btn btn-link btn-sm" (click)="allPeople = !allPeople" data-all-people>
          {{ (allPeople ? 'OPS.lessPeople' : 'OPS.morePeople') | translate: { n: num(people.length - cards) } }}
        </button>
      </div>

      <ts-error *ngIf="error" [error]="error" (retry)="apply()"></ts-error>
      <ts-loading *ngIf="loading && !page"></ts-loading>
      <ng-container *ngIf="page as p">
        <ts-empty *ngIf="!p.data.length" icon="ti ti-history" [message]="(filtered ? 'OPS.noneFiltered' : 'OPS.none') | translate"></ts-empty>
        <div class="op-list" *ngIf="p.data.length" [class.is-loading]="loading">
          <button *ngFor="let o of p.data" type="button" class="op-row" [attr.data-op]="o.id" (click)="open = o">
            <ts-avatar [name]="o.userName" [size]="38"></ts-avatar>
            <span class="op-row__main">
              <span class="op-row__title"><strong>{{ o.userName }}</strong><ts-pill [tone]="tone(o.action)">{{ o.actionText }}</ts-pill>
                <span>{{ o.entityTypeText }}</span><strong><bdi>{{ o.entityName || (o.entityId ? '#' + o.entityId : '') }}</bdi></strong></span>
              <ts-operation-lines *ngIf="o.lines.length" [lines]="o.lines" [limit]="3"></ts-operation-lines>
              <small>{{ at(o.at) }} · {{ sourceText(o) }}{{ o.companyName ? ' · ' + o.companyName : '' }}</small>
            </span>
          </button>
        </div>
        <div class="op-pager" *ngIf="p.itemsCount > 0">
          <span>{{ 'OPS.pageOf' | translate: { from: num((pageIndex - 1) * pageSize + 1), to: num((pageIndex - 1) * pageSize + p.data.length), count: num(p.itemsCount) } }}</span>
          <div>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="loading || pageIndex <= 1" (click)="go(pageIndex - 1)">{{ 'OPS.prev' | translate }}</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="loading || !p.hasNextPage" (click)="go(pageIndex + 1)" data-next>{{ 'OPS.next' | translate }}</button>
          </div>
        </div>
      </ng-container>
    </div>

    <ts-sheet [open]="!!open" (openChange)="open = null" [title]="open ? open.actionText + ' · ' + open.entityTypeText : ''" [footer]="false" [wide]="true">
      <ng-container *ngIf="open as o">
        <ts-info [label]="'OPS.subject' | translate" [value]="o.entityName || (o.entityId ? '#' + o.entityId : '—')" [numeric]="false"></ts-info>
        <ts-info [label]="'OPS.by' | translate" [value]="o.userName + (o.companyName ? ' (' + o.companyName + ')' : '')" [numeric]="false"></ts-info>
        <ts-info [label]="'OPS.when' | translate" [value]="at(o.at)" [numeric]="false"></ts-info>
        <ts-info [label]="'OPS.where' | translate" [value]="sourceText(o)" [numeric]="false"></ts-info>
        <ts-info [label]="'OPS.area' | translate" [value]="o.areaText" [numeric]="false"></ts-info>
        <h3 class="op-sheet-title">{{ 'OPS.details' | translate }}</h3>
        <ts-operation-lines *ngIf="o.lines.length; else noLines" [lines]="o.lines"></ts-operation-lines>
        <ng-template #noLines><p class="ts-muted">{{ 'OPS.noDetails' | translate }}</p></ng-template>
        <a *ngIf="link(o) as to" class="btn btn-primary op-open" [routerLink]="to" (click)="open = null" data-open-item><i class="ti ti-external-link"></i>{{ 'OPS.openItem' | translate }}</a>
        <p *ngIf="o.entityDeleted" class="ts-muted">{{ 'OPS.itemGone' | translate }}</p>
      </ng-container>
    </ts-sheet>
  `,
  styles: [
    `
      .op-filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr)); gap: 10px; margin-bottom: 10px; }
      .op-filters .ts-field { margin: 0; min-width: 0; }
      .op-grow { grid-column: span 2; }
      @media (max-width: 575.98px) { .op-filters { grid-template-columns: 1fr 1fr; } }
      .op-periods { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; align-items: center; }
      .op-chip { min-height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--ts-line); background: var(--ts-surface); color: var(--ts-ink-muted); font-weight: 600; font-size: 13px; }
      .op-chip.is-on { background: var(--ts-selected); color: var(--ts-ink); border-color: var(--ts-navy); }
      .op-people { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(250px, 100%), 1fr)); gap: 10px; margin-bottom: 16px; align-items: stretch; }
      .op-person { text-align: start; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--ts-line); background: var(--ts-surface); display: flex; flex-direction: column; gap: 10px; color: var(--ts-ink); }
      .op-person:hover, .op-row:hover { background: var(--ts-hover); }
      .op-person.is-on { border-color: var(--ts-navy); background: var(--ts-selected); }
      .op-person__head { display: flex; align-items: center; gap: 10px; }
      .op-person__head > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .op-person__head small { display: block; color: var(--ts-ink-faint); font-size: 12px; }
      .op-person__head b { font-size: 20px; }
      .op-person__counts { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12.5px; color: var(--ts-ink-muted); }
      .op-person__counts .is-danger { color: var(--ts-danger-ink); }
      .op-list { background: var(--ts-surface); border: 1px solid var(--ts-line); border-radius: 14px; overflow: hidden; }
      .op-list.is-loading { opacity: 0.6; }
      .op-row { width: 100%; display: flex; gap: 12px; padding: 12px 14px; border: 0; border-bottom: 1px solid var(--ts-line-table); background: none; text-align: start; color: var(--ts-ink); }
      .op-row:last-child { border-bottom: 0; }
      .op-row__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
      .op-row__title { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; overflow-wrap: anywhere; }
      .op-row small { color: var(--ts-ink-faint); font-size: 12.5px; }
      .op-pager { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 10px 2px; font-size: 13px; color: var(--ts-ink-muted); }
      .op-pager div { display: flex; gap: 6px; }
      .op-sheet-title { font-size: 15px; font-weight: 700; margin: 16px 0 8px; }
      .op-open { margin-top: 16px; display: inline-flex; align-items: center; gap: 6px; }
    `
  ]
})
export class OperationsComponent implements OnInit, OnDestroy {
  private readonly api = inject(OperationsApi);
  private readonly text = inject(StaffText);
  private readonly translate = inject(TranslateService);
  readonly pageSize = 30;
  readonly cards = 6;
  readonly periods = ['today', 'week', 'month', 'all'];
  period = 'week';
  f: OperationFilters = this.empty();
  summary: OperationSummary | null = null;
  page: ApiPage<OperationRow> | null = null;
  pageIndex = 1;
  loading = false;
  error: unknown = null;
  open: OperationRow | null = null;
  allPeople = false;
  num = fmtNum;
  tone = operationTone;
  link = operationLink;
  private timer?: ReturnType<typeof setTimeout>;
  private rows?: Subscription;
  private counts?: Subscription;
  private lang?: Subscription;

  get people(): OperationPerson[] {
    return this.summary?.people ?? [];
  }

  get visiblePeople(): OperationPerson[] {
    return this.allPeople ? this.people : this.people.slice(0, this.cards);
  }

  get filtered(): boolean {
    const f = this.f;
    return !!(f.userId || f.action || f.area || f.team || f.q.trim() || this.period !== 'week');
  }

  ngOnInit(): void {
    this.setPeriod('week');
    // the names come from the server in the screen's language
    this.lang = this.translate.onLangChange.subscribe(() => this.apply());
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
    this.rows?.unsubscribe();
    this.counts?.unsubscribe();
    this.lang?.unsubscribe();
  }

  private empty(): OperationFilters {
    return { userId: null, action: '', area: '', team: '', from: '', to: '', q: '' };
  }

  setPeriod(p: string): void {
    this.period = p;
    const from = new Date();
    if (p === 'week') from.setDate(from.getDate() - 6);
    if (p === 'month') from.setDate(from.getDate() - 29);
    this.f.from = p === 'all' ? '' : apiDate(from);
    this.f.to = p === 'all' ? '' : apiDate(new Date());
    this.apply();
  }

  clear(): void {
    this.f = this.empty();
    this.setPeriod('week');
  }

  typed(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.apply(), 400);
  }

  pick(p: OperationPerson): void {
    this.f.userId = this.f.userId === p.userId ? null : p.userId;
    this.apply(false);
  }

  /** counts: the people's numbers too (they don't follow the person or the operation picked). */
  apply(counts = true): void {
    clearTimeout(this.timer);
    this.pageIndex = 1;
    this.load();
    if (!counts) return;
    this.counts?.unsubscribe();
    this.counts = this.api.summary(this.query()).subscribe({ next: (s) => (this.summary = s), error: (e) => (this.error = e) });
  }

  go(i: number): void {
    this.pageIndex = Math.max(1, i);
    this.load();
  }

  private query(): OperationFilters {
    return { ...this.f, q: this.f.q.trim() };
  }

  private load(): void {
    this.loading = true;
    this.error = null;
    this.rows?.unsubscribe();
    this.rows = this.api.list(this.query(), this.pageIndex, this.pageSize).subscribe({
      next: (p) => {
        this.page = p;
        this.loading = false;
      },
      error: (e) => {
        this.page = null;
        this.error = e;
        this.loading = false;
      }
    });
  }

  at(v: string): string {
    return fmtDateTime(v, this.text.arabic);
  }

  sourceText(o: OperationRow): string {
    return this.text.tr(o.source === 'partners' ? 'OPS.srcPartners' : 'OPS.srcDashboard');
  }
}

/** «سجل المنتج» on a product's page: who added it, who touched it last, and everything done to it. Trips admins only. */
@Component({
  selector: 'ts-item-operations',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, OperationLinesComponent],
  template: `
    <ts-card *ngIf="visible" [title]="'OPS.itemTitle' | translate" icon="ti ti-history">
      <ts-loading *ngIf="!d && !error"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="d">
        <ts-info [label]="'OPS.addedBy' | translate" [value]="who(d.createdBy, d.createdAt)" [numeric]="false"></ts-info>
        <ts-info [label]="'OPS.lastEdit' | translate" [value]="who(d.lastEditedBy, d.lastEditedAt)" [numeric]="false"></ts-info>
        <p *ngIf="!d.operations.length" class="ts-muted op-none">{{ 'OPS.itemNone' | translate }}</p>
        <ol class="op-timeline" *ngIf="d.operations.length">
          <li *ngFor="let o of d.operations" [attr.data-item-op]="o.id">
            <span class="op-timeline__head"><strong>{{ o.userName }}</strong><ts-pill [tone]="tone(o.action)">{{ o.actionText }}</ts-pill>
              <span *ngIf="o.entityType !== type">{{ o.entityTypeText }} · {{ o.entityName }}</span></span>
            <ts-operation-lines *ngIf="o.lines.length" [lines]="o.lines" [limit]="opened.has(o.id) ? 0 : 3"></ts-operation-lines>
            <button *ngIf="o.lines.length > 3" type="button" class="btn btn-link btn-sm op-toggle" (click)="toggle(o.id)">{{ (opened.has(o.id) ? 'OPS.less' : 'OPS.showAll') | translate }}</button>
            <small>{{ at(o.at) }}{{ o.companyName ? ' · ' + o.companyName : '' }}</small>
          </li>
        </ol>
        <button *ngIf="d.total > d.operations.length && take < max" type="button" class="btn btn-outline-secondary btn-sm" [disabled]="loading" (click)="take = max; load()" data-item-more>
          {{ 'OPS.itemMore' | translate: { n: num(d.total) } }}
        </button>
      </ng-container>
    </ts-card>
  `,
  styles: [
    `
      :host { display: block; }
      .op-none { margin: 10px 0 0; }
      .op-timeline { list-style: none; margin: 12px 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
      .op-timeline li { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding-inline-start: 12px; border-inline-start: 3px solid var(--ts-line); }
      .op-timeline__head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; overflow-wrap: anywhere; }
      .op-timeline small { color: var(--ts-ink-faint); font-size: 12.5px; }
      .op-toggle { padding: 0; }
    `
  ]
})
export class ItemOperationsComponent implements OnChanges {
  private readonly api = inject(OperationsApi);
  private readonly session = inject(StaffSession);
  private readonly text = inject(StaffText);
  /** trip, outing, hajj, hotel, room or restaurant. */
  @Input() type = '';
  @Input() id: number | null = null;
  readonly max = 50;
  take = 5;
  d: ItemOperations | null = null;
  loading = false;
  error: unknown = null;
  opened = new Set<number>();
  num = fmtNum;
  tone = operationTone;

  get visible(): boolean {
    return !this.session.isVendor && !!this.type && !!this.id;
  }

  ngOnChanges(): void {
    this.d = null;
    this.take = 5;
    this.opened.clear();
    this.load();
  }

  load(): void {
    if (!this.visible) return;
    this.error = null;
    this.loading = true;
    const id = this.id!;
    this.api.item(this.type, id, this.take).subscribe({
      next: (d) => {
        if (id !== this.id) return;
        this.d = d;
        this.loading = false;
      },
      error: (e) => {
        if (id !== this.id) return;
        this.error = e;
        this.loading = false;
      }
    });
  }

  toggle(id: number): void {
    if (!this.opened.delete(id)) this.opened.add(id);
  }

  who(name: string | null, when: string | null): string {
    if (!name && !when) return this.text.tr('OPS.unknown');
    // the name is isolated: a Latin one next to an Arabic date swaps places
    return [name ? `\u2068${name}\u2069` : this.text.tr('OPS.unknown'), when ? this.at(when) : null].filter((x) => !!x).join(' · ');
  }

  at(v: string): string {
    return fmtDateTime(v, this.text.arabic);
  }
}
