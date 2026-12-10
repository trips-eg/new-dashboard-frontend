import { Component, EventEmitter, Input, OnChanges, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { KIT, StaffText } from '../ui/kit';
import { LISTS } from '../ui/lists';
import { SheetComponent } from '../ui/dialogs';
import { ApiError } from '../core/staff-http';
import { fmtNum, parseAmount } from '../core/format';
import { FieldComponent } from '../forms/form-kit';
import { RestaurantsApi, StaffRestaurant, TripsFeeType, tripsFeeOf } from './restaurants-api';

type Mode = 'general' | 'fixed' | 'percent';

/**
 * «رسوم Trips» of one restaurant (the owner, 11 Dec 2026): the fee the customer pays online on every order of this
 * restaurant (delivery, pickup, dine-in), either a fixed amount or a percent of the order's food. Without one, the
 * general «رسوم حجز المطاعم» of the finance settings apply, as before. Admins only (PUT .../admin/restaurants/{id}/trips-fee).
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
    </ts-card>

    <ts-sheet *ngIf="editing" [open]="true" (openChange)="!busy && (editing = false)" [title]="'RD.feeTitle' | translate">
      <ts-segmented [items]="modes" [selected]="mode" (changed)="pick($event)"></ts-segmented>
      <p class="ts-muted" style="font-size: 12px; margin: 10px 0">{{ modeHint() | translate }}</p>
      <ts-field
        *ngIf="mode !== 'general'"
        name="value"
        [label]="(mode === 'fixed' ? 'RD.feeFixedLabel' : 'RD.feePercentLabel') | translate"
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
  `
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

  get modes() {
    return [
      { key: 'general', label: this.text.tr('RD.feeModeGeneral') },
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
    return this.mode === 'fixed' ? 'RD.feeFixedHint' : this.mode === 'percent' ? 'RD.feePercentHint' : 'RD.feeGeneralHint';
  }

  open(): void {
    this.mode = this.fee.type ?? 'general';
    this.value = this.fee.value != null ? String(this.fee.value) : '';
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
    this.api.setTripsFee(this.r.id, type, value).subscribe({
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
