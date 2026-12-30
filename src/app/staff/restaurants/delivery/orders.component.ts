import { ChangeDetectionStrategy, Component, EventEmitter, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, Subscription, debounceTime } from 'rxjs';
import { KIT, StaffText } from '../../ui/kit';
import { LISTS, ChipItem } from '../../ui/lists';
import { CONTROLS } from '../../ui/controls';
import { SheetComponent, StaffDialogs } from '../../ui/dialogs';
import { FieldComponent } from '../../forms/form-kit';
import { ApiError } from '../../core/staff-http';
import { KpiTileComponent } from 'src/app/demo/pages/staff-analytics/staff-ui';
import { StarsComponent } from '../../ui/stars';
import {
  Branch,
  DeliveryApi,
  DeliveryOrder,
  ORDER_STATUSES,
  OrderStatus,
  OrdersPage,
  OrdersQuery,
  OrderRatingFilter,
  activeFilters,
  itemsCount,
  ordersQuery
} from './delivery-api';
import { ORDER_STATUS_KEY, RD_UI, RdScreen, rdPath } from './delivery-ui';

/**
 * The orders lists (Trips Partners' orders_list_screens.dart and BranchOrdersScreen, 10 Dec 2026): ط١ «طلبات المطعم»
 * (one restaurant), ط٢أ «طلبات المطاعم» (the Trips team: every restaurant, with «أوقات التوصيل») and a branch's
 * «طلبات التوصيل» with its actions on each card. The lists read the orders again every 30 seconds.
 */

/** How often an open list reads the orders again (a new order shows even when its push didn't arrive). */
const REFRESH_EVERY = 30_000;

/** The state tabs of the lists (every state but the «كل» tab). */
const STATUS_TABS: OrderStatus[] = ORDER_STATUSES;

/**
 * runOrderAction of the app: runs an order action, says it's done, and on 409 ALREADY_TAKEN (another courier took it
 * first) says so in the app's words and calls [onTaken] so the list is read again. Other refusals (ORDER_STAGE,
 * TICKET_CODE_WRONG…) show the server's message. Resolves with the order, or null when it failed.
 */
export function runOrderAction(text: StaffText, call: Observable<DeliveryOrder>, done?: string | null, onTaken?: () => void): Promise<DeliveryOrder | null> {
  return new Promise((resolve) => {
    let result: DeliveryOrder | null = null;
    call.subscribe({
      next: (o) => (result = o),
      complete: () => {
        if (done) text.showDone(done);
        resolve(result);
      },
      error: (e) => {
        const taken = e instanceof ApiError && e.code === 'ALREADY_TAKEN';
        if (taken) onTaken?.();
        text.showError(taken ? new ApiError(409, e.code, text.tr('RD.alreadyTaken')) : e);
        resolve(null);
      }
    });
  });
}

// ---------------- «أوقات التوصيل» (the Trips team only) ----------------

/**
 * When a paid order its branch didn't open alerts the Trips team, and when a ready pickup order reads «العميل ما
 * استلمش». The same for every restaurant; 0 = off.
 */
