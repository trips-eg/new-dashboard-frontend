import { Component, Injectable, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, firstValueFrom } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { StaffDialogs } from '../ui/dialogs';
import { StaffHttp, mediaUrl } from '../core/staff-http';
import { P, StaffSession } from '../core/session';
import { MarketService } from '../core/market';
import { MarketCode } from '../core/market-store';
import { fmtDate, fmtDateTime, fmtNum, initials } from '../core/format';

/** One bar of "by interest" / "by district". */
export interface LaunchBar {
  code: string;
  name: string;
  count: number;
}

/** GET/PUT api/staff/markets/{code}/launch (2 Dec 2026, the Saudi market). */
export interface MarketLaunch {
  code: MarketCode;
  /** The admin opened it (the button); the push and the credit go out the first time only. */
  isOpen: boolean;
  /** What customers see: opened by the admin, or enough live places (minLivePlaces > 0). */
  isOpenForCustomers: boolean;
  openedAt: string | null;
  minLivePlaces: number;
  livePlaces: number;
  launchCredit: number;
  inviteCredit: number;
  egpPerUnit: number;
  /** The rate follows the market by itself (6 Dec 2026): the market's rate plus the margin, a few times a day. */
  autoRate?: boolean;
  rateMarginPercent?: number;
  /** The market's rate as last read, and when. */
  marketRate?: number | null;
  marketRateAt?: string | null;
  /** A move of more than 10% the job read: waits for an admin. */
  pendingEgpPerUnit?: number | null;
  egpPerUnitUpdatedAt?: string | null;
  egpPerUnitByAuto?: boolean;
  /** This save couldn't read the market's rate (the rate in use stays). */
  rateReadFailed?: boolean;
  currency: string;
  interested: number;
  notified: number;
  creditGranted: number;
  partnersJoining: number;
  partnersJoined: number;
  byInterest: LaunchBar[];
  byDistrict: LaunchBar[];
}

/** A customer who asked «بلّغني» (GET api/staff/markets/{code}/interested, 6 Dec 2026). */
export interface LaunchInterested {
  userId: number;
  name: string;
  phone: string | null;
  /** False: saved without an SMS code (numbers outside Egypt), so maybe not theirs. */
  phoneConfirmed: boolean;
  email: string | null;
  interests: string[];
  district: string | null;
  promisedCredit: number;
  createdAt: string;
  notifiedAt: string | null;
  creditGrantedAt: string | null;
  deleted: boolean;
}

/** The rows as a CSV that Excel opens in Arabic (a BOM, quoted cells). */
export function interestedCsv(rows: LaunchInterested[], head: string[]): string {
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((r) =>
    [r.name, r.phone ? `\u200E${r.phone}` : '', r.email ?? '', r.interests.join('، '), r.district ?? '', r.createdAt.slice(0, 10), r.notifiedAt ? r.notifiedAt.slice(0, 10) : '']
      .map(cell)
      .join(',')
  );
  return '\uFEFF' + [head.map(cell).join(','), ...lines].join('\r\n');
}

export type LaunchSettings = Partial<
  Pick<MarketLaunch, 'isOpen' | 'minLivePlaces' | 'launchCredit' | 'inviteCredit' | 'egpPerUnit' | 'autoRate' | 'rateMarginPercent'>
> & { acceptPendingRate?: boolean };

/** The margin on top of the market's rate: 0–20% (the server keeps it there too). */
export const MAX_RATE_MARGIN = 20;

export type PartnerStep = 'waiting_activation' | 'no_products' | 'waiting_approval' | 'live';
export type PartnersTab = 'joining' | 'joined';

/** A place that signed up as a partner in the market (GET api/staff/markets/{code}/partners). */
export interface LaunchPartner {
  id: number;
  name: string;
  phone: string | null;
  logoUrl: string | null;
  createdAt: string | null;
  isActive: boolean;
  products: number;
  liveProducts: number;
  step: PartnerStep | string;
  stepName: string | null;
}

@Injectable({ providedIn: 'root' })
export class MarketLaunchApi {
  private readonly http = inject(StaffHttp);
  get(code: MarketCode): Observable<MarketLaunch> {
    return this.http.get<MarketLaunch>(`/api/staff/markets/${code}/launch`);
  }
  save(code: MarketCode, body: LaunchSettings): Observable<MarketLaunch> {
    return this.http.put<MarketLaunch>(`/api/staff/markets/${code}/launch`, body);
  }
  partners(code: MarketCode, state: PartnersTab): Observable<LaunchPartner[]> {
    return this.http.get<LaunchPartner[]>(`/api/staff/markets/${code}/partners`, { state });
  }
  interested(code: MarketCode): Observable<LaunchInterested[]> {
    return this.http.get<LaunchInterested[]>(`/api/staff/markets/${code}/interested`);
  }
}

/** The editable numbers, as the inputs hold them. */
interface LaunchForm {
  launchCredit: number | null;
  inviteCredit: number | null;
  egpPerUnit: number | null;
  minLivePlaces: number | null;
  rateMarginPercent: number | null;
}

const FORM_KEYS: (keyof LaunchForm)[] = ['launchCredit', 'inviteCredit', 'egpPerUnit', 'minLivePlaces', 'rateMarginPercent'];

