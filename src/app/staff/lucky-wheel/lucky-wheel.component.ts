import { Component, Injectable, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, firstValueFrom, map, shareReplay } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { StaffDialogs, SheetComponent } from '../ui/dialogs';
import { PillSwitchComponent, SearchPickerComponent, SwitchRowComponent } from '../ui/controls';
import { FieldComponent } from '../forms/form-kit';
import { StaffHttp } from '../core/staff-http';
import { P, StaffSession } from '../core/session';
import { MarketService } from '../core/market';
import { MarketCode } from '../core/market-store';
import { emptyQuery } from '../core/query';
import { Tone } from '../core/enums';
import { fmtDateTime, fmtNum, latinDigits, parseAmount } from '../core/format';
import { ProductsApi } from '../products/products-api';

/** What a slice points at (ReservationType of the backend): 2 trip · 3 Hajj / Umrah · 4 outing · 7 restaurant. */
export type WheelItemType = 2 | 3 | 4 | 7;
export const WHEEL_ITEM_TYPES: WheelItemType[] = [2, 3, 4, 7];

/** The coupon DiscountType the coupon form sends: 1 a fixed value, 2 a percent. */
export const DISCOUNT_VALUE = 1;
export const DISCOUNT_PERCENT = 2;

/** The longest label the wheel takes (LuckyWheelSlice.Label). */
export const LABEL_MAX = 24;

/** Market of the API (1 Egypt, 2 Saudi Arabia) from the market chosen in the header. */
export function marketNumber(code: MarketCode): number {
  return code === 'SA' ? 2 : 1;
}

export interface WheelSettings {
  market: number;
  enabled: boolean;
  cooldownHours: number;
  couponValidHours: number;
}

/** A slice of GET api/staff/lucky-wheel (LuckyWheelSlice + the name of its item). */
export interface WheelSlice {
  id: number;
  market?: number;
  label: string;
  itemType: number;
  itemId: number;
  itemName?: string | null;
  discountType: number;
  discountAmount: number;
  maxDiscount?: number | null;
  weight: number;
  isActive: boolean;
  sortOrder: number;
}

export interface WheelData {
  settings: WheelSettings;
  slices: WheelSlice[];
}

/** The body of POST / PUT api/staff/lucky-wheel/slices. */
export type SliceBody = Omit<WheelSlice, 'id' | 'itemName'> & { market: number };

/** A row of GET api/staff/lucky-wheel/spins: who spun, what they won, and whether the coupon was used. */
export interface WheelSpin {
  customerName: string | null;
  customerPhone: string | null;
  sliceLabel: string;
  couponCode: string;
  expiresAt: string | null;
  used: boolean;
  spunAt: string | null;
}

export const SPINS_PAGE = 20;

/** A spin row as the server sends it, read with the names the contract gives and their near spellings. */
export function spinOf(r: any): WheelSpin {
  return {
    customerName: r?.customerName ?? r?.userName ?? r?.name ?? null,
    customerPhone: r?.customerPhone ?? r?.phoneNumber ?? r?.phone ?? null,
    sliceLabel: r?.sliceLabel ?? r?.label ?? '',
    couponCode: r?.couponCode ?? r?.code ?? '',
    expiresAt: r?.expiresAt ?? null,
    used: !!(r?.used ?? r?.isUsed),
    spunAt: r?.spunAt ?? null
  };
}

/** One item a slice can point at, as the picker lists it. */
export interface WheelItem {
  id: number;
  name: string;
  sub?: string | null;
  /** false when customers can't book it now (hidden, blocked or not published). */
  live?: boolean;
}

const PRODUCT_LIST: Partial<Record<WheelItemType, string>> = { 2: 'trips', 3: 'hajj', 4: 'outings' };

@Injectable({ providedIn: 'root' })
export class LuckyWheelApi {
  private readonly http = inject(StaffHttp);
  private readonly products = inject(ProductsApi);
  private restaurants$?: Observable<WheelItem[]>;

  get(market: number): Observable<WheelData> {
    return this.http.get<WheelData>('/api/staff/lucky-wheel', { market });
  }

  saveSettings(body: WheelSettings): Observable<unknown> {
    return this.http.put('/api/staff/lucky-wheel/settings', body);
  }

  addSlice(body: SliceBody): Observable<unknown> {
    return this.http.postEn('/api/staff/lucky-wheel/slices', body);
  }

  updateSlice(id: number, body: SliceBody): Observable<unknown> {
    return this.http.putEn(`/api/staff/lucky-wheel/slices/${id}`, body);
  }

  deleteSlice(id: number): Observable<unknown> {
    return this.http.delete(`/api/staff/lucky-wheel/slices/${id}`);
  }

  /** Recent spins, newest first; a page object ({data, hasNextPage}) or a plain list. */
  spins(market: number, page: number): Observable<{ rows: WheelSpin[]; hasMore: boolean }> {
    return this.http.get<any>('/api/staff/lucky-wheel/spins', { market, page }).pipe(
      map((d) => {
        const list: any[] = Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : Array.isArray(d?.items) ? d.items : [];
        const hasMore = typeof d?.hasNextPage === 'boolean' ? d.hasNextPage : list.length >= SPINS_PAGE;
        return { rows: list.map(spinOf), hasMore };
      })
    );
  }