@Component({
  selector: 'ts-rd-rules-sheet',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, SheetComponent, FieldComponent, ...RD_UI],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <ts-sheet [open]="true" [title]="'RD.rules' | translate" (openChange)="closed.emit()">
      <ts-loading *ngIf="loading"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="!loading && !error">
        <p class="ts-muted" style="margin-top: 0">{{ 'RD.rulesSub' | translate }}</p>
        <ts-field
          name="lateStartMinutes"
          [label]="'RD.rulesLate' | translate"
          [number]="true"
          [suffix]="'RD.rsMinutes' | translate"
          [hint]="'RD.rulesOffHint' | translate"
          [error]="lateError"
          [(value)]="late"
        ></ts-field>
        <ts-field
          name="noShowMinutes"
          [label]="'RD.rulesNoShow' | translate"
          [number]="true"
          [suffix]="'RD.rsMinutes' | translate"
          [hint]="'RD.rulesOffHint' | translate"
          [error]="noShowError"
          [(value)]="noShow"
        ></ts-field>
        <ts-rd-note>{{ 'RD.rulesNote' | translate }}</ts-rd-note>
      </ng-container>
      <div sheet-foot class="ts-wide-row">
        <button type="button" class="btn btn-primary ts-wide-btn" [disabled]="saving || loading || !!error" (click)="save()">
          <i *ngIf="saving" class="pi pi-spin pi-spinner"></i>{{ 'APP.save' | translate }}
        </button>
      </div>
    </ts-sheet>
  `
})
export class RdRulesSheetComponent implements OnInit {
  private readonly api = inject(DeliveryApi);
  private readonly text = inject(StaffText);
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<void>();
  late: string | number | null | undefined = '';
  noShow: string | number | null | undefined = '';
  lateError: string | null = null;
  noShowError: string | null = null;
  loading = true;
  saving = false;
  error: unknown = null;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = null;
    this.api.rules().subscribe({
      next: (r) => {
        this.late = String(r.lateStartMinutes);
        this.noShow = String(r.noShowMinutes);
        this.loading = false;
      },
      error: (e) => {
        this.error = e;
        this.loading = false;
      }
    });
  }

  /** Whole minutes from 0 to 1440 (a day). */
  private minutes(v: unknown): number | null {
    const s = String(v ?? '')
      .trim()
      .replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
    if (!/^\d+$/.test(s)) return null;
    const n = +s;
    return n > 1440 ? null : n;
  }

  save(): void {
    const late = this.minutes(this.late);
    const noShow = this.minutes(this.noShow);
    this.lateError = late == null ? this.text.tr('RD.rulesBad') : null;
    this.noShowError = noShow == null ? this.text.tr('RD.rulesBad') : null;
    if (late == null || noShow == null) return;
    this.saving = true;
    this.api.saveRules({ lateStartMinutes: late, noShowMinutes: noShow }).subscribe({
      next: () => {
        this.saving = false;
        this.text.showDone(this.text.tr('APP.saved'));
        this.saved.emit();
      },
      error: (e) => {
        this.saving = false;
        this.text.showError(e);
      }
    });
  }
}

// ---------------- ط١ / ط٢أ: the orders of a restaurant, or of every restaurant ----------------

@Component({
  selector: 'ts-rd-orders',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ...KIT, ...LISTS, ...CONTROLS, SheetComponent, KpiTileComponent, StarsComponent, ...RD_UI, RdRulesSheetComponent],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="(admin && allRoute ? 'RD.restaurantsOrders' : 'RD.restaurantOrders') | translate" [subtitle]="subtitle()">
        <button *ngIf="admin && allRoute" type="button" class="btn btn-secondary" (click)="rulesOpen = true" [title]="'RD.rules' | translate">
          <i class="ti ti-clock-hour-4"></i>{{ 'RD.rules' | translate }}
        </button>
        <ts-pill *ngIf="admin" tone="gold">{{ 'RD.admin' | translate }}</ts-pill>
      </ts-appbar>

      <div class="ts-listbar">
        <ts-search [hint]="'RD.searchOrders' | translate" [value]="q.search" (changed)="search$.next($event)"></ts-search>
        <div class="ts-chips rd-orders__filters" role="group">
          <button type="button" class="ts-chip" [class.is-selected]="filtersCount() > 0" (click)="openFilters()">
            <i class="ti ti-adjustments-horizontal" aria-hidden="true"></i>
            {{ filtersCount() > 0 ? ('RD.filtersN' | translate: { n: num(filtersCount()) }) : ('RD.filters' | translate) }}
          </button>
          <button *ngIf="admin && allRoute" type="button" class="ts-chip" (click)="openFilters()">{{ 'RD.restaurantIs' | translate: { name: restaurantLabel() } }}</button>
          <button type="button" class="ts-chip" (click)="openFilters()">{{ 'RD.branchIs' | translate: { name: branchLabel() } }}</button>
          <button type="button" class="ts-chip" (click)="openFilters()">{{ 'RD.dateIs' | translate: { date: dateText() } }}</button>
          <!-- «التقييم» (20 Dec 2026), shown here once it's on -->
          <button *ngIf="q.rating" type="button" class="ts-chip is-selected" (click)="openFilters()" data-rating-chip><i class="ti ti-star" aria-hidden="true"></i>{{ ratingLabel(q.rating) }}</button>
        </div>
        <ts-pill-switch [items]="kindItems()" [selected]="q.kinds.length === 1 ? q.kinds[0] : ''" (selectedChange)="setKind($event)"></ts-pill-switch>
        <ts-chipbar [items]="statusItems()" [selected]="[shownStatus()]" (tap)="setStatus($event)"></ts-chipbar>
      </div>

      <div *ngIf="page" class="ts-kpi-grid rd-orders__kpis">
        <ts-kpi icon="ti ti-receipt" [label]="'RD.kpiOrders' | translate" [value]="num(page.total)"></ts-kpi>
        <ts-kpi icon="ti ti-circle-check" tone="success" [label]="'RD.stDone' | translate" [value]="num(page.counts.Completed ?? 0)"></ts-kpi>
        <ts-kpi icon="ti ti-circle-x" tone="inactive" [label]="'RD.stCancelled' | translate" [value]="num(page.counts.Cancelled ?? 0)"></ts-kpi>
        <ts-kpi icon="ti ti-user-off" tone="expense" [label]="'RD.kpiNoShow' | translate" [value]="num(page.counts.NoShow ?? 0)"></ts-kpi>
      </div>

      <ts-loading *ngIf="loading && !page"></ts-loading>
      <ts-error *ngIf="error && !page" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="page">
        <ts-empty *ngIf="!page.items.length" icon="ti ti-receipt-off" [message]="'RD.noOrdersHere' | translate"></ts-empty>
        <div class="ts-rd-grid">
          <button *ngFor="let o of page.items; trackBy: byId" type="button" class="ts-list-card rd-order-card" (click)="open(o)">
            <span class="ts-spread">
              <strong class="ts-grow ts-num" dir="ltr" style="text-align: start">#{{ o.code || '—' }}</strong>
              <ts-rd-status [status]="o.status"></ts-rd-status>
            </span>
            <span class="ts-muted">{{ join(o.customerName, ago(o.createdAt)) }}</span>
            <span class="ts-muted">{{ placeLine(o) }}</span>
            <span *ngIf="o.wantedAt || o.isPickup" class="ts-muted"><strong>{{ (o.isPickup ? 'RD.pickupTime' : 'RD.deliveryTime') | translate }}: {{ wantedTime(o) }}</strong></span>
            <span class="ts-spread rd-order-card__cash">
              <span class="ts-muted ts-grow">{{ 'RD.itemsN' | translate: { n: num(items(o)) } }}</span>
              <span class="ts-muted">{{ 'RD.cash' | translate }}</span>
              <strong class="ts-num">{{ money(o.cash, o.currency) }}</strong>
            </span>
            <!-- the customer's rating (20 Dec 2026) -->
            <span *ngIf="o.rating != null" class="rd-order-card__rating" data-order-rating>
              <ts-stars [value]="o.rating"></ts-stars>
              <small *ngIf="o.ratingNote" class="ts-muted">«{{ o.ratingNote }}»</small>
            </span>
            <span *ngIf="o.deliveredAutomatically" class="ts-wrap">
              <ts-tag tone="neutral" icon="ti ti-clock-check">{{ 'RD.deliveredAutoTag' | translate }}</ts-tag>
            </span>
            <small *ngIf="o.statusNote || o.status === 'WithCourier'" [class.rd-danger-ink]="o.status === 'MissingItem'" class="ts-muted">{{ courierLine(o) }}</small>
          </button>
        </div>
      </ng-container>
    </div>

    <!-- ط٣ «فلاتر الطلبات» -->
    <ts-sheet *ngIf="draft" [open]="true" [title]="'RD.filtersTitle' | translate" (openChange)="draft = null">
      <button sheet-action type="button" class="btn btn-link" (click)="clearAll()">{{ 'RD.clearAll' | translate }}</button>
      <div *ngIf="admin && allRoute && page?.restaurants?.length" class="rd-filter-group">
        <h3>{{ 'RD.restaurant' | translate }}</h3>
        <ts-chipbar [wrap]="true" [items]="restaurantItems()" [selected]="[draft.restaurantId == null ? '' : '' + draft.restaurantId]" (tap)="draftRestaurant($event)"></ts-chipbar>
      </div>
      <div class="rd-filter-group">
        <h3>{{ 'RD.orderKind' | translate }}</h3>
        <ts-chipbar [wrap]="true" [items]="draftKindItems()" [selected]="draft.kinds.length ? draft.kinds : ['Delivery', 'Pickup']" (tap)="draftKind($event)"></ts-chipbar>
      </div>
      <div class="rd-filter-group">
        <h3>{{ 'RD.status' | translate }}</h3>
        <ts-chipbar [wrap]="true" [items]="draftStatusItems()" [selected]="draft.statuses" (tap)="draftStatus($event)"></ts-chipbar>
      </div>
      <div class="rd-filter-group">
        <h3>{{ 'RD.whoCancelled' | translate }}</h3>
        <ts-chipbar [wrap]="true" [items]="cancelledByItems()" [selected]="draft.cancelledBy" (tap)="draft.cancelledBy = toggle(draft.cancelledBy, $event)"></ts-chipbar>
      </div>
      <div class="rd-filter-group">
        <h3>{{ 'RD.cancelReason' | translate }}</h3>
        <ts-chipbar [wrap]="true" [items]="reasonItems()" [selected]="draft.cancelReasons" (tap)="draft.cancelReasons = toggle(draft.cancelReasons, $event)"></ts-chipbar>
      </div>
      <div *ngIf="draftBranches.length" class="rd-filter-group">
        <h3>{{ 'RD.branch' | translate }}</h3>
        <ts-chipbar [wrap]="true" [items]="branchItems()" [selected]="[draft.branchId == null ? '' : '' + draft.branchId]" (tap)="draft.branchId = $event ? +$event : null"></ts-chipbar>
      </div>
      <div class="rd-filter-group">
        <h3>{{ 'RD.date' | translate }}</h3>
        <ts-chipbar [wrap]="true" [items]="dateItems()" [selected]="[draft.date]" (tap)="draft.date = $event"></ts-chipbar>
      </div>
      <div *ngIf="page?.couriers?.length" class="rd-filter-group">
        <h3>{{ 'RD.courier' | translate }}</h3>
        <ts-chipbar [wrap]="true" [items]="courierItems()" [selected]="[draft.courier ?? '']" (tap)="draft.courier = $event || null"></ts-chipbar>
      </div>
      <div class="rd-filter-group" data-rating-filter>
        <h3>{{ 'APP.rating' | translate }}</h3>
        <ts-chipbar [wrap]="true" [items]="ratingItems()" [selected]="[draft.rating ?? '']" (tap)="draft.rating = $any($event) || null"></ts-chipbar>
      </div>
      <div class="rd-filter-group">
        <h3>{{ 'RD.tripsFee' | translate }}</h3>
        <ts-chipbar [wrap]="true" [items]="feeItems()" [selected]="draft.tripsFee ? [draft.tripsFee] : []" (tap)="draft.tripsFee = draft.tripsFee === $event ? null : $event"></ts-chipbar>
      </div>
      <div sheet-foot class="ts-wide-row">
        <button type="button" class="btn btn-secondary" (click)="draft = null">{{ 'APP.cancel' | translate }}</button>
        <button type="button" class="btn btn-primary" style="flex: 2" (click)="applyFilters()"><i class="ti ti-check"></i>{{ 'RD.showOrders' | translate }}</button>
      </div>
    </ts-sheet>

    <ts-rd-rules-sheet *ngIf="rulesOpen" (closed)="rulesOpen = false" (saved)="rulesOpen = false; load(true)"></ts-rd-rules-sheet>
  `,
  styles: [
    `
      .rd-orders__filters { margin: 8px 0; }
      .rd-orders__filters .ti { margin-inline-end: 4px; }
      .rd-orders__kpis { margin-bottom: 12px; }
      .rd-order-card { flex-direction: column; align-items: stretch; gap: 2px; }
      .rd-order-card__cash { margin-top: 6px; gap: 6px; }
      .rd-order-card .ts-wrap { margin-top: 6px; }
      .rd-order-card small { margin-top: 6px; }
      .rd-order-card__rating { display: flex; align-items: center; gap: 8px; margin-top: 6px; min-width: 0; }
      .rd-order-card__rating small { margin-top: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
      .rd-danger-ink { color: var(--ts-danger-ink) !important; }
      .rd-filter-group { margin-bottom: 14px; }
      .rd-filter-group h3 { margin: 0 0 6px; font-size: 13px; font-weight: 700; color: var(--ts-ink); }
    `
  ]
})
export class RdOrdersComponent extends RdScreen implements OnInit, OnDestroy {
  /** a/products/restaurants/orders: every restaurant (the Trips team). */
  readonly allRoute = !this.rid;
  q: OrdersQuery = ordersQuery({ restaurantId: this.rid || null });
  page: OrdersPage | null = null;
  loading = true;
  error: unknown = null;
  /** The branches of the restaurant shown (the «الفرع» chip and filter). */
  branches: Branch[] = [];
  private branchesOf: number | null = null;
  /** The open «فلاتر» sheet's copy of the query, and the branches of the restaurant it picked. */
  draft: OrdersQuery | null = null;
  draftBranches: Branch[] = [];
  rulesOpen = false;
  readonly search$ = new Subject<string>();
  private req?: Subscription;
  private timer?: ReturnType<typeof setInterval>;
  readonly byId = (_: number, o: DeliveryOrder) => o.id;
  readonly items = itemsCount;

