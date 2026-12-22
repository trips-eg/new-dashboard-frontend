import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { LISTS } from '../ui/lists';
import { SheetComponent } from '../ui/dialogs';
import { FieldComponent } from '../forms/form-kit';
import { P, StaffSession } from '../core/session';
import { mediaUrl } from '../core/staff-http';
import { fmtDate, fmtNum } from '../core/format';
import { saveBlob } from './delivery/delivery-ui';
import { RestaurantReport, RestaurantReportRow, RestaurantsApi } from './restaurants-api';
import {
  REPORT_STATUS_KEY,
  REPORT_SYSTEM_KEY,
  ReportFilter,
  agreementDates,
  dealLabel,
  discountRange,
  feeExtras,
  feeLine,
  filterReport,
  generalFeeLine,
  partFeeLine,
  ratingCell,
  reportCsv,
  reportCurrency,
  reportFilter,
  reportStatus,
  reportSummary,
  reportSystems,
  shortNotes
} from './restaurants-report';

const STATUS_TONE = { visible: 'ok', hidden: 'neutral', blocked: 'danger' } as const;

/**
 * a-restaurants-report «تقرير المطاعم» (20 Dec 2026, admins only): every restaurant on one screen with its systems,
 * branches, deal, discounts, Trips fees, rating, orders and agreement. A row opens for the details and «عدّل الاتفاق»;
 * «نزّل Excel» saves the rows shown.
 */