  /**
   * The items of a type, for the picker: trips, Hajj / Umrah packages and outings from the staff lists the coupon form
   * uses (the Hajj list has both Hajj and Umrah); restaurants from GET api/staff/restaurants (the market's restaurants
   * for an admin), filtered here.
   */
  searchItems(type: WheelItemType, q: string): Observable<WheelItem[]> {
    const list = PRODUCT_LIST[type];
    if (list) {
      return this.products
        .list(list, emptyQuery({ search: q || undefined, pageSize: 30 }))
        .pipe(map(({ page }) => page.data.map((r) => ({ id: r.id, name: r.name, sub: r.vendorName ?? null, live: r.isActive && !r.isBlocked }))));
    }
    this.restaurants$ ??= this.http.get<any[]>('/api/staff/restaurants').pipe(
      map((rows) => (rows ?? []).map((r) => ({ id: r.id, name: r.name ?? `#${r.id}`, sub: r.area || null, live: r.isVisible !== false }))),
      shareReplay(1)
    );
    const needle = q.trim().toLowerCase();
    return this.restaurants$.pipe(map((rows) => (needle ? rows.filter((r) => `${r.name} ${r.sub ?? ''}`.toLowerCase().includes(needle)) : rows)));
  }
}

/** One slice of the preview wheel. */
export interface WheelPiece {
  path: string;
  color: string;
  text: string;
  tx: number;
  ty: number;
  rot: number;
  size: number;
}

const WHEEL_COLORS = ['#f26b1d', '#1e4fa3', '#157a47', '#5b3fd0', '#d9532f', '#0f766e'];
const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * The wheel the customer sees: one equal slice per active slice, the first at the top, going clockwise. (The weight is
 * the chance the server gives it, not its size.) A label longer than fits is cut with an ellipsis.
 */
export function wheelGeometry(labels: string[], r = 100): WheelPiece[] {
  const n = labels.length;
  if (!n) return [];
  const step = 360 / n;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  return labels.map((label, i) => {
    const a0 = rad(i * step - 90);
    const a1 = rad((i + 1) * step - 90);
    const mid = (i + 0.5) * step - 90;
    const path =
      n === 1
        ? ''
        : `M0 0 L${r2(r * Math.cos(a0))} ${r2(r * Math.sin(a0))} A${r} ${r} 0 ${step > 180 ? 1 : 0} 1 ${r2(r * Math.cos(a1))} ${r2(r * Math.sin(a1))}Z`;
    // the last slice never shares the first one's colour
    let c = i % WHEEL_COLORS.length;
    if (n > 1 && i === n - 1 && c === 0) c = 2;
    const tr = r * 0.6;
    // reads outwards on the right half, and stays upright on the left half
    const upright = mid > 90 && mid < 270;
    const chars = Array.from(label.trim());
    const max = n <= 4 ? 16 : n <= 8 ? 12 : 9;
    const text = chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('');
    return {
      path,
      color: WHEEL_COLORS[c],
      text,
      tx: n === 1 ? 0 : r2(tr * Math.cos(rad(mid))),
      ty: n === 1 ? 0 : r2(tr * Math.sin(rad(mid))),
      rot: n === 1 ? 0 : r2(upright ? mid + 180 : mid),
      size: n <= 4 ? 11 : n <= 8 ? 9 : 7.5
    };
  });
}

/** The add / edit form of a slice, as the inputs hold it. */
export interface SliceForm {
  label: string;
  itemType: WheelItemType;
  item: WheelItem | null;
  discountType: number;
  amount: string;
  maxDiscount: string;
  weight: string;
  isActive: boolean;
}

/**
 * a-more-lucky-wheel (3 Dec 2026): «عجلة الحظ» of the customer app for the market chosen in the header. The switch,
 * the hours between spins and how long a won coupon lasts, the slices (each a personal coupon on one trip, Umrah,
 * outing or restaurant), a preview of the wheel, and the latest spins. Same permission as the coupons.
 */
