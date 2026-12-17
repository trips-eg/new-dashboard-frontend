import { Component, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { KIT, StaffText } from '../ui/kit';
import { LISTS } from '../ui/lists';
import { SheetComponent } from '../ui/dialogs';
import { ApiError } from '../core/staff-http';
import { fmtNum, parseAmount } from '../core/format';
import { FieldComponent } from '../forms/form-kit';
import { RestaurantsApi, StaffRestaurant, TripsFeeTarget, TripsFeeType, sectionTripsFee, tripsFeeOf } from './restaurants-api';

type Mode = 'general' | 'fixed' | 'percent';

/**
 * «رسوم Trips» of one restaurant (the owner, 11 Dec 2026): the fee the customer pays online on every order of this
 * restaurant (delivery, pickup, dine-in), either a fixed amount or a percent of the order's food. Without one, the
 * general «رسوم حجز المطاعم» of the finance settings apply, as before. Admins only (PUT .../admin/restaurants/{id}/trips-fee).
 * 17 Dec 2026, the owner: set like the discount, on the restaurant, a section or a dish (the menu's «رسوم Trips» buttons
 * call openFor), a percent or a fixed amount (per piece on a section or a dish); the closest one to the dish counts.
 */
@Component({
  selector: 'ts-restaurant-trips-fee',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...LISTS, SheetComponent, FieldComponent],
  template: `
    <ts-card [title]="'RD.feeTitle' | translate" icon="ti ti-receipt-tax">
      <button card-action type="button" class="btn btn-link" (click)="open()"><i class="ti ti-edit"></i>{{ 'APP.edit' | translate }}</button>
      <ts-info [label]="'RD.feeNow' | translate" [value]="line() | translate: { v: num(fee.value ?? 0) }" [numeric]="false"></ts-info>
      <p class="ts-muted" style="margin: 6px 0 0; font-size: 12px">{{ 'RD.feeHint' | translate }}</p>
      <div class="ts-fee-own">
        <strong>{{ 'RD.feeOwnTitle' | translate }}</strong>
        <button *ngFor="let o of own()" type="button" class="ts-fee-own__row" (click)="openFor(o.target)" [attr.data-own-fee]="o.key">
          <span class="ts-fee-own__name">{{ o.label }}</span>
          <span class="ts-fee-own__value">{{ o.text }}</span>
          <i class="ti ti-chevron-left ts-fee-own__go" aria-hidden="true"></i>
        </button>
        <p class="ts-muted" style="margin: 4px 0 0; font-size: 12px">{{ (own().length ? 'RD.feeOrderHint' : 'RD.feeOwnNone') | translate }}</p>
      </div>
    </ts-card>

    <ts-sheet *ngIf="editing" [open]="true" (openChange)="!busy && (editing = false)" [title]="sheetTitle()">
      <ts-segmented [items]="modes" [selected]="mode" (changed)="pick($event)"></ts-segmented>
      <p class="ts-muted" style="font-size: 12px; margin: 10px 0">{{ modeHint() | translate }}</p>
      <ts-field
        *ngIf="mode !== 'general'"
        name="value"
        [label]="valueLabel() | translate"
        [number]="true"
        [required]="true"
        [suffix]="mode === 'fixed' ? ('APP.egp' | translate) : '%'"
        [error]="error"
        [(value)]="value"
        (valueChange)="error = null"
      ></ts-field>
      <div sheet-foot class="ts-wide-row">
        <button type="button" class="btn btn-primary" [disabled]="busy" (click)="save()"><i *ngIf="busy" class="pi pi-spin pi-spinner"></i>{{ 'APP.save' | translate }}</button>
      </div>
    </ts-sheet>
  `,
  styles: [
    `
      .ts-fee-own { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--ts-line-table); }
      .ts-fee-own__row { display: flex; align-items: center; gap: 10px; width: 100%; margin-top: 6px; padding: 8px 12px; border: 1px solid var(--ts-line); border-radius: 12px; background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
      .ts-fee-own__row:hover { background: var(--ts-hover, rgba(0, 0, 0, 0.03)); }
      .ts-fee-own__name { flex: 1; min-width: 0; }
      .ts-fee-own__value { font-weight: 600; white-space: nowrap; }
      .ts-fee-own__go { color: var(--ts-ink-muted); }
      :host-context([dir='ltr']) .ts-fee-own__go { transform: scaleX(-1); }
    `
  ]
})
export class RestaurantTripsFeeComponent implements OnChanges {
  private readonly api = inject(RestaurantsApi);
  private readonly text = inject(StaffText);
  @Input({ required: true }) r!: StaffRestaurant;
  @Output() saved = new EventEmitter<StaffRestaurant>();
  num = fmtNum;
  fee: { type: TripsFeeType; value: number | null } = { type: null, value: null };
  editing = false;
  busy = false;
  mode: Mode = 'general';
  value = '';
  error: string | null = null;
  /** Whose fee the sheet sets: the restaurant (null), a section or a dish (17 Dec 2026). */
  target: TripsFeeTarget | null = null;

