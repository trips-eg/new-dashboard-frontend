import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { SwitchRowComponent } from '../ui/controls';
import { SheetComponent } from '../ui/dialogs';
import { DraftAutosave, DraftBannerComponent, FormDraftStore, StoredDraft, draftKey } from '../ui/form-draft';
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
 * The Trips price for a discount, as Trips Partners and the backend set it: exact to the piastre (19 Dec 2026, the
 * owner: «بالنسبة اللي الادمن دخلها بظبط بدون تقريب»: 135 at 15% → 114.75, no longer the nearest whole pound), never
 * above the minimum discount's limit. Restaurants have no minimum since 17 Dec 2026 (the server's «أقل نسبة خصم
 * للمطاعم», 0 unless an admin sets it): at 0% the dish sells at its menu price.
 */
export function tripsPriceFor(priceBefore: number, percent: number, minimumPercent = 0): number {
  const d = percent < minimumPercent ? minimumPercent : percent;
  if (d <= 0) return round2(priceBefore);
  let price = round2(priceBefore * (1 - d / 100));
  const limit = priceBefore * (1 - minimumPercent / 100);
  if (price > limit + 0.000001) price = Math.floor(limit * 100 + 0.000001) / 100;
  return price;
}

/**
 * The discount a price gives, as the backend's DiscountPercent reads it (19 Dec 2026): the plainest percent that gives
 * this very price back, which is the one typed (114.75 of 135 is 15), else two decimals (100 of 135 is 25.93); 0
 * without a menu price.
 */
export function discountOf(priceBefore: number | null, price: number | null): number {
  if (!priceBefore || priceBefore <= 0 || price == null || price <= 0) return 0;
  const raw = (1 - price / priceBefore) * 100;
  for (const scale of [1, 10, 100]) {
    const p = Math.round(raw * scale) / scale;
    if (Math.abs(round2(priceBefore * (1 - p / 100)) - round2(price)) < 0.000001) return p;
  }
  return Math.round(raw * 100) / 100;
}

/** The quick discounts: 0%, 10% and 15% when the minimum allows them, then the server's advice (Partners' discountChips). */
export function discountChips(minimumPercent: number, advice: number[] | null | undefined): number[] {
  return [...new Set([...[0, 10, 15].filter((p) => p + 0.005 >= minimumPercent), ...(advice ?? [])])];
}

/** The discount rule under a price: the minimum when the server has one, else «الخصم براحتك» (0% to 90%). */
export function discountRule(text: StaffText, minimumPercent: number): string {
  return minimumPercent > 0.005 ? text.tr('APP.rsMinDiscountHint', { n: fmtNum(minimumPercent) }) : text.tr('APP.rsDiscountFreeRule');
}

/** What a new dish's draft keeps: the form as typed (not the photo). */
export interface DishDraft {
  section: string;
  name: string;
  description: string;
  priceBefore: string;
  price: string;
  isAvailable: boolean;
}

