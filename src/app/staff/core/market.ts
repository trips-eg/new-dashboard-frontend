import { Component, Injectable, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { environment } from 'src/environments/environment';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';
import { SKIP_SPINNER } from 'src/app/shared/interceptors/http.interceptor';
import { MarketCode, storeMarket, storedMarket } from './market-store';

export type { MarketCode } from './market-store';

/**
 * The market the dashboard works on (2 Dec 2026, the Saudi market): Egypt or Saudi Arabia. Every API request carries
 * it in X-Trips-Market (see the HTTP interceptor), and the server lists that market only: bookings, products, vendors.
 * A vendor is always on its own company's market, whatever is sent.
 */
export interface Market {
  code: MarketCode;
  name: string;
  enName: string;
  currency: string;
  currencySymbol: string;
  dialCode: string;
}

@Injectable({ providedIn: 'root' })
export class MarketService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ConfigureService);
  private readonly translate = inject(TranslateService);

  readonly current = signal<MarketCode>(storedMarket());
  /** The markets this user can switch between: both for an admin, its own for a vendor. */
  readonly markets = signal<Market[]>([]);
  readonly canSwitch = computed(() => this.markets().length > 1);
  readonly info = computed(() => this.markets().find((m) => m.code === this.current()) ?? null);

  private loaded = false;

  /** Asks the server which markets this user has, once per page load. */
  load(): void {
    if (this.loaded || !this.config.UserToken()) return;
    this.loaded = true;
    this.http
      .get<{ data: { current: MarketCode; markets: Market[] } }>(`${environment.apiUrl}staff/markets`, {
        headers: { [SKIP_SPINNER]: '1' }
      })
      .subscribe({
        next: (res) => {
          const data = res?.data;
          if (!data) return;
          this.markets.set(data.markets ?? []);
          // a vendor is on its company's market: keep what the server says
          if (data.current && data.current !== this.current()) {
            storeMarket(data.current);
            this.current.set(data.current);
            // the texts were loaded for the stored market: load them again in this market's currency
            const lang = this.translate.currentLang;
            if (lang) this.translate.reloadLang(lang).subscribe((translations) => this.translate.onTranslationChange.emit({ lang, translations }));
          }
        },
        error: () => (this.loaded = false)
      });
  }

  /** Switches market and reloads the page, so every screen lists the new market. */
  choose(code: MarketCode): void {
    if (code === this.current()) return;
    storeMarket(code);
    this.current.set(code);
    window.location.reload();
  }
}

/** "مصر | السعودية" in the header, for a user who has both markets. */
@Component({
  selector: 'ts-market-switch',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div *ngIf="market.canSwitch()" class="market-switch" role="radiogroup" [attr.aria-label]="'MARKET_UI.LABEL' | translate">
      <button
        *ngFor="let m of market.markets()"
        type="button"
        role="radio"
        class="market-option"
        [class.active]="m.code === market.current()"
        [class.sa]="m.code === 'SA'"
        [attr.aria-checked]="m.code === market.current()"
        [attr.aria-label]="ar() ? m.name : m.enName"
        (click)="market.choose(m.code)"
      >
        <span class="market-code" aria-hidden="true">{{ m.code }}</span><span class="market-name">{{ ar() ? m.name : m.enName }}</span>
      </button>
    </div>
  `,
  styles: [
    `
      .market-switch {
        display: inline-flex;
        gap: 4px;
        padding: 4px;
        margin-inline-start: 12px;
        border-radius: 14px;
        background: var(--ts-hover, #f6ecdf);
      }
      .market-option {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 34px;
        padding: 0 12px;
        border: 0;
        border-radius: 10px;
        background: transparent;
        color: var(--ts-navy, #3a1f10);
        font-weight: 800;
        font-size: 14px;
        cursor: pointer;
      }
      .market-option.active {
        background: #f26b1d;
        color: #fff;
      }
      .market-option.active.sa {
        background: #157a47;
      }
      .market-code {
        font-size: 11px;
        opacity: 0.8;
      }
      .market-option:focus-visible {
        outline: 2px solid #1e4fa3;
        outline-offset: 2px;
      }
      /* phones: the header also holds the menu, the logo, notifications and the account button */
      @media (max-width: 575px) {
        .market-switch {
          gap: 2px;
          padding: 3px;
          margin-inline-start: 4px;
          border-radius: 12px;
        }
        .market-option {
          height: 32px;
          padding: 0 8px;
          font-size: 13px;
          white-space: nowrap;
        }
        .market-code {
          display: none;
        }
      }
      @media (max-width: 400px) {
        .market-code {
          display: inline;
          font-size: 12px;
          opacity: 1;
        }
        .market-name {
          display: none;
        }
      }
    `
  ]
})
export class MarketSwitchComponent implements OnInit {
  readonly market = inject(MarketService);
  private readonly translate = inject(TranslateService);

  ar(): boolean {
    return this.translate.currentLang !== 'en';
  }

  ngOnInit(): void {
    this.market.load();
  }
}

/**
 * A strip under the header saying which market the screens show: orange for Egypt, green for Saudi Arabia, with the
 * currency. Shown once the user has the Saudi market (an admin, or a Saudi vendor).
 */
@Component({
  selector: 'ts-market-strip',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div *ngIf="show()" class="market-strip" [class.sa]="market.current() === 'SA'" role="status">
      {{ 'MARKET_UI.STRIP' | translate: { name: name(), currency: market.info()?.currencySymbol ?? '' } }}
    </div>
  `,
  styles: [
    `
      .market-strip {
        padding: 6px 16px;
        border-radius: 10px;
        margin-bottom: 12px;
        background: #fdebdf;
        color: #8a3a0b;
        font-weight: 700;
        font-size: 13px;
        text-align: center;
      }
      .market-strip.sa {
        background: #e8f5ee;
        color: #0f5a33;
      }
    `
  ]
})
export class MarketStripComponent implements OnInit {
  readonly market = inject(MarketService);
  private readonly translate = inject(TranslateService);

  readonly show = computed(() => this.market.canSwitch() || this.market.current() === 'SA');

  name(): string {
    const info = this.market.info();
    if (!info) return '';
    return this.translate.currentLang === 'en' ? info.enName : info.name;
  }

  ngOnInit(): void {
    this.market.load();
  }
}