@Component({
  selector: 'ts-restaurants-report',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT, ...LISTS, SheetComponent, FieldComponent],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'RREP.title' | translate" [subtitle]="report ? ('RREP.subtitle' | translate: { n: num(shown().length), all: num(report.rows.length) }) : null">
        <button *ngIf="admin && report" type="button" class="btn btn-secondary" [disabled]="!shown().length" (click)="exportCsv()" data-report-export>
          <i class="ti ti-file-spreadsheet"></i>{{ 'RREP.export' | translate }}
        </button>
      </ts-appbar>

      <ts-empty *ngIf="!admin" icon="ti ti-lock" [message]="'STAFF_UI.ADMIN_ONLY' | translate"></ts-empty>
      <ng-container *ngIf="admin">
        <ts-loading *ngIf="loading && !report"></ts-loading>
        <ts-error *ngIf="error && !report" [error]="error" (retry)="load()"></ts-error>

        <ng-container *ngIf="report">
          <div class="rr-summary" data-report-summary>
            <span class="rr-stat"><strong>{{ num(summary.total) }}</strong>{{ 'RREP.sumRestaurants' | translate }}</span>
            <span class="rr-stat"><i class="ti ti-motorbike"></i><strong>{{ num(summary.delivery) }}</strong>{{ 'RREP.sumDelivery' | translate }}</span>
            <span class="rr-stat"><i class="ti ti-shopping-bag"></i><strong>{{ num(summary.pickup) }}</strong>{{ 'RREP.sumPickup' | translate }}</span>
            <span class="rr-stat"><i class="ti ti-armchair"></i><strong>{{ num(summary.dineIn) }}</strong>{{ 'RREP.sumDineIn' | translate }}</span>
            <span *ngFor="let g of report.generalFees" class="rr-stat rr-stat--fee" [attr.data-general-fee]="g.market">
              <i class="ti ti-receipt-tax"></i>{{ 'RREP.generalFee' | translate: { market: marketName(g.market) } }}: <strong class="rr-stat__fee">{{ generalFee(g) }}</strong>
            </span>
          </div>

          <div class="ts-listbar rr-bar">
            <ts-search class="rr-bar__search" [hint]="'RREP.searchHint' | translate" [value]="f.search" (changed)="set({ search: $event })"></ts-search>
            <label class="rr-select">
              <span>{{ 'RREP.fSystem' | translate }}</span>
              <select class="form-select form-select-sm" [value]="f.system" (change)="set({ system: $any($event.target).value })" data-filter-system>
                <option value="">{{ 'RD.all' | translate }}</option>
                <option value="delivery">{{ 'RREP.sysDelivery' | translate }}</option>
                <option value="pickup">{{ 'RREP.sysPickup' | translate }}</option>
                <option value="dineIn">{{ 'RREP.sysDineIn' | translate }}</option>
              </select>
            </label>
            <label class="rr-select">
              <span>{{ 'RREP.fStatus' | translate }}</span>
              <select class="form-select form-select-sm" [value]="f.status" (change)="set({ status: $any($event.target).value })" data-filter-status>
                <option value="">{{ 'RD.all' | translate }}</option>
                <option value="visible">{{ 'RREP.stVisible' | translate }}</option>
                <option value="hidden">{{ 'RREP.stHidden' | translate }}</option>
                <option value="blocked">{{ 'RREP.stBlocked' | translate }}</option>
              </select>
            </label>
            <label class="rr-select">
              <span>{{ 'RREP.fDeal' | translate }}</span>
              <select class="form-select form-select-sm" [value]="f.deal" (change)="set({ deal: $any($event.target).value })" data-filter-deal>
                <option value="">{{ 'RD.all' | translate }}</option>
                <option value="discount">{{ 'RREP.dealDiscount' | translate }}</option>
                <option value="commission">{{ 'RREP.dealCommission' | translate }}</option>
                <option value="legacy">{{ 'RREP.dealLegacy' | translate }}</option>
              </select>
            </label>
            <button *ngIf="filtered()" type="button" class="btn btn-link btn-sm" (click)="clear()">{{ 'RD.clearAll' | translate }}</button>
          </div>

          <ts-empty *ngIf="!shown().length" icon="ti ti-tools-kitchen-2" [message]="'RREP.none' | translate"></ts-empty>
          <div *ngIf="shown().length" class="rr-table-wrap">
            <table class="rr-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'RREP.colRestaurant' | translate }}</th>
                  <th scope="col">{{ 'RREP.colSystems' | translate }}</th>
                  <th scope="col">{{ 'RREP.colBranches' | translate }}</th>
                  <th scope="col">{{ 'RREP.colDeal' | translate }}</th>
                  <th scope="col">{{ 'RREP.colDiscount' | translate }}</th>
                  <th scope="col">{{ 'RREP.colFee' | translate }}</th>
                  <th scope="col">{{ 'RREP.colRating' | translate }}</th>
                  <th scope="col">{{ 'RREP.colOrders' | translate }}</th>
                  <th scope="col">{{ 'RREP.colAgreement' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                <ng-container *ngFor="let r of shown(); trackBy: byId">
                  <tr class="rr-row" [class.is-open]="openId === r.id" tabindex="0" role="button" [attr.aria-expanded]="openId === r.id"
                    (click)="toggle(r)" (keydown.enter)="toggle(r)" [attr.data-report-row]="r.id">
                    <td>
                      <div class="rr-name">
                        <i class="ti rr-chev" [class.ti-chevron-down]="openId === r.id" [class.ti-chevron-left]="openId !== r.id" aria-hidden="true"></i>
                        <span class="rr-logo">
                          <img *ngIf="logo(r) as src; else noLogo" [src]="src" alt="" (error)="brokenImages.add(src)" />
                          <ng-template #noLogo><i class="ti ti-tools-kitchen-2"></i></ng-template>
                        </span>
                        <span class="rr-name__text">
                          <strong>{{ r.name }}</strong>
                          <small>{{ r.companyName }}<ng-container *ngIf="r.area"> · {{ r.area }}</ng-container></small>
                          <ts-pill [tone]="statusTone(r)">{{ statusKey(r) | translate }}</ts-pill>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span class="ts-wrap rr-tags">
                        <ts-tag *ngFor="let s of systems(r)" [icon]="systemIcon[s]" tone="info">{{ systemKey[s] | translate }}</ts-tag>
                        <span *ngIf="!systems(r).length" class="ts-muted">—</span>
                      </span>
                    </td>
                    <td>
                      <strong class="ts-num">{{ num(r.branchesCount) }}</strong>
                      <small>{{ 'RREP.deliveringN' | translate: { n: num(r.deliveryBranchesCount) } }}</small>
                      <small *ngIf="r.markets?.length" class="ts-num">{{ r.markets.join(' · ') }}</small>
                    </td>
                    <td>{{ deal(r) }}</td>
                    <td class="ts-num" dir="ltr" style="text-align: end">{{ discount(r) }}</td>
                    <td>
                      {{ fee(r) }}
                      <small *ngIf="extras(r) as x">{{ x }}</small>
                    </td>
                    <td class="ts-num" style="white-space: nowrap">{{ rating(r) }}</td>
                    <td>
                      <strong class="ts-num">{{ num(r.ordersCount) }}</strong>
                      <small>{{ 'RREP.last30N' | translate: { n: num(r.ordersLast30Days) } }}</small>
                    </td>
                    <td class="rr-agreement">
                      <span *ngIf="dates(r) as d">{{ d }}</span>
                      <small *ngIf="r.agreement?.notes">{{ notes(r.agreement.notes) }}</small>
                      <small *ngIf="r.agreement?.fileUrl"><i class="ti ti-paperclip"></i> {{ 'RREP.fileAttached' | translate }}</small>
                      <span *ngIf="!dates(r) && !r.agreement?.notes && !r.agreement?.fileUrl" class="ts-muted">—</span>
                    </td>
                  </tr>
                  <tr *ngIf="openId === r.id" class="rr-detail" [attr.data-report-detail]="r.id">
                    <td colspan="9">
                      <div class="rr-detail__grid">
                        <div class="rr-block">
                          <h3>{{ 'RREP.dSectionDiscounts' | translate }}</h3>
                          <p *ngIf="!r.sectionDiscounts?.length" class="ts-muted">{{ 'RREP.dNone' | translate }}</p>
                          <div *ngFor="let d of r.sectionDiscounts" class="rr-line"><span>{{ d.section }}</span><strong class="ts-num">{{ num(d.percent) }}%</strong></div>
                          <div class="rr-line ts-muted"><span>{{ 'RREP.dDishes' | translate }}</span><span class="ts-num">{{ num(r.dishesCount) }}</span></div>
                        </div>
                        <div class="rr-block">
                          <h3>{{ 'RREP.dSectionFees' | translate }}</h3>
                          <p *ngIf="!r.sectionFees?.length" class="ts-muted">{{ 'RREP.dNone' | translate }}</p>
                          <div *ngFor="let x of r.sectionFees" class="rr-line"><span>{{ x.name }}</span><bdi>{{ partFee(x) }}</bdi></div>
                          <h3 class="rr-block__sub">{{ 'RREP.dDishFees' | translate }}</h3>
                          <p *ngIf="!r.dishFees?.length" class="ts-muted">{{ 'RREP.dNone' | translate }}</p>
                          <div *ngFor="let x of r.dishFees" class="rr-line"><span>{{ x.name }}</span><bdi>{{ partFee(x) }}</bdi></div>
                        </div>
                        <div class="rr-block">
                          <h3>{{ 'RREP.dAgreement' | translate }}</h3>
                          <p *ngIf="dates(r) as d" class="rr-strong">{{ d }}</p>
                          <p *ngIf="r.agreement?.notes" class="rr-notes">{{ r.agreement.notes }}</p>
                          <p *ngIf="!dates(r) && !r.agreement?.notes" class="ts-muted">{{ 'RREP.dNoAgreement' | translate }}</p>
                          <div class="rr-line">
                            <span>{{ 'RREP.dFile' | translate }}</span>
                            <a *ngIf="fileUrl(r) as u; else noFile" [href]="u" target="_blank" rel="noopener" (click)="$event.stopPropagation()">{{ 'RREP.openFile' | translate }} <i class="ti ti-external-link"></i></a>
                            <ng-template #noFile><span class="ts-muted">{{ 'APP.notUploaded' | translate }}</span></ng-template>
                          </div>
                          <div class="rr-line">
                            <span>{{ 'APP.commercialRegister' | translate }}</span>
                            <span>{{ r.agreement?.commercialDocuments ? ('APP.rsRegisterSaved' | translate: { n: num(r.agreement.commercialDocuments!) }) : ('APP.notUploaded' | translate) }}</span>
                          </div>
                        </div>
                        <div class="rr-block">
                          <h3>{{ 'RREP.dStatus' | translate }}</h3>
                          <div class="rr-line"><span>{{ 'APP.published' | translate }}</span><span>{{ (r.isPublished ? 'RREP.yes' : 'RREP.no') | translate }}</span></div>
                          <div class="rr-line"><span>{{ 'RREP.stVisible' | translate }}</span><span>{{ (r.isVisible ? 'RREP.yes' : 'RREP.no') | translate }}</span></div>
                          <div class="rr-line"><span>{{ 'APP.restaurantFeatured' | translate }}</span><span>{{ featured(r) }}</span></div>
                          <div *ngIf="r.activatedAt" class="rr-line"><span>{{ 'RREP.dActivated' | translate }}</span><span>{{ r.activatedAt | ts: 'date' }}</span></div>
                        </div>
                      </div>
                      <div class="ts-wrap rr-detail__actions">
                        <button type="button" class="btn btn-primary btn-sm" (click)="edit(r)" data-edit-agreement><i class="ti ti-file-pencil"></i>{{ 'RREP.editAgreement' | translate }}</button>
                        <a class="btn btn-secondary btn-sm" [routerLink]="['/a/products/restaurants', r.id]"><i class="ti ti-external-link"></i>{{ 'RREP.openRestaurant' | translate }}</a>
                      </div>
                    </td>
                  </tr>
                </ng-container>
              </tbody>
            </table>
          </div>
        </ng-container>
      </ng-container>
    </div>

    <!-- «عدّل الاتفاق»: the terms in words, from / to, and the signed file -->
    <ts-sheet *ngIf="editing" [open]="true" [title]="('RREP.editAgreement' | translate) + ' · ' + editing.name" (openChange)="editing = null">
      <ts-field name="notes" [label]="'RREP.notesLabel' | translate" [lines]="5" [hint]="'RREP.notesHint' | translate" [(value)]="form.notes"></ts-field>
      <small class="ts-muted rr-count" [class.rr-over]="form.notes.length > 2000">{{ num(form.notes.length) }} / 2,000</small>
      <div class="ts-two">
        <ts-field name="startsAt" type="date" [label]="'RREP.startsAt' | translate" [(value)]="form.startsAt"></ts-field>
        <ts-field name="endsAt" type="date" [label]="'RREP.endsAt' | translate" [(value)]="form.endsAt"></ts-field>
      </div>
      <div class="ts-field">
        <span>{{ 'RREP.dFile' | translate }}</span>
        <div class="rr-file">
          <ng-container *ngIf="file; else current">
            <i class="ti" [class.ti-file-type-pdf]="file.type === 'application/pdf'" [class.ti-photo]="file.type !== 'application/pdf'"></i>
            <span class="ts-grow">{{ file.name }}</span>
            <button type="button" class="ts-icon-btn" (click)="file = null" [attr.aria-label]="'APP.remove' | translate"><i class="ti ti-x"></i></button>
          </ng-container>
          <ng-template #current>
            <ng-container *ngIf="editingFile && !removeFile; else none">
              <i class="ti ti-paperclip"></i>
              <a class="ts-grow" [href]="editingFile" target="_blank" rel="noopener">{{ 'RREP.openFile' | translate }}</a>
              <button type="button" class="btn btn-link btn-sm text-danger" (click)="removeFile = true" data-remove-file><i class="ti ti-trash"></i>{{ 'RREP.removeFile' | translate }}</button>
            </ng-container>
            <ng-template #none><span class="ts-muted ts-grow">{{ (removeFile ? 'RREP.fileWillGo' : 'APP.notUploaded') | translate }}</span></ng-template>
          </ng-template>
          <label class="btn btn-secondary btn-sm">
            <i class="ti ti-upload"></i>{{ (editingFile || file ? 'RREP.replaceFile' : 'RREP.uploadFile') | translate }}
            <input type="file" hidden accept="application/pdf,image/png,image/jpeg,image/webp" (change)="pick($any($event.target).files); $any($event.target).value = ''" />
          </label>
        </div>
        <small class="ts-muted">{{ 'RREP.fileHint' | translate }}</small>
      </div>
      <div sheet-foot class="ts-wide-row">
        <button type="button" class="btn btn-secondary" (click)="editing = null">{{ 'APP.cancel' | translate }}</button>
        <button type="button" class="btn btn-primary" style="flex: 2" [disabled]="saving" (click)="save()" data-save-agreement>
          <i *ngIf="saving" class="pi pi-spin pi-spinner"></i>{{ 'APP.save' | translate }}
        </button>
      </div>
    </ts-sheet>
  `,
  styles: [
    `
      .rr-summary { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
      .rr-stat { display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; border-radius: 999px; background: var(--ts-surface); border: 1px solid var(--ts-line); font-size: 13px; color: var(--ts-ink-muted); }
      .rr-stat strong { color: var(--ts-ink); font-size: 15px; font-family: var(--ts-font-latin, inherit); }
      .rr-stat i { font-size: 16px; color: var(--ts-ink-faint); }
      .rr-stat--fee { background: var(--ts-info-bg); border-color: transparent; }
      .rr-stat--fee .rr-stat__fee { font-size: 13px; font-family: inherit; }
      .rr-bar { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding-bottom: 12px; }
      .rr-bar__search { display: block; flex: 1 1 260px; min-width: 200px; }
      .rr-select { display: inline-flex; align-items: center; gap: 6px; margin: 0; font-size: 13px; color: var(--ts-ink-muted); }
      .rr-select select { width: auto; min-width: 110px; }
      .rr-table-wrap { overflow-x: auto; background: var(--ts-surface); border: 1px solid var(--ts-line); border-radius: 14px; }
      .rr-table { width: 100%; min-width: 1080px; border-collapse: collapse; font-size: 13.5px; }
      .rr-table th { text-align: start; font-weight: 600; font-size: 12.5px; color: var(--ts-ink-muted); background: var(--ts-subtle); padding: 10px 12px; border-bottom: 1px solid var(--ts-line); white-space: nowrap; }
      .rr-table td { padding: 10px 12px; border-bottom: 1px solid var(--ts-line-table, var(--ts-line)); vertical-align: top; text-align: start; }
      .rr-table td small { display: block; color: var(--ts-ink-faint); font-size: 12px; margin-top: 2px; }
      .rr-row { cursor: pointer; }
      .rr-row:hover td, .rr-row.is-open td { background: var(--ts-selected, #f5f7ff); }
      .rr-row.is-open td { border-bottom-color: transparent; }
      .rr-name { display: flex; align-items: flex-start; gap: 8px; min-width: 220px; }
      .rr-chev { margin-top: 10px; color: var(--ts-ink-faint); }
      .rr-logo { flex: none; width: 36px; height: 36px; border-radius: 10px; overflow: hidden; background: var(--ts-selected); display: grid; place-items: center; color: var(--ts-navy); }
      .rr-logo img { width: 100%; height: 100%; object-fit: cover; }
      .rr-name__text { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-width: 0; }
      .rr-name__text strong { font-size: 14px; }
      .rr-name__text small { margin: 0 !important; }
      .rr-tags { gap: 4px; }
      .rr-agreement { max-width: 220px; }
      .rr-detail td { background: var(--ts-selected, #f5f7ff); padding-top: 0; }
      .rr-detail__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; }
      .rr-block { background: var(--ts-surface); border: 1px solid var(--ts-line); border-radius: 12px; padding: 10px 12px; }
      .rr-block h3 { margin: 0 0 6px; font-size: 13px; font-weight: 700; color: var(--ts-ink); }
      .rr-block__sub { margin-top: 10px !important; }
      .rr-block p { margin: 0 0 6px; font-size: 13px; }
      .rr-line { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; font-size: 13px; }
      .rr-notes { white-space: pre-wrap; line-height: 1.6; }
      .rr-strong { font-weight: 600; }
      .rr-detail__actions { margin-top: 10px; gap: 8px; }
      .rr-detail__actions .ti, .rr-bar .ti { margin-inline-end: 4px; }
      .rr-count { display: block; margin: -6px 0 8px; text-align: end; }
      .rr-over { color: var(--ts-danger-ink) !important; }
      .rr-file { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 10px; border: 1px dashed var(--ts-line); border-radius: 10px; }
    `
  ]
})
export class RestaurantsReportComponent implements OnInit {
  private readonly api = inject(RestaurantsApi);
  private readonly text = inject(StaffText);
  private readonly session = inject(StaffSession);

  report: RestaurantReport | null = null;
  loading = true;
  error: unknown = null;
  f: ReportFilter = reportFilter();
  openId: number | null = null;
  num = fmtNum;
  readonly systemKey = REPORT_SYSTEM_KEY;
  readonly systemIcon: Record<string, string> = { delivery: 'ti ti-motorbike', pickup: 'ti ti-shopping-bag', dineIn: 'ti ti-armchair' };
  readonly byId = (_: number, r: RestaurantReportRow) => r.id;

  /** The agreement sheet: the restaurant, the form, a picked file, or the stored file to remove. */
  editing: RestaurantReportRow | null = null;
  form = { notes: '', startsAt: '', endsAt: '' };
  file: File | null = null;
  removeFile = false;
  saving = false;

  private cache: { rows: RestaurantReportRow[]; key: string; shown: RestaurantReportRow[] } | null = null;

  /** Admins with the company permission (as the restaurants' admin switches and «رسوم Trips»); never a vendor. */
  get admin(): boolean {
    return !this.session.isVendor && this.session.can(P.companyCreate);
  }

  get summary() {
    return reportSummary(this.report?.rows ?? []);
  }

  ngOnInit(): void {
    if (this.admin) this.load();
  }

  load(): void {
    this.loading = true;
    this.error = null;
    this.api.report().subscribe({
      next: (r) => {
        this.report = r;
        this.cache = null;
        this.loading = false;
      },
      error: (e) => {
        this.error = e;
        this.loading = false;
      }
    });
  }

  private tr = (k: string, p?: Record<string, unknown>) => this.text.tr(k, p);

  shown(): RestaurantReportRow[] {
    const rows = this.report?.rows ?? [];
    const key = JSON.stringify(this.f);
    if (this.cache?.rows !== rows || this.cache.key !== key) this.cache = { rows, key, shown: filterReport(rows, this.f) };
    return this.cache.shown;
  }

  set(p: Partial<ReportFilter>): void {
    this.f = { ...this.f, ...p };
  }

  filtered(): boolean {
    return !!(this.f.search || this.f.system || this.f.status || this.f.deal);
  }

  clear(): void {
    this.f = reportFilter();
  }

  toggle(r: RestaurantReportRow): void {
    this.openId = this.openId === r.id ? null : r.id;
  }

  /** Logos that did not open: the restaurant icon shows in their place. */
  readonly brokenImages = new Set<string>();

  logo(r: RestaurantReportRow): string | null {
    const src = mediaUrl(r.logoUrl);
    return src && !this.brokenImages.has(src) ? src : null;
  }

  fileUrl(r: RestaurantReportRow): string | null {
    return mediaUrl(r.agreement?.fileUrl);
  }

  systems = reportSystems;

  statusKey(r: RestaurantReportRow): string {
    return REPORT_STATUS_KEY[reportStatus(r)];
  }

  statusTone(r: RestaurantReportRow) {
    return STATUS_TONE[reportStatus(r)];
  }

  marketName(m: string): string {
    return this.tr(m === 'SA' ? 'RREP.marketSA' : 'RREP.marketEG');
  }

  generalFee(g: RestaurantReport['generalFees'][number]): string {
    return generalFeeLine(g, this.tr);
  }

  deal(r: RestaurantReportRow): string {
    return dealLabel(r, this.tr);
  }

  discount(r: RestaurantReportRow): string {
    return discountRange(r);
  }

  fee(r: RestaurantReportRow): string {
    return feeLine(r, this.tr, reportCurrency(r, this.report));
  }

  extras(r: RestaurantReportRow): string {
    return feeExtras(r, this.tr);
  }

  partFee(x: { type: string; value: number }): string {
    return partFeeLine({ name: '', ...x }, this.tr);
  }

  rating(r: RestaurantReportRow): string {
    return ratingCell(r);
  }

  dates(r: RestaurantReportRow): string {
    return agreementDates(r, this.text.arabic, this.tr);
  }

  notes(n: string | null | undefined): string {
    return shortNotes(n);
  }

  featured(r: RestaurantReportRow): string {
    const until = r.featuredUntil ? new Date(r.featuredUntil) : null;
    return until && until.getTime() > Date.now() ? this.tr('RREP.featuredUntil', { d: fmtDate(r.featuredUntil, this.text.arabic) }) : this.tr('RREP.no');
  }

  get editingFile(): string | null {
    return this.editing ? this.fileUrl(this.editing) : null;
  }

  exportCsv(): void {
    const csv = reportCsv(this.shown(), this.report, this.tr, this.text.arabic);
    saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `restaurants-report-${new Date().toISOString().slice(0, 10)}.csv`);
  }

  // ---- «عدّل الاتفاق» ----

  edit(r: RestaurantReportRow): void {
    const day = (d: string | null | undefined) => (d ? d.slice(0, 10) : '');
    this.editing = r;
    this.form = { notes: r.agreement?.notes ?? '', startsAt: day(r.agreement?.startsAt), endsAt: day(r.agreement?.endsAt) };
    this.file = null;
    this.removeFile = false;
  }

  pick(list: FileList | null): void {
    const f = list?.[0];
    if (!f) return;
    if (!/^(application\/pdf|image\/(png|jpe?g|webp))$/.test(f.type) || f.size > 10 * 1024 * 1024) {
      this.text.showError(this.tr('RREP.fileRejected'));
      return;
    }
    this.file = f;
    this.removeFile = false;
  }

  async save(): Promise<void> {
    const r = this.editing;
    if (!r) return;
    const notes = this.form.notes.trim();
    if (notes.length > 2000) return this.text.showError(this.tr('RREP.notesTooLong'));
    if (this.form.startsAt && this.form.endsAt && this.form.endsAt < this.form.startsAt) return this.text.showError(this.tr('RREP.endBeforeStart'));
    this.saving = true;
    try {
      await firstValueFrom(this.api.setAgreement(r.id, { notes: notes || null, startsAt: this.form.startsAt || null, endsAt: this.form.endsAt || null }));
      if (this.file) await firstValueFrom(this.api.setAgreementFile(r.id, this.file));
      else if (this.removeFile) await firstValueFrom(this.api.setAgreementFile(r.id, null));
      this.text.showDone(this.tr('RREP.agreementSaved'));
      this.editing = null;
      this.load();
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.saving = false;
    }
  }
}