/** wa.me digits of a phone: +966 55 123 4567, 00966..., or a Saudi local 05xxxxxxxx; null when there are none. */
export function waDigits(phone: string | null | undefined): string | null {
  let d = (phone ?? '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (/^05\d{8}$/.test(d)) d = '966' + d.slice(1);
  return d.length >= 8 ? d : null;
}

/**
 * a-more-market-launch (2 Dec 2026): opening a new market (Saudi Arabia) to customers, for the market chosen in the
 * header. Who signed up in «بلّغني», live places against the minimum, the launch and invite credit, the riyal's price
 * in pounds, the sign-ups by interest and district, and the places joining as partners. Egypt is always open.
 */
@Component({
  selector: 'ts-market-launch',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, ...KIT],
  template: `
    <div class="ts-screen ts-launch">
      <ts-appbar [title]="'LAUNCH.title' | translate"></ts-appbar>

      <section *ngIf="!isSA" class="ts-launch-card ts-launch-status">
        <span class="ts-launch-status__icon is-eg" aria-hidden="true"><i class="ti ti-check"></i></span>
        <span class="ts-launch-status__text">
          <b>{{ 'LAUNCH.egTitle' | translate }}</b>
          <span>{{ 'LAUNCH.egNote' | translate }}</span>
        </span>
      </section>

      <ng-container *ngIf="isSA">
        <ts-loading *ngIf="!d && !error"></ts-loading>
        <ts-error *ngIf="error && !d" [error]="error" (retry)="load()"></ts-error>

        <ng-container *ngIf="d as x">
          <!-- status and the open / close button -->
          <section class="ts-launch-card ts-launch-status">
            <span class="ts-launch-status__main">
              <span class="ts-launch-status__icon" [class.is-open]="x.isOpenForCustomers" aria-hidden="true">
                <i [class]="x.isOpenForCustomers ? 'ti ti-check' : 'ti ti-clock'"></i>
              </span>
              <span class="ts-launch-status__text" role="status">
                <b>{{ (x.isOpenForCustomers ? 'LAUNCH.openTitle' : 'LAUNCH.soonTitle') | translate }}</b>
                <span>{{ statusNote(x) }}</span>
              </span>
            </span>
            <button
              *ngIf="canEdit"
              type="button"
              class="ts-launch-btn"
              [class.is-close]="x.isOpen"
              [disabled]="busy"
              (click)="toggleOpen()"
            >
              <i [class]="x.isOpen ? 'ti ti-x' : (dirArrow)" aria-hidden="true"></i>
              {{ (x.isOpen ? 'LAUNCH.close' : 'LAUNCH.open') | translate }}
            </button>
          </section>

          <!-- the numbers and the settings -->
          <form class="ts-launch-stats" (ngSubmit)="save()" novalidate>
            <div class="ts-launch-stat is-blue">
              <span class="ts-launch-stat__label">{{ 'LAUNCH.interested' | translate }}</span>
              <b class="ts-launch-stat__value">{{ num(x.interested) }}</b>
              <span class="ts-launch-stat__hint" *ngIf="x.notified > 0">{{ 'LAUNCH.notifiedOf' | translate: { n: num(x.notified) } }}</span>
            </div>
            <div class="ts-launch-stat is-green">
              <span class="ts-launch-stat__label" id="ts-launch-live">{{ 'LAUNCH.livePlaces' | translate }}</span>
              <b class="ts-launch-stat__value">
                {{ num(x.livePlaces) }} <small>{{ 'LAUNCH.ofMin' | translate: { n: num(x.minLivePlaces) } }}</small>
              </b>
              <span
                class="ts-launch-progress"
                role="progressbar"
                aria-labelledby="ts-launch-live"
                aria-valuemin="0"
                [attr.aria-valuemax]="x.minLivePlaces"
                [attr.aria-valuenow]="x.livePlaces"
              >
                <span [style.width.%]="placesPct(x)"></span>
              </span>
            </div>
            <label class="ts-launch-stat ts-launch-input">
              <span class="ts-launch-stat__label is-gold">{{ 'LAUNCH.launchCredit' | translate: { currency: cur() } }}</span>
              <input type="number" class="form-control" name="launchCredit" min="0" step="any" inputmode="decimal" [(ngModel)]="f.launchCredit" [disabled]="!canEdit" />
              <span class="ts-launch-stat__hint">{{ 'LAUNCH.launchCreditHint' | translate }}</span>
            </label>
            <label class="ts-launch-stat ts-launch-input">
              <span class="ts-launch-stat__label is-gold">{{ 'LAUNCH.inviteCredit' | translate: { currency: cur() } }}</span>
              <input type="number" class="form-control" name="inviteCredit" min="0" step="any" inputmode="decimal" [(ngModel)]="f.inviteCredit" [disabled]="!canEdit" />
              <span class="ts-launch-stat__hint">{{ 'LAUNCH.inviteCreditHint' | translate }}</span>
            </label>
            <!-- the riyal's rate: typed, or following the market by itself (6 Dec 2026) -->
            <div class="ts-launch-stat ts-launch-input ts-launch-rate">
              <label class="ts-launch-stat__label is-blue" for="ts-launch-egp">{{ 'LAUNCH.egpPerUnit' | translate }}</label>
              <input
                id="ts-launch-egp"
                type="number"
                class="form-control"
                name="egpPerUnit"
                min="0"
                step="any"
                inputmode="decimal"
                [(ngModel)]="f.egpPerUnit"
                [disabled]="!canEdit || !!x.autoRate"
              />
              <span class="ts-launch-stat__hint">{{ 'LAUNCH.egpPerUnitHint' | translate }}</span>
              <label class="ts-launch-rate__switch">
                <input
                  type="checkbox"
                  role="switch"
                  class="form-check-input"
                  [checked]="!!x.autoRate"
                  [disabled]="!canEdit || busy"
                  (change)="setAutoRate($any($event.target))"
                />
                <span>
                  <b>{{ 'LAUNCH.autoRate' | translate }}</b>
                  <small>{{ 'LAUNCH.autoRateHint' | translate }}</small>
                </span>
              </label>
              <ng-container *ngIf="x.autoRate">
                <label class="ts-launch-rate__margin">
                  <span>{{ 'LAUNCH.rateMargin' | translate }}</span>
                  <span class="ts-launch-rate__pct">
                    <input
                      type="number"
                      class="form-control"
                      name="rateMarginPercent"
                      min="0"
                      [attr.max]="maxMargin"
                      step="any"
                      inputmode="decimal"
                      [(ngModel)]="f.rateMarginPercent"
                      [disabled]="!canEdit"
                    />
                    <span aria-hidden="true">%</span>
                  </span>
                </label>
                <span class="ts-launch-stat__hint">{{ 'LAUNCH.rateMarginHint' | translate }}</span>
                <span class="ts-launch-rate__line" *ngIf="x.marketRate && x.marketRateAt">
                  <i class="ti ti-world" aria-hidden="true"></i>
                  {{ 'LAUNCH.rateMarket' | translate: { rate: rate(x.marketRate), date: dateTime(x.marketRateAt) } }}
                </span>
                <span class="ts-launch-rate__line is-warn" *ngIf="!x.marketRateAt">
                  <i class="ti ti-alert-triangle" aria-hidden="true"></i>{{ 'LAUNCH.rateNotRead' | translate }}
                </span>
              </ng-container>
              <span class="ts-launch-rate__line" *ngIf="x.egpPerUnitUpdatedAt">
                <i class="ti ti-clock" aria-hidden="true"></i>
                {{ (x.egpPerUnitByAuto ? 'LAUNCH.rateUpdatedAuto' : 'LAUNCH.rateUpdatedByAdmin') | translate: { date: dateTime(x.egpPerUnitUpdatedAt) } }}
              </span>
              <div class="ts-launch-rate__pending" *ngIf="x.pendingEgpPerUnit" role="status">
                <span>{{ 'LAUNCH.ratePending' | translate: { rate: rate(x.pendingEgpPerUnit), now: rate(x.egpPerUnit) } }}</span>
                <button type="button" class="btn btn-sm btn-primary" *ngIf="canEdit" [disabled]="busy" (click)="acceptPendingRate()">
                  <i class="ti ti-check" aria-hidden="true"></i>{{ 'LAUNCH.rateAccept' | translate: { rate: rate(x.pendingEgpPerUnit) } }}
                </button>
              </div>
            </div>
            <label class="ts-launch-stat ts-launch-input">
              <span class="ts-launch-stat__label is-purple">{{ 'LAUNCH.minLivePlaces' | translate }}</span>
              <input type="number" class="form-control" name="minLivePlaces" min="0" step="1" inputmode="numeric" [(ngModel)]="f.minLivePlaces" [disabled]="!canEdit" />
              <span class="ts-launch-stat__hint">{{ 'LAUNCH.minLivePlacesHint' | translate }}</span>
            </label>
            <div class="ts-launch-save" *ngIf="canEdit">
              <span class="ts-launch-invalid" *ngIf="dirty() && !valid()" role="alert">{{ 'LAUNCH.invalid' | translate }}</span>
              <button type="submit" class="btn btn-primary" [disabled]="busy || !dirty() || !valid()">
                <i class="ti ti-device-floppy" aria-hidden="true"></i>{{ 'LAUNCH.save' | translate }}
              </button>
            </div>
          </form>

          <!-- who signed up: by interest and by district -->
          <div class="ts-launch-bars">
            <section class="ts-launch-card">
              <h2>{{ 'LAUNCH.byInterest' | translate }}</h2>
              <p class="ts-muted" *ngIf="!x.byInterest.length">{{ 'LAUNCH.noSignups' | translate }}</p>
              <div class="ts-launch-bar" *ngFor="let r of x.byInterest">
                <span class="ts-launch-bar__row"><span>{{ r.name }}</span><b>{{ num(r.count) }}</b></span>
                <span class="ts-launch-bar__track" aria-hidden="true"><span class="is-blue" [style.width.%]="barPct(x.byInterest, r)"></span></span>
              </div>
            </section>
            <section class="ts-launch-card">
              <h2>{{ 'LAUNCH.byDistrict' | translate }}</h2>
              <p class="ts-muted" *ngIf="!x.byDistrict.length">{{ 'LAUNCH.noSignups' | translate }}</p>
              <div class="ts-launch-bar" *ngFor="let r of x.byDistrict">
                <span class="ts-launch-bar__row"><span>{{ r.name }}</span><b>{{ num(r.count) }}</b></span>
                <span class="ts-launch-bar__track" aria-hidden="true"><span class="is-green" [style.width.%]="barPct(x.byDistrict, r)"></span></span>
              </div>
              <span class="ts-launch-tip">{{ 'LAUNCH.tip' | translate }}</span>
            </section>
          </div>

          <!-- who asked «بلّغني»: the customers themselves (6 Dec 2026) -->
          <section class="ts-launch-card" *ngIf="canSeeCustomers">
            <div class="ts-launch-partners__head">
              <span class="ts-launch-partners__title">
                <h2>{{ 'LAUNCH.askedTitle' | translate }} <span class="ts-launch-tabs__count">{{ num(x.interested) }}</span></h2>
                <span class="ts-muted">{{ 'LAUNCH.askedNote' | translate }}</span>
              </span>
              <span class="ts-launch-asked__tools">
                <input
                  type="search"
                  class="form-control"
                  name="askedSearch"
                  [placeholder]="'LAUNCH.askedSearch' | translate"
                  [attr.aria-label]="'LAUNCH.askedSearch' | translate"
                  [(ngModel)]="askedQ"
                />
                <button type="button" class="ts-launch-action" [disabled]="!askedRows().length" (click)="exportAsked()">
                  <i class="ti ti-file-spreadsheet" aria-hidden="true"></i>{{ 'LAUNCH.askedExport' | translate }}
                </button>
              </span>
            </div>
            <ts-loading *ngIf="!asked && !askedError"></ts-loading>
            <ts-error *ngIf="askedError" [error]="askedError" (retry)="loadAsked()"></ts-error>
            <ts-empty *ngIf="asked && !askedRows().length" icon="ti ti-bell" [message]="'LAUNCH.noSignups' | translate"></ts-empty>
            <div class="ts-launch-table" *ngIf="askedRows().length">
              <div class="ts-launch-row is-head" aria-hidden="true">
                <span>{{ 'LAUNCH.colCustomer' | translate }}</span>
                <span>{{ 'LAUNCH.colInterests' | translate }}</span>
                <span>{{ 'LAUNCH.colDistrict' | translate }}</span>
                <span>{{ 'LAUNCH.colAsked' | translate }}</span>
                <span></span>
              </div>
              <div class="ts-launch-row" *ngFor="let c of askedRows()">
                <span class="ts-launch-place">
                  <span class="ts-launch-logo is-letter" aria-hidden="true">{{ letterOf(c.name) }}</span>
                  <span class="ts-launch-place__text">
                    <b>{{ c.name || '—' }}</b>
                    <span dir="ltr" class="ts-launch-phone" *ngIf="c.phone">{{ c.phone }}</span>
                    <span class="ts-launch-tags" *ngIf="(c.phone && !c.phoneConfirmed) || c.deleted">
                      <ts-pill *ngIf="c.phone && !c.phoneConfirmed" tone="pending" [title]="'APP.phoneUnverifiedNote' | translate">{{ 'APP.phoneUnverified' | translate }}</ts-pill>
                      <ts-pill *ngIf="c.deleted" tone="cancelled">{{ 'LAUNCH.askedDeleted' | translate }}</ts-pill>
                    </span>
                  </span>
                </span>
                <span class="ts-launch-cell" [attr.data-label]="'LAUNCH.colInterests' | translate">{{ c.interests.join('، ') || '—' }}</span>
                <span class="ts-launch-cell" [attr.data-label]="'LAUNCH.colDistrict' | translate">{{ c.district || ('LAUNCH.noDistrict' | translate) }}</span>
                <span class="ts-launch-cell ts-launch-step" [attr.data-label]="'LAUNCH.colAsked' | translate">
                  <span class="ts-muted">{{ date(c.createdAt) }}</span>
                  <span class="ts-launch-pill is-ok" *ngIf="c.notifiedAt">{{ 'LAUNCH.askedNotified' | translate }}</span>
                </span>
                <span class="ts-launch-actions">
                  <a
                    *ngIf="wa(c.phone) as n"
                    class="ts-launch-action is-wa"
                    [href]="'https://wa.me/' + n"
                    target="_blank"
                    rel="noopener"
                    [attr.aria-label]="('LAUNCH.whatsapp' | translate) + ' — ' + c.name"
                  >
                    <i class="ti ti-brand-whatsapp" aria-hidden="true"></i>{{ 'LAUNCH.whatsapp' | translate }}
                  </a>
                  <a class="ts-launch-action" [routerLink]="['/a/more/customers', c.userId]" [attr.aria-label]="('LAUNCH.openCustomer' | translate) + ' — ' + c.name">
                    <i class="ti ti-eye" aria-hidden="true"></i>{{ 'LAUNCH.openCustomer' | translate }}
                  </a>
                </span>
              </div>
            </div>
          </section>

          <!-- the places joining as partners -->
          <section class="ts-launch-card">
            <div class="ts-launch-partners__head">
              <span class="ts-launch-partners__title">
                <h2>{{ 'LAUNCH.partnersTitle' | translate }}</h2>
                <span class="ts-muted">{{ 'LAUNCH.partnersNote' | translate }}</span>
              </span>
              <div class="ts-launch-tabs" role="tablist" [attr.aria-label]="'LAUNCH.partners' | translate">
                <button
                  *ngFor="let t of tabs"
                  type="button"
                  role="tab"
                  [id]="'ts-launch-tab-' + t"
                  aria-controls="ts-launch-panel"
                  [attr.aria-selected]="tab === t"
                  [attr.tabindex]="tab === t ? 0 : -1"
                  [class.is-selected]="tab === t"
                  (click)="pickTab(t)"
                  (keydown)="tabKey($event)"
                >
                  {{ 'LAUNCH.tab_' + t | translate }}
                  <span class="ts-launch-tabs__count">{{ num(t === 'joining' ? x.partnersJoining : x.partnersJoined) }}</span>
                </button>
              </div>
            </div>
            <div id="ts-launch-panel" role="tabpanel" [attr.aria-labelledby]="'ts-launch-tab-' + tab">
              <ts-loading *ngIf="!partners[tab] && !partnersError"></ts-loading>
              <ts-error *ngIf="partnersError" [error]="partnersError" (retry)="loadPartners(tab, true)"></ts-error>
              <ts-empty *ngIf="partners[tab]?.length === 0" icon="ti ti-building-store" [message]="'LAUNCH.noPartners' | translate"></ts-empty>
              <div class="ts-launch-table" *ngIf="partners[tab]?.length">
                <div class="ts-launch-row is-head" aria-hidden="true">
                  <span>{{ 'LAUNCH.colPlace' | translate }}</span>
                  <span>{{ 'LAUNCH.colProducts' | translate }}</span>
                  <span>{{ (tab === 'joining' ? 'LAUNCH.colStep' : 'LAUNCH.colState') | translate }}</span>
                  <span>{{ (tab === 'joining' ? 'LAUNCH.colSignedUp' : 'LAUNCH.colJoined') | translate }}</span>
                  <span></span>
                </div>
                <div class="ts-launch-row" *ngFor="let p of partners[tab]">
                  <span class="ts-launch-place">
                    <img *ngIf="logo(p) as src; else letter" [src]="src" alt="" class="ts-launch-logo" />
                    <ng-template #letter><span class="ts-launch-logo is-letter" aria-hidden="true">{{ letterOf(p.name) }}</span></ng-template>
                    <span class="ts-launch-place__text">
                      <b>{{ p.name }}</b>
                      <span dir="ltr" class="ts-launch-phone" *ngIf="p.phone">{{ p.phone }}</span>
                    </span>
                  </span>
                  <span class="ts-launch-cell" [attr.data-label]="'LAUNCH.colProducts' | translate">
                    {{ 'LAUNCH.productsLive' | translate: { live: num(p.liveProducts), n: num(p.products) } }}
                  </span>
                  <span class="ts-launch-cell ts-launch-step" [attr.data-label]="(tab === 'joining' ? 'LAUNCH.colStep' : 'LAUNCH.colState') | translate">
                    <span class="ts-launch-pill" [ngClass]="'is-' + stepTone(p.step)">{{ stepLabel(p) }}</span>
                    <small>{{ stepNote(p) }}</small>
                  </span>
                  <span class="ts-launch-cell ts-muted" [attr.data-label]="(tab === 'joining' ? 'LAUNCH.colSignedUp' : 'LAUNCH.colJoined') | translate">
                    {{ date(p.createdAt) }}
                  </span>
                  <span class="ts-launch-actions">
                    <a
                      *ngIf="tab === 'joining' && wa(p.phone) as n"
                      class="ts-launch-action is-wa"
                      [href]="'https://wa.me/' + n"
                      target="_blank"
                      rel="noopener"
                      [attr.aria-label]="('LAUNCH.whatsapp' | translate) + ' — ' + p.name"
                    >
                      <i class="ti ti-brand-whatsapp" aria-hidden="true"></i>{{ 'LAUNCH.whatsapp' | translate }}
                    </a>
                    <a class="ts-launch-action" [routerLink]="['/a/more/vendors', p.id]" [attr.aria-label]="('LAUNCH.openPlace' | translate) + ' — ' + p.name">
                      <i class="ti ti-eye" aria-hidden="true"></i>{{ 'LAUNCH.openPlace' | translate }}
                    </a>
                  </span>
                </div>
              </div>
            </div>
          </section>
        </ng-container>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .ts-launch {
        display: flex;
        flex-direction: column;
        gap: 18px;
      }
      .ts-launch-card {
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-width: 0;
        padding: 18px;
        border: 1px solid var(--ts-line);
        border-radius: 20px;
        background: var(--ts-surface);
      }
      .ts-launch-card h2 {
        margin: 0;
        font-size: 17px;
        font-weight: 800;
      }
      .ts-launch-status {
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        gap: 16px;
      }
      .ts-launch-status__main {
        display: flex;
        flex: 1 1 320px;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }
      .ts-launch-status__icon {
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
      .ts-launch-status__icon.is-open {
        background: var(--ts-ok-bg);
        color: #157a47;
      }
      .ts-launch-status__icon.is-eg {
        background: #fdebdf;
        color: #d9532f;
      }
      .ts-launch-status__text {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }
      .ts-launch-status__text b {
        font-size: 18px;
      }
      .ts-launch-status__text span {
        color: var(--ts-ink-muted);
        font-size: 14px;
        line-height: 1.6;
      }
      .ts-launch-btn {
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
      .ts-launch-btn.is-close {
        background: var(--ts-ink-muted);
      }
      .ts-launch-btn:disabled {
        opacity: 0.6;
        cursor: default;
      }
      .ts-launch-stats {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(230px, 100%), 1fr));
        gap: 14px;
      }
      .ts-launch-stat {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin: 0;
        padding: 16px;
        border-radius: 20px;
      }
      .ts-launch-stat.is-blue {
        background: var(--ts-done-bg);
      }
      .ts-launch-stat.is-green {
        background: var(--ts-ok-bg);
      }
      .ts-launch-input {
        border: 1px solid var(--ts-line);
        background: var(--ts-surface);
      }
      .ts-launch-stat__label {
        font-size: 13px;
        font-weight: 800;
      }
      .is-blue > .ts-launch-stat__label,
      .ts-launch-stat__label.is-blue {
        color: var(--ts-done-fg);
      }
      .is-green > .ts-launch-stat__label {
        color: #157a47;
      }
      .ts-launch-stat__label.is-gold {
        color: var(--ts-pend-ink);
      }
      .ts-launch-stat__label.is-purple {
        color: #5b3fd0;
      }
      .ts-launch-stat__value {
        font-size: 32px;
        font-weight: 800;
        line-height: 1.1;
      }
      .ts-launch-stat__value small {
        color: var(--ts-ink-muted);
        font-size: 18px;
      }
      .ts-launch-stat__hint {
        color: var(--ts-ink-muted);
        font-size: 12px;
        line-height: 1.5;
      }
      .ts-launch-input input {
        height: 44px;
        font-size: 18px;
        font-weight: 800;
      }
      .ts-launch-input input[type='checkbox'] {
        height: auto;
      }
      .ts-launch-rate__switch {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        margin: 4px 0 0;
        padding-top: 10px;
        border-top: 1px solid var(--ts-line);
        cursor: pointer;
      }
      .ts-launch-rate__switch .form-check-input {
        flex: none;
        width: 2.6em;
        height: 1.4em;
        margin: 0;
      }
      .ts-launch-rate__switch b {
        display: block;
        font-size: 14px;
      }
      .ts-launch-rate__switch small {
        color: var(--ts-ink-muted);
        font-size: 12px;
        line-height: 1.5;
      }
      .ts-launch-rate__margin {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin: 0;
        font-size: 13px;
        font-weight: 700;
      }
      .ts-launch-rate__pct {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .ts-launch-input .ts-launch-rate__pct input {
        width: 90px;
        height: 38px;
        font-size: 16px;
      }
      .ts-launch-rate__line {
        display: flex;
        align-items: center;
        gap: 6px;
        color: var(--ts-ink-muted);
        font-size: 12px;
      }
      .ts-launch-rate__line.is-warn {
        color: var(--ts-pend-ink);
      }
      .ts-launch-rate__pending {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 14px;
        background: var(--ts-pend-bg, #fff4dc);
        color: var(--ts-pend-ink);
        font-size: 13px;
        font-weight: 700;
      }
      .ts-launch-rate__pending .btn {
        align-self: flex-start;
      }
      .ts-launch-progress {
        display: block;
        height: 8px;
        overflow: hidden;
        border-radius: 4px;
        background: var(--ts-surface);
      }
      .ts-launch-progress > span {
        display: block;
        height: 100%;
        border-radius: 4px;
        background: #157a47;
      }
      .ts-launch-save {
        display: flex;
        grid-column: 1 / -1;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: 12px;
      }
      .ts-launch-save .btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 44px;
      }
      .ts-launch-invalid {
        color: var(--ts-danger-ink);
        font-size: 13px;
        font-weight: 700;
      }
      .ts-launch-bars {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        gap: 18px;
      }
      .ts-launch-bars > .ts-launch-card {
        flex: 1 1 380px;
      }
      .ts-launch-bar {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .ts-launch-bar__row {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font-size: 14px;
        font-weight: 700;
      }
      .ts-launch-bar__track {
        display: block;
        height: 10px;
        overflow: hidden;
        border-radius: 5px;
        background: var(--ts-hover);
      }
      .ts-launch-bar__track > span {
        display: block;
        height: 100%;
        border-radius: 5px;
      }
      .ts-launch-bar__track > .is-blue {
        background: var(--ts-done-fg);
      }
      .ts-launch-bar__track > .is-green {
        background: #157a47;
      }
      .ts-launch-tip {
        padding: 10px 12px;
        border-radius: 12px;
        background: var(--ts-subtle);
        color: var(--ts-ink-muted);
        font-size: 12.5px;
      }
      .ts-launch-partners__head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 12px;
      }
      .ts-launch-partners__title {
        display: flex;
        flex: 1 1 260px;
        flex-direction: column;
        gap: 2px;
        font-size: 13px;
      }
      .ts-launch-tabs {
        display: flex;
        gap: 4px;
        padding: 4px;
        border: 1px solid var(--ts-line-control);
        border-radius: 14px;
        background: var(--ts-subtle);
      }
      .ts-launch-tabs button {
        display: flex;
        align-items: center;
        gap: 8px;
        min-height: 38px;
        padding: 0 14px;
        border: 0;
        border-radius: 11px;
        background: transparent;
        color: var(--ts-ink-nav);
        font-size: 14px;
        font-weight: 800;
        cursor: pointer;
      }
      .ts-launch-tabs button.is-selected {
        background: var(--ts-navy);
        color: #fff;
      }
      .ts-launch-tabs__count {
        display: flex;
        align-items: center;
        justify-content: center;
        min-width: 24px;
        height: 22px;
        padding: 0 6px;
        border-radius: 11px;
        background: var(--ts-line);
        color: var(--ts-navy);
        font-size: 12px;
      }
      .is-selected .ts-launch-tabs__count {
        background: #fff;
      }
      .ts-launch-table {
        display: flex;
        flex-direction: column;
      }
      .ts-launch-row {
        display: grid;
        grid-template-columns: 2fr 1fr 1.6fr 1fr 220px;
        align-items: center;
        gap: 12px;
        padding: 12px;
        border-bottom: 1px solid var(--ts-line-table, var(--ts-line));
        font-size: 14px;
      }
      .ts-launch-asked__tools {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
      .ts-launch-asked__tools input {
        width: 220px;
        max-width: 100%;
      }
      .ts-launch-asked__tools .ts-launch-action {
        border: 0;
      }
      .ts-launch-tags {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        margin-top: 2px;
      }
      .ts-launch-row.is-head {
        padding-top: 0;
        padding-bottom: 8px;
        border-bottom-color: var(--ts-line);
        color: var(--ts-ink-muted);
        font-size: 12px;
        font-weight: 800;
      }
      .ts-launch-place {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }
      .ts-launch-logo {
        display: flex;
        flex-shrink: 0;
        align-items: center;
        justify-content: center;
        width: 38px;
        height: 38px;
        border-radius: 12px;
        object-fit: cover;
      }
      .ts-launch-logo.is-letter {
        background: var(--ts-avatar-bg);
        color: var(--ts-avatar-ink);
        font-weight: 800;
      }
      .ts-launch-place__text {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .ts-launch-place__text b {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ts-launch-phone {
        color: var(--ts-ink-muted);
        font-size: 12px;
        text-align: start;
        unicode-bidi: isolate;
      }
      :host-context([dir='rtl']) .ts-launch-phone {
        text-align: end;
      }
      .ts-launch-step {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
      }
      .ts-launch-step small {
        color: var(--ts-ink-muted);
        font-size: 12px;
      }
      .ts-launch-pill {
        padding: 3px 9px;
        border-radius: 9px;
        font-size: 12px;
        font-weight: 800;
      }
      .ts-launch-pill.is-ok {
        background: var(--ts-ok-bg);
        color: var(--ts-ok-fg);
      }
      .ts-launch-pill.is-pending {
        background: var(--ts-pend-bg);
        color: var(--ts-pend-ink);
      }
      .ts-launch-pill.is-info {
        background: var(--ts-done-bg);
        color: var(--ts-done-fg);
      }
      .ts-launch-pill.is-danger {
        background: var(--ts-danger-soft);
        color: var(--ts-danger-ink);
      }
      .ts-launch-pill.is-neutral {
        background: var(--ts-canc-bg);
        color: var(--ts-canc-fg);
      }
      .ts-launch-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .ts-launch-action {
        display: inline-flex;
        flex: 1 1 auto;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 36px;
        padding: 0 10px;
        border-radius: 11px;
        background: var(--ts-done-bg);
        color: var(--ts-done-fg);
        font-size: 13px;
        font-weight: 800;
        text-decoration: none;
      }
      .ts-launch-action.is-wa {
        background: var(--ts-ok-bg);
        color: #157a47;
      }
      .ts-launch-btn:focus-visible,
      .ts-launch-tabs button:focus-visible,
      .ts-launch-action:focus-visible {
        outline: 2px solid #1e4fa3;
        outline-offset: 2px;
      }
      @media (max-width: 860px) {
        .ts-launch-row.is-head {
          display: none;
        }
        .ts-launch-row {
          grid-template-columns: 1fr 1fr;
          padding: 12px 4px;
        }
        .ts-launch-place,
        .ts-launch-actions {
          grid-column: 1 / -1;
        }
        .ts-launch-cell::before {
          content: attr(data-label);
          display: block;
          color: var(--ts-ink-muted);
          font-size: 11px;
          font-weight: 800;
        }
      }
      @media (max-width: 575px) {
        .ts-launch-card {
          padding: 14px;
        }
        .ts-launch-btn {
          justify-content: center;
          width: 100%;
        }
        .ts-launch-bars > .ts-launch-card {
          flex-basis: 100%;
        }
        .ts-launch-tabs {
          width: 100%;
        }
        .ts-launch-tabs button {
          flex: 1;
          justify-content: center;
          padding: 0 8px;
        }
        .ts-launch-save .btn {
          width: 100%;
          justify-content: center;
        }
      }
    `
  ]
})
export class MarketLaunchComponent implements OnInit {
  private readonly api = inject(MarketLaunchApi);
  private readonly text = inject(StaffText);
  private readonly session = inject(StaffSession);
  private readonly dialogs = inject(StaffDialogs);
  private readonly market = inject(MarketService);