/** A dish: its section, name, prices (at least the minimum discount), shown or not, and its photo. */
@Component({
  selector: 'ts-restaurant-dish-sheet',
  standalone: true,
  imports: [CommonModule, TranslateModule, SheetComponent, SwitchRowComponent, FieldComponent, DraftBannerComponent],
  template: `
    <ts-sheet [open]="true" (openChange)="closed.emit()" [title]="(dish ? 'APP.rsEditDish' : 'APP.rsAddDish') | translate">
      <!-- a new dish kept as a draft on this browser (20 Dec 2026); the photo isn't kept -->
      <ts-draft-banner *ngIf="stored" [at]="stored.at" (restore)="restoreDraft()" (discard)="discardDraft()"></ts-draft-banner>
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
        {{ rule() }}
        <ng-container *ngIf="discount() > 0"> · {{ 'APP.rsDiscountNow' | translate: { n: num(discount()) } }}</ng-container>
      </p>
      <div class="ts-wrap" style="margin-bottom: 10px">
        <button *ngFor="let a of chips()" type="button" class="ts-chip" [disabled]="!priceBeforeValue()" (click)="applyDiscount(a)">
          {{ a > 0 ? '−' + num(a) + '%' : ('APP.rsNoDiscount' | translate) }}
        </button>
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
export class RestaurantDishSheetComponent implements OnInit, OnDestroy {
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
  f: DishDraft = { section: '', name: '', description: '', priceBefore: '', price: '', isAvailable: true };
  /** A new dish's draft left on this browser («عندك مسودة من …»), until it is continued or thrown away. */
  stored: StoredDraft<DishDraft> | null = null;
  private autosave: DraftAutosave<DishDraft> | null = null;

  get currentImage(): string | null {
    return mediaUrl(this.dish?.imageUrl);
  }

  ngOnInit(): void {
    const d = this.dish;
    this.f = d
      ? { section: d.section ?? '', name: d.name, description: d.description ?? '', priceBefore: String(d.priceBefore ?? ''), price: d.isDraft ? '' : String(d.price ?? ''), isAvailable: d.isAvailable }
      : { section: this.section, name: '', description: '', priceBefore: '', price: '', isAvailable: true };
    // a new dish only (20 Dec 2026): saved every few seconds while it changes, offered again on the next open
    if (!d) {
      const key = draftKey('dish_draft', this.restaurantId);
      this.stored = FormDraftStore.load<DishDraft>(key);
      this.autosave = new DraftAutosave<DishDraft>(key, () => this.draftData());
      this.autosave.start();
    }
  }

  ngOnDestroy(): void {
    this.autosave?.dispose();
  }

  /** The form as a draft; null while nothing is typed (a section picked alone isn't worth keeping). */
  draftData(): DishDraft | null {
    const f = this.f;
    const typed = [f.name, f.description, f.priceBefore, f.price].some((v) => String(v ?? '').trim() !== '');
    return typed ? { ...f } : null;
  }

  restoreDraft(): void {
    if (!this.stored) return;
    this.f = { ...this.f, ...this.stored.data };
    this.autosave?.seen(this.f);
    this.stored = null;
  }

  discardDraft(): void {
    this.stored = null;
    this.autosave?.reset();
  }

  priceBeforeValue(): number | null {
    return parseAmount(this.f.priceBefore);
  }

  chips(): number[] {
    return discountChips(this.minimum, this.advice);
  }

  rule(): string {
    return discountRule(this.text, this.minimum);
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
          this.autosave?.finish();
          this.text.showError(this.text.tr('APP.rsDishPhotoFailed'));
          this.saved.emit(dish);
          return;
        }
      }
      this.autosave?.finish();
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
  /** «خصم الصنف»: this dish's own percent; empty takes its section's (or the general) discount. */
  percent: string;
  already: boolean;
  review: boolean;
  /** The dish's photo the server cut out of the menu (2 Jan 2027: it was dropped here); null when it has none or was removed. */
  imageUrl?: string | null;
}

/** The draft's dishes as rows to check; of the ones already in the menu only those with a photo are sent, for the photo. */
export function draftRows(d: MenuDraft): DraftRow[] {
  return (d.sections ?? []).flatMap((s) =>
    (s.dishes ?? []).map((x) => ({
      section: s.name ?? '',
      name: x.name ?? '',
      description: x.description ?? null,
      priceBefore: x.priceBefore == null ? '' : String(x.priceBefore),
      percent: '',
      already: !!x.alreadyInMenu,
      review: !!x.needsReview,
      imageUrl: x.imageUrl ?? null
    }))
  );
}

/** A typed percent: null when empty, NaN when it is not a number. */
function typedPercent(v: string | null | undefined): number | null {
  if (!v || !v.trim()) return null;
  return parseAmount(v) ?? NaN;
}

/** Why a typed percent is refused (null when it is fine): a number from the minimum to 90. */
function percentProblem(p: number, minimum: number): 'required' | 'range' | null {
  if (isNaN(p) || p < 0) return 'required';
  if (p + 0.005 < minimum || p > 90) return 'range';
  return null;
}

/**
 * What the server takes for a menu (RestaurantMenuImportService): a PDF up to 100 MB, a photo up to 10 MB, 105 MB in
 * all. A PDF over 20 MB is made smaller by the server before the reading (21 Dec 2026): it takes longer.
 */
export const MENU_MAX_PDF_BYTES = 100 * 1024 * 1024;
export const MENU_MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MENU_MAX_REQUEST_BYTES = 105 * 1024 * 1024;
export const MENU_BIG_PDF_BYTES = 20 * 1024 * 1024;

export function menuFileLimit(f: { type: string }): number {
  return f.type === 'application/pdf' ? MENU_MAX_PDF_BYTES : MENU_MAX_PHOTO_BYTES;
}

/** A file's size as it is read: 52.9 (MB), never rounded down under the limit. */
export function menuFileMb(bytes: number): string {
  return (Math.ceil((bytes / (1024 * 1024)) * 10) / 10).toFixed(1);
}

/** What the menu's draft keeps: the menu as read and every edit on it (rows, prices, discounts, removed dishes). */
export interface MenuImportDraft {
  draft: MenuDraft;
  rows: DraftRow[];
  discount: string;
  sectionPercent: Record<string, string>;
  savedPercent: Record<string, number>;
}

/**
 * ارفع المنيو: a PDF or photos read by the server into a draft, checked here, then saved with one discount for every
 * section, a different one for a whole section, or a dish's own (17 Dec 2026, as in Trips Partners).
 */
@Component({
  selector: 'ts-restaurant-menu-import-sheet',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, SheetComponent, FieldComponent, DraftBannerComponent],
  template: `
    <ts-sheet [open]="true" (openChange)="closed.emit()" [title]="'APP.rsImportTitle' | translate" [wide]="true">
      <!-- the menu read before and the edits on it, kept on this browser (20 Dec 2026); the files aren't kept -->
      <ts-draft-banner *ngIf="stored && !draft" [at]="stored.at" (restore)="restoreDraft()" (discard)="discardDraft()"></ts-draft-banner>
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
        <p *ngIf="bigPdfMb as size" class="ts-muted ts-import-big" style="font-size: 12px; margin-top: 8px"><i class="ti ti-hourglass"></i> {{ 'APP.rsImportBigPdf' | translate: { size: size } }}</p>
        <p class="ts-muted" style="font-size: 12px; margin-top: 8px">{{ 'APP.rsImportTip' | translate }}</p>
        <p *ngIf="busy" class="ts-muted"><i class="pi pi-spin pi-spinner"></i> {{ 'APP.rsImportReading' | translate }}</p>
      </ng-container>

      <ng-container *ngIf="draft">
        <div class="ts-note ts-note--ok"><i class="ti ti-circle-check"></i><span>{{ 'APP.rsImportFound' | translate: { dishes: num(rows.length), sections: num(draft.sections.length) } }}</span></div>
        <div *ngIf="draft.warnings?.length" class="ts-note ts-note--pending">
          <i class="ti ti-alert-triangle"></i>
          <span><span *ngFor="let w of draft.warnings" style="display: block">{{ w }}</span></span>
        </div>
        <ts-field name="importDiscount" [label]="'APP.rsImportDiscount' | translate" [number]="true" suffix="%" [hint]="'APP.rsImportDefaultHint' | translate" [(value)]="discount"></ts-field>
        <div class="ts-wrap" style="margin: -4px 0 4px">
          <button *ngFor="let a of chips()" type="button" class="ts-chip" [class.is-selected]="general() === a" (click)="discount = '' + a">{{ num(a) }}%</button>
        </div>
        <p class="ts-muted" style="font-size: 12px">{{ rule() }} · {{ 'APP.rsDishDiscountHint' | translate }}</p>
        <div *ngFor="let g of groups(); trackBy: byName" class="ts-import-group">
          <div class="ts-import-group__head">
            <strong class="ts-grow">{{ g.name || ('APP.restaurantOtherDishes' | translate) }}</strong>
            <label *ngIf="g.name" class="ts-import-pct">
              <small class="ts-muted">{{ 'APP.rsSectionDiscount' | translate }}</small>
              <input class="form-control" inputmode="decimal" [(ngModel)]="sectionPercent[g.name]" [placeholder]="placeholder(general())" [attr.data-section]="g.name" />
              <span>%</span>
            </label>
          </div>
          <div *ngFor="let r of g.rows" class="ts-import-row" [class.is-off]="r.already && !r.imageUrl" [class.is-review]="r.review && !r.already">
            <span *ngIf="photo(r) as src" class="ts-import-photo" data-import-photo>
              <img [src]="src" [alt]="'APP.rsImportPhotoFromMenu' | translate" loading="lazy" />
              <button type="button" (click)="r.imageUrl = null" [title]="'APP.rsImportPhotoRemove' | translate" [attr.aria-label]="'APP.rsImportPhotoRemove' | translate"><i class="ti ti-x"></i></button>
            </span>
            <input class="form-control" [(ngModel)]="r.name" [disabled]="r.already" [attr.aria-label]="'APP.rsDishName' | translate" />
            <input class="form-control ts-import-row__price" inputmode="decimal" [(ngModel)]="r.priceBefore" [disabled]="r.already" [placeholder]="'APP.rsPriceBefore' | translate" />
            <label *ngIf="!r.already" class="ts-import-pct" [title]="'APP.rsDishDiscount' | translate">
              <input class="form-control" inputmode="decimal" [(ngModel)]="r.percent" [placeholder]="placeholder(sectionValue(g.name))" [attr.aria-label]="'APP.rsDishDiscount' | translate" data-dish-percent />
              <span>%</span>
            </label>
            <small *ngIf="r.already" class="ts-muted">{{ (r.imageUrl ? 'APP.rsImportAlreadyPhoto' : 'APP.rsImportAlready') | translate }}</small>
            <button *ngIf="!r.already" type="button" class="ts-icon-btn" (click)="remove(r)" [attr.aria-label]="'APP.remove' | translate"><i class="ti ti-trash"></i></button>
            <small *ngIf="!r.already && preview(r) as p" class="ts-import-row__preview" data-dish-preview>
              {{ 'APP.rsTripsPriceIs' | translate: { price: num(p.price) } }} ·
              <bdi *ngIf="p.percent > 0; else noDiscount" dir="ltr">−{{ num(p.percent) }}%</bdi>
              <ng-template #noDiscount>{{ 'APP.rsNoDiscount' | translate }}</ng-template>
            </small>
          </div>
        </div>
      </ng-container>

      <div sheet-foot class="ts-wide-row">
        <button *ngIf="draft" type="button" class="btn btn-secondary" [disabled]="busy" (click)="startOver()">{{ 'APP.rsImportStartOver' | translate }}</button>
        <button *ngIf="!draft" type="button" class="btn btn-primary" [disabled]="busy || !files.length" (click)="read()">
          <i *ngIf="busy" class="pi pi-spin pi-spinner"></i>{{ 'APP.rsImportRead' | translate }}
        </button>
        <button *ngIf="draft" type="button" class="btn btn-primary" [disabled]="busy || !(toSave().length || photosToAdd().length)" (click)="apply()">
          <i *ngIf="busy" class="pi pi-spin pi-spinner"></i>{{ (toSave().length ? 'APP.rsImportSave' : 'APP.rsImportSavePhotos') | translate: { n: num(toSave().length || photosToAdd().length) } }}
        </button>
      </div>
    </ts-sheet>
  `,
  styles: [
    `
      .ts-import-files { display: flex; flex-direction: column; gap: 6px; }
      .ts-import-file { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border: 1px solid var(--ts-line); border-radius: 10px; }
      .ts-import-group { margin-top: 10px; }
      .ts-import-group__head { display: flex; align-items: center; gap: 8px; padding: 6px 0; }
      .ts-import-pct { display: inline-flex; align-items: center; gap: 4px; margin: 0; }
      .ts-import-pct input { width: 64px; min-width: 64px; flex: 0 0 64px; text-align: center; }
      .ts-import-row { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-top: 1px solid var(--ts-line, #eee); flex-wrap: wrap; }
      .ts-import-row > input { flex: 1; min-width: 140px; }
      .ts-import-photo { position: relative; flex: 0 0 52px; width: 52px; height: 52px; }
      .ts-import-photo img { width: 100%; height: 100%; object-fit: cover; border-radius: 10px; }
      .ts-import-photo button { position: absolute; inset-block-start: -8px; inset-inline-end: -8px; width: 24px; height: 24px; display: grid; place-items: center; border: 1px solid var(--ts-line, #ddd); border-radius: 50%; background: #fff; color: #8a1c1c; font-size: 12px; }
      .ts-import-row > .ts-import-row__price { flex: 0 0 120px; min-width: 100px; }
      .ts-import-row__preview { flex: 0 0 100%; color: var(--ts-ok-ink, #0b7a4b); font-size: 12px; }
      .ts-import-row.is-off { opacity: 0.55; }
      .ts-import-row.is-review input { border-color: var(--ts-pend-line, #e0b400); }
    `
  ]
})
export class RestaurantMenuImportSheetComponent implements OnInit, OnDestroy {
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
  /** «خصم القسم» typed per section (starts at the section's saved discount, if it has one). */
  sectionPercent: Record<string, string> = {};
  /** The sections' saved discounts, so an unchanged one is not sent again (that would reprice the section). */
  private savedPercent: Record<string, number> = {};
  busy = false;
  /** The menu's draft left on this browser («عندك مسودة من …»), until it is continued or thrown away. */
  stored: StoredDraft<MenuImportDraft> | null = null;
  private autosave: DraftAutosave<MenuImportDraft> | null = null;

  ngOnInit(): void {
    const key = draftKey('menu_draft', this.restaurantId);
    this.stored = FormDraftStore.load<MenuImportDraft>(key);
    if (this.stored && !this.stored.data?.draft) this.stored = null;
    this.autosave = new DraftAutosave<MenuImportDraft>(key, () => this.draftData());
    this.autosave.start();
  }

  ngOnDestroy(): void {
    this.autosave?.dispose();
  }

  /** The menu as read and the edits on it; null before a menu is read. */
  draftData(): MenuImportDraft | null {
    if (!this.draft) return null;
    return { draft: this.draft, rows: this.rows, discount: this.discount, sectionPercent: this.sectionPercent, savedPercent: this.savedPercent };
  }

  /** «كمّل»: back to the menu as it was left. */
  restoreDraft(): void {
    const d = this.stored?.data;
    if (!d) return;
    this.draft = d.draft;
    this.rows = (d.rows ?? []).map((r) => ({ ...r }));
    this.discount = d.discount ?? '';
    this.sectionPercent = { ...(d.sectionPercent ?? {}) };
    this.savedPercent = { ...(d.savedPercent ?? {}) };
    this.autosave?.seen(this.draftData()!);
    this.stored = null;
  }

  /** «ابدأ من جديد»: the draft goes. */
  discardDraft(): void {
    this.stored = null;
    this.autosave?.reset();
  }

  /** «ابدأ من الأول» under a read menu: back to picking files, and its draft goes. */
  startOver(): void {
    this.draft = null;
    this.rows = [];
    this.autosave?.reset();
  }

  get minimum(): number {
    return this.draft?.minimumDiscountPercent ?? 0;
  }

  chips(): number[] {
    return discountChips(this.minimum, this.draft?.discountAdvice);
  }

  rule(): string {
    return discountRule(this.text, this.minimum);
  }

  /** The discount on every section (null when empty or not a number). */
  general(): number | null {
    const p = typedPercent(this.discount);
    return p == null || isNaN(p) ? null : p;
  }

  /** A section's own discount: typed here, else the one it already has (the import never removes it); null without. */
  sectionOwn(section: string): number | null {
    if (!section) return null;
    const own = typedPercent(this.sectionPercent[section]);
    if (own != null && !isNaN(own)) return own;
    return this.savedPercent[section] ?? null;
  }

  /** A section's discount: its own, else the general one. */
  sectionValue(section: string): number | null {
    return this.sectionOwn(section) ?? this.general();
  }

  placeholder(p: number | null): string {
    return p == null ? '—' : fmtNum(p);
  }

  /** The rows by section, in the draft's order. */
  groups(): { name: string; rows: DraftRow[] }[] {
    const map = new Map<string, DraftRow[]>();
    for (const r of this.rows) map.set(r.section, [...(map.get(r.section) ?? []), r]);
    return [...map.entries()].map(([name, rows]) => ({ name, rows }));
  }

  byName = (_: number, g: { name: string }) => g.name;

  remove(r: DraftRow): void {
    this.rows = this.rows.filter((x) => x !== r);
  }

  /** The percent a row is saved at: its own, else its section's, else the general one. */
  percentOf(r: DraftRow): number | null {
    const own = typedPercent(r.percent);
    return own != null ? own : this.sectionValue(r.section);
  }

  /** «سعر Trips 120 · −20%» (or «· من غير خصم») under a dish, once it has a menu price and a discount. */
  preview(r: DraftRow): { price: number; percent: number } | null {
    const before = parseAmount(r.priceBefore);
    const p = this.percentOf(r);
    if (!before || before <= 0 || p == null || isNaN(p) || percentProblem(p, this.minimum)) return null;
    const price = tripsPriceFor(before, p, this.minimum);
    return { price, percent: price >= before ? 0 : p };
  }

  /** The picked PDF's size in MB when the server will make it smaller first (over 20 MB), else null. */
  get bigPdfMb(): string | null {
    const pdf = this.files.find((f) => f.type === 'application/pdf');
    return pdf && pdf.size > MENU_BIG_PDF_BYTES ? menuFileMb(pdf.size) : null;
  }

  add(list: FileList | null): void {
    const picked = Array.from(list ?? []).filter((f) => /^(application\/pdf|image\/(png|jpe?g|webp))$/.test(f.type));
    // A file over the server's limit is refused here, with its size (21 Dec 2026, a 52.9 MB menu of 8 scanned pages):
    // sent, the server cuts the upload and the browser reports it as «مفيش اتصال بالنت».
    const big = picked.find((f) => f.size > menuFileLimit(f));
    if (big) {
      const pdf = big.type === 'application/pdf';
      this.text.showError(
        this.text.tr(pdf ? 'APP.rsImportPdfTooBig' : 'APP.rsImportPhotoTooBig', { name: big.name, size: menuFileMb(big.size), max: fmtNum(menuFileLimit(big) / (1024 * 1024)) })
      );
    }
    const ok = picked.filter((f) => f.size <= menuFileLimit(f));
    // nothing to add: the files already picked stay
    if (!ok.length) return;
    // one PDF, or up to 10 photos
    const pdf = ok.find((f) => f.type === 'application/pdf');
    this.files = pdf ? [pdf] : [...this.files.filter((f) => f.type !== 'application/pdf'), ...ok].slice(0, 10);
  }

  read(): void {
    this.busy = true;
    this.api.readMenu(this.restaurantId, this.files).subscribe({
      next: (d) => {
        this.busy = false;
        this.stored = null;
        this.draft = d;
        this.rows = draftRows(d);
        this.discount = String(d.discountAdvice?.[0] ?? d.minimumDiscountPercent ?? 20);
        this.sectionPercent = {};
        this.savedPercent = {};
        for (const s of d.sections ?? []) {
          if (s.name && s.discountPercent != null) {
            this.sectionPercent[s.name] = String(s.discountPercent);
            this.savedPercent[s.name] = s.discountPercent;
          }
        }
        if (!this.rows.length) this.text.showError(this.text.tr('APP.rsImportEmpty'));
      },
      error: (e) => {
        this.busy = false;
        const code = e instanceof ApiError ? e.code : null;
        // The server refused the size (413), or cut an upload over all it takes before answering (the browser then
        // reports no answer at all): a size problem, not the network.
        const sent = this.files.reduce((sum, f) => sum + f.size, 0);
        const tooBig = e instanceof ApiError && (e.status === 413 || (code === 'NETWORK' && sent > MENU_MAX_REQUEST_BYTES));
        this.text.showError(
          tooBig ? this.text.tr('APP.rsImportTooBig') : code === 'MENU_IMPORT_UNAVAILABLE' ? this.text.tr('APP.rsImportUnavailable') : code === 'MENU_READ_FAILED' ? this.text.tr('APP.rsImportFailed') : e
        );
      }
    });
  }

  toSave(): DraftRow[] {
    return this.rows.filter((r) => !r.already && r.name.trim());
  }

  /** The dishes already in the menu whose photo was cut: sent for it, and the server puts it on those without one. */
  photosToAdd(): DraftRow[] {
    return this.rows.filter((r) => r.already && r.imageUrl);
  }

  photo(r: DraftRow): string | null {
    return mediaUrl(r.imageUrl);
  }

  apply(): void {
    const rows = this.toSave();
    if (rows.some((r) => !(parseAmount(r.priceBefore)! > 0))) return this.text.showError(this.text.tr('APP.rsImportFixPrices'));
    const min = this.minimum;
    const n = fmtNum(min);
    // a dish's own percent, then a section's, then the general one (needed only by dishes with neither)
    for (const r of rows) {
      const own = typedPercent(r.percent);
      const bad = own == null ? null : percentProblem(own, min);
      if (bad) return this.text.showError(`«${r.name.trim()}»: ${this.text.tr(bad === 'required' ? 'APP.rsSectionDiscountRequired' : 'APP.rsDishDiscountRange', { n })}`);
    }
    const sectionDiscounts: { section: string; discountPercent: number }[] = [];
    for (const section of Object.keys(this.sectionPercent)) {
      const p = typedPercent(this.sectionPercent[section]);
      if (p == null) continue;
      const bad = percentProblem(p, min);
      if (bad) return this.text.showError(`${section}: ${this.text.tr(bad === 'required' ? 'APP.rsSectionDiscountRequired' : 'APP.rsSectionDiscountRange', { n })}`);
      if (this.savedPercent[section] !== p && rows.some((r) => r.section === section)) sectionDiscounts.push({ section, discountPercent: p });
    }
    const general = typedPercent(this.discount);
    const needsGeneral = rows.some((r) => typedPercent(r.percent) == null && this.sectionOwn(r.section) == null);
    if (general != null || needsGeneral) {
      const bad = general == null ? 'required' : percentProblem(general, min);
      if (bad) return this.text.showError(this.text.tr(bad === 'required' ? 'APP.rsSectionDiscountRequired' : 'APP.rsSectionDiscountRange', { n }));
    }
    this.busy = true;
    this.api
      .applyMenu(this.restaurantId, {
        dishes: rows.map((r) => {
          const before = parseAmount(r.priceBefore)!;
          const own = typedPercent(r.percent);
          const dish = { section: r.section, name: r.name.trim(), description: r.description, priceBefore: before, ...(r.imageUrl ? { imageUrl: r.imageUrl } : {}) };
          return own == null ? dish : { ...dish, price: tripsPriceFor(before, own, min) };
        }).concat(this.photosToAdd().map((r) => ({ section: r.section, name: r.name.trim(), description: null, priceBefore: parseAmount(r.priceBefore) ?? 0, imageUrl: r.imageUrl! }))),
        ...(sectionDiscounts.length ? { sectionDiscounts } : {}),
        defaultDiscountPercent: general
      })
      .subscribe({
        next: (res) => {
          this.busy = false;
          this.autosave?.finish();
          const photos = res?.photosAdded ?? 0;
          const words = [
            (res?.created ?? 0) > 0 || !photos ? this.text.tr('APP.rsImportSaved', { n: fmtNum(res?.created ?? 0) }) : null,
            photos ? this.text.tr('APP.rsImportPhotosAdded', { n: fmtNum(photos) }) : null
          ];
          this.text.showDone(words.filter(Boolean).join(' · '));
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
