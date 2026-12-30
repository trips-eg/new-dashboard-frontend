import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { StaffDialogs } from '../ui/dialogs';
import { KIT, StaffText } from '../ui/kit';
import { parseAmount } from '../core/format';
import { CardData } from '../core/last-answers';
import { P, StaffSession } from '../core/session';
import { StaffHttp } from '../core/staff-http';

interface DueItem {
  itemType: number;
  itemId: number;
  itemName: string;
  now: boolean;
  /** Tickets of an outing, reservations of the other products. */
  count: number;
  amount: number;
}

interface DueVendor {
  vendorId: number;
  vendorName: string;
  total: number;
  now: number;
  later: number;
  /** In total and now, but in no item: what the admin's «الباقي الحقيقي» adds to the bookings. An older server sends none. */
  adjustment?: number;
  items: DueItem[];
}

interface DueToVendors {
  total: number;
  now: number;
  later: number;
  nowTickets: number;
  nowOthers: number;
  laterTickets: number;
  laterOthers: number;
  vendors: DueVendor[];
}

/**
 * The due-to-vendors card, opened (30 Dec 2026, the owner: «هو هيدفعه لإيه بالظبط ولمين», as simple as can be): what to
 * pay now and what waits, then each vendor with the products behind the amount.
 */
@Component({
  selector: 'ts-due-to-vendors',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'DUE.title' | translate"></ts-appbar>
      <ts-loading *ngIf="data.loading && !data.value"></ts-loading>
      <ts-error *ngIf="data.failed && !data.value" (retry)="load()"></ts-error>
      <ts-not-updated *ngIf="data.failed && data.value" (retry)="load()"></ts-not-updated>
      <ng-container *ngIf="data.value as d">
        <div class="ts-list-card ts-list-card--col">
          <span class="dv-row"><span>{{ 'DUE.total' | translate }}</span><strong class="ts-num dv-total">{{ d.total | ts }} {{ 'APP.egp' | translate }}</strong></span>
          <div class="dv-boxes">
            <div class="dv-box dv-box--now">
              <strong>{{ 'DUE.now' | translate }}</strong>
              <span class="ts-num dv-big">{{ d.now | ts }}</span>
              <small *ngIf="d.nowTickets">{{ 'DUE.nowTickets' | translate: { n: d.nowTickets | ts } }}</small>
              <small *ngIf="d.nowOthers">{{ 'DUE.nowOthers' | translate: { n: d.nowOthers | ts } }}</small>
            </div>
            <div class="dv-box dv-box--later">
              <strong>{{ 'DUE.later' | translate }}</strong>
              <span class="ts-num dv-big">{{ d.later | ts }}</span>
              <small *ngIf="d.laterTickets">{{ 'DUE.laterTickets' | translate: { n: d.laterTickets | ts } }}</small>
              <small *ngIf="d.laterOthers">{{ 'DUE.laterOthers' | translate: { n: d.laterOthers | ts } }}</small>
            </div>
          </div>
        </div>
        <ts-empty *ngIf="!d.vendors.length" icon="ti ti-circle-check" [message]="'DUE.none' | translate"></ts-empty>
        <details *ngFor="let v of d.vendors; trackBy: byVendor" class="ts-list-card ts-list-card--col dv-vendor">
          <summary>
            <span class="dv-row">
              <span class="ts-card-title">{{ v.vendorName }}</span>
              <strong class="ts-num dv-pay">{{ v.total | ts }}</strong>
              <i class="ti ti-chevron-down" aria-hidden="true"></i>
            </span>
            <span class="dv-parts">
              <span class="dv-now" *ngIf="v.now">{{ (onlyTickets(v) ? 'DUE.usedN' : 'DUE.nowN') | translate: { n: v.now | ts } }}</span>
              <span class="ts-muted" *ngIf="v.later">{{ (onlyTickets(v) ? 'DUE.notUsedN' : 'DUE.laterN') | translate: { n: v.later | ts } }}</span>
            </span>
          </summary>
          <div class="dv-item" *ngFor="let i of v.items" [class.is-later]="!i.now">
            <span class="dv-row"><span>{{ i.itemName }}</span><strong class="ts-num">{{ i.amount | ts }}</strong></span>
            <small>{{ why(i) | translate: { n: i.count | ts } }}</small>
          </div>
          <div class="dv-item" *ngIf="v.adjustment">
            <span class="dv-row"><span>{{ 'DUE.adjustment' | translate }}</span><strong class="ts-num" dir="ltr">{{ v.adjustment > 0 ? '+' : '' }}{{ v.adjustment | ts }}</strong></span>
          </div>
          <button *ngIf="canEdit" type="button" class="btn btn-secondary ts-wide-btn dv-real" [disabled]="busy" (click)="setReal(v)">
            <i class="ti ti-pencil"></i>{{ 'DUE.setReal' | translate }}
          </button>
          <a class="btn btn-primary ts-wide-btn" routerLink="/a/more/settlements" [queryParams]="{ vendorId: v.vendorId, vendor: v.vendorName }">
            <i class="ti ti-cash"></i>{{ 'DUE.bookings' | translate }}
          </a>
        </details>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .dv-row { display: flex; align-items: center; gap: 10px; }
      .dv-row > :first-child { flex: 1; min-width: 0; }
      .dv-total { font-size: 20px; }
      .dv-boxes { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-top: 4px; }
      .dv-box { display: flex; flex-direction: column; gap: 2px; padding: 12px 14px; border-radius: 14px; }
      .dv-box--now { background: var(--ts-ok-bg); color: var(--ts-ok-fg); }
      .dv-box--later { background: var(--ts-hover); color: var(--ts-ink); }
      .dv-big { font-size: 22px; font-weight: 700; }
      .dv-vendor { margin-top: 10px; }
      summary { display: block; cursor: pointer; list-style: none; }
      summary::-webkit-details-marker { display: none; }
      summary .ti { transition: transform 0.15s; }
      details[open] summary .ti { transform: rotate(180deg); }
      .dv-pay { font-size: 18px; }
      .dv-parts { display: flex; flex-wrap: wrap; gap: 2px 14px; margin-top: 4px; }
      .dv-now { color: var(--ts-ok-fg); }
      .dv-real { margin-bottom: 8px; }
      .dv-item { padding: 10px 0; border-top: 1px solid var(--ts-line); }
      .dv-item small { color: var(--ts-ok-fg); }
      .dv-item.is-later { opacity: 0.75; }
      .dv-item.is-later small { color: inherit; }
      details[open] summary { margin-bottom: 10px; }
    `
  ]
})
export class DueToVendorsComponent implements OnInit, OnDestroy {
  private readonly http = inject(StaffHttp);
  private readonly dialogs = inject(StaffDialogs);
  private readonly text = inject(StaffText);
  readonly canEdit = inject(StaffSession).can(P.companyWalletEdit);
  busy = false;
  readonly data = new CardData<DueToVendors>();
  readonly byVendor = (_: number, v: DueVendor) => v.vendorId;

  ngOnInit(): void {
    this.load();
  }

  /** Read again every time it opens: coming back from paying a vendor shows what is left. */
  load(): void {
    this.data.load('due-to-vendors', () => this.http.get<DueToVendors>('/api/staff/analytics/due-to-vendors'), 0);
  }

  onlyTickets(v: DueVendor): boolean {
    return v.items.length > 0 && v.items.every((i) => i.itemType === 2);
  }

  /** «الباقي الحقيقي» (30 Dec 2026): what is really left, typed by the admin. Left empty, back to what the bookings say. */
  async setReal(v: DueVendor): Promise<void> {
    const typed = await this.dialogs.ask({
      title: this.text.tr('DUE.setReal'),
      label: this.text.tr('DUE.realHint', { vendor: v.vendorName }),
      initial: String(v.total),
      required: false,
      number: true
    });
    if (typed === null) return;
    const amount = typed.trim() ? parseAmount(typed.replace(/,/g, '')) : null;
    if (typed.trim() && (amount === null || amount < 0)) return this.text.showError(this.text.tr('DUE.realInvalid'));
    this.busy = true;
    try {
      await firstValueFrom(this.http.put(`/api/staff/analytics/due-to-vendors/${v.vendorId}/real-balance`, { amount }));
      this.text.showDone(this.text.tr('DUE.realDone'));
      this.load();
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }

  why(i: DueItem): string {
    if (i.itemType === 2) return i.now ? 'DUE.ticketsUsed' : 'DUE.ticketsNotUsed';
    return i.now ? 'DUE.dayPassed' : 'DUE.dayToCome';
  }

  ngOnDestroy(): void {
    this.data.destroy();
  }
}