  readonly tabs: PartnersTab[] = ['joining', 'joined'];
  /** The market chosen in the header (choosing another reloads the page). */
  readonly code: MarketCode = this.market.current();
  d: MarketLaunch | null = null;
  error: unknown = null;
  f: LaunchForm = { launchCredit: null, inviteCredit: null, egpPerUnit: null, minLivePlaces: null, rateMarginPercent: null };
  readonly maxMargin = MAX_RATE_MARGIN;
  busy = false;
  tab: PartnersTab = 'joining';
  partners: Partial<Record<PartnersTab, LaunchPartner[]>> = {};
  partnersError: unknown = null;
  /** Who asked «بلّغني», and the search over them. */
  asked: LaunchInterested[] | null = null;
  askedError: unknown = null;
  askedQ = '';
  num = fmtNum;

  get isSA(): boolean {
    return this.code === 'SA';
  }

  /** Saving the settings and opening / closing: Permissions.Financial.Edit (the server checks it too). */
  get canEdit(): boolean {
    return this.session.can(P.financialEdit);
  }

  /** The «بلّغني» customers carry phones and emails: Permissions.Customers.View (the server checks it too). */
  get canSeeCustomers(): boolean {
    return this.session.can(P.customersView);
  }

  /** The "go" arrow points the way the text reads. */
  get dirArrow(): string {
    return this.text.arabic ? 'ti ti-arrow-left' : 'ti ti-arrow-right';
  }