  /** The Trips team (a vendor sees its own restaurants only). */
  get admin(): boolean {
    return !this.vendor;
  }

  ngOnInit(): void {
    this.subs.add(
      this.search$.pipe(debounceTime(350)).subscribe((v) => {
        this.q = { ...this.q, search: v };
        this.load();
      })
    );
    this.load();
    this.loadBranches();
    this.timer = setInterval(() => this.load(true), REFRESH_EVERY);
  }

  override ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.req?.unsubscribe();
    super.ngOnDestroy();
  }

  /** Reads the orders; [quiet]: keeps the list on screen (the 30-second refresh, after an action). */
  load(quiet = false): void {
    if (!quiet) {
      this.loading = true;
      this.error = null;
    }
    this.req?.unsubscribe();
    this.req = this.api.orders(this.q).subscribe({
      next: (p) => {
        this.page = p;
        this.loading = false;
        this.error = null;
      },
      error: (e) => {
        this.loading = false;
        if (quiet && this.page) return;
        this.page = null;
        this.error = e;
      }
    });
  }

  private loadBranches(): void {
    const rid = this.q.restaurantId;
    if (rid === this.branchesOf) return;
    this.branchesOf = rid;
    this.branches = [];
    if (rid == null) return;
    this.subs.add(this.api.branches(rid).subscribe({ next: (b) => (this.q.restaurantId === rid ? (this.branches = b) : null), error: () => (this.branches = []) }));
  }

  subtitle(): string {
    if (this.admin && this.allRoute) return this.text.tr('RD.allRestaurantsAdmin');
    return this.join(this.restaurantName, this.branchLabel());
  }

  branchLabel(): string {
    const b = this.q.branchId == null ? null : this.branches.find((x) => x.id === this.q.branchId);
    return b?.name ?? this.text.tr('RD.allBranches');
  }

  restaurantLabel(): string {
    if (this.q.restaurantId == null) return this.text.tr('RD.allRestaurants');
    return this.page?.restaurants.find((r) => r.id === this.q.restaurantId)?.name ?? '';
  }

  dateLabel(d: string): string {
    return d === 'yesterday' ? 'RD.yesterday' : d === '7d' ? 'RD.last7' : d === 'month' ? 'RD.thisMonth' : 'RD.today';
  }

  dateText(): string {
    return this.text.tr(this.dateLabel(this.q.date));
  }

  filtersCount(): number {
    return activeFilters(this.q, this.admin && this.allRoute);
  }

  kindItems(): { key: string; label: string }[] {
    return [
      { key: '', label: this.text.tr('RD.all') },
      { key: 'Delivery', label: this.text.tr('RD.delivery') },
      { key: 'Pickup', label: this.text.tr('RD.pickup') }
    ];
  }

  statusItems(): ChipItem[] {
    return [
      { key: '', label: this.text.tr('RD.all'), count: this.page?.total ?? null },
      ...STATUS_TABS.map((s) => ({ key: s, label: this.text.tr(ORDER_STATUS_KEY[s]), count: this.page ? (this.page.counts[s] ?? 0) : null }))
    ];
  }

  /** The tab shown: one state, «الكل», or none (several states from «فلاتر»). */
  shownStatus(): string {
    return this.q.statuses.length === 1 ? this.q.statuses[0] : this.q.statuses.length ? '-' : '';
  }

  setKind(k: string): void {
    this.q = { ...this.q, kinds: k ? [k] : [] };
    this.load();
  }

  setStatus(k: string): void {
    this.q = { ...this.q, statuses: k ? [k as OrderStatus] : [] };
    this.load();
  }

  placeLine(o: DeliveryOrder): string {
    return this.join(
      this.admin && this.allRoute ? o.restaurantName : null,
      this.text.tr(o.isPickup ? 'RD.pickup' : 'RD.delivery'),
      o.branchName,
      o.isPickup ? null : o.area
    );
  }

  courierLine(o: DeliveryOrder): string {
    if (o.statusNote) return o.statusNote;
    const name = this.text.tr('RD.theCourier');
    return o.etaMinutes == null ? this.text.tr('RD.withCourier', { name }) : this.text.tr('RD.withCourierEta', { name, min: this.num(o.etaMinutes) });
  }

  open(o: DeliveryOrder): void {
    this.router.navigateByUrl(rdPath(this.vendor, this.rid || o.restaurantId, `orders/${o.id}`));
  }

  // ---- ط٣ «فلاتر الطلبات» ----

  openFilters(): void {
    this.draft = { ...this.q, kinds: [...this.q.kinds], statuses: [...this.q.statuses], cancelledBy: [...this.q.cancelledBy], cancelReasons: [...this.q.cancelReasons] };
    this.draftBranches = this.branches;
    if (this.draft.restaurantId != null && this.branchesOf !== this.draft.restaurantId) this.loadDraftBranches(this.draft.restaurantId);
  }

  private loadDraftBranches(rid: number | null): void {
    this.draftBranches = [];
    if (rid == null) return;
    this.subs.add(this.api.branches(rid).subscribe({ next: (b) => (this.draft?.restaurantId === rid ? (this.draftBranches = b) : null), error: () => null }));
  }

  toggle<T extends string>(list: T[], k: string): T[] {
    return list.includes(k as T) ? list.filter((x) => x !== k) : [...list, k as T];
  }

  draftRestaurant(k: string): void {
    if (!this.draft) return;
    const rid = k ? +k : null;
    if (rid === this.draft.restaurantId) return;
    this.draft.restaurantId = rid;
    this.draft.branchId = null;
    this.loadDraftBranches(rid);
  }

  draftKind(k: string): void {
    if (!this.draft) return;
    const s = this.toggle(this.draft.kinds.length ? this.draft.kinds : ['Delivery', 'Pickup'], k);
    this.draft.kinds = s.length === 2 ? [] : s;
  }

  draftStatus(k: string): void {
    if (this.draft) this.draft.statuses = this.toggle(this.draft.statuses, k);
  }

  /** «امسح الكل»: back to today's orders of every branch (the restaurant of the route stays). */
  clearAll(): void {
    this.draft = null;
    this.q = ordersQuery({ restaurantId: this.rid || null, search: this.q.search });
    this.loadBranches();
    this.load();
  }

  applyFilters(): void {
    if (!this.draft) return;
    this.q = this.draft;
    this.draft = null;
    this.loadBranches();
    this.load();
  }

  restaurantItems(): ChipItem[] {
    return [{ key: '', label: this.text.tr('RD.allRestaurants') }, ...(this.page?.restaurants ?? []).map((r) => ({ key: '' + r.id, label: r.name }))];
  }

  draftKindItems(): ChipItem[] {
    return [
      { key: 'Delivery', label: this.text.tr('RD.delivery') },
      { key: 'Pickup', label: this.text.tr('RD.pickup') }
    ];
  }

  draftStatusItems(): ChipItem[] {
    return STATUS_TABS.map((s) => ({ key: s, label: this.text.tr(ORDER_STATUS_KEY[s]) }));
  }

  cancelledByItems(): ChipItem[] {
    return [
      { key: 'Customer', label: this.text.tr('RD.byCustomer') },
      { key: 'Branch', label: this.text.tr('RD.byBranch') },
      { key: 'Trips', label: this.text.tr('RD.byTrips') },
      { key: 'Timeout', label: this.text.tr('RD.byTimeout') }
    ];
  }

  reasonItems(): ChipItem[] {
    return [
      { key: 'MissingItem', label: this.text.tr('RD.stMissing') },
      { key: 'NoAnswer', label: this.text.tr('RD.reasonNoAnswer') },
      { key: 'Admin', label: this.text.tr('RD.reasonAdmin') },
      { key: 'OutOfZone', label: this.text.tr('RD.reasonOutOfZone') }
    ];
  }

  branchItems(): ChipItem[] {
    return [{ key: '', label: this.text.tr('RD.allBranches') }, ...this.draftBranches.map((b) => ({ key: '' + b.id, label: b.area || b.name }))];
  }

  dateItems(): ChipItem[] {
    return ['today', 'yesterday', '7d', 'month'].map((d) => ({ key: d, label: this.text.tr(this.dateLabel(d)) }));
  }

  courierItems(): ChipItem[] {
    return [{ key: '', label: this.text.tr('RD.allCouriers') }, ...(this.page?.couriers ?? []).map((c) => ({ key: c, label: c }))];
  }

  /** «التقييم»: الكل / اتقيّمت / الأقل من 3 نجوم (20 Dec 2026). */
  ratingItems(): ChipItem[] {
    return [
      { key: '', label: this.text.tr('RD.all') },
      { key: 'rated', label: this.text.tr('RD.ratingRated') },
      { key: 'low', label: this.text.tr('RD.ratingLow') }
    ];
  }

  ratingLabel(r: OrderRatingFilter): string {
    return this.text.tr(r === 'low' ? 'RD.ratingLow' : 'RD.ratingRated');
  }

  feeItems(): ChipItem[] {
    return [
      { key: 'Paid', label: this.text.tr('RD.feePaid') },
      { key: 'Refunded', label: this.text.tr('RD.feeRefunded') }
    ];
  }
}

