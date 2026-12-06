import { Component, EventEmitter, Injectable, Input, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { StaffHttp } from '../core/staff-http';
import { fmtNum, parseAmount } from '../core/format';
import { FORM_KIT } from '../forms/form-kit';

/**
 * 3 Dec 2026, booking fees per market: the operation expense (trips, outings, Hajj, hotels) and the restaurant booking
 * fee, with a value for Egypt (pounds) and one for Saudi Arabia (riyals). Until Saudi Arabia has its own value it
 * pays Egypt's percentage and no fixed amount or minimum (the server says which with isSet).
 */
export type FeeMarket = 'EG' | 'SA';

export interface MarketFeeValue {
  market: FeeMarket;
  currency: string;
  value: number;
  isSet: boolean;
}

/** "gateway": the card payment fee (OpayRate/OpayValue), per country since 3 Dec 2026. */
export type FeeGroup = 'trips' | 'gateway' | 'restaurants';

export interface MarketFee {
  settingTypeId: number;
  settingType: string;
  nameAr: string;
  nameEn: string;
  group: FeeGroup;
  isPercent: boolean;
  markets: MarketFeeValue[];
}

export interface MarketFeeChange {
  settingTypeId: number;
  market: FeeMarket;
  value: number;
}

export const FEE_MARKETS: FeeMarket[] = ['EG', 'SA'];

@Injectable({ providedIn: 'root' })
export class MarketFeesApi {
  private readonly http = inject(StaffHttp);

  get(): Observable<MarketFee[]> {
    return this.http.get<MarketFee[]>('/api/Financial/MarketFees');
  }

  /** Sent with en-US so decimals bind; nothing is saved when the server refuses one value. */
  save(changes: MarketFeeChange[]): Observable<MarketFee[]> {
    return this.http.postEn<MarketFee[]>('/api/Financial/MarketFees', changes);
  }
}

export const feeKey = (settingTypeId: number, market: FeeMarket): string => `${settingTypeId}:${market}`;

/** The values the admin changed, ready to send; null when one is not a number, is negative, or is a percentage above 100. */
export function feeChanges(fees: MarketFee[], edits: Record<string, string>): MarketFeeChange[] | null {
  const out: MarketFeeChange[] = [];
  for (const f of fees) {
    for (const m of f.markets) {
      const raw = edits[feeKey(f.settingTypeId, m.market)];
      if (raw == null) continue;
      const value = parseAmount(raw);
      if (value == null || value < 0 || (f.isPercent && value > 100)) return null;
      // an unchanged value is sent only when it makes a Saudi value of its own (it was borrowed before)
      if (value === m.value && m.isSet) continue;
      out.push({ settingTypeId: f.settingTypeId, market: m.market, value });
    }
  }
  return out;
}

/** The note under a Saudi value that is not set yet: what Saudi bookings pay meanwhile. */
export function unsetNoteKey(f: MarketFee): string {
  return f.isPercent ? 'MARKET_FEES.unsetPercent' : 'MARKET_FEES.unsetAmount';
}

/** The settings the per-market card shows, so the plain list leaves them out (by settingTypeId). */
export function perMarketIds(fees: MarketFee[] | null): Set<number> {
  return new Set((fees ?? []).map((f) => f.settingTypeId));
}

/** «رسوم الحجز حسب الدولة»: each fee with an Egypt and a Saudi field, saved with the page's Save button. */
@Component({
  selector: 'ts-market-fees',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...FORM_KIT],
  template: `
    <ts-card [title]="'MARKET_FEES.title' | translate" [subtitle]="'MARKET_FEES.subtitle' | translate" icon="ti ti-world">
      <ng-container *ngFor="let g of groups">
        <h6 class="mf-group" *ngIf="inGroup(g).length">{{ 'MARKET_FEES.' + g | translate }}</h6>
        <div class="mf-row" *ngFor="let f of inGroup(g)">
          <div class="mf-name">{{ label(f) }}</div>
          <div class="mf-values">
            <div class="mf-value" *ngFor="let m of f.markets" [class.sa]="m.market === 'SA'">
              <ts-field
                [label]="marketLabel(m)"
                [number]="true"
                [readonly]="!canEdit"
                [suffix]="f.isPercent ? '%' : currencySymbol(m)"
                [value]="edits[key(f, m)] ?? num(m.value)"
                (valueChange)="edit(f, m, $event)"
              ></ts-field>
              <small class="mf-unset" *ngIf="!m.isSet && edits[key(f, m)] == null">{{ unsetNote(f) | translate: { value: num(m.value) } }}</small>
            </div>
          </div>
        </div>
      </ng-container>
    </ts-card>
  `,
  styles: [
    `
      .mf-group {
        margin: 12px 0 4px;
        font-weight: 800;
        color: var(--ts-navy, #3a1f10);
      }
      .mf-row {
        padding: 8px 0;
        border-top: 1px solid var(--ts-hover, #f6ecdf);
      }
      .mf-name {
        font-weight: 700;
        margin-bottom: 4px;
      }
      .mf-values {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
        gap: 12px;
      }
      .mf-unset {
        display: block;
        margin-top: -6px;
        color: #8a3a0b;
        font-size: 12px;
      }
      .mf-value.sa .mf-unset {
        color: #0f5a33;
      }
    `
  ]
})
export class MarketFeesComponent implements OnInit {
  private readonly text = inject(StaffText);
  @Input() fees: MarketFee[] = [];
  @Input() canEdit = false;
  /** The edited values by feeKey, kept by the page so its Save button sends them. */
  @Input() edits: Record<string, string> = {};
  @Output() editsChange = new EventEmitter<Record<string, string>>();

  readonly groups: FeeGroup[] = ['trips', 'gateway', 'restaurants'];
  num = fmtNum;
  unsetNote = unsetNoteKey;

  ngOnInit(): void {
    this.edits ??= {};
  }

  inGroup(g: string): MarketFee[] {
    return this.fees.filter((f) => f.group === g);
  }

  key(f: MarketFee, m: MarketFeeValue): string {
    return feeKey(f.settingTypeId, m.market);
  }

  label(f: MarketFee): string {
    return this.text.arabic ? f.nameAr || f.nameEn : f.nameEn || f.nameAr;
  }

  marketLabel(m: MarketFeeValue): string {
    return this.text.tr(m.market === 'SA' ? 'MARKET_FEES.saudi' : 'MARKET_FEES.egypt');
  }

  currencySymbol(m: MarketFeeValue): string {
    return m.currency === 'SAR' ? 'ر.س' : 'ج.م';
  }

  edit(f: MarketFee, m: MarketFeeValue, v: string): void {
    this.edits = { ...this.edits, [this.key(f, m)]: v };
    this.editsChange.emit(this.edits);
  }
}
