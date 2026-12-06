import { Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { SwitchRowComponent } from '../ui/controls';
import { SheetComponent } from '../ui/dialogs';
import { ApiError, mediaUrl } from '../core/staff-http';
import { apiDate, fmtNum, parseAmount } from '../core/format';
import { FieldComponent, intOf } from '../forms/form-kit';
import { Tone } from '../core/enums';
import {
  DishRequest,
  MenuDraft,
  RestaurantDish,
  RestaurantHour,
  RestaurantReservation,
  RestaurantsApi,
  StaffRestaurant,
  dishRequest
} from './restaurants-api';

// ---------------- opening hours ----------------

/** The week as it reads in Egypt, Saturday first; DayOfWeek is .NET's (0 Sunday … 6 Saturday). */
export const WEEK = [6, 0, 1, 2, 3, 4, 5];

export interface HoursDay {
  day: number;
  periods: { opens: string; closes: string }[];
}

/** The editor's days from the saved hours ("12:00:00" → "12:00"), up to 3 periods a day as the server keeps. */
export function hoursEditor(hours: RestaurantHour[] | null | undefined): HoursDay[] {
  return WEEK.map((day) => ({
    day,
    periods: (hours ?? [])
      .filter((h) => h.dayOfWeek === day)
      .map((h) => ({ opens: (h.opens ?? '').slice(0, 5), closes: (h.closes ?? '').slice(0, 5) }))
  }));
}

/** What PUT …/hours takes: every period as {dayOfWeek, opens: "HH:mm", closes}. */
export function hoursToSend(days: HoursDay[]): RestaurantHour[] {
  return days.flatMap((d) => d.periods.map((p) => ({ dayOfWeek: d.day, opens: p.opens.slice(0, 5), closes: p.closes.slice(0, 5) })));
}

/** The server's checks (SetOpeningHoursAsync): a time on both ends that differ, up to 3 periods a day. */
export function hoursError(days: HoursDay[]): string | null {
  const ok = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test((t ?? '').slice(0, 5));
  for (const d of days) {
    if (d.periods.length > 3) return 'APP.rsHoursMax';
    for (const p of d.periods) {
      if (!ok(p.opens) || !ok(p.closes)) return 'APP.rsHoursInvalid';
      if (p.opens.slice(0, 5) === p.closes.slice(0, 5)) return 'APP.rsHoursSame';
    }
  }
  return null;
}

/** مواعيد الشغل: the periods of each day, and "the first open day's hours for every day". */
@Component({
  selector: 'ts-restaurant-hours-sheet',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, SheetComponent],
  template: `
    <ts-sheet [open]="true" (openChange)="closed.emit()" [title]="'APP.rsHoursEdit' | translate" [wide]="true">
      <p class="ts-muted">{{ 'APP.rsHoursHint' | translate }}</p>
      <div class="ts-hours-day" *ngFor="let d of days">
        <div class="ts-spread">
          <strong class="ts-grow">{{ dayName(d.day) }}</strong>
          <span *ngIf="!d.periods.length" class="ts-muted">{{ 'APP.restaurantClosedDay' | translate }}</span>
          <button *ngIf="d.periods.length < 3" type="button" class="btn btn-link" (click)="d.periods.push({ opens: '12:00', closes: '23:00' })">
            <i class="ti ti-plus"></i>{{ (d.periods.length ? 'APP.rsAddPeriod' : 'APP.rsOpenDay') | translate }}
          </button>
        </div>
        <div class="ts-hours-period" *ngFor="let p of d.periods; let j = index">
          <label class="ts-field"><span>{{ 'APP.rsOpens' | translate }}</span><input type="time" class="form-control" [(ngModel)]="p.opens" /></label>
          <label class="ts-field"><span>{{ 'APP.rsCloses' | translate }}</span><input type="time" class="form-control" [(ngModel)]="p.closes" /></label>
          <button type="button" class="ts-icon-btn" (click)="d.periods.splice(j, 1)" [attr.aria-label]="'APP.remove' | translate"><i class="ti ti-trash"></i></button>
        </div>
      </div>
      <p *ngIf="error" class="ts-form-error" role="alert"><i class="ti ti-alert-circle"></i>{{ error | translate }}</p>
      <div sheet-foot class="ts-wide-row">
        <button type="button" class="btn btn-secondary" (click)="copyFirst()">{{ 'APP.rsHoursCopy' | translate }}</button>
        <button type="button" class="btn btn-primary" [disabled]="busy" (click)="save()"><i *ngIf="busy" class="pi pi-spin pi-spinner"></i>{{ 'APP.save' | translate }}</button>
      </div>
    </ts-sheet>
  `,
  styles: [
    `
      .ts-hours-day { padding: 8px 0; border-top: 1px solid var(--ts-line, #eee); }
      .ts-hours-period { display: flex; gap: 10px; align-items: flex-end; }
      .ts-hours-period .ts-field { flex: 1; margin-bottom: 6px; }
      .ts-form-error { color: var(--ts-danger-ink, #c0392b); display: flex; gap: 6px; align-items: center; }
    `
  ]
})
export class RestaurantHoursSheetComponent implements OnInit {
  private readonly api = inject(RestaurantsApi);
  private readonly text = inject(StaffText);
  @Input({ required: true }) r!: StaffRestaurant;
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<StaffRestaurant>();
  days: HoursDay[] = [];
  busy = false;
  error: string | null = null;
  private names = new Intl.DateTimeFormat('ar-EG', { weekday: 'long' });