@Component({
  selector: 'ts-lucky-wheel',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ...KIT, FieldComponent, PillSwitchComponent, SwitchRowComponent, SearchPickerComponent, SheetComponent],
  template: `
    <div class="ts-screen ts-wheel">
      <ts-appbar [title]="'WHEEL.title' | translate" [subtitle]="'WHEEL.subtitle' | translate: { market: marketName() }"></ts-appbar>

      <ts-loading *ngIf="!d && !error"></ts-loading>
      <ts-error *ngIf="error && !d" [error]="error" (retry)="load()"></ts-error>

      <ng-container *ngIf="d as x">
        <!-- on / off -->
        <section class="ts-wheel-card ts-wheel-status">
          <span class="ts-wheel-status__main">
            <span class="ts-wheel-status__icon" [class.is-on]="shows()" aria-hidden="true">
              <i [class]="x.settings.enabled ? 'ti ti-rosette-discount-check' : 'ti ti-player-pause'"></i>
            </span>
            <span class="ts-wheel-status__text" role="status">
              <b>{{ (x.settings.enabled ? 'WHEEL.onTitle' : 'WHEEL.offTitle') | translate }}</b>
              <span>{{ statusNote() }}</span>
            </span>
          </span>
          <button *ngIf="canEdit" type="button" class="ts-wheel-btn" [class.is-off]="x.settings.enabled" [disabled]="busy" (click)="toggleEnabled()">
            <i [class]="x.settings.enabled ? 'ti ti-player-pause' : 'ti ti-player-play'" aria-hidden="true"></i>
            {{ (x.settings.enabled ? 'WHEEL.turnOff' : 'WHEEL.turnOn') | translate }}
          </button>
        </section>
        <p class="ts-wheel-rule"><i class="ti ti-info-circle" aria-hidden="true"></i>{{ 'WHEEL.rule' | translate }}</p>

        <div class="ts-wheel-top">
          <!-- the hours -->
          <form class="ts-wheel-card ts-wheel-hours" (ngSubmit)="saveHours()" novalidate>
            <h2>{{ 'WHEEL.hoursTitle' | translate }}</h2>
            <ts-field
              [label]="'WHEEL.cooldown' | translate"
              [hint]="'WHEEL.cooldownHint' | translate"
              [number]="true"
              [suffix]="'WHEEL.hours' | translate"
              [readonly]="!canEdit"
              [(value)]="h.cooldown"
            ></ts-field>
            <ts-field
              [label]="'WHEEL.validity' | translate"
              [hint]="'WHEEL.validityHint' | translate"
              [number]="true"
              [suffix]="'WHEEL.hours' | translate"
              [readonly]="!canEdit"
              [(value)]="h.valid"
            ></ts-field>
            <div class="ts-wheel-save" *ngIf="canEdit">
              <span class="ts-wheel-invalid" *ngIf="hoursDirty() && !hoursValid()" role="alert">{{ 'WHEEL.hoursInvalid' | translate }}</span>
              <button type="submit" class="btn btn-primary" [disabled]="busy || !hoursDirty() || !hoursValid()">
                <i class="ti ti-device-floppy" aria-hidden="true"></i>{{ 'WHEEL.save' | translate }}
              </button>
            </div>
          </form>

          <!-- what the customer sees -->
          <section class="ts-wheel-card ts-wheel-preview">
            <h2>{{ 'WHEEL.previewTitle' | translate }}</h2>
            <div class="ts-wheel-svg" *ngIf="pieces.length; else noPreview">
              <svg viewBox="-120 -120 240 240" role="img" [attr.aria-label]="previewLabel()">
                <circle r="112" fill="#3a1f10"></circle>
                <circle *ngIf="pieces.length === 1" r="100" [attr.fill]="pieces[0].color"></circle>
                <g *ngFor="let p of pieces">
                  <path *ngIf="p.path" [attr.d]="p.path" [attr.fill]="p.color" stroke="#fff" stroke-width="1.5"></path>
                  <text
                    [attr.transform]="'translate(' + p.tx + ' ' + p.ty + ') rotate(' + p.rot + ')'"
                    text-anchor="middle"
                    dominant-baseline="central"
                    fill="#fff"
                    font-weight="800"
                    [attr.font-size]="p.size"
                  >
                    {{ p.text }}
                  </text>
                </g>
                <circle r="16" fill="#fff" stroke="#3a1f10" stroke-width="3"></circle>
                <polygon points="-9,-118 9,-118 0,-96" fill="#fff" stroke="#3a1f10" stroke-width="2"></polygon>
              </svg>
            </div>
            <ng-template #noPreview><ts-empty icon="ti ti-chart-pie" [message]="'WHEEL.previewEmpty' | translate"></ts-empty></ng-template>
            <span class="ts-muted ts-small">{{ 'WHEEL.previewNote' | translate }}</span>
          </section>
        </div>

        <!-- the slices -->
        <section class="ts-wheel-card">
          <div class="ts-wheel-head">
            <span class="ts-wheel-head__title">
              <h2>{{ 'WHEEL.slicesTitle' | translate }}</h2>
              <span class="ts-muted">{{ 'WHEEL.slicesNote' | translate }}</span>
            </span>
            <button *ngIf="canEdit" type="button" class="btn btn-primary ts-wheel-add" [disabled]="busy" (click)="openAdd()">
              <i class="ti ti-plus" aria-hidden="true"></i>{{ 'WHEEL.addSlice' | translate }}
            </button>
          </div>
          <ts-empty *ngIf="!x.slices.length" icon="ti ti-chart-pie" [message]="'WHEEL.noSlices' | translate"></ts-empty>
          <div class="ts-wheel-table" *ngIf="x.slices.length">
            <div class="ts-wheel-row is-head" aria-hidden="true">
              <span>{{ 'WHEEL.colLabel' | translate }}</span>
              <span>{{ 'WHEEL.colItem' | translate }}</span>
              <span>{{ 'WHEEL.colDiscount' | translate }}</span>
              <span>{{ 'WHEEL.colWeight' | translate }}</span>
              <span>{{ 'WHEEL.colActive' | translate }}</span>
              <span></span>
            </div>
            <div class="ts-wheel-row" *ngFor="let s of x.slices" [class.is-off]="!s.isActive">
              <span class="ts-wheel-label"><span class="ts-wheel-swatch" [style.background]="colorOf(s)" aria-hidden="true"></span><b>{{ s.label }}</b></span>
              <span class="ts-wheel-cell" [attr.data-label]="'WHEEL.colItem' | translate">
                <ts-tag tone="info">{{ typeLabel(s.itemType) }}</ts-tag>
                <span class="ts-wheel-item">{{ s.itemName || '#' + s.itemId }}</span>
              </span>
              <span class="ts-wheel-cell" [attr.data-label]="'WHEEL.colDiscount' | translate">
                <b class="ts-num">{{ discountText(s) }}</b>
                <small class="ts-muted" *ngIf="s.discountType === percent && s.maxDiscount">{{ 'WHEEL.upTo' | translate: { amount: money(s.maxDiscount) } }}</small>
              </span>
              <span class="ts-wheel-cell" [attr.data-label]="'WHEEL.colWeight' | translate">
                <b class="ts-num">{{ num(s.weight) }}</b>
                <small class="ts-muted" *ngIf="chance(s) !== null">{{ 'WHEEL.chance' | translate: { n: chance(s) } }}</small>
              </span>
              <span class="ts-wheel-cell" [attr.data-label]="'WHEEL.colActive' | translate">
                <label class="ts-wheel-toggle">
                  <input
                    type="checkbox"
                    role="switch"
                    class="form-check-input"
                    [checked]="s.isActive"
                    [disabled]="!canEdit || busy"
                    (change)="setActive(s, $any($event.target))"
                    [attr.aria-label]="('WHEEL.colActive' | translate) + ' — ' + s.label"
                  />
                  <span>{{ (s.isActive ? 'WHEEL.active' : 'WHEEL.inactive') | translate }}</span>
                </label>
              </span>
              <span class="ts-wheel-actions" *ngIf="canEdit">
                <button type="button" class="ts-wheel-action" [disabled]="busy" (click)="openEdit(s)" [attr.aria-label]="('WHEEL.edit' | translate) + ' — ' + s.label">
                  <i class="ti ti-pencil" aria-hidden="true"></i>{{ 'WHEEL.edit' | translate }}
                </button>
                <button type="button" class="ts-wheel-action is-danger" [disabled]="busy" (click)="remove(s)" [attr.aria-label]="('WHEEL.delete' | translate) + ' — ' + s.label">
                  <i class="ti ti-trash" aria-hidden="true"></i>{{ 'WHEEL.delete' | translate }}
                </button>
              </span>
            </div>
          </div>
        </section>

        <!-- the latest spins -->
        <section class="ts-wheel-card">
          <h2>{{ 'WHEEL.spinsTitle' | translate }}</h2>
          <ts-loading *ngIf="!spins && !spinsError"></ts-loading>
          <ts-error *ngIf="spinsError" [error]="spinsError" (retry)="loadSpins(!spins)"></ts-error>
          <ts-empty *ngIf="spins?.length === 0" icon="ti ti-rotate-clockwise" [message]="'WHEEL.noSpins' | translate"></ts-empty>
          <div class="ts-wheel-table" *ngIf="spins?.length">
            <div class="ts-wheel-row is-spin is-head" aria-hidden="true">
              <span>{{ 'WHEEL.colCustomer' | translate }}</span>
              <span>{{ 'WHEEL.colSlice' | translate }}</span>
              <span>{{ 'WHEEL.colCode' | translate }}</span>
              <span>{{ 'WHEEL.colExpires' | translate }}</span>
              <span>{{ 'WHEEL.colUsed' | translate }}</span>
            </div>
            <div class="ts-wheel-row is-spin" *ngFor="let r of spins">
              <span class="ts-wheel-customer">
                <b>{{ r.customerName || '—' }}</b>
                <span dir="ltr" class="ts-wheel-phone" *ngIf="r.customerPhone">{{ r.customerPhone }}</span>
                <small class="ts-muted" *ngIf="r.spunAt">{{ dateTime(r.spunAt) }}</small>
              </span>
              <span class="ts-wheel-cell" [attr.data-label]="'WHEEL.colSlice' | translate">{{ r.sliceLabel }}</span>
              <span class="ts-wheel-cell" [attr.data-label]="'WHEEL.colCode' | translate"><code dir="ltr">{{ r.couponCode }}</code></span>
              <span class="ts-wheel-cell" [attr.data-label]="'WHEEL.colExpires' | translate">{{ dateTime(r.expiresAt) }}</span>
              <span class="ts-wheel-cell" [attr.data-label]="'WHEEL.colUsed' | translate">
                <ts-tag [tone]="spinTone(r)">{{ spinState(r) | translate }}</ts-tag>
              </span>
            </div>
          </div>
          <button *ngIf="spinsMore && spins?.length" type="button" class="btn btn-secondary ts-wheel-more" [disabled]="spinsBusy" (click)="loadSpins(false)">
            <i [class]="spinsBusy ? 'pi pi-spin pi-spinner' : 'ti ti-chevron-down'" aria-hidden="true"></i>{{ 'WHEEL.loadMore' | translate }}
          </button>
        </section>
      </ng-container>

      <!-- add / edit a slice -->
      <ts-sheet [open]="sheetOpen" (openChange)="closeSheet()" [title]="(editing ? 'WHEEL.editSlice' : 'WHEEL.addSlice') | translate">
        <div class="ts-wheel-form" *ngIf="sheetOpen">
          <ts-field
            [label]="'WHEEL.label' | translate"
            [hint]="'WHEEL.labelHint' | translate"
            [required]="true"
            [error]="shownIssue('label')"
            [(value)]="sf.label"
          ></ts-field>
          <small class="ts-muted ts-wheel-count" [class.is-over]="labelLength() > labelMax">{{ labelLength() }} / {{ labelMax }}</small>

          <span class="ts-label">{{ 'WHEEL.itemType' | translate }}</span>
          <ts-pill-switch [items]="typeItems" [selected]="'' + sf.itemType" (selectedChange)="setItemType(+$event)"></ts-pill-switch>

          <span class="ts-label">{{ 'WHEEL.item' | translate }}<b class="req"> *</b></span>
          <div class="ts-wheel-picked" *ngIf="sf.item; else pickBtn">
            <span><b>{{ sf.item.name }}</b><small class="ts-muted" *ngIf="itemSub(sf.item) as sub"> · {{ sub }}</small></span>
            <button type="button" class="btn btn-secondary" (click)="pickerOpen = true">{{ 'WHEEL.changeItem' | translate }}</button>
          </div>
          <ng-template #pickBtn>
            <button type="button" class="btn btn-secondary ts-wide-btn" (click)="pickerOpen = true"><i class="ti ti-search" aria-hidden="true"></i>{{ 'WHEEL.pickItem' | translate }}</button>
          </ng-template>
          <small class="err" *ngIf="shownIssue('item')">{{ shownIssue('item') }}</small>
          <div class="ts-wheel-picker" *ngIf="pickerOpen">
            <ng-container *ngFor="let k of [sf.itemType]">
              <ts-search-picker [search]="searchFns[k]" [title]="itemTitle" [subtitle]="itemSub" (picked)="pickItem($event)"></ts-search-picker>
            </ng-container>
          </div>

          <span class="ts-label">{{ 'WHEEL.discountType' | translate }}</span>
          <ts-pill-switch [items]="discountItems" [selected]="'' + sf.discountType" (selectedChange)="sf.discountType = +$event"></ts-pill-switch>
          <div class="ts-two">
            <ts-field
              [label]="'WHEEL.discount' | translate"
              [number]="true"
              [required]="true"
              [suffix]="sf.discountType === percent ? '%' : cur()"
              [error]="shownIssue('amount')"
              [(value)]="sf.amount"
            ></ts-field>
            <ts-field
              *ngIf="sf.discountType === percent"
              [label]="'WHEEL.maxDiscount' | translate"
              [hint]="'WHEEL.maxDiscountHint' | translate"
              [number]="true"
              [suffix]="cur()"
              [error]="shownIssue('maxDiscount')"
              [(value)]="sf.maxDiscount"
            ></ts-field>
          </div>
          <ts-field
            [label]="'WHEEL.weight' | translate"
            [hint]="'WHEEL.weightHint' | translate"
            [number]="true"
            [required]="true"
            [error]="shownIssue('weight')"
            [(value)]="sf.weight"
          ></ts-field>
          <ts-switch-row [title]="'WHEEL.activeSwitch' | translate" [(value)]="sf.isActive"></ts-switch-row>
        </div>
        <div sheet-foot class="ts-wheel-foot">
          <button type="button" class="btn btn-secondary" (click)="closeSheet()">{{ 'APP.cancel' | translate }}</button>
          <button type="button" class="btn btn-primary" [disabled]="busy" (click)="saveSlice()">
            <i *ngIf="busy" class="pi pi-spin pi-spinner" aria-hidden="true"></i>{{ 'WHEEL.saveSlice' | translate }}
          </button>
        </div>
      </ts-sheet>
    </div>
  `,
  styles: [
    `
      .ts-wheel {
        display: flex;
        flex-direction: column;
        gap: 18px;
      }
      .ts-wheel-card {
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-width: 0;
        padding: 18px;
        border: 1px solid var(--ts-line);
        border-radius: 20px;
        background: var(--ts-surface);
      }
      .ts-wheel-card h2 {
        margin: 0;
        font-size: 17px;
        font-weight: 800;
      }
      .ts-wheel-status {
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        gap: 16px;
      }
      .ts-wheel-status__main {
        display: flex;
        flex: 1 1 320px;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }
      .ts-wheel-status__icon {
        display: flex;
        flex-shrink: 0;
        align-items: center;
        justify-content: center;
        width: 52px;
        height: 52px;
        border-radius: 16px;
        background: var(--ts-pend-bg);
        color: var(--ts-pend-ink);
        font-size: 26px;
      }
      .ts-wheel-status__icon.is-on {
        background: var(--ts-ok-bg);
        color: #157a47;
      }
      .ts-wheel-status__text {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }
      .ts-wheel-status__text b {
        font-size: 18px;
      }
      .ts-wheel-status__text span {
        color: var(--ts-ink-muted);
        font-size: 14px;
        line-height: 1.6;
      }
      .ts-wheel-btn {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-height: 48px;
        padding: 0 22px;
        border: 0;
        border-radius: 14px;
        background: #157a47;
        color: #fff;
        font-size: 15px;
        font-weight: 800;
        cursor: pointer;
      }
      .ts-wheel-btn.is-off {
        background: var(--ts-ink-muted);
      }
      .ts-wheel-btn:disabled {
        opacity: 0.6;
        cursor: default;
      }
      .ts-wheel-rule {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        margin: -6px 0 0;
        padding: 10px 12px;
        border-radius: 12px;
        background: var(--ts-done-bg);
        color: var(--ts-done-fg);
        font-size: 13px;
        font-weight: 700;
      }
      .ts-wheel-top {
        display: flex;
        flex-wrap: wrap;
        align-items: stretch;
        gap: 18px;
      }
      .ts-wheel-top > .ts-wheel-card {
        flex: 1 1 340px;
      }
      .ts-wheel-save {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: 12px;
      }
      .ts-wheel-save .btn,
      .ts-wheel-add {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 44px;
      }
      .ts-wheel-invalid,
      .ts-wheel-count.is-over {
        color: var(--ts-danger-ink);
        font-size: 13px;
        font-weight: 700;
      }
      .ts-wheel-preview {
        align-items: center;
        text-align: center;
      }
      .ts-wheel-preview h2 {
        align-self: stretch;
        text-align: start;
      }
      .ts-wheel-svg {
        width: 100%;
        max-width: 280px;
      }
      .ts-wheel-svg svg {
        display: block;
        width: 100%;
        height: auto;
      }
      .ts-wheel-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 12px;
      }
      .ts-wheel-head__title {
        display: flex;
        flex: 1 1 260px;
        flex-direction: column;
        gap: 2px;
        font-size: 13px;
      }
      .ts-wheel-table {
        display: flex;
        flex-direction: column;
      }
      .ts-wheel-row {
        display: grid;
        grid-template-columns: 1.6fr 2fr 1fr 0.9fr 1fr 190px;
        align-items: center;
        gap: 12px;
        padding: 12px;
        border-bottom: 1px solid var(--ts-line-table, var(--ts-line));
        font-size: 14px;
      }
      .ts-wheel-row.is-spin {
        grid-template-columns: 1.6fr 1.4fr 1.2fr 1.2fr 0.9fr;
      }
      .ts-wheel-row.is-head {
        padding-top: 0;
        padding-bottom: 8px;
        border-bottom-color: var(--ts-line);
        color: var(--ts-ink-muted);
        font-size: 12px;
        font-weight: 800;
      }
      .ts-wheel-row.is-off:not(.is-head) {
        opacity: 0.6;
      }
      .ts-wheel-label {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .ts-wheel-swatch {
        flex-shrink: 0;
        width: 14px;
        height: 14px;
        border-radius: 4px;
        background: var(--ts-line);
      }
      .ts-wheel-cell {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        min-width: 0;
      }
      .ts-wheel-item {
        overflow: hidden;
        max-width: 100%;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ts-wheel-toggle {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
        cursor: pointer;
      }
      .ts-wheel-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .ts-wheel-action {
        display: inline-flex;
        flex: 1 1 auto;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 36px;
        padding: 0 10px;
        border: 0;
        border-radius: 11px;
        background: var(--ts-done-bg);
        color: var(--ts-done-fg);
        font-size: 13px;
        font-weight: 800;
        cursor: pointer;
      }
      .ts-wheel-action.is-danger {
        background: var(--ts-danger-soft);
        color: var(--ts-danger-ink);
      }
      .ts-wheel-customer {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .ts-wheel-phone {
        color: var(--ts-ink-muted);
        font-size: 12px;
        text-align: start;
        unicode-bidi: isolate;
      }
      :host-context([dir='rtl']) .ts-wheel-phone {
        text-align: end;
      }
      .ts-wheel-cell code {
        padding: 2px 8px;
        border-radius: 8px;
        background: var(--ts-subtle);
        color: var(--ts-navy);
        font-weight: 800;
        letter-spacing: 0.5px;
      }
      .ts-wheel-more {
        align-self: center;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .ts-wheel-form {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .ts-wheel-count {
        margin-top: -6px;
        text-align: end;
      }
      .ts-wheel-picked {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 12px;
        border: 1px solid var(--ts-line-control, var(--ts-line));
        border-radius: 12px;
      }
      .ts-wheel-picker {
        padding: 10px;
        border: 1px solid var(--ts-line);
        border-radius: 14px;
        background: var(--ts-subtle);
      }
      .ts-wheel-form .err {
        color: var(--ts-danger-ink);
        font-size: 12px;
      }
      .ts-wheel-form .req {
        color: var(--ts-danger-ink);
      }
      .ts-wheel-foot {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
      }
      .ts-wheel-btn:focus-visible,
      .ts-wheel-action:focus-visible {
        outline: 2px solid #1e4fa3;
        outline-offset: 2px;
      }
      @media (max-width: 960px) {
        .ts-wheel-row.is-head {
          display: none;
        }
        .ts-wheel-row,
        .ts-wheel-row.is-spin {
          grid-template-columns: 1fr 1fr;
          padding: 12px 4px;
        }
        .ts-wheel-label,
        .ts-wheel-customer,
        .ts-wheel-actions {
          grid-column: 1 / -1;
        }
        .ts-wheel-cell::before {
          content: attr(data-label);
          display: block;
          color: var(--ts-ink-muted);
          font-size: 11px;
          font-weight: 800;
        }
      }
      @media (max-width: 575px) {
        .ts-wheel-card {
          padding: 14px;
        }
        .ts-wheel-btn,
        .ts-wheel-add,
        .ts-wheel-save .btn {
          justify-content: center;
          width: 100%;
        }
      }
    `
  ]
})
export class LuckyWheelComponent implements OnInit {
  private readonly api = inject(LuckyWheelApi);
  readonly text = inject(StaffText);
  private readonly session = inject(StaffSession);
  private readonly dialogs = inject(StaffDialogs);
  private readonly market = inject(MarketService);

