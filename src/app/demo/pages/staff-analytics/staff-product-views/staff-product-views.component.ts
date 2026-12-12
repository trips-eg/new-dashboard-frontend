import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { ProductViews, ProductViewsRow, Range, StaffAnalyticsService, moduleOf } from '../staff-analytics.service';
import { STAFF_UI, fmtNum } from '../staff-ui';
import { itemType } from 'src/app/staff/core/enums';

/** The columns a list can be sorted by. */
export type ViewsSort = 'inRange' | 'today' | 'week' | 'month' | 'viewersInRange';

/** The module chips: all, trips (1), outings (2), Hajj/Umrah (4); hotels and restaurants are not counted yet. */
const MODULE_CHIPS: { value: number | null; label: string }[] = [
  { value: null, label: 'PV.all' },
  { value: 1, label: 'STAFF_UI.TRIPS' },
  { value: 2, label: 'STAFF_UI.OUTINGS' },
  { value: 4, label: 'STAFF_UI.HAJJ' }
];

/** The rows of [items] whose name or vendor holds [search], sorted by [sort] (most first, then the period, then the name). */
export function shownViews(items: ProductViewsRow[], sort: ViewsSort, search: string): ProductViewsRow[] {
  const q = search.trim().toLowerCase();
  const rows = q ? items.filter((r) => `${r.name} ${r.vendorName ?? ''}`.toLowerCase().includes(q)) : items.slice();
  return rows.sort((a, b) => b[sort] - a[sort] || b.inRange - a.inRange || b.month - a.month || a.name.localeCompare(b.name));
}

/**
 * «المنتجات الأكثر مشاهدة» (12 Dec 2026, the owner: «اكتر المنتجات اليوزرز دخلوا شافوها … وكل المنتج عدد اللي شافوه
 * انهاردة اخر اسبوع اخر شهر وفلتر فترة»): the views of each product's page in the customer app today, in the last 7 days,
 * the last 30 days and the period of the analytics range bar. One call: GET staff/analytics/product-views.
 */
@Component({
  selector: 'app-staff-product-views',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...STAFF_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-product-views.component.html',
  styles: [
    `
      .pv-tools { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; margin: 4px 0 12px; }
      .pv-search { max-width: 260px; }
      .pv-scroll { overflow-x: auto; }
      .pv-table { width: 100%; min-width: 760px; border-collapse: collapse; font-size: 13.5px; }
      .pv-table th { text-align: start; font-weight: 600; font-size: 12.5px; color: var(--ts-ink-muted); background: var(--ts-subtle); padding: 10px 12px; border-bottom: 1px solid var(--ts-line); white-space: nowrap; }
      .pv-table td { padding: 10px 12px; border-bottom: 1px solid var(--ts-line-table); vertical-align: middle; }
      .pv-table tr:last-child td { border-bottom: 0; }
      .pv-num { text-align: center !important; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .pv-sort { background: none; border: 0; padding: 0; font: inherit; color: inherit; cursor: pointer; white-space: nowrap; }
      .pv-sort.is-active { color: var(--ts-navy); font-weight: 800; }
      .pv-sort .ti { font-size: 12px; margin-inline-start: 2px; }
      .pv-rank { width: 36px; color: var(--ts-ink-faint); font-weight: 700; }
      .pv-name { display: flex; align-items: center; gap: 10px; min-width: 220px; }
      .pv-name a { font-weight: 700; color: var(--ts-ink); text-decoration: none; }
      .pv-name a:hover { text-decoration: underline; }
      .pv-name small { display: block; color: var(--ts-ink-faint); font-size: 12px; }
      .pv-dot { width: 30px; height: 30px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; flex: none; }
      .pv-strong { font-weight: 800; color: var(--ts-navy); }
      .pv-zero { color: var(--ts-ink-faint); }
      .pv-note { font-size: 12px; color: var(--ts-ink-faint); margin: 10px 0 0; }
      .is-loading { opacity: 0.6; }
    `
  ]
})
export class StaffProductViewsComponent implements OnChanges {
  @Input({ required: true }) range!: Range;

  private readonly api = inject(StaffAnalyticsService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly chips = MODULE_CHIPS;
  readonly moduleOf = moduleOf;
  readonly fmtNum = fmtNum;
  data?: ProductViews;
  loading = true;
  failed = false;
  module: number | null = null;
  sort: ViewsSort = 'inRange';
  search = '';
  rows: ProductViewsRow[] = [];
  private request?: Subscription;

  ngOnChanges(): void {
    this.load();
  }

  load(): void {
    this.request?.unsubscribe();
    this.loading = true;
    this.failed = false;
    this.request = this.api
      .productViews(this.range, this.module)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.data = d;
          this.loading = false;
          this.refresh();
        },
        error: () => {
          this.loading = false;
          this.failed = true;
          this.cdr.markForCheck();
        }
      });
  }

  setModule(m: number | null): void {
    if (this.module === m) return;
    this.module = m;
    this.load();
  }

  setSort(s: ViewsSort): void {
    this.sort = s;
    this.refresh();
  }

  setSearch(v: string): void {
    this.search = v;
    this.refresh();
  }

  private refresh(): void {
    this.rows = shownViews(this.data?.items ?? [], this.sort, this.search);
    this.cdr.markForCheck();
  }

  /** The product's page: /a/products/trips|outings|hajj/{id}. */
  link(r: ProductViewsRow): string[] {
    return ['/a/products', itemType(r.itemType).listKey, String(r.itemId)];
  }

  byKey(_: number, r: ProductViewsRow): string {
    return `${r.itemType}-${r.itemId}`;
  }

  /** dd/MM/yyyy of an API day (yyyy-MM-dd). */
  day(s: string | null | undefined): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s ?? '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
  }
}
