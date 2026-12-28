import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { ChipItem, LISTS } from '../ui/lists';
import { StaffDialogs } from '../ui/dialogs';
import { CINEMA_TYPE, ItemTypeInfo, OutingKind, RESTAURANT_TYPE, itemType } from '../core/enums';
import { P, StaffSession } from '../core/session';
import { mediaUrl } from '../core/staff-http';
import { fmtDate, fmtNum } from '../core/format';
import { NeedsDatesApi, NeedsDatesRow } from './needs-dates-api';
import { ProductsApi } from './products-api';
import { RestaurantsApi } from '../restaurants/restaurants-api';

/** «محتاجة تجديد أو إيقاف» (28 Dec 2026): trips, outings, Umrah and restaurants in one list, each renewed or stopped here. */
@Component({
  selector: 'ts-needs-dates',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT, ...LISTS],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'NEEDSDATES.title' | translate" [back]="false"></ts-appbar>
      <p class="ts-muted">{{ 'NEEDSDATES.hint' | translate }}</p>
      <ts-loading *ngIf="loading"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="!loading && !error">
        <div class="ts-listbar" *ngIf="rows.length">
          <ts-chipbar [items]="chips" [selected]="[type]" (tap)="type = $event"></ts-chipbar>
        </div>
        <ts-empty *ngIf="!shown.length" icon="ti ti-circle-check" [message]="'NEEDSDATES.none' | translate"></ts-empty>
        <article *ngFor="let r of shown; trackBy: key" class="ts-list-card nd-card" [attr.data-item]="key(0, r)">
          <a class="nd-main" [routerLink]="link(r)">
            <span class="ts-thumb" [style.background]="look(r).bg">
              <img *ngIf="img(r) as src; else icon" [src]="src" alt="" (error)="broken.add(key(0, r))" />
              <ng-template #icon><i [class]="look(r).icon" [style.color]="look(r).color" class="ts-thumb__icon"></i></ng-template>
            </span>
            <span class="ts-card-row__main">
              <span class="ts-card-title ts-clamp2">{{ r.name }}</span>
              <span class="ts-muted">{{ look(r).label | translate }}<ng-container *ngIf="r.vendorName"> · {{ r.vendorName }}</ng-container></span>
              <span class="ts-wrap nd-why">
                <ts-pill [tone]="r.reason === 'noDates' ? 'pending' : 'danger'">{{ why(r) }}</ts-pill>
                <ts-tag *ngIf="r.upcomingBookings > 0" tone="pending">{{ 'NEEDSDATES.bookings' | translate: { n: num(r.upcomingBookings) } }}</ts-tag>
              </span>
            </span>
          </a>
          <span class="nd-actions" *ngIf="mayEdit(r)">
            <a class="btn btn-primary btn-sm" [routerLink]="renew(r).path" [queryParams]="renew(r).query" data-renew>
              <i class="ti ti-calendar-plus"></i>{{ (r.itemType === 7 ? 'NEEDSDATES.renewAgreement' : 'NEEDSDATES.renew') | translate }}
            </a>
            <button type="button" class="btn btn-outline-danger btn-sm" [disabled]="busy.has(key(0, r))" (click)="stop(r)" data-stop>
              <i class="ti ti-player-pause"></i>{{ 'NEEDSDATES.stop' | translate }}
            </button>
          </span>
        </article>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .nd-card { flex-wrap: wrap; }
      .nd-main { display: flex; flex: 1 1 260px; align-items: center; gap: 12px; min-width: 0; color: inherit; text-decoration: none; }
      .nd-why { margin-top: 6px; }
      .nd-actions { display: flex; gap: 8px; }
      .nd-actions .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; margin: 0; white-space: nowrap; }
      @media (max-width: 620px) {
        .nd-actions { flex: 1 1 100%; }
        .nd-actions .btn { flex: 1; }
      }
    `
  ]
})
export class NeedsDatesComponent implements OnInit {
  private readonly api = inject(NeedsDatesApi);
  private readonly products = inject(ProductsApi);
  private readonly restaurants = inject(RestaurantsApi);
  private readonly session = inject(StaffSession);
  private readonly dialogs = inject(StaffDialogs);
  private readonly text = inject(StaffText);
  rows: NeedsDatesRow[] = [];
  /** The kind shown, '0' for all of them. */
  type = '0';
  loading = true;
  error: unknown = null;
  readonly busy = new Set<string>();
  readonly broken = new Set<string>();
  num = fmtNum;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = null;
    this.api.list().subscribe({
      next: (rows) => {
        this.rows = rows;
        this.loading = false;
      },
      error: (e) => {
        this.error = e;
        this.loading = false;
      }
    });
  }

  get chips(): ChipItem[] {
    const of = (t: ItemTypeInfo) => ({ key: String(t.value), label: this.text.tr(t.plural), dot: t.color, count: this.rows.filter((r) => r.itemType === t.value).length });
    return [{ key: '0', label: this.text.tr('NEEDSDATES.all'), count: this.rows.length }, ...[itemType(1), itemType(2), itemType(4), RESTAURANT_TYPE].map(of)];
  }

  get shown(): NeedsDatesRow[] {
    return this.type === '0' ? this.rows : this.rows.filter((r) => String(r.itemType) === this.type);
  }

  key = (_: number, r: NeedsDatesRow): string => `${r.itemType}-${r.itemId}`;

  look(r: NeedsDatesRow): ItemTypeInfo {
    return this.cinema(r) ? CINEMA_TYPE : itemType(r.itemType);
  }

  private cinema(r: NeedsDatesRow): boolean {
    return r.itemType === 2 && r.kind === OutingKind.cinema;
  }

  img(r: NeedsDatesRow): string | null {
    return this.broken.has(this.key(0, r)) ? null : mediaUrl(r.imageUrl);
  }

  link(r: NeedsDatesRow): unknown[] {
    return ['/a/products', this.cinema(r) ? 'cinemas' : this.look(r).listKey, r.itemId];
  }

  /** The product's own form; a restaurant's agreement, in the restaurants report. */
  renew(r: NeedsDatesRow): { path: string; query: Record<string, number> } {
    if (r.itemType === RESTAURANT_TYPE.value) return { path: '/a/products/restaurants/report', query: { agreement: r.itemId } };
    return { path: r.itemType === 1 ? '/form/trip' : r.itemType === 2 ? '/form/outing' : '/form/hajj', query: { id: r.itemId } };
  }

  mayEdit(r: NeedsDatesRow): boolean {
    return this.session.can(r.itemType === 1 ? P.travelEdit : r.itemType === 2 ? P.outingsEdit : r.itemType === 4 ? P.hajjEdit : P.companyCreate);
  }

  why(r: NeedsDatesRow): string {
    if (r.reason === 'noDates') return this.text.tr('NEEDSDATES.noDates');
    return this.text.tr(r.reason === 'agreementEnded' ? 'NEEDSDATES.agreementEnded' : 'NEEDSDATES.ended', { d: fmtDate(r.lastDate, this.text.arabic) });
  }

  async stop(r: NeedsDatesRow): Promise<void> {
    const key = this.key(0, r);
    if (this.busy.has(key)) return;
    const ok = await this.dialogs.confirm({
      title: this.text.tr('NEEDSDATES.stopTitle'),
      message: this.text.tr(r.upcomingBookings > 0 ? 'NEEDSDATES.stopQBookings' : 'NEEDSDATES.stopQ', { name: r.name, n: fmtNum(r.upcomingBookings) }),
      confirm: this.text.tr('NEEDSDATES.stop'),
      danger: true
    });
    if (!ok) return;
    this.busy.add(key);
    // bulk-deactivate only ever switches off (the outings' own endpoint toggles, and would turn one back on)
    const call: Observable<unknown> =
      r.itemType === RESTAURANT_TYPE.value ? this.restaurants.setPublished(r.itemId, false) : this.products.bulkDeactivate(r.itemType, [r.itemId]);
    call.subscribe({
      next: () => {
        this.busy.delete(key);
        this.rows = this.rows.filter((x) => x !== r);
        this.api.count$.next(this.rows.length);
        this.text.showDone(this.text.tr('NEEDSDATES.stopped'));
      },
      error: (e) => {
        this.busy.delete(key);
        this.text.showError(e);
      }
    });
  }
}