  /** The market chosen in the header (choosing another reloads the page). */
  readonly code: MarketCode = this.market.current();
  readonly marketNo = marketNumber(this.code);
  readonly percent = DISCOUNT_PERCENT;
  readonly labelMax = LABEL_MAX;
  num = fmtNum;

  d: WheelData | null = null;
  error: unknown = null;
  busy = false;
  /** The hours as the inputs hold them. */
  h = { cooldown: '', valid: '' };
  pieces: WheelPiece[] = [];

  spins: WheelSpin[] | null = null;
  spinsError: unknown = null;
  spinsBusy = false;
  spinsMore = false;
  private spinsPage = 0;

  sheetOpen = false;
  editing: WheelSlice | null = null;
  sf: SliceForm = this.blankForm();
  /** The form's problems show once a save was tried, then follow every change. */
  triedSave = false;
  pickerOpen = false;

  readonly typeItems = WHEEL_ITEM_TYPES.map((t) => ({ key: String(t), label: this.text.tr('WHEEL.type_' + t) }));
  readonly discountItems = [
    { key: String(DISCOUNT_PERCENT), label: this.text.tr('APP.percentage') },
    { key: String(DISCOUNT_VALUE), label: this.text.tr('APP.fixedAmount') }
  ];
  readonly searchFns: Record<number, (q: string) => Observable<WheelItem[]>> = Object.fromEntries(
    WHEEL_ITEM_TYPES.map((t) => [t, (q: string) => this.api.searchItems(t, q)])
  );
  itemTitle = (r: WheelItem) => r?.name ?? '';
  itemSub = (r: WheelItem) => [r?.sub, r?.live === false ? this.text.tr('WHEEL.notLive') : null].filter(Boolean).join(' · ');