  ngOnInit(): void {
    this.days = hoursEditor(this.r.openingHours);
    this.names = new Intl.DateTimeFormat(this.text.arabic ? 'ar-EG' : 'en', { weekday: 'long' });
  }

  dayName(d: number): string {
    return this.names.format(new Date(2026, 0, 4 + d)); // 4 Jan 2026 is a Sunday
  }

  copyFirst(): void {
    const first = this.days.find((d) => d.periods.length);
    if (!first) return;
    this.days = this.days.map((d) => ({ day: d.day, periods: first.periods.map((p) => ({ ...p })) }));
  }

  save(): void {
    this.error = hoursError(this.days);
    if (this.error) return;
    this.busy = true;
    this.api.setHours(this.r.id, hoursToSend(this.days)).subscribe({
      next: (r) => {
        this.busy = false;
        this.text.showDone(this.text.tr('APP.rsHoursSaved'));
        this.saved.emit(r);
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }
}

// ---------------- delivery ----------------

export interface ZoneRow {
  area: string;
  fee: string;
  etaMin: string;
  etaMax: string;
  isActive: boolean;
}

/** التوصيل: on or off, and the areas with their fee and time. */
@Component({
  selector: 'ts-restaurant-delivery-sheet',
  standalone: true,
  imports: [CommonModule, TranslateModule, SheetComponent, SwitchRowComponent, FieldComponent],
  template: `
    <ts-sheet [open]="true" (openChange)="closed.emit()" [title]="'APP.rsDeliveryEdit' | translate" [wide]="true">
      <ts-switch-row [title]="'APP.rsDeliveryOnTitle' | translate" [subtitle]="'APP.rsDeliveryHintOff' | translate" [(value)]="enabled"></ts-switch-row>
      <p class="ts-muted" style="font-size: 12px">{{ 'APP.rsFeeHint' | translate }}</p>
      <div class="ts-row-box" *ngFor="let z of zones; let i = index">
        <button type="button" class="ts-row-box__remove" (click)="zones.splice(i, 1)" [attr.aria-label]="'APP.remove' | translate"><i class="ti ti-trash"></i></button>
        <ts-field [name]="'zones[' + i + '].area'" [label]="'APP.rsZoneArea' | translate" [required]="true" [(value)]="z.area"></ts-field>
        <ts-field [name]="'zones[' + i + '].fee'" [label]="'APP.rsZoneFee' | translate" [number]="true" [suffix]="'APP.egp' | translate" [(value)]="z.fee"></ts-field>
        <div class="ts-two">
          <ts-field [name]="'zones[' + i + '].etaMinMinutes'" [label]="'APP.rsEtaMin' | translate" [number]="true" [(value)]="z.etaMin"></ts-field>
          <ts-field [name]="'zones[' + i + '].etaMaxMinutes'" [label]="'APP.rsEtaMax' | translate" [number]="true" [(value)]="z.etaMax"></ts-field>
        </div>
        <ts-switch-row [title]="'APP.rsZoneActive' | translate" [(value)]="z.isActive"></ts-switch-row>
      </div>
      <button type="button" class="btn btn-secondary" (click)="zones.push({ area: '', fee: '0', etaMin: '30', etaMax: '60', isActive: true })">
        <i class="ti ti-plus"></i>{{ 'APP.rsAddZone' | translate }}
      </button>
      <div sheet-foot class="ts-wide-row">
        <button type="button" class="btn btn-primary" [disabled]="busy" (click)="save()"><i *ngIf="busy" class="pi pi-spin pi-spinner"></i>{{ 'APP.save' | translate }}</button>
      </div>
    </ts-sheet>
  `
})
export class RestaurantDeliverySheetComponent implements OnInit {
  private readonly api = inject(RestaurantsApi);
  private readonly text = inject(StaffText);
  @Input({ required: true }) r!: StaffRestaurant;
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<StaffRestaurant>();
  enabled = false;
  zones: ZoneRow[] = [];
  busy = false;

  ngOnInit(): void {
    this.enabled = !!this.r.deliveryEnabled;
    this.zones = (this.r.deliveryZones ?? []).map((z) => ({
      area: z.area,
      fee: String(z.fee ?? 0),
      etaMin: String(z.etaMinMinutes ?? ''),
      etaMax: String(z.etaMaxMinutes ?? ''),
      isActive: z.isActive !== false
    }));
  }

  save(): void {
    if (this.enabled && !this.zones.some((z) => z.isActive)) {
      this.text.showError(this.text.tr('APP.rsZonesNeeded'));
      return;
    }
    const zones = this.zones.map((z) => ({
      area: z.area.trim(),
      fee: parseAmount(z.fee) ?? 0,
      etaMinMinutes: intOf(z.etaMin) ?? 0,
      etaMaxMinutes: intOf(z.etaMax) ?? 0,
      isActive: z.isActive
    }));
    this.busy = true;
    this.api.setDelivery(this.r.id, this.enabled, zones).subscribe({
      next: (r) => {
        this.busy = false;
        this.text.showDone(this.text.tr(this.enabled ? 'APP.rsDeliverySavedOn' : 'APP.rsDeliverySavedOff'));
        this.saved.emit(r);
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }
}

// ---------------- a dish ----------------

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * The Trips price for a discount, as Trips Partners and the backend set it (3 Dec 2026): the nearest whole pound, never
 * above the minimum discount's limit (where it goes down to the pound below). A dish too cheap for a whole pound keeps
 * piastres.
 */
export function tripsPriceFor(priceBefore: number, percent: number, minimumPercent = 20): number {
  const d = percent < minimumPercent ? minimumPercent : percent;
  const exact = priceBefore * (1 - d / 100);
  const limit = priceBefore * (1 - minimumPercent / 100);
  let price = Math.round(exact);
  if (price > limit + 0.005) price = Math.floor(limit + 0.005);
  if (price <= 0) {
    price = round2(exact);
    if (price > limit) price = Math.floor(limit * 100) / 100;
  }
  return price;
}

/** The discount a price gives, in whole percent (0 without a menu price). */
export function discountOf(priceBefore: number | null, price: number | null): number {
  if (!priceBefore || priceBefore <= 0 || price == null || price <= 0) return 0;
  return Math.round((1 - price / priceBefore) * 100);
}

/** A dish: its section, name, prices (at least the minimum discount), shown or not, and its photo. */
@Component({
  selector: 'ts-restaurant-dish-sheet',
  standalone: true,
  imports: [CommonModule, TranslateModule, SheetComponent, SwitchRowComponent, FieldComponent],
  template: `
    <ts-sheet [open]="true" (openChange)="closed.emit()" [title]="(dish ? 'APP.rsEditDish' : 'APP.rsAddDish') | translate">
      <ts-field name="section" [label]="'APP.rsSection' | translate" [hint]="'APP.rsSectionHint' | translate" [(value)]="f.section"></ts-field>
      <p *ngIf="sections.length" class="ts-wrap" style="margin: -4px 0 8px">
        <button *ngFor="let s of sections" type="button" class="ts-chip" [class.is-selected]="f.section === s" (click)="f.section = s">{{ s }}</button>
      </p>
      <ts-field name="name" [label]="'APP.rsDishName' | translate" [required]="true" [(value)]="f.name"></ts-field>
      <ts-field name="description" [label]="'APP.rsDishDescription' | translate" [lines]="2" [hint]="'APP.optional' | translate" [(value)]="f.description"></ts-field>
      <div class="ts-two">
        <ts-field name="priceBefore" [label]="'APP.rsPriceBefore' | translate" [number]="true" [required]="true" [suffix]="'APP.egp' | translate" [(value)]="f.priceBefore"></ts-field>
        <ts-field name="price" [label]="'APP.rsPrice' | translate" [number]="true" [required]="true" [suffix]="'APP.egp' | translate" [(value)]="f.price"></ts-field>
      </div>
      <p class="ts-muted" style="font-size: 12px; margin-top: -4px">
        {{ 'APP.rsMinDiscountHint' | translate: { n: num(minimum) } }}
        <ng-container *ngIf="discount() > 0"> · {{ 'APP.rsDiscountNow' | translate: { n: num(discount()) } }}</ng-container>
      </p>
      <div class="ts-wrap" *ngIf="advice.length" style="margin-bottom: 10px">
        <button *ngFor="let a of advice" type="button" class="ts-chip" [disabled]="!priceBeforeValue()" (click)="applyDiscount(a)">−{{ num(a) }}%</button>
      </div>
      <ts-switch-row [title]="'APP.rsDishVisible' | translate" [subtitle]="'APP.rsDishVisibleHint' | translate" [(value)]="f.isAvailable"></ts-switch-row>
      <div class="ts-field">
        <span>{{ 'APP.rsDishPhoto' | translate }}</span>
        <div class="ts-spread">
          <span class="ts-thumb" style="width: 64px; height: 64px">
            <img *ngIf="preview || currentImage; else noImg" [src]="preview || currentImage" alt="" style="width: 100%; height: 100%; object-fit: cover" />
            <ng-template #noImg><i class="ti ti-bowl ts-thumb__icon"></i></ng-template>
          </span>
          <label class="btn btn-secondary">
            <i class="ti ti-camera"></i>{{ (preview || currentImage ? 'APP.rsDishPhotoChange' : 'APP.rsDishPhotoPick') | translate }}
            <input type="file" hidden accept="image/png,image/jpeg,image/webp" (change)="pick($any($event.target).files); $any($event.target).value = ''" />
          </label>
        </div>
        <small class="ts-muted">{{ 'APP.rsDishPhotoHint' | translate }}</small>
      </div>
      <div sheet-foot class="ts-wide-row">
        <button type="button" class="btn btn-primary" [disabled]="busy" (click)="save()"><i *ngIf="busy" class="pi pi-spin pi-spinner"></i>{{ 'APP.save' | translate }}</button>
      </div>
    </ts-sheet>
  `
})
export class RestaurantDishSheetComponent implements OnInit {
  private readonly api = inject(RestaurantsApi);
  private readonly text = inject(StaffText);
  @Input({ required: true }) restaurantId!: number;
  @Input() dish: RestaurantDish | null = null;
  @Input() section = '';
  @Input() sections: string[] = [];
  @Input() minimum = 20;
  @Input() advice: number[] = [];
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<RestaurantDish>();
  num = fmtNum;
  busy = false;
  photo: File | null = null;
  preview: string | null = null;
  f = { section: '', name: '', description: '', priceBefore: '', price: '', isAvailable: true };

  get currentImage(): string | null {
    return mediaUrl(this.dish?.imageUrl);
  }

  ngOnInit(): void {
    const d = this.dish;
    this.f = d
      ? { section: d.section ?? '', name: d.name, description: d.description ?? '', priceBefore: String(d.priceBefore ?? ''), price: d.isDraft ? '' : String(d.price ?? ''), isAvailable: d.isAvailable }
      : { section: this.section, name: '', description: '', priceBefore: '', price: '', isAvailable: true };
  }

  priceBeforeValue(): number | null {
    return parseAmount(this.f.priceBefore);
  }

  discount(): number {
    return discountOf(parseAmount(this.f.priceBefore), parseAmount(this.f.price));
  }

  applyDiscount(percent: number): void {
    const before = this.priceBeforeValue();
    if (before && before > 0) this.f.price = String(tripsPriceFor(before, percent, this.minimum));
  }

  pick(list: FileList | null): void {
    const f = list?.[0];
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type) || f.size > 10 * 1024 * 1024) {
      this.text.showError(this.text.tr('APP.imageRejected', { n: f.name, mb: 10 }));
      return;
    }
    if (this.preview) URL.revokeObjectURL(this.preview);
    this.photo = f;
    this.preview = URL.createObjectURL(f);
  }

  body(): DishRequest {
    const base: DishRequest = this.dish ? dishRequest(this.dish) : { name: '', priceBefore: 0, price: 0, isAvailable: true, sortOrder: 0, imageUrl: null };
    const t = (v: string) => (v.trim() ? v.trim() : null);
    return {
      ...base,
      section: t(this.f.section),
      name: this.f.name.trim(),
      description: t(this.f.description),
      priceBefore: parseAmount(this.f.priceBefore) ?? 0,
      price: parseAmount(this.f.price) ?? 0,
      isAvailable: this.f.isAvailable
    };
  }

  async save(): Promise<void> {
    const body = this.body();
    if (body.name.length < 2) return this.text.showError(this.text.tr('APP.rsDishNameRequired'));
    if (body.priceBefore <= 0 || body.price <= 0) return this.text.showError(this.text.tr('APP.rsPriceRequired'));
    this.busy = true;
    try {
      let dish = this.dish ? await firstValueFrom(this.api.updateDish(this.restaurantId, this.dish.id, body)) : await firstValueFrom(this.api.addDish(this.restaurantId, body));
      if (this.photo) {
        try {
          dish = await firstValueFrom(this.api.uploadDishImage(this.restaurantId, dish.id, this.photo));
        } catch {
          // the dish is saved; only its photo failed (an older server has no dish photo upload)
          this.text.showError(this.text.tr('APP.rsDishPhotoFailed'));
          this.saved.emit(dish);
          return;
        }
      }
      this.text.showDone(this.text.tr('APP.rsDishSaved'));
      this.saved.emit(dish);
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }
}

// ---------------- the menu from a file ----------------

export interface DraftRow {
  section: string;
  name: string;
  description: string | null;
  priceBefore: string;
  already: boolean;
  review: boolean;
}

/** The draft's dishes as rows to check; the ones already in the menu are shown but not sent. */
export function draftRows(d: MenuDraft): DraftRow[] {
  return (d.sections ?? []).flatMap((s) =>
    (s.dishes ?? []).map((x) => ({
      section: s.name ?? '',
      name: x.name ?? '',
      description: x.description ?? null,
      priceBefore: x.priceBefore == null ? '' : String(x.priceBefore),
      already: !!x.alreadyInMenu,
      review: !!x.needsReview
    }))
  );
}

/** ارفع المنيو: a PDF or photos read by the server into a draft, checked here, then saved with one discount. */
@Component({
  selector: 'ts-restaurant-menu-import-sheet',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, SheetComponent, FieldComponent],
  template: `
    <ts-sheet [open]="true" (openChange)="closed.emit()" [title]="'APP.rsImportTitle' | translate" [wide]="true">
      <ng-container *ngIf="!draft">
        <p class="ts-muted">{{ 'APP.rsImportIntro' | translate }}</p>
        <div class="ts-import-files">
          <span *ngFor="let f of files; let i = index" class="ts-import-file">
            <i class="ti" [class.ti-file-type-pdf]="f.type === 'application/pdf'" [class.ti-photo]="f.type !== 'application/pdf'"></i>
            <span class="ts-grow">{{ f.name }}</span>
            <button type="button" class="ts-icon-btn" (click)="files.splice(i, 1)" [attr.aria-label]="'APP.remove' | translate"><i class="ti ti-x"></i></button>
          </span>
        </div>
        <label class="btn btn-secondary" style="margin-top: 8px">
          <i class="ti ti-upload"></i>{{ 'APP.rsImportPick' | translate }}
          <input type="file" hidden accept="application/pdf,image/png,image/jpeg,image/webp" multiple (change)="add($any($event.target).files); $any($event.target).value = ''" />
        </label>
        <p class="ts-muted" style="font-size: 12px; margin-top: 8px">{{ 'APP.rsImportTip' | translate }}</p>
        <p *ngIf="busy" class="ts-muted"><i class="pi pi-spin pi-spinner"></i> {{ 'APP.rsImportReading' | translate }}</p>
      </ng-container>

      <ng-container *ngIf="draft">
        <div class="ts-note ts-note--ok"><i class="ti ti-circle-check"></i><span>{{ 'APP.rsImportFound' | translate: { dishes: num(rows.length), sections: num(draft.sections.length) } }}</span></div>
        <div *ngIf="draft.warnings?.length" class="ts-note ts-note--pending">
          <i class="ti ti-alert-triangle"></i>
          <span><span *ngFor="let w of draft.warnings" style="display: block">{{ w }}</span></span>
        </div>
        <ts-field [label]="'APP.rsImportDiscount' | translate" [number]="true" suffix="%" [(value)]="discount"></ts-field>
        <p class="ts-muted" style="font-size: 12px; margin-top: -4px">{{ 'APP.rsMinDiscountHint' | translate: { n: num(draft.minimumDiscountPercent) } }}</p>
        <div *ngFor="let r of rows; let i = index" class="ts-import-row" [class.is-off]="r.already" [class.is-review]="r.review && !r.already">
          <small class="ts-muted ts-import-row__section">{{ r.section }}</small>
          <input class="form-control" [(ngModel)]="r.name" [disabled]="r.already" [attr.aria-label]="'APP.rsDishName' | translate" />
          <input class="form-control ts-import-row__price" inputmode="decimal" [(ngModel)]="r.priceBefore" [disabled]="r.already" [placeholder]="'APP.rsPriceBefore' | translate" />
          <small *ngIf="r.already" class="ts-muted">{{ 'APP.rsImportAlready' | translate }}</small>
          <button *ngIf="!r.already" type="button" class="ts-icon-btn" (click)="rows.splice(i, 1)" [attr.aria-label]="'APP.remove' | translate"><i class="ti ti-trash"></i></button>
        </div>
      </ng-container>

      <div sheet-foot class="ts-wide-row">
        <button *ngIf="draft" type="button" class="btn btn-secondary" [disabled]="busy" (click)="draft = null; rows = []">{{ 'APP.rsImportStartOver' | translate }}</button>
        <button *ngIf="!draft" type="button" class="btn btn-primary" [disabled]="busy || !files.length" (click)="read()">
          <i *ngIf="busy" class="pi pi-spin pi-spinner"></i>{{ 'APP.rsImportRead' | translate }}
        </button>
        <button *ngIf="draft" type="button" class="btn btn-primary" [disabled]="busy || !toSave().length" (click)="apply()">
          <i *ngIf="busy" class="pi pi-spin pi-spinner"></i>{{ 'APP.rsImportSave' | translate: { n: num(toSave().length) } }}
        </button>
      </div>
    </ts-sheet>
  `,
  styles: [
    `
      .ts-import-files { display: flex; flex-direction: column; gap: 6px; }
      .ts-import-file { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border: 1px solid var(--ts-line); border-radius: 10px; }
      .ts-import-row { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-top: 1px solid var(--ts-line, #eee); flex-wrap: wrap; }
      .ts-import-row input { flex: 1; min-width: 140px; }
      .ts-import-row .ts-import-row__price { flex: 0 0 120px; min-width: 100px; }
      .ts-import-row__section { flex: 0 0 100%; }
      .ts-import-row.is-off { opacity: 0.55; }
      .ts-import-row.is-review input { border-color: var(--ts-pend-line, #e0b400); }
    `
  ]
})
export class RestaurantMenuImportSheetComponent {
  private readonly api = inject(RestaurantsApi);
  private readonly text = inject(StaffText);
  @Input({ required: true }) restaurantId!: number;
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<number>();
  num = fmtNum;
  files: File[] = [];
  draft: MenuDraft | null = null;
  rows: DraftRow[] = [];
  discount = '';
  busy = false;

  add(list: FileList | null): void {
    const ok = Array.from(list ?? []).filter((f) => /^(application\/pdf|image\/(png|jpe?g|webp))$/.test(f.type));
    // one PDF, or up to 10 photos
    const pdf = ok.find((f) => f.type === 'application/pdf');
    this.files = pdf ? [pdf] : [...this.files.filter((f) => f.type !== 'application/pdf'), ...ok].slice(0, 10);
  }

  read(): void {
    this.busy = true;
    this.api.readMenu(this.restaurantId, this.files).subscribe({
      next: (d) => {
        this.busy = false;
        this.draft = d;
        this.rows = draftRows(d);
        this.discount = String(d.discountAdvice?.[0] ?? d.minimumDiscountPercent ?? 20);
        if (!this.rows.length) this.text.showError(this.text.tr('APP.rsImportEmpty'));
      },
      error: (e) => {
        this.busy = false;
        const code = e instanceof ApiError ? e.code : null;
        this.text.showError(code === 'MENU_IMPORT_UNAVAILABLE' ? this.text.tr('APP.rsImportUnavailable') : code === 'MENU_READ_FAILED' ? this.text.tr('APP.rsImportFailed') : e);
      }
    });
  }

  toSave(): DraftRow[] {
    return this.rows.filter((r) => !r.already && r.name.trim());
  }

  apply(): void {
    const rows = this.toSave();
    if (rows.some((r) => !(parseAmount(r.priceBefore)! > 0))) return this.text.showError(this.text.tr('APP.rsImportFixPrices'));
    const percent = parseAmount(this.discount);
    if (percent == null || percent <= 0 || percent > 90) return this.text.showError(this.text.tr('APP.rsSectionDiscountRequired'));
    this.busy = true;
    this.api
      .applyMenu(this.restaurantId, {
        dishes: rows.map((r) => ({ section: r.section, name: r.name.trim(), description: r.description, priceBefore: parseAmount(r.priceBefore)! })),
        defaultDiscountPercent: percent
      })
      .subscribe({
        next: (res) => {
          this.busy = false;
          this.text.showDone(this.text.tr('APP.rsImportSaved', { n: fmtNum(res?.created ?? 0) }));
          this.saved.emit(res?.created ?? 0);
        },
        error: (e) => {
          this.busy = false;
          this.text.showError(e);
        }
      });
  }
}

// ---------------- bookings ----------------

const STATE_TONE: Record<string, Tone> = { awaitingPayment: 'pending', confirmed: 'ok', redeemed: 'done', cancelled: 'cancelled', expired: 'cancelled' };

/** الحجوزات: the bookings and delivery orders of a day (today first), with what to collect at the restaurant. */
@Component({
  selector: 'ts-restaurant-bookings',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ...KIT],
  template: `
    <ts-card [title]="'APP.rsBookings' | translate" [subtitle]="'APP.rsBookingsHint' | translate" icon="ti ti-calendar-event">
      <input card-action type="date" class="form-control ts-bookings-date" [ngModel]="date" (ngModelChange)="date = $event; load()" [attr.aria-label]="'APP.date' | translate" />
      <ts-loading *ngIf="loading"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="!loading && !error">
        <div *ngIf="!rows.length" class="ts-muted">{{ 'APP.rsNoBookings' | translate }}</div>
        <div *ngIf="rows.length" class="ts-spread ts-muted" style="margin-bottom: 6px">
          <span class="ts-grow">{{ 'APP.rsBookingsN' | translate: { n: num(rows.length), people: num(people()) } }}</span>
          <span>{{ 'APP.rsCollect' | translate }}: <strong class="ts-num">{{ collect() | ts }}</strong></span>
        </div>
        <div *ngFor="let b of rows" class="ts-booking-row">
          <div class="ts-spread">
            <strong class="ts-grow">{{ b.customerName }}</strong>
            <ts-pill [tone]="tone(b.state)">{{ 'APP.rsState_' + b.state | translate }}</ts-pill>
          </div>
          <div class="ts-muted">
            {{ (b.kind === 'delivery' ? 'APP.rsKindDelivery' : 'APP.rsKindDineIn') | translate }} ·
            {{ b.anyTime ? ('APP.rsAnyTime' | translate) : (b.reservedFor | ts: 'time') }} ·
            {{ 'APP.rsPeople' | translate: { n: num(b.partySize) } }}
            <ng-container *ngIf="b.customerPhone"> · <span class="ts-num" dir="ltr">{{ b.customerPhone }}</span></ng-container>
          </div>
          <div class="ts-muted">
            #{{ b.bookingReference }} · {{ 'APP.rsTicketCode' | translate }}: <span class="ts-num">{{ b.ticketCode }}</span>
          </div>
          <div *ngIf="b.items?.length" class="ts-muted ts-clamp2">{{ itemsLine(b) }}</div>
          <div *ngIf="b.kind === 'delivery' && (b.deliveryArea || b.deliveryAddress)" class="ts-muted">
            <i class="ti ti-motorbike"></i> {{ [b.deliveryArea, b.deliveryAddress].filter(present).join(' — ') }}
          </div>
          <div *ngIf="b.notes" class="ts-muted"><i class="ti ti-note"></i> {{ b.notes }}</div>
          <div class="ts-spread" style="margin-top: 4px">
            <span class="ts-grow">{{ 'APP.rsFoodTotal' | translate }}: <span class="ts-num">{{ b.foodTotal | ts }}</span></span>
            <span>{{ 'APP.rsCollect' | translate }}: <strong class="ts-num">{{ b.collectAtRestaurant | ts }}</strong></span>
          </div>
        </div>
      </ng-container>
    </ts-card>
  `,
  styles: [
    `
      .ts-bookings-date { width: auto; max-width: 170px; }
      .ts-booking-row { padding: 8px 0; border-top: 1px solid var(--ts-line, #eee); }
    `
  ]
})
export class RestaurantBookingsComponent implements OnInit {
  private readonly api = inject(RestaurantsApi);
  @Input({ required: true }) restaurantId!: number;
  num = fmtNum;
  present = (x: unknown) => !!x;
  date = apiDate(new Date());
  rows: RestaurantReservation[] = [];
  loading = true;
  error: unknown = null;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    if (!this.date) return;
    this.loading = true;
    this.error = null;
    this.api.reservations(this.restaurantId, this.date).subscribe({
      next: (r) => {
        this.rows = r;
        this.loading = false;
      },
      error: (e) => {
        this.error = e;
        this.loading = false;
      }
    });
  }

  tone(state: string): Tone {
    return STATE_TONE[state] ?? 'neutral';
  }

  /** People of the bookings that still count (not cancelled or expired). */
  people(): number {
    return this.rows.filter((b) => b.state !== 'cancelled' && b.state !== 'expired').reduce((a, b) => a + (b.partySize ?? 0), 0);
  }

  collect(): number {
    return this.rows.filter((b) => b.state === 'confirmed' || b.state === 'redeemed').reduce((a, b) => a + (b.collectAtRestaurant ?? 0), 0);
  }

  itemsLine(b: RestaurantReservation): string {
    return (b.items ?? []).map((i) => `${i.quantity}× ${i.name}`).join('، ');
  }
}

export const RESTAURANT_MANAGE = [
  RestaurantHoursSheetComponent,
  RestaurantDeliverySheetComponent,
  RestaurantDishSheetComponent,
  RestaurantMenuImportSheetComponent,
  RestaurantBookingsComponent
] as const;