  ngOnInit(): void {
    if (!this.isSA) return;
    this.load();
    this.loadPartners(this.tab);
    if (this.canSeeCustomers) this.loadAsked();
  }

  loadAsked(): void {
    this.askedError = null;
    this.api.interested(this.code).subscribe({ next: (rows) => (this.asked = rows ?? []), error: (e) => (this.askedError = e) });
  }

  /** The rows the search keeps: name, phone, email, interest or district. */
  askedRows(): LaunchInterested[] {
    const q = this.askedQ.trim().toLowerCase();
    const rows = this.asked ?? [];
    if (!q) return rows;
    const digits = q.replace(/\D/g, '');
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.email ?? '').toLowerCase().includes(q) ||
        (digits.length >= 3 && (r.phone ?? '').replace(/\D/g, '').includes(digits)) ||
        r.interests.some((i) => i.toLowerCase().includes(q)) ||
        (r.district ?? '').toLowerCase().includes(q)
    );
  }

  /** The rows on screen as a CSV file for Excel. */
  exportAsked(): void {
    const rows = this.askedRows();
    if (!rows.length) return;
    const t = (k: string) => this.text.tr(k);
    const head = [t('LAUNCH.colCustomer'), t('LAUNCH.csvPhone'), t('LAUNCH.csvEmail'), t('LAUNCH.colInterests'), t('LAUNCH.colDistrict'), t('LAUNCH.colAsked'), t('LAUNCH.askedNotified')];
    const blob = new Blob([interestedCsv(rows, head)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `blaghni-${this.code.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  load(): void {
    this.error = null;
    this.api.get(this.code).subscribe({ next: (d) => this.apply(d), error: (e) => (this.error = e) });
  }

  private apply(d: MarketLaunch): void {
    this.d = d;
    this.f = {
      launchCredit: d.launchCredit,
      inviteCredit: d.inviteCredit,
      egpPerUnit: d.egpPerUnit,
      minLivePlaces: d.minLivePlaces,
      rateMarginPercent: d.rateMarginPercent ?? 0
    };
  }

  loadPartners(tab: PartnersTab, force = false): void {
    if (this.partners[tab] && !force) return;
    this.partnersError = null;
    if (force) delete this.partners[tab];
    this.api.partners(this.code, tab).subscribe({
      next: (rows) => (this.partners = { ...this.partners, [tab]: rows ?? [] }),
      error: (e) => (this.partnersError = e)
    });
  }

  pickTab(t: PartnersTab): void {
    this.tab = t;
    this.partnersError = null;
    this.loadPartners(t);
  }

  /** Arrow keys, Home and End move between the two tabs (the ARIA tabs pattern). */
  tabKey(e: KeyboardEvent): void {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const next: PartnersTab = e.key === 'Home' ? 'joining' : e.key === 'End' ? 'joined' : this.tab === 'joining' ? 'joined' : 'joining';
    this.pickTab(next);
    (document.getElementById('ts-launch-tab-' + next) as HTMLElement | null)?.focus();
  }

  /** The currency of the credit: the market's symbol (ر.س), or the code the server sent. */
  cur(): string {
    return this.market.info()?.currencySymbol || this.d?.currency || '';
  }

  date(v: string | null | undefined): string {
    return v ? fmtDate(v, this.text.arabic) : '—';
  }

  dateTime(v: string | null | undefined): string {
    return v ? fmtDateTime(v, this.text.arabic) : '—';
  }

  /** A rate as pounds, two decimals at most (14.38). */
  rate(v: number | null | undefined): string {
    return v === null || v === undefined ? '—' : fmtNum(Math.round(v * 100) / 100);
  }

  statusNote(x: MarketLaunch): string {
    if (x.isOpen && x.openedAt) {
      return this.text.tr('LAUNCH.openNote', { date: fmtDateTime(x.openedAt, this.text.arabic), notified: fmtNum(x.notified), credited: fmtNum(x.creditGranted) });
    }
    if (x.isOpenForCustomers) return this.text.tr('LAUNCH.autoOpenNote', { n: fmtNum(x.minLivePlaces) });
    return this.text.tr('LAUNCH.soonNote');
  }

  placesPct(x: MarketLaunch): number {
    return x.minLivePlaces > 0 ? Math.min(100, Math.round((x.livePlaces / x.minLivePlaces) * 100)) : 100;
  }

  barPct(rows: LaunchBar[], r: LaunchBar): number {
    const max = Math.max(0, ...rows.map((b) => b.count));
    return max > 0 ? Math.round((r.count / max) * 100) : 0;
  }

  // ---------- the partners ----------

  logo(p: LaunchPartner): string | null {
    return mediaUrl(p.logoUrl);
  }

  letterOf(name: string): string {
    return initials(name);
  }

  wa(phone: string | null | undefined): string | null {
    return waDigits(phone);
  }

  stepTone(step: string): string {
    switch (step) {
      case 'live':
        return 'ok';
      case 'waiting_approval':
        return 'info';
      case 'no_products':
        return 'danger';
      case 'waiting_activation':
        return 'pending';
      default:
        return 'neutral';
    }
  }

  private known(step: string): boolean {
    return ['waiting_activation', 'no_products', 'waiting_approval', 'live'].includes(step);
  }

  stepLabel(p: LaunchPartner): string {
    return this.known(p.step) ? this.text.tr('LAUNCH.step_' + p.step) : (p.stepName ?? p.step);
  }

  stepNote(p: LaunchPartner): string {
    return this.known(p.step) ? this.text.tr('LAUNCH.stepNote_' + p.step) : '';
  }

  // ---------- the settings ----------

  /** What changed from what the server has, as the PUT body. */
  changes(): LaunchSettings {
    const d = this.d;
    if (!d) return {};
    const out: LaunchSettings = {};
    for (const k of FORM_KEYS) {
      const v = this.f[k];
      // the rate and the margin: the typed rate only while it is not automatic, the margin only while it is
      if (k === 'egpPerUnit' && d.autoRate) continue;
      if (k === 'rateMarginPercent' && !d.autoRate) continue;
      if (v !== null && v !== undefined && (v as unknown) !== '' && Number(v) !== (d[k] ?? 0)) out[k] = Number(v);
    }
    return out;
  }

  dirty(): boolean {
    return Object.keys(this.changes()).length > 0;
  }

  /** Every field a number of 0 or more; the minimum of places a whole number. */
  valid(): boolean {
    return FORM_KEYS.every((k) => {
      const v = this.f[k];
      if (v === null || v === undefined || (v as unknown) === '') return false;
      const n = Number(v);
      return (
        Number.isFinite(n) && n >= 0 && (k !== 'minLivePlaces' || Number.isInteger(n)) && (k !== 'rateMarginPercent' || n <= MAX_RATE_MARGIN)
      );
    });
  }

  async save(): Promise<void> {
    if (!this.canEdit || this.busy || !this.dirty() || !this.valid()) return;
    await this.put(this.changes());
  }

  /** On: the market's rate plus the margin applies at once, then a few times a day. Off: the rate stays as typed. */
  async setAutoRate(box: HTMLInputElement): Promise<void> {
    const x = this.d;
    if (!x || !this.canEdit || this.busy) {
      box.checked = !!x?.autoRate;
      return;
    }
    const on = box.checked;
    const margin = Number(this.f.rateMarginPercent);
    const body: LaunchSettings = { autoRate: on };
    if (on && Number.isFinite(margin) && margin >= 0 && margin <= MAX_RATE_MARGIN) body.rateMarginPercent = margin;
    await this.put(body);
    box.checked = !!this.d?.autoRate;
  }

  /** A move of more than 10% waits for an admin: use it. */
  async acceptPendingRate(): Promise<void> {
    if (!this.d?.pendingEgpPerUnit || !this.canEdit || this.busy) return;
    await this.put({ acceptPendingRate: true });
  }

  /**
   * Opening (the first time) sends one push to everyone who signed up and adds their credit, once: so it asks first,
   * with the numbers. The total is an estimate (who signed up earlier keeps the credit promised then).
   */
  async toggleOpen(): Promise<void> {
    const x = this.d;
    if (!x || !this.canEdit || this.busy) return;
    const t = (k: string, p?: Record<string, unknown>) => this.text.tr(k, p);
    if (x.isOpen) {
      const ok = await this.dialogs.confirm({ title: t('LAUNCH.closeQ'), message: t('LAUNCH.closeNote'), confirm: t('LAUNCH.closeYes'), cancel: t('LAUNCH.no'), danger: true });
      if (ok) await this.put({ isOpen: false });
      return;
    }
    const ok = await this.dialogs.confirm({
      title: t('LAUNCH.openQ'),
      message: '',
      points: [
        t('LAUNCH.openPoint1'),
        t('LAUNCH.openPoint2', { n: fmtNum(x.interested) }),
        t('LAUNCH.openPoint3', { total: fmtNum(x.interested * x.launchCredit), currency: this.cur() }),
        t('LAUNCH.openPoint4')
      ],
      confirm: t('LAUNCH.openYes'),
      cancel: t('LAUNCH.no'),
      success: true
    });
    if (ok) await this.put({ isOpen: true });
  }

  private async put(body: LaunchSettings): Promise<void> {
    this.busy = true;
    try {
      const d = await firstValueFrom(this.api.save(this.code, body));
      this.apply(d);
      if (d.rateReadFailed) this.text.showError(this.text.tr('LAUNCH.rateReadFailed'));
      else this.text.showDone();
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }
}