  /** Changing the wheel: Permissions.Coupons.Edit, as for the coupons (the server checks it too). */
  get canEdit(): boolean {
    return this.session.can(P.couponsEdit);
  }

  ngOnInit(): void {
    this.load();
    this.loadSpins(true);
  }

  load(): void {
    this.error = null;
    this.api.get(this.marketNo).subscribe({ next: (d) => this.apply(d), error: (e) => (this.error = e) });
  }

  private apply(d: WheelData): void {
    const slices = [...(d?.slices ?? [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id);
    const settings: WheelSettings = {
      market: d?.settings?.market ?? this.marketNo,
      enabled: !!d?.settings?.enabled,
      cooldownHours: d?.settings?.cooldownHours ?? 24,
      couponValidHours: d?.settings?.couponValidHours ?? 48
    };
    this.d = { settings, slices };
    this.h = { cooldown: String(settings.cooldownHours), valid: String(settings.couponValidHours) };
    this.pieces = wheelGeometry(this.activeSlices().map((s) => s.label));
  }

  private async reload(): Promise<void> {
    this.apply(await firstValueFrom(this.api.get(this.marketNo)));
  }

  loadSpins(reset: boolean): void {
    if (this.spinsBusy) return;
    this.spinsBusy = true;
    this.spinsError = null;
    const page = reset ? 1 : this.spinsPage + 1;
    this.api.spins(this.marketNo, page).subscribe({
      next: ({ rows, hasMore }) => {
        this.spins = reset ? rows : [...(this.spins ?? []), ...rows];
        this.spinsPage = page;
        this.spinsMore = hasMore;
        this.spinsBusy = false;
      },
      error: (e) => {
        this.spinsError = e;
        this.spinsBusy = false;
      }
    });
  }

  // ---------- reading ----------

  activeSlices(): WheelSlice[] {
    return (this.d?.slices ?? []).filter((s) => s.isActive);
  }

  /** Customers see the wheel: switched on with at least 2 active slices. */
  shows(): boolean {
    return !!this.d?.settings.enabled && this.activeSlices().length >= 2;
  }

  statusNote(): string {
    const d = this.d;
    if (!d) return '';
    const active = this.activeSlices().length;
    if (!d.settings.enabled) return this.text.tr('WHEEL.offNote');
    if (active < 2) return this.text.tr('WHEEL.fewSlices', { n: active });
    return this.text.tr('WHEEL.onNote', { market: this.marketName() });
  }

  marketName(): string {
    const info = this.market.info();
    if (info) return this.text.arabic ? info.name : info.enName;
    return this.text.tr('WHEEL.market_' + this.code);
  }

  /** The market's currency symbol (ج.م / ر.س). */
  cur(): string {
    return this.market.info()?.currencySymbol || (this.code === 'SA' ? 'ر.س' : 'ج.م');
  }

  money(v: number | null | undefined): string {
    return `${fmtNum(v)} ${this.cur()}`;
  }

  /** "15%" or "50 ج.م". */
  discountText(s: Pick<WheelSlice, 'discountType' | 'discountAmount'>): string {
    return s.discountType === DISCOUNT_PERCENT ? `${fmtNum(s.discountAmount)}%` : this.money(s.discountAmount);
  }

  typeLabel(t: number): string {
    return this.text.tr('WHEEL.type_' + t);
  }

  /** The slice's share of the active weight, in percent; null when it is off. */
  chance(s: WheelSlice): number | null {
    if (!s.isActive) return null;
    const total = this.activeSlices().reduce((sum, x) => sum + Math.max(0, x.weight || 0), 0);
    return total > 0 ? Math.round((Math.max(0, s.weight || 0) / total) * 100) : 0;
  }

  colorOf(s: WheelSlice): string | null {
    const i = this.activeSlices().indexOf(s);
    return i >= 0 ? this.pieces[i]?.color ?? null : null;
  }

  previewLabel(): string {
    return this.text.tr('WHEEL.previewTitle') + ': ' + this.pieces.map((p) => p.text).join('، ');
  }

  dateTime(v: string | null | undefined): string {
    return v ? fmtDateTime(v, this.text.arabic) : '—';
  }

  private expired(r: WheelSpin): boolean {
    return !r.used && !!r.expiresAt && new Date(r.expiresAt).getTime() < Date.now();
  }

  spinState(r: WheelSpin): string {
    return r.used ? 'WHEEL.used' : this.expired(r) ? 'WHEEL.expired' : 'WHEEL.notUsed';
  }

  spinTone(r: WheelSpin): Tone {
    return r.used ? 'ok' : this.expired(r) ? 'neutral' : 'pending';
  }

  // ---------- on / off and the hours ----------

  private hoursOf(s: string): number | null {
    const t = latinDigits(String(s ?? '').trim());
    if (!/^\d+$/.test(t)) return null;
    return Number(t);
  }

  hoursDirty(): boolean {
    const s = this.d?.settings;
    if (!s) return false;
    return this.hoursOf(this.h.cooldown) !== s.cooldownHours || this.hoursOf(this.h.valid) !== s.couponValidHours;
  }

  /** Whole hours, 1 or more. */
  hoursValid(): boolean {
    const a = this.hoursOf(this.h.cooldown);
    const b = this.hoursOf(this.h.valid);
    return a !== null && a >= 1 && b !== null && b >= 1;
  }

  async saveHours(): Promise<void> {
    const s = this.d?.settings;
    if (!s || !this.canEdit || this.busy || !this.hoursDirty() || !this.hoursValid()) return;
    await this.putSettings({ ...s, market: this.marketNo, cooldownHours: this.hoursOf(this.h.cooldown)!, couponValidHours: this.hoursOf(this.h.valid)! });
  }

  /** Switching on puts real coupons in customers' hands, and off takes the wheel away: both ask first. */
  async toggleEnabled(): Promise<void> {
    const s = this.d?.settings;
    if (!s || !this.canEdit || this.busy) return;
    const t = (k: string, p?: Record<string, unknown>) => this.text.tr(k, p);
    const on = !s.enabled;
    const points = on && this.activeSlices().length < 2 ? [t('WHEEL.fewSlices', { n: this.activeSlices().length })] : undefined;
    const ok = await this.dialogs.confirm({
      title: t(on ? 'WHEEL.onQ' : 'WHEEL.offQ'),
      message: t(on ? 'WHEEL.onMsg' : 'WHEEL.offMsg', { market: this.marketName() }),
      points,
      confirm: t(on ? 'WHEEL.onYes' : 'WHEEL.offYes'),
      cancel: t('WHEEL.no'),
      danger: !on,
      success: on
    });
    if (ok) await this.putSettings({ ...s, market: this.marketNo, enabled: on });
  }

  private async putSettings(body: WheelSettings): Promise<void> {
    this.busy = true;
    try {
      await firstValueFrom(this.api.saveSettings(body));
      await this.reload();
      this.text.showDone();
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }

  // ---------- the slices ----------

  private blankForm(): SliceForm {
    return { label: '', itemType: 2, item: null, discountType: DISCOUNT_PERCENT, amount: '', maxDiscount: '', weight: '1', isActive: true };
  }

  openAdd(): void {
    if (!this.canEdit) return;
    this.editing = null;
    this.sf = this.blankForm();
    this.triedSave = false;
    this.pickerOpen = true;
    this.sheetOpen = true;
  }

  openEdit(s: WheelSlice): void {
    if (!this.canEdit) return;
    this.editing = s;
    this.sf = {
      label: s.label ?? '',
      itemType: (WHEEL_ITEM_TYPES.includes(s.itemType as WheelItemType) ? s.itemType : 2) as WheelItemType,
      item: { id: s.itemId, name: s.itemName || `#${s.itemId}` },
      discountType: s.discountType === DISCOUNT_VALUE ? DISCOUNT_VALUE : DISCOUNT_PERCENT,
      amount: String(s.discountAmount ?? ''),
      maxDiscount: s.maxDiscount ? String(s.maxDiscount) : '',
      weight: String(s.weight ?? 1),
      isActive: !!s.isActive
    };
    this.triedSave = false;
    this.pickerOpen = false;
    this.sheetOpen = true;
  }

  closeSheet(): void {
    this.sheetOpen = false;
    this.pickerOpen = false;
    this.editing = null;
  }

  setItemType(t: number): void {
    if (t === this.sf.itemType) return;
    this.sf.itemType = t as WheelItemType;
    this.sf.item = null;
    this.pickerOpen = true;
  }

  pickItem(r: WheelItem): void {
    if (!r?.id) return;
    this.sf.item = { id: r.id, name: r.name, sub: r.sub ?? null, live: r.live };
    this.pickerOpen = false;
  }

  labelLength(): number {
    return Array.from(this.sf.label.trim()).length;
  }

  /** What is wrong with the form, by field: label 1–24 characters, an item, a discount > 0 (≤ 100 for a percent), weight ≥ 1. */
  sliceIssues(): Record<string, string> {
    const f = this.sf;
    const t = (k: string) => this.text.tr(k);
    const out: Record<string, string> = {};
    const len = this.labelLength();
    if (len < 1 || len > LABEL_MAX) out['label'] = t('WHEEL.errLabel');
    if (!f.item?.id) out['item'] = t('WHEEL.errItem');
    const amount = parseAmount(f.amount);
    if (amount === null || !(amount > 0)) out['amount'] = t('WHEEL.errDiscount');
    else if (f.discountType === DISCOUNT_PERCENT && amount > 100) out['amount'] = t('WHEEL.errPercent');
    if (f.discountType === DISCOUNT_PERCENT && String(f.maxDiscount ?? '').trim()) {
      const max = parseAmount(f.maxDiscount);
      if (max === null || !(max > 0)) out['maxDiscount'] = t('WHEEL.errMax');
    }
    const w = latinDigits(String(f.weight ?? '').trim());
    if (!/^\d+$/.test(w) || Number(w) < 1) out['weight'] = t('WHEEL.errWeight');
    return out;
  }

  shownIssue(field: string): string | null {
    return this.triedSave ? this.sliceIssues()[field] ?? null : null;
  }

  sliceBody(): SliceBody {
    const f = this.sf;
    const max = f.discountType === DISCOUNT_PERCENT ? parseAmount(f.maxDiscount) : null;
    const nextOrder = Math.max(0, ...(this.d?.slices ?? []).map((s) => s.sortOrder ?? 0)) + 1;
    return {
      market: this.marketNo,
      label: f.label.trim(),
      itemType: f.itemType,
      itemId: f.item!.id,
      discountType: f.discountType,
      discountAmount: parseAmount(f.amount)!,
      maxDiscount: max && max > 0 ? max : null,
      weight: Number(latinDigits(String(f.weight).trim())),
      isActive: f.isActive,
      sortOrder: this.editing ? this.editing.sortOrder : nextOrder
    };
  }

  async saveSlice(): Promise<void> {
    if (!this.canEdit || this.busy) return;
    this.triedSave = true;
    if (Object.keys(this.sliceIssues()).length) return;
    const body = this.sliceBody();
    const id = this.editing?.id;
    this.busy = true;
    try {
      await firstValueFrom(id ? this.api.updateSlice(id, body) : this.api.addSlice(body));
      this.closeSheet();
      await this.reload();
      this.text.showDone();
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }

  /** The switch in the table: the same slice with isActive flipped. */
  async setActive(s: WheelSlice, box: { checked: boolean }): Promise<void> {
    const isActive = !!box.checked;
    if (!this.canEdit || this.busy || s.isActive === isActive) {
      box.checked = s.isActive;
      return;
    }
    const body: SliceBody = {
      market: this.marketNo,
      label: s.label,
      itemType: s.itemType,
      itemId: s.itemId,
      discountType: s.discountType,
      discountAmount: s.discountAmount,
      maxDiscount: s.maxDiscount ?? null,
      weight: s.weight,
      isActive,
      sortOrder: s.sortOrder
    };
    this.busy = true;
    try {
      await firstValueFrom(this.api.updateSlice(s.id, body));
      await this.reload();
    } catch (e) {
      this.text.showError(e);
      // the switch goes back to what the server has
      box.checked = s.isActive;
    } finally {
      this.busy = false;
    }
  }

  async remove(s: WheelSlice): Promise<void> {
    if (!this.canEdit || this.busy) return;
    const t = (k: string, p?: Record<string, unknown>) => this.text.tr(k, p);
    const ok = await this.dialogs.confirm({
      title: t('WHEEL.deleteQ', { label: s.label }),
      message: t('WHEEL.deleteMsg'),
      confirm: t('WHEEL.deleteYes'),
      cancel: t('WHEEL.no'),
      danger: true
    });
    if (!ok) return;
    this.busy = true;
    try {
      await firstValueFrom(this.api.deleteSlice(s.id));
      await this.reload();
      this.text.showDone();
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }
}