// ---------------- ب «طلبات التوصيل» of one branch ----------------

/** The tabs of a branch's orders: a missing-dish order sits under «جديدة», a no-show pickup under «جاهزة». */
const BRANCH_TABS: OrderStatus[] = ['New', 'Preparing', 'Ready', 'WithCourier'];

@Component({
  selector: 'ts-rd-branch-orders',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...LISTS, ...RD_UI],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.deliveryOrders' | translate" [subtitle]="join(restaurantName, branchName)"></ts-appbar>
      <div class="ts-listbar">
        <ts-segmented [items]="tabs()" [selected]="tab" (changed)="tab = $any($event)"></ts-segmented>
      </div>
      <ts-loading *ngIf="loading && !page"></ts-loading>
      <ts-error *ngIf="error && !page" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="page">
        <ts-empty *ngIf="!shown().length" icon="ti ti-receipt-off" [message]="'RD.noOrdersHere' | translate"></ts-empty>
        <ng-container *ngFor="let o of shown(); trackBy: byId">
          <!-- a new order: tick what's there, then accept (without what ran out) or reject -->
          <section *ngIf="o.status === 'New'; else rowCard" class="ts-section rd-new-card">
            <div class="ts-spread">
              <h2 class="ts-grow rd-new-card__title">{{ 'RD.newOrderCode' | translate: { code: o.code } }}</h2>
              <ts-pill tone="pending">{{ 'RD.waitingFor' | translate: { time: ago(o.createdAt) } }}</ts-pill>
            </div>
            <p class="ts-muted rd-line">{{ join(o.customerName, o.area, o.distanceKm != null ? ('RD.kmAway' | translate: { km: num(o.distanceKm) }) : null) }}</p>
            <p *ngIf="o.wantedAt || o.isPickup" class="ts-muted rd-line"><strong>{{ (o.isPickup ? 'RD.pickupTime' : 'RD.deliveryTime') | translate }}: {{ wantedTime(o) }}</strong></p>
            <p class="rd-label">{{ 'RD.tickAvailable' | translate }}</p>
            <label *ngFor="let x of o.lines" class="rd-check-line">
              <input type="checkbox" class="form-check-input" [checked]="!isMarked(o, x.id)" (change)="toggleMissing(o, x.id)" />
              <span class="ts-grow" [class.rd-struck]="isMarked(o, x.id)"><strong>{{ x.quantity }}× {{ x.name }}</strong></span>
              <ts-tag *ngIf="isMarked(o, x.id); else price" tone="danger">{{ 'RD.ranOut' | translate }}</ts-tag>
              <ng-template #price><span class="ts-muted ts-num">{{ num(x.price) }}</span></ng-template>
            </label>
            <ts-rd-note *ngIf="marked(o).length" tone="pending">{{ 'RD.ranOutNote' | translate }}</ts-rd-note>
            <div class="ts-wide-row rd-actions">
              <button type="button" class="btn btn-outline-danger" [disabled]="busy.has(o.id)" (click)="reject(o)">{{ 'RD.reject' | translate }}</button>
              <button type="button" class="btn btn-primary" style="flex: 2" [disabled]="busy.has(o.id)" (click)="accept(o)">
                <i class="ti" [class.ti-check]="!busy.has(o.id)" [class.pi]="busy.has(o.id)" [class.pi-spin]="busy.has(o.id)" [class.pi-spinner]="busy.has(o.id)"></i>
                {{ marked(o).length ? ('RD.acceptWithout' | translate: { names: markedNames(o) }) : ('RD.accept' | translate) }}
              </button>
            </div>
          </section>
          <ng-template #rowCard>
            <section class="ts-section rd-row-card" [class.is-late]="o.late" role="link" tabindex="0" (click)="open(o)" (keydown.enter)="open(o)">
              <div class="ts-spread">
                <strong class="ts-grow">#{{ o.code }} · {{ o.customerName }}</strong>
                <ts-rd-status *ngIf="o.status === 'MissingItem' || o.status === 'NoShow'" [status]="o.status"></ts-rd-status>
                <ts-pill *ngIf="o.late" tone="danger">{{ 'RD.late' | translate }}</ts-pill>
              </div>
              <p class="ts-muted rd-line">{{ join(ago(o.createdAt), o.isPickup ? ('RD.pickup' | translate) : o.area, ('RD.cash' | translate) + ' ' + money(o.cash, o.currency)) }}</p>
              <p *ngIf="o.wantedAt || o.isPickup" class="ts-muted rd-line"><strong>{{ (o.isPickup ? 'RD.pickupTime' : 'RD.deliveryTime') | translate }}: {{ wantedTime(o) }}</strong></p>
              <button *ngIf="o.swapPending && subNames(o)" type="button" class="rd-plain" (click)="$event.stopPropagation(); go('orders/' + o.id + '/swap')">
                <ts-rd-note tone="ok" icon="ti ti-arrows-exchange">{{ 'RD.customerPicked' | translate: { names: subNames(o) } }}</ts-rd-note>
              </button>
              <button *ngIf="o.status === 'Preparing'" type="button" class="btn btn-primary ts-wide-btn rd-actions" [disabled]="busy.has(o.id)" (click)="$event.stopPropagation(); ready(o)">
                <i class="ti" [class.ti-check]="!busy.has(o.id)" [class.pi]="busy.has(o.id)" [class.pi-spin]="busy.has(o.id)" [class.pi-spinner]="busy.has(o.id)"></i>{{ 'RD.ready' | translate }}
              </button>
              <p *ngIf="o.status === 'WithCourier'" class="ts-muted rd-line">{{ courierLine(o) }}</p>
            </section>
          </ng-template>
        </ng-container>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .rd-new-card { border: 1px solid var(--ts-done-line); background: color-mix(in srgb, var(--ts-accent) 5%, var(--ts-surface)); }
      .rd-new-card__title { margin: 0; font-size: 17px; font-weight: 700; }
      .rd-line { margin: 4px 0 0; font-size: 13px; }
      .rd-label { margin: 10px 0 4px; font-size: 13px; font-weight: 600; }
      .rd-check-line { display: flex; align-items: center; gap: 10px; padding: 6px 0; cursor: pointer; }
      .rd-check-line .form-check-input { margin: 0; flex-shrink: 0; }
      .rd-struck { text-decoration: line-through; color: var(--ts-ink-faint); }
      .rd-actions { margin-top: 10px; }
      .rd-row-card { cursor: pointer; }
      .rd-row-card.is-late { background: var(--ts-danger-soft); }
      .rd-row-card:hover { box-shadow: var(--ts-shadow-raised); }
      .rd-plain { display: block; width: 100%; margin-top: 6px; padding: 0; border: 0; background: none; text-align: start; font: inherit; }
    `
  ]
})
export class RdBranchOrdersComponent extends RdScreen implements OnInit, OnDestroy {
  private readonly dialogs = inject(StaffDialogs);
  // a no-show pickup stays under «جاهزة», so the cashier can still hand it over if the customer comes late
  private readonly q = ordersQuery({
    restaurantId: this.rid,
    branchId: this.branchId,
    statuses: ['New', 'MissingItem', 'Preparing', 'Ready', 'NoShow', 'WithCourier']
  });
  page: OrdersPage | null = null;
  loading = true;
  error: unknown = null;
  branchName = '';
  tab: OrderStatus = 'New';
  /** The dishes ticked off as ran out, per new order. */
  private missing: Record<number, number[]> = {};
  readonly busy = new Set<number>();
  private req?: Subscription;
  private timer?: ReturnType<typeof setInterval>;
  readonly byId = (_: number, o: DeliveryOrder) => o.id;

  ngOnInit(): void {
    this.load();
    this.subs.add(this.api.branches(this.rid).subscribe({ next: (b) => (this.branchName = b.find((x) => x.id === this.branchId)?.name ?? ''), error: () => null }));
    this.timer = setInterval(() => this.load(true), REFRESH_EVERY);
  }

  override ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.req?.unsubscribe();
    super.ngOnDestroy();
  }

  load(quiet = false): void {
    if (!quiet) {
      this.loading = true;
      this.error = null;
    }
    this.req?.unsubscribe();
    this.req = this.api.orders(this.q).subscribe({
      next: (p) => {
        this.page = p;
        this.loading = false;
        this.error = null;
      },
      error: (e) => {
        this.loading = false;
        if (quiet && this.page) return;
        this.page = null;
        this.error = e;
      }
    });
  }

  private inTab(o: DeliveryOrder, tab: OrderStatus): boolean {
    return o.status === tab || (tab === 'New' && o.status === 'MissingItem') || (tab === 'Ready' && o.status === 'NoShow');
  }

  tabs(): { key: string; label: string; count: number; alert: boolean }[] {
    const all = this.page?.items ?? [];
    return BRANCH_TABS.map((s) => {
      const count = all.filter((o) => this.inTab(o, s)).length;
      return { key: s, label: this.text.tr(s === 'WithCourier' ? 'RD.onTheWay' : ORDER_STATUS_KEY[s]), count, alert: s === 'New' && count > 0 };
    });
  }

  shown(): DeliveryOrder[] {
    return (this.page?.items ?? []).filter((o) => this.inTab(o, this.tab));
  }

  marked(o: DeliveryOrder): number[] {
    return this.missing[o.id] ?? [];
  }

  isMarked(o: DeliveryOrder, line: number): boolean {
    return this.marked(o).includes(line);
  }

  toggleMissing(o: DeliveryOrder, line: number): void {
    const m = this.marked(o);
    this.missing[o.id] = m.includes(line) ? m.filter((x) => x !== line) : [...m, line];
  }

  markedNames(o: DeliveryOrder): string {
    const m = this.marked(o);
    return o.lines
      .filter((x) => m.includes(x.id))
      .map((x) => x.name)
      .join('، ');
  }

  subNames(o: DeliveryOrder): string {
    return o.lines
      .filter((x) => x.isSubstitute)
      .map((x) => x.name)
      .join('، ');
  }

  courierLine(o: DeliveryOrder): string {
    const name = this.text.tr('RD.theCourier');
    return o.etaMinutes == null ? this.text.tr('RD.withCourier', { name }) : this.text.tr('RD.withCourierEta', { name, min: this.num(o.etaMinutes) });
  }

  open(o: DeliveryOrder): void {
    this.go(`orders/${o.id}`);
  }

  private async run(o: DeliveryOrder, call: Observable<DeliveryOrder>, done: string): Promise<void> {
    this.busy.add(o.id);
    const res = await runOrderAction(this.text, call, done, () => this.load(true));
    this.busy.delete(o.id);
    if (res) {
      delete this.missing[o.id];
      this.load(true);
    }
  }

  async reject(o: DeliveryOrder): Promise<void> {
    const reason = await this.dialogs.ask({ title: this.text.tr('RD.reject'), label: this.text.tr('RD.rejectReason') });
    if (reason == null) return;
    await this.run(o, this.api.reject(o.id, reason), this.text.tr('RD.rejected'));
  }

  accept(o: DeliveryOrder): void {
    const m = this.marked(o);
    this.run(o, this.api.accept(o.id, m), this.text.tr(m.length ? 'RD.missingSent' : 'RD.accepted'));
  }

  ready(o: DeliveryOrder): void {
    this.run(o, this.api.ready(o.id), this.text.tr(o.isPickup ? 'RD.customerNotified' : 'RD.sentToCouriers'));
  }
}
