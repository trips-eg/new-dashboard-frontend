import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { KIT, StaffText } from '../../ui/kit';
import { P, StaffSession } from '../../core/session';
import { fmtDateTime, fmtNum } from '../../core/format';
import { KpiTileComponent } from 'src/app/demo/pages/staff-analytics/staff-ui';
import { rdMoney } from '../delivery/delivery-ui';
import { COMPLAINT_STATUSES, Complaint, ComplaintStatus, ComplaintsApi, ComplaintsPage, ComplaintsQuery, telHref } from './complaints-api';

/** The pill of each status: «جديدة» red, «المطعم شافها» blue, «اتحلّت» green. */
const STATUS_TONE: Record<ComplaintStatus, string> = { new: 'expense', seen: 'info', resolved: 'success' };

/** How often the open page reads the complaints again (a new one shows even when its push didn't arrive). */
const REFRESH_EVERY = 60_000;

/**
 * a/products/restaurants/complaints «شكاوى المطاعم» (11 Dec 2026, the approved artboard "Dashboard-Complaints"): every
 * customer complaint on a restaurant order of the market of the «مصر | السعودية» switch, with the restaurant's and the
 * customer's numbers to call, and «اتحلّت» to close one.
 */
@Component({
  selector: 'ts-restaurant-complaints',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ...KIT, KpiTileComponent],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'RC.title' | translate" [subtitle]="'RC.subtitle' | translate"></ts-appbar>

      <div class="rc-filters">
        <label class="rc-filter">
          <span>{{ 'RC.restaurant' | translate }}</span>
          <select class="form-select" [ngModel]="q.restaurantId" (ngModelChange)="setRestaurant($event)" name="restaurant">
            <option [ngValue]="null">{{ 'RC.allRestaurants' | translate }}</option>
            <option *ngFor="let r of restaurants" [ngValue]="r.id">{{ r.name }}</option>
          </select>
        </label>
        <label class="rc-filter">
          <span>{{ 'RC.status' | translate }}</span>
          <select class="form-select" [ngModel]="q.status" (ngModelChange)="setStatus($event)" name="status">
            <option [ngValue]="null">{{ 'RC.allStatuses' | translate }}</option>
            <option *ngFor="let s of statuses" [ngValue]="s">{{ statusKey(s) | translate }}</option>
          </select>
        </label>
      </div>

      <div *ngIf="page" class="ts-kpi-grid rc-kpis">
        <ts-kpi icon="ti ti-alert-circle" tone="expense" [label]="'RC.stNew' | translate" [value]="num(page.newCount)"></ts-kpi>
        <ts-kpi icon="ti ti-eye-check" tone="info" [label]="'RC.stSeen' | translate" [value]="num(page.seenCount)"></ts-kpi>
        <ts-kpi icon="ti ti-circle-check" tone="success" [label]="'RC.stResolved' | translate" [value]="num(page.resolvedCount)"></ts-kpi>
      </div>

      <ts-loading *ngIf="loading && !page"></ts-loading>
      <ts-error *ngIf="error && !page" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="page">
        <ts-empty *ngIf="!page.items.length" icon="ti ti-mood-happy" [message]="'RC.none' | translate"></ts-empty>
        <div *ngIf="page.items.length" class="rc-table-wrap">
          <table class="rc-table">
            <thead>
              <tr>
                <th scope="col">{{ 'RC.colDate' | translate }}</th>
                <th scope="col">{{ 'RC.colRestaurant' | translate }}</th>
                <th scope="col">{{ 'RC.colOrder' | translate }}</th>
                <th scope="col">{{ 'RC.colCustomer' | translate }}</th>
                <th scope="col" class="rc-text-col">{{ 'RC.colComplaint' | translate }}</th>
                <th scope="col">{{ 'RC.colStatus' | translate }}</th>
                <th scope="col">{{ 'RC.colAction' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let c of page.items; trackBy: byId">
                <td class="rc-nowrap rc-muted">{{ when(c.createdAt) }}</td>
                <td>
                  <strong>{{ place(c) }}</strong>
                  <a *ngIf="tel(c.restaurantPhone) as href" class="rc-tel" [href]="href" dir="ltr"><i class="ti ti-phone" aria-hidden="true"></i>{{ c.restaurantPhone }}</a>
                </td>
                <td class="rc-nowrap">
                  <strong class="ts-num" dir="ltr">#{{ c.orderNumber || c.bookingId }}</strong>
                  <small *ngIf="c.kind">{{ kindKey(c.kind) | translate }}</small>
                  <small *ngIf="c.total != null">{{ money(c) }}</small>
                </td>
                <td>
                  <strong>{{ c.customerName || '—' }}</strong>
                  <a *ngIf="tel(c.customerPhone) as href" class="rc-tel" [href]="href" dir="ltr"><i class="ti ti-phone" aria-hidden="true"></i>{{ c.customerPhone }}</a>
                </td>
                <td class="rc-text">{{ c.text }}</td>
                <td><ts-pill [tone]="tone(c.status)">{{ statusKey(c.status) | translate }}</ts-pill></td>
                <td>
                  <button
                    *ngIf="c.status !== 'resolved'; else closed"
                    type="button"
                    class="btn btn-outline-success btn-sm rc-nowrap"
                    [disabled]="!canResolve || busy.has(c.bookingId)"
                    [title]="canResolve ? '' : ('RC.cannotResolve' | translate)"
                    (click)="resolve(c)"
                  >
                    <i class="ti ti-check" aria-hidden="true"></i>{{ 'RC.resolve' | translate }}
                  </button>
                  <ng-template #closed>
                    <small class="rc-muted">{{ resolvedLine(c) }}</small>
                  </ng-template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="rc-note">{{ 'RC.note' | translate }}</p>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .rc-filters { display: flex; flex-wrap: wrap; gap: 10px; margin: 4px 0 14px; }
      .rc-filter { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--ts-ink-muted); min-width: 180px; }
      .rc-kpis { margin-bottom: 14px; }
      .rc-table-wrap { overflow-x: auto; background: var(--ts-surface); border: 1px solid var(--ts-line); border-radius: 14px; }
      .rc-table { width: 100%; min-width: 900px; border-collapse: collapse; font-size: 13.5px; }
      .rc-table th { text-align: start; font-weight: 600; font-size: 12.5px; color: var(--ts-ink-muted); background: var(--ts-subtle); padding: 10px 12px; border-bottom: 1px solid var(--ts-line); white-space: nowrap; }
      .rc-table td { padding: 12px; border-bottom: 1px solid var(--ts-line-table); vertical-align: top; text-align: start; }
      .rc-table tr:last-child td { border-bottom: 0; }
      .rc-table td strong { display: block; }
      .rc-table td small { display: block; color: var(--ts-ink-faint); font-size: 12px; margin-top: 2px; }
      .rc-text-col { width: 30%; }
      .rc-text { line-height: 1.6; white-space: pre-line; overflow-wrap: anywhere; }
      .rc-nowrap { white-space: nowrap; }
      .rc-muted { color: var(--ts-ink-muted); }
      .rc-tel { display: inline-flex; align-items: center; gap: 4px; margin-top: 4px; font-size: 13px; font-weight: 700; color: var(--ts-blue); text-decoration: none; }
      .rc-tel:hover { text-decoration: underline; }
      .rc-table .btn .ti { margin-inline-end: 4px; }
      .rc-note { font-size: 12px; color: var(--ts-ink-faint); margin-top: 10px; }
    `
  ]
})
export class RestaurantComplaintsComponent implements OnInit, OnDestroy {
  private readonly api = inject(ComplaintsApi);
  private readonly text = inject(StaffText);
  private readonly session = inject(StaffSession);

  readonly statuses = COMPLAINT_STATUSES;
  /** «اتحلّت» needs Company.Create, as on the server. */
  readonly canResolve = this.session.can(P.companyCreate);
  q: ComplaintsQuery = { status: null, restaurantId: null };
  page: ComplaintsPage | null = null;
  /** The restaurant filter's list, kept from the first answer (the server lists them before the filters). */
  restaurants: { id: number; name: string }[] = [];
  loading = false;
  error: unknown = null;
  readonly busy = new Set<number>();
  private sub?: Subscription;
  private timer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.load();
    this.timer = setInterval(() => this.load(true), REFRESH_EVERY);
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    if (this.timer) clearInterval(this.timer);
  }

  /** Reads the complaints of the filters; [quiet] keeps the page on screen and says nothing when it fails. */
  load(quiet = false): void {
    this.sub?.unsubscribe();
    if (!quiet) {
      this.loading = true;
      this.error = null;
    }
    this.sub = this.api.list(this.q).subscribe({
      next: (p) => {
        this.page = p;
        if (p.restaurants.length) this.restaurants = p.restaurants;
        this.loading = false;
        this.error = null;
      },
      error: (e) => {
        this.loading = false;
        if (!quiet) {
          this.error = e;
          this.page = null;
        }
      }
    });
  }

  setRestaurant(id: number | null): void {
    this.q = { ...this.q, restaurantId: id };
    this.page = null;
    this.load();
  }

  setStatus(s: ComplaintStatus | null): void {
    this.q = { ...this.q, status: s };
    this.page = null;
    this.load();
  }

  resolve(c: Complaint): void {
    if (this.busy.has(c.bookingId)) return;
    this.busy.add(c.bookingId);
    this.api.resolve(c.bookingId).subscribe({
      next: (saved) => {
        this.busy.delete(c.bookingId);
        this.text.showDone(this.text.tr('RC.resolvedDone'));
        if (this.page) {
          const was = c.status;
          // a filter on a status the complaint left drops it; the counters move with it
          const items = this.q.status && this.q.status !== saved.status ? this.page.items.filter((x) => x.bookingId !== c.bookingId) : this.page.items.map((x) => (x.bookingId === c.bookingId ? saved : x));
          const moved = was !== saved.status;
          this.page = {
            ...this.page,
            items,
            total: items.length,
            newCount: this.page.newCount - (moved && was === 'new' ? 1 : 0),
            seenCount: this.page.seenCount - (moved && was === 'seen' ? 1 : 0),
            resolvedCount: this.page.resolvedCount + (moved && saved.status === 'resolved' ? 1 : 0)
          };
        }
      },
      error: (e) => {
        this.busy.delete(c.bookingId);
        this.text.showError(e);
      }
    });
  }

  byId(_: number, c: Complaint): number {
    return c.bookingId;
  }

  num(v: number): string {
    return fmtNum(v);
  }

  tone(s: ComplaintStatus): any {
    return STATUS_TONE[s];
  }

  statusKey(s: ComplaintStatus): string {
    return s === 'seen' ? 'RC.stSeen' : s === 'resolved' ? 'RC.stResolved' : 'RC.stNew';
  }

  kindKey(kind: string): string {
    const k = kind.toLowerCase();
    return k === 'delivery' ? 'RC.kindDelivery' : k === 'pickup' ? 'RC.kindPickup' : 'RC.kindDineIn';
  }

  tel(phone: string | null): string | null {
    return telHref(phone);
  }

  when(at: string | null): string {
    return at ? fmtDateTime(at, this.text.arabic) : '—';
  }

  place(c: Complaint): string {
    return [c.restaurantName, c.branchName].filter((x) => !!x).join(' · ') || '—';
  }

  money(c: Complaint): string {
    return rdMoney(c.total, this.text.arabic, c.currency);
  }

  /** «حلّها Omar · 9 ديسمبر 8:15م». */
  resolvedLine(c: Complaint): string {
    const who = c.resolvedBy ? this.text.tr('RC.resolvedBy', { name: c.resolvedBy }) : this.text.tr('RC.stResolved');
    return c.resolvedAt ? `${who} · ${this.when(c.resolvedAt)}` : who;
  }
}