  get modes() {
    const inherit = !this.target ? 'RD.feeModeGeneral' : this.target.menuItemId != null ? 'RD.feeModeInheritDish' : 'RD.feeModeInheritSection';
    return [
      { key: 'general', label: this.text.tr(inherit) },
      { key: 'fixed', label: this.text.tr('RD.feeModeFixed') },
      { key: 'percent', label: this.text.tr('RD.feeModePercent') }
    ];
  }

  ngOnChanges(): void {
    this.fee = tripsFeeOf(this.r);
  }

  line(): string {
    return this.fee.type === 'fixed' ? 'RD.feeFixedLine' : this.fee.type === 'percent' ? 'RD.feePercentLine' : 'RD.feeGeneral';
  }

  modeHint(): string {
    if (this.target) {
      if (this.mode === 'fixed') return 'RD.feeFixedPieceHint';
      if (this.mode === 'percent') return 'RD.feePercentItemHint';
      return this.target.menuItemId != null ? 'RD.feeInheritDishHint' : 'RD.feeInheritSectionHint';
    }
    return this.mode === 'fixed' ? 'RD.feeFixedHint' : this.mode === 'percent' ? 'RD.feePercentHint' : 'RD.feeGeneralHint';
  }

  valueLabel(): string {
    if (this.mode === 'fixed') return this.target ? 'RD.feeFixedPieceLabel' : 'RD.feeFixedLabel';
    return this.target ? 'RD.feePercentItemLabel' : 'RD.feePercentLabel';
  }

  sheetTitle(): string {
    if (!this.target) return this.text.tr('RD.feeTitle');
    return this.text.tr(this.target.menuItemId != null ? 'RD.feeDishTitle' : 'RD.feeSectionTitle', { name: this.target.name });
  }

  /** A section's or a dish's own fee as its line says it («10% من سعره», «7 ج.م على كل قطعة»). */
  feeText(fee: { type: TripsFeeType; value: number | null }): string {
    return this.text.tr(fee.type === 'fixed' ? 'RD.feePieceLine' : 'RD.feeItemPercentLine', { v: this.num(fee.value ?? 0) });
  }

  /** The sections, then the dishes, with their own fee. */
  own(): { key: string; label: string; text: string; target: TripsFeeTarget }[] {
    const rows: { key: string; label: string; text: string; target: TripsFeeTarget }[] = [];
    for (const s of this.r?.sectionTripsFees ?? []) {
      const fee = sectionTripsFee(this.r, s.section);
      if (fee) rows.push({ key: 's:' + s.section, label: this.text.tr('RD.feeSectionOf', { name: s.section }), text: this.feeText(fee), target: { section: s.section, name: s.section } });
    }
    for (const m of this.r?.menu ?? []) {
      const fee = tripsFeeOf(m);
      if (fee.type) rows.push({ key: 'd:' + m.id, label: m.name, text: this.feeText(fee), target: { menuItemId: m.id, name: m.name } });
    }
    return rows;
  }

  open(): void {
    this.openFor(null);
  }

  /** The sheet for the restaurant (null), a section or a dish, starting from its own fee. */
  openFor(target: TripsFeeTarget | null): void {
    this.target = target;
    const fee = !target
      ? this.fee
      : target.menuItemId != null
        ? tripsFeeOf((this.r?.menu ?? []).find((m) => m.id === target.menuItemId))
        : (sectionTripsFee(this.r, target.section) ?? { type: null, value: null });
    this.mode = fee.type ?? 'general';
    this.value = fee.value != null ? String(fee.value) : '';
    this.error = null;
    this.editing = true;
  }

  pick(key: string): void {
    this.mode = key as Mode;
    this.error = null;
  }

  save(): void {
    if (this.busy) return;
    const type: TripsFeeType = this.mode === 'general' ? null : this.mode;
    const value = type ? parseAmount(this.value) : null;
    if (type && value == null) {
      this.error = this.text.tr('RD.feeValueNeeded');
      return;
    }
    if (type === 'percent' && (value! < 0 || value! > 100)) {
      this.error = this.text.tr('RD.feePercentRange');
      return;
    }
    if (type === 'fixed' && value! < 0) {
      this.error = this.text.tr('RD.feeValueNeeded');
      return;
    }
    this.busy = true;
    this.api.setTripsFee(this.r.id, type, value, this.target).subscribe({
      next: (r) => {
        this.busy = false;
        this.editing = false;
        this.text.showDone(this.text.tr('RD.feeSaved'));
        this.saved.emit(r);
      },
      error: (e) => {
        this.busy = false;
        if (e instanceof ApiError) {
          const key = Object.keys(e.fields ?? {}).find((k) => k.toLowerCase() === 'value');
          if (key) {
            this.error = e.fields[key];
            return;
          }
          if (e.status === 404 && (e.code == null || e.code === 'UNEXPECTED')) {
            this.text.showError(this.text.tr('RD.feeNotOnServer'));
            return;
          }
        }
        this.text.showError(e);
      }
    });
  }
}
