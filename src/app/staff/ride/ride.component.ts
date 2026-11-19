import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { SheetComponent, StaffDialogs } from '../ui/dialogs';
import { Tone } from '../core/enums';
import { StaffSession } from '../core/session';
import {
  ApplicationRow,
  DRIVER_STATUS_NO,
  DocView,
  DriverFileView,
  LiveBoard,
  LiveDriver,
  LiveRide,
  RIDE_STATUS_NO,
  RideApi,
  SafetyEventView,
  StaffDriverRow,
  StaffRideRow,
  key
} from './ride-api';

/** The Ride* permissions of the staff endpoints (Ride.Presentation checks them on every call). */
export const RIDE_P = {
  opsView: 'Permissions.RideOperations.View',
  dispatch: 'Permissions.RideOperations.Dispatch',
  driversView: 'Permissions.RideDrivers.View',
  driversApprove: 'Permissions.RideDrivers.Approve',
  safetyView: 'Permissions.RideSafety.View',
  safetyHandle: 'Permissions.RideSafety.Handle',
  supportView: 'Permissions.RideSupport.View',
  supportHandle: 'Permissions.RideSupport.Handle',
  refund: 'Permissions.RideSupport.Refund',
  financeView: 'Permissions.RideFinance.View',
  financeEdit: 'Permissions.RideFinance.Edit'
};

const RIDE_TONE: Record<string, Tone> = {
  scheduled: 'neutral',
  searching: 'pending',
  awaitingpayment: 'gold',
  accepted: 'info',
  arrived: 'info',
  started: 'info',
  completed: 'ok',
  cancelled: 'cancelled',
  noshow: 'cancelled',
  dispatchfailed: 'danger'
};

const DRIVER_STATE_TONE: Record<string, Tone> = { free: 'ok', onride: 'info', break: 'pending', charging: 'gold', nosignal: 'danger' };

const DRIVER_STATUS_TONE: Record<string, Tone> = {
  applicant: 'neutral',
  underreview: 'pending',
  inspection: 'pending',
  training: 'info',
  active: 'ok',
  suspended: 'danger',
  ended: 'cancelled'
};

/** Shared bits of the ride screens: status labels and tones, a place's text, a maps link. */
export abstract class RideScreen {
  protected readonly api = inject(RideApi);
  protected readonly text = inject(StaffText);
  protected readonly dialogs = inject(StaffDialogs);
  protected readonly session = inject(StaffSession);

  rideTone(s: string): Tone {
    return RIDE_TONE[key(s)] ?? 'neutral';
  }

  rideStatus(s: string): string {
    return this.text.tr('RIDE.status.' + key(s));
  }

  driverStatusTone(s: string): Tone {
    return DRIVER_STATUS_TONE[key(s)] ?? 'neutral';
  }

  driverStatus(s: string): string {
    return this.text.tr('RIDE.driverStatus.' + key(s));
  }

  place(p: { address?: string | null; lat: number; lng: number } | null | undefined): string {
    if (!p) return '—';
    return p.address?.trim() || `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`;
  }

  mapLink(p: { lat: number; lng: number } | null | undefined): string | null {
    return p ? `https://www.google.com/maps?q=${p.lat},${p.lng}` : null;
  }

  can(permission: string): boolean {
    return this.session.can(permission);
  }

  /** Runs an action, says it's done, or shows the server's message. */
  protected async act(run: () => Promise<unknown>, done?: string): Promise<boolean> {
    try {
      await run();
      this.text.showDone(done);
      return true;
    } catch (e) {
      this.text.showError(e);
      return false;
    }
  }
}

/** /a/ride/live: the operations room. Who is online, every ride going on, and the ones that need a person now. */
@Component({
  selector: 'ts-ride-live',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, SheetComponent, ...KIT],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'RIDE.live' | translate" [subtitle]="updated ? ('RIDE.updatedAt' | translate: { time: (updated | ts: 'time') }) : null" [back]="false">
        <button type="button" class="ts-icon-btn" (click)="load()" [attr.aria-label]="'APP.retry' | translate"><i class="ti ti-refresh"></i></button>
      </ts-appbar>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ts-loading *ngIf="!board && !error"></ts-loading>
      <ng-container *ngIf="board">
        <div class="ride-tiles">
          <div class="ride-tile" *ngFor="let t of tiles()">
            <i [class]="t.icon" aria-hidden="true" [style.color]="t.color"></i>
            <strong class="ts-num">{{ t.n }}</strong>
            <span>{{ t.label | translate }}</span>
          </div>
        </div>

        <ts-card [title]="'RIDE.needsAttention' | translate" icon="ti ti-alert-triangle" iconColor="var(--ts-danger, #B3261E)" *ngIf="attention().length">
          <div class="ride-rows">
            <ng-container *ngFor="let r of attention()">
              <ng-container *ngTemplateOutlet="rideRow; context: { $implicit: r }"></ng-container>
            </ng-container>
          </div>
        </ts-card>

        <ts-card [title]="('RIDE.ridesNow' | translate) + ' · ' + board.rides.length" icon="ti ti-route">
          <ts-empty *ngIf="!board.rides.length" icon="ti ti-route" [message]="'RIDE.noRides' | translate"></ts-empty>
          <div class="ride-rows">
            <ng-container *ngFor="let r of board.rides">
              <ng-container *ngTemplateOutlet="rideRow; context: { $implicit: r }"></ng-container>
            </ng-container>
          </div>
        </ts-card>

        <ts-card [title]="('RIDE.driversOnline' | translate) + ' · ' + board.drivers.length" icon="ti ti-steering-wheel">
          <ts-empty *ngIf="!board.drivers.length" icon="ti ti-steering-wheel" [message]="'RIDE.noDrivers' | translate"></ts-empty>
          <div class="ride-rows">
            <div class="ride-row" *ngFor="let d of board.drivers">
              <ts-pill [tone]="stateTone(d.state)">{{ 'RIDE.state.' + stateKey(d.state) | translate }}</ts-pill>
              <span class="ride-row__main">
                <a class="ts-card-title" [routerLink]="['/a/ride/drivers', d.driverId]">{{ d.name }}</a>
                <span class="ts-muted">{{ d.plateNo }} · {{ d.class }} · {{ 'RIDE.kind.' + key(d.kind) | translate }}</span>
              </span>
              <span class="ride-row__side ts-muted">
                <span *ngIf="d.energyPct != null"><i class="ti ti-battery-2" aria-hidden="true"></i> {{ d.energyPct }}%</span>
                <span *ngIf="d.lastSeen">{{ d.lastSeen | ts: 'time' }}</span>
                <a *ngIf="d.lat != null" [href]="mapLink({ lat: d.lat!, lng: d.lng! })" target="_blank" rel="noopener"><i class="ti ti-map-pin"></i></a>
              </span>
            </div>
          </div>
        </ts-card>
      </ng-container>
    </div>

    <ng-template #rideRow let-r>
      <div class="ride-row">
        <ts-pill [tone]="rideTone(r.status)">{{ rideStatus(r.status) }}</ts-pill>
        <span class="ride-row__main">
          <a class="ts-card-title" [routerLink]="['/a/ride/rides', r.id]">{{ r.code }}</a>
          <span class="ts-muted">{{ place(r.pickup) }} ← {{ place(r.drop) }}</span>
          <span class="ride-flags">
            <ts-tag *ngIf="r.safetyFlag" tone="danger" icon="ti ti-shield-exclamation">{{ 'RIDE.safety' | translate }}</ts-tag>
            <ts-tag *ngIf="r.manualDispatch" tone="gold" icon="ti ti-hand-finger">{{ 'RIDE.manual' | translate }}</ts-tag>
            <ts-tag tone="neutral" icon="ti ti-clock">{{ 'RIDE.minutes' | translate: { n: r.waitingMinutes } }}</ts-tag>
            <ts-tag tone="neutral">{{ r.vehicleClass }} · {{ 'RIDE.pay.' + key(r.payment) | translate }}</ts-tag>
          </span>
        </span>
        <span class="ride-row__actions">
          <button type="button" class="btn btn-secondary btn-sm" *ngIf="isSearching(r) && can(P.dispatch)" (click)="openAssign(r)">
            <i class="ti ti-user-plus" aria-hidden="true"></i>{{ 'RIDE.assign' | translate }}
          </button>
          <button type="button" class="btn btn-link text-danger btn-sm" *ngIf="can(P.dispatch)" (click)="cancel(r)">{{ 'RIDE.cancel' | translate }}</button>
        </span>
      </div>
    </ng-template>

    <ts-sheet [open]="!!assigning" (openChange)="assigning = null" [title]="('RIDE.assignTitle' | translate) + ' ' + (assigning?.code ?? '')">
      <div class="ts-form" *ngIf="assigning">
        <label class="ts-field">
          <span>{{ 'RIDE.driver' | translate }}</span>
          <select class="form-select" [(ngModel)]="assignDriver">
            <option [ngValue]="null">{{ 'RIDE.pickDriver' | translate }}</option>
            <option *ngFor="let d of freeDrivers()" [ngValue]="d.driverId">{{ d.name }} · {{ d.plateNo }} · {{ d.class }}</option>
          </select>
        </label>
        <p class="ts-muted" *ngIf="!freeDrivers().length">{{ 'RIDE.noFreeDrivers' | translate }}</p>
        <label class="ts-field">
          <span>{{ 'RIDE.reason' | translate }}</span>
          <textarea class="form-control" rows="2" [(ngModel)]="assignReason"></textarea>
        </label>
      </div>
      <div sheet-foot>
        <button type="button" class="btn btn-primary" [disabled]="busy" (click)="assign()">{{ 'RIDE.assign' | translate }}</button>
      </div>
    </ts-sheet>
  `,
  styleUrls: ['./ride.component.scss']
})
export class RideLiveComponent extends RideScreen implements OnInit, OnDestroy {
  readonly P = RIDE_P;
  readonly key = key;
  board: LiveBoard | null = null;
  error: unknown = null;
  updated: Date | null = null;
  assigning: LiveRide | null = null;
  assignDriver: number | null = null;
  assignReason = '';
  busy = false;
  private timer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    void this.load();
    // The board changes every few seconds: read it again every 10 s while the screen is open
    this.timer = setInterval(() => void this.load(true), 10_000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  async load(quiet = false): Promise<void> {
    try {
      this.board = await firstValueFrom(this.api.board());
      this.error = null;
      this.updated = new Date();
    } catch (e) {
      if (!quiet || !this.board) this.error = e;
    }
  }

  stateKey(s: string): string {
    return key(s);
  }

  stateTone(s: string): Tone {
    return DRIVER_STATE_TONE[key(s)] ?? 'neutral';
  }

  isSearching(r: LiveRide): boolean {
    return key(r.status) === 'searching';
  }

  /** Searching for 3 minutes or more, a safety flag, or dispatched by hand. */
  attention(): LiveRide[] {
    return (this.board?.rides ?? []).filter((r) => r.safetyFlag || r.manualDispatch || (this.isSearching(r) && r.waitingMinutes >= 3));
  }

  freeDrivers(): LiveDriver[] {
    return (this.board?.drivers ?? []).filter((d) => key(d.state) === 'free');
  }

  tiles() {
    const d = this.board?.drivers ?? [];
    const r = this.board?.rides ?? [];
    const n = (s: string) => d.filter((x) => key(x.state) === s).length;
    return [
      { icon: 'ti ti-circle-check', color: 'var(--ts-ok, #157A47)', n: n('free'), label: 'RIDE.state.free' },
      { icon: 'ti ti-car', color: 'var(--ts-navy)', n: n('onride'), label: 'RIDE.state.onride' },
      { icon: 'ti ti-coffee', color: 'var(--ts-gold, #A15C00)', n: n('break') + n('charging'), label: 'RIDE.breakOrCharging' },
      { icon: 'ti ti-wifi-off', color: 'var(--ts-danger, #B3261E)', n: n('nosignal'), label: 'RIDE.state.nosignal' },
      { icon: 'ti ti-search', color: 'var(--ts-gold, #A15C00)', n: r.filter((x) => this.isSearching(x)).length, label: 'RIDE.status.searching' },
      { icon: 'ti ti-shield-exclamation', color: 'var(--ts-danger, #B3261E)', n: r.filter((x) => x.safetyFlag).length, label: 'RIDE.safety' }
    ];
  }

  openAssign(r: LiveRide): void {
    this.assigning = r;
    this.assignDriver = null;
    this.assignReason = '';
  }

  async assign(): Promise<void> {
    const r = this.assigning;
    if (!r) return;
    if (this.assignDriver == null || !this.assignReason.trim()) {
      this.text.showError(new Error(this.text.tr('RIDE.assignNeeds')));
      return;
    }
    this.busy = true;
    const ok = await this.act(() => firstValueFrom(this.api.assign(r.id, this.assignDriver!, this.assignReason.trim())), this.text.tr('RIDE.assigned'));
    this.busy = false;
    if (ok) {
      this.assigning = null;
      void this.load();
    }
  }

  async cancel(r: { id: number; code: string }): Promise<void> {
    const reason = await this.dialogs.ask({ title: this.text.tr('RIDE.cancelTitle', { code: r.code }), label: this.text.tr('RIDE.reason'), required: true, lines: 2 });
    if (!reason) return;
    if (await this.act(() => firstValueFrom(this.api.cancel(r.id, reason)), this.text.tr('RIDE.cancelled'))) void this.load();
  }
}

/** /a/ride/rides: every ride, by code or the customer's phone and by status. */
@Component({
  selector: 'ts-ride-rides',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, ...KIT],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'RIDE.rides' | translate" [back]="false"></ts-appbar>
      <div class="ride-filters">
        <input class="form-control" [(ngModel)]="search" (keyup.enter)="reload()" [placeholder]="'RIDE.searchRides' | translate" />
        <select class="form-select" [(ngModel)]="status" (change)="reload()">
          <option [ngValue]="null">{{ 'RIDE.allStatuses' | translate }}</option>
          <option *ngFor="let s of statuses" [ngValue]="s.no">{{ rideStatus(s.name) }}</option>
        </select>
        <button type="button" class="btn btn-secondary" (click)="reload()"><i class="ti ti-search" aria-hidden="true"></i>{{ 'APP.search' | translate }}</button>
      </div>
      <ts-error *ngIf="error" [error]="error" (retry)="reload()"></ts-error>
      <ts-loading *ngIf="loading && !items.length"></ts-loading>
      <ts-empty *ngIf="!loading && !error && !items.length" icon="ti ti-route" [message]="'RIDE.noRidesFound' | translate"></ts-empty>
      <div class="ride-list">
        <a class="ts-list-card ride-card" *ngFor="let r of items" [routerLink]="['/a/ride/rides', r.id]">
          <ts-pill [tone]="rideTone(r.status)">{{ rideStatus(r.status) }}</ts-pill>
          <span class="ts-card-row__main">
            <span class="ts-card-title">{{ r.code }} · {{ r.customer }}</span>
            <span class="ts-muted">{{ r.requestedAt | ts: 'datetime' }}<ng-container *ngIf="r.driver"> · {{ r.driver }} ({{ r.plateNo }})</ng-container></span>
          </span>
          <ts-tag *ngIf="r.safetyFlag" tone="danger" icon="ti ti-shield-exclamation">{{ 'RIDE.safety' | translate }}</ts-tag>
          <ts-tag *ngIf="r.fraudFlag" tone="gold" icon="ti ti-flag">{{ 'RIDE.fraud' | translate }}</ts-tag>
          <strong class="ts-num">{{ r.fare | ts: 'money2' }}</strong>
        </a>
      </div>
      <div class="ts-list__more" *ngIf="hasMore">
        <button type="button" class="btn btn-secondary" [disabled]="loading" (click)="more()">{{ 'WEB.loadMore' | translate }}</button>
      </div>
    </div>
  `,
  styleUrls: ['./ride.component.scss']
})
export class RideRidesComponent extends RideScreen implements OnInit {
  readonly statuses = Object.entries(RIDE_STATUS_NO).map(([name, no]) => ({ name, no }));
  search = '';
  status: number | null = null;
  items: StaffRideRow[] = [];
  page = 1;
  total = 0;
  loading = false;
  error: unknown = null;

  get hasMore(): boolean {
    return this.items.length < this.total;
  }

  ngOnInit(): void {
    void this.reload();
  }

  reload(): Promise<void> {
    this.page = 1;
    this.items = [];
    return this.fetch();
  }

  more(): Promise<void> {
    this.page++;
    return this.fetch();
  }

  private async fetch(): Promise<void> {
    const s = this.search.trim();
    // A phone number is digits (with an optional +); anything else is a ride code
    const isPhone = /^\+?\d{6,}$/.test(s.replace(/\s/g, ''));
    this.loading = true;
    try {
      const p = await firstValueFrom(
        this.api.rides({ code: s && !isPhone ? s : undefined, phone: isPhone ? s.replace(/\s/g, '') : undefined, status: this.status, page: this.page })
      );
      this.items = [...this.items, ...p.items];
      this.total = p.total;
      this.error = null;
    } catch (e) {
      this.error = e;
    }
    this.loading = false;
  }
}

/** /a/ride/rides/:id: one ride in full, from the request to the money, with cancel and assign. */
@Component({
  selector: 'ts-ride-ride',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="d?.ride?.code ?? ('RIDE.ride' | translate)" [subtitle]="d ? rideStatus(d.ride.status) : null">
        <button type="button" class="btn btn-link text-danger" *ngIf="d && active() && can(P.dispatch)" (click)="cancel()">{{ 'RIDE.cancel' | translate }}</button>
      </ts-appbar>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ts-loading *ngIf="!d && !error"></ts-loading>
      <ng-container *ngIf="d as x">
        <div class="ride-grid">
          <ts-card [title]="'RIDE.trip' | translate" icon="ti ti-route">
            <div class="ride-place"><i class="ti ti-current-location" style="color: var(--ts-ok, #157A47)"></i><a [href]="mapLink(x.ride.pickup)" target="_blank" rel="noopener">{{ place(x.ride.pickup) }}</a></div>
            <div class="ride-place" *ngFor="let s of x.ride.stops"><i class="ti ti-point"></i>{{ place(s) }}</div>
            <div class="ride-place"><i class="ti ti-flag" style="color: var(--brand, #E8601A)"></i><a [href]="mapLink(x.ride.drop)" target="_blank" rel="noopener">{{ place(x.ride.drop) }}</a></div>
            <ts-info [label]="'RIDE.payment' | translate" [value]="'RIDE.pay.' + key(x.ride.payment) | translate" [numeric]="false"></ts-info>
            <ts-info [label]="'RIDE.distance' | translate" [value]="(x.ride.distanceM / 1000 | number: '1.1-1') + ' km · ' + (x.ride.durationS / 60 | number: '1.0-0') + ' min'"></ts-info>
            <ts-info *ngIf="x.ride.scheduledFor" [label]="'RIDE.scheduledFor' | translate" [value]="x.ride.scheduledFor | ts: 'datetime'"></ts-info>
            <ts-info *ngIf="x.ride.pickupNote" [label]="'RIDE.pickupNote' | translate" [value]="x.ride.pickupNote" [numeric]="false"></ts-info>
            <span class="ride-flags">
              <ts-tag *ngIf="x.ride.safetyFlag" tone="danger" icon="ti ti-shield-exclamation">{{ 'RIDE.safety' | translate }}</ts-tag>
              <ts-tag *ngIf="x.ride.fraudFlag" tone="gold" icon="ti ti-flag">{{ 'RIDE.fraud' | translate }}</ts-tag>
              <ts-tag *ngIf="x.ride.manualDispatch" tone="gold" icon="ti ti-hand-finger">{{ 'RIDE.manual' | translate }}</ts-tag>
            </span>
          </ts-card>

          <ts-card [title]="'RIDE.money' | translate" icon="ti ti-cash">
            <ts-info [label]="'RIDE.fareQuoted' | translate" [value]="x.ride.fareQuoted | ts: 'money2'"></ts-info>
            <ts-info *ngIf="x.ride.fareFinal != null" [label]="'RIDE.fareFinal' | translate" [value]="x.ride.fareFinal | ts: 'money2'"></ts-info>
            <ts-info *ngIf="x.ride.waitFee" [label]="'RIDE.waitFee' | translate" [value]="x.ride.waitFee | ts: 'money2'"></ts-info>
            <ts-info *ngIf="x.ride.boostAmount" [label]="'RIDE.boost' | translate" [value]="x.ride.boostAmount | ts: 'money2'"></ts-info>
            <ts-info *ngIf="x.ride.routeFees" [label]="'RIDE.routeFees' | translate" [value]="x.ride.routeFees | ts: 'money2'"></ts-info>
            <ts-info *ngIf="x.ride.cancelFee" [label]="'RIDE.cancelFee' | translate" [value]="x.ride.cancelFee | ts: 'money2'"></ts-info>
            <ts-info *ngIf="x.ride.discount" [label]="'RIDE.discount' | translate" [value]="x.ride.discount | ts: 'money2'"></ts-info>
            <ts-info [label]="'RIDE.charged' | translate" [value]="x.ride.amountCharged | ts: 'money2'"></ts-info>
            <ts-info *ngIf="x.ride.cashReceived != null" [label]="'RIDE.cashReceived' | translate" [value]="x.ride.cashReceived | ts: 'money2'"></ts-info>
          </ts-card>

          <ts-card [title]="'RIDE.people' | translate" icon="ti ti-users">
            <ts-info [label]="'RIDE.customer' | translate" [value]="x.customer.name" [numeric]="false"></ts-info>
            <ts-info [label]="'RIDE.phone' | translate" [value]="x.customer.phoneNumber"></ts-info>
            <ts-info *ngIf="x.customer.passengerName" [label]="'RIDE.passenger' | translate" [value]="x.customer.passengerName + ' · ' + (x.customer.passengerPhone ?? '')" [numeric]="false"></ts-info>
            <ng-container *ngIf="x.driver">
              <ts-info [label]="'RIDE.driver' | translate" [value]="x.driver.name" [numeric]="false"></ts-info>
              <ts-info [label]="'RIDE.phone' | translate" [value]="x.driver.phoneNumber"></ts-info>
              <ts-info *ngIf="x.vehicle" [label]="'RIDE.car' | translate" [value]="x.vehicle.car + ' · ' + x.vehicle.plateNo + ' · ' + (x.vehicle.color ?? '')" [numeric]="false"></ts-info>
              <a class="btn btn-link" [routerLink]="['/a/ride/drivers', x.driver.id]">{{ 'RIDE.driverFile' | translate }}</a>
            </ng-container>
            <p class="ts-muted" *ngIf="!x.driver">{{ 'RIDE.noDriverYet' | translate }}</p>
          </ts-card>
        </div>

        <ts-card [title]="'RIDE.steps' | translate" icon="ti ti-timeline">
          <ol class="ride-steps">
            <li *ngFor="let s of x.steps">
              <ts-pill [tone]="rideTone(s.to)">{{ rideStatus(s.to) }}</ts-pill>
              <span class="ts-muted">{{ s.createdAt | ts: 'datetime' }} · {{ 'RIDE.by.' + key(s.by) | translate }}</span>
              <span *ngIf="s.note">{{ s.note }}</span>
            </li>
          </ol>
        </ts-card>

        <ts-card *ngIf="x.offers.length" [title]="('RIDE.offers' | translate) + ' · ' + x.offers.length" icon="ti ti-send">
          <div class="ride-rows">
            <div class="ride-row" *ngFor="let o of x.offers">
              <ts-pill [tone]="key(o.response) === 'accepted' ? 'ok' : key(o.response) === 'rejected' ? 'cancelled' : 'neutral'">{{ 'RIDE.response.' + key(o.response) | translate }}</ts-pill>
              <span class="ride-row__main">
                <a [routerLink]="['/a/ride/drivers', o.driverId]">{{ 'RIDE.driverNo' | translate: { id: o.driverId } }}</a>
                <span class="ts-muted">{{ 'RIDE.round' | translate: { n: o.round } }} · {{ o.distanceM / 1000 | number: '1.1-1' }} km · {{ o.offeredAt | ts: 'time' }}</span>
              </span>
              <strong class="ts-num">{{ o.driverShare | ts: 'money2' }}</strong>
            </div>
          </div>
        </ts-card>

        <ts-card *ngIf="x.payments.length || x.driverLedger.length" [title]="'RIDE.moneyMoves' | translate" icon="ti ti-arrows-exchange">
          <div class="ride-rows">
            <div class="ride-row" *ngFor="let p of x.payments">
              <ts-tag tone="info">{{ 'RIDE.customer' | translate }}</ts-tag>
              <span class="ride-row__main"><span>{{ p.kind }}</span><span class="ts-muted">{{ p.createdAt | ts: 'datetime' }} {{ p.note ?? '' }}</span></span>
              <strong class="ts-num">{{ p.amount | ts: 'money2' }}</strong>
            </div>
            <div class="ride-row" *ngFor="let l of x.driverLedger">
              <ts-tag tone="gold">{{ 'RIDE.driver' | translate }}</ts-tag>
              <span class="ride-row__main"><span>{{ l.kind }}</span><span class="ts-muted">{{ l.createdAt | ts: 'datetime' }} {{ l.note ?? '' }}</span></span>
              <strong class="ts-num">{{ l.amount | ts: 'money2' }}</strong>
            </div>
          </div>
        </ts-card>

        <ts-card *ngIf="x.safety.length || x.tickets.length || x.fraud.length || x.chatMessages" [title]="'RIDE.afterRide' | translate" icon="ti ti-lifebuoy">
          <ts-info *ngIf="x.chatMessages" [label]="'RIDE.chatMessages' | translate" [value]="x.chatMessages"></ts-info>
          <ts-info *ngFor="let s of x.safety" [label]="'RIDE.safety' | translate" [value]="('RIDE.safetyKind.' + key(s.kind) | translate) + ' · ' + ('RIDE.safetyStatus.' + key(s.status) | translate)" [numeric]="false"></ts-info>
          <ts-info *ngFor="let t of x.tickets" [label]="'RIDE.ticket' | translate" [value]="t.type + ' · ' + t.status" [numeric]="false"></ts-info>
          <ts-info *ngFor="let f of x.fraud" [label]="'RIDE.fraud' | translate" [value]="f.rule + ' · ' + f.status" [numeric]="false"></ts-info>
        </ts-card>
      </ng-container>
    </div>
  `,
  styleUrls: ['./ride.component.scss']
})
export class RideRideComponent extends RideScreen implements OnInit {
  readonly P = RIDE_P;
  readonly key = key;
  private readonly route = inject(ActivatedRoute);
  d: any = null;
  error: unknown = null;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      this.d = await firstValueFrom(this.api.ride(Number(this.route.snapshot.paramMap.get('id'))));
      this.error = null;
    } catch (e) {
      this.error = e;
    }
  }

  active(): boolean {
    return ['scheduled', 'searching', 'awaitingpayment', 'accepted', 'arrived', 'started'].includes(key(this.d?.ride?.status));
  }

  async cancel(): Promise<void> {
    const r = this.d.ride;
    const reason = await this.dialogs.ask({ title: this.text.tr('RIDE.cancelTitle', { code: r.code }), label: this.text.tr('RIDE.reason'), required: true, lines: 2 });
    if (!reason) return;
    if (await this.act(() => firstValueFrom(this.api.cancel(r.id, reason)), this.text.tr('RIDE.cancelled'))) void this.load();
  }
}

/** /a/ride/drivers: new applications to review, and every driver. */
@Component({
  selector: 'ts-ride-drivers',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, ...KIT],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'RIDE.drivers' | translate" [back]="false"></ts-appbar>
      <div class="ride-tabs" role="tablist">
        <button type="button" role="tab" [attr.aria-selected]="tab === 'apps'" [class.on]="tab === 'apps'" (click)="show('apps')">
          {{ 'RIDE.applications' | translate }}<span class="ride-count" *ngIf="apps.length">{{ apps.length }}</span>
        </button>
        <button type="button" role="tab" [attr.aria-selected]="tab === 'all'" [class.on]="tab === 'all'" (click)="show('all')">{{ 'RIDE.allDrivers' | translate }}</button>
      </div>
      <ts-error *ngIf="error" [error]="error" (retry)="reload()"></ts-error>

      <ng-container *ngIf="tab === 'apps'">
        <ts-loading *ngIf="loading && !apps.length"></ts-loading>
        <ts-empty *ngIf="!loading && !error && !apps.length" icon="ti ti-file-check" [message]="'RIDE.noApplications' | translate"></ts-empty>
        <div class="ride-list">
          <a class="ts-list-card ride-card" *ngFor="let a of apps" [routerLink]="['/a/ride/drivers', a.driverId]">
            <ts-avatar [name]="a.name" [size]="38"></ts-avatar>
            <span class="ts-card-row__main">
              <span class="ts-card-title">{{ a.name }}</span>
              <span class="ts-muted">{{ a.phone }} · {{ 'RIDE.kind.' + key(a.kind) | translate }}<ng-container *ngIf="a.submittedAt"> · {{ a.submittedAt | ts: 'datetime' }}</ng-container></span>
            </span>
            <ts-tag *ngIf="a.overdue" tone="danger" icon="ti ti-clock-exclamation">{{ 'RIDE.overdue' | translate }}</ts-tag>
            <ts-tag tone="pending" icon="ti ti-file">{{ 'RIDE.pendingDocs' | translate: { n: a.pendingDocuments } }}</ts-tag>
          </a>
        </div>
      </ng-container>

      <ng-container *ngIf="tab === 'all'">
        <div class="ride-filters">
          <input class="form-control" [(ngModel)]="q" (keyup.enter)="reload()" [placeholder]="'RIDE.searchDrivers' | translate" />
          <select class="form-select" [(ngModel)]="status" (change)="reload()">
            <option [ngValue]="null">{{ 'RIDE.allStatuses' | translate }}</option>
            <option *ngFor="let s of statuses" [ngValue]="s.no">{{ driverStatus(s.name) }}</option>
          </select>
        </div>
        <ts-loading *ngIf="loading && !drivers.length"></ts-loading>
        <ts-empty *ngIf="!loading && !error && !drivers.length" icon="ti ti-steering-wheel" [message]="'RIDE.noDriversFound' | translate"></ts-empty>
        <div class="ride-list">
          <a class="ts-list-card ride-card" *ngFor="let d of drivers" [routerLink]="['/a/ride/drivers', d.id]">
            <ts-avatar [name]="d.name" [size]="38"></ts-avatar>
            <span class="ts-card-row__main">
              <span class="ts-card-title">{{ d.name }} <i *ngIf="d.online" class="ti ti-point-filled" style="color: var(--ts-ok, #157A47)" [attr.aria-label]="'RIDE.online' | translate"></i></span>
              <span class="ts-muted">{{ d.phone }} · {{ 'RIDE.kind.' + key(d.kind) | translate }} · ★ {{ d.ratingAvg | number: '1.1-1' }} ({{ d.ratingCount }}) · {{ 'RIDE.acceptRate' | translate }} {{ d.acceptRate7d | number: '1.0-0' }}%</span>
            </span>
            <ts-tag *ngIf="d.cashOwed > 0" tone="gold" icon="ti ti-cash">{{ d.cashOwed | ts: 'money2' }}</ts-tag>
            <ts-pill [tone]="driverStatusTone(d.status)">{{ driverStatus(d.status) }}</ts-pill>
          </a>
        </div>
        <div class="ts-list__more" *ngIf="drivers.length < total">
          <button type="button" class="btn btn-secondary" [disabled]="loading" (click)="more()">{{ 'WEB.loadMore' | translate }}</button>
        </div>
      </ng-container>
    </div>
  `,
  styleUrls: ['./ride.component.scss']
})
export class RideDriversComponent extends RideScreen implements OnInit {
  readonly key = key;
  readonly statuses = Object.entries(DRIVER_STATUS_NO).map(([name, no]) => ({ name, no }));
  tab: 'apps' | 'all' = 'apps';
  apps: ApplicationRow[] = [];
  drivers: StaffDriverRow[] = [];
  q = '';
  status: number | null = null;
  page = 1;
  total = 0;
  loading = false;
  error: unknown = null;

  ngOnInit(): void {
    void this.reload();
  }

  show(tab: 'apps' | 'all'): void {
    this.tab = tab;
    void this.reload();
  }

  async reload(): Promise<void> {
    this.page = 1;
    this.drivers = [];
    await this.fetch();
  }

  async more(): Promise<void> {
    this.page++;
    await this.fetch();
  }

  private async fetch(): Promise<void> {
    this.loading = true;
    try {
      if (this.tab === 'apps') {
        this.apps = await firstValueFrom(this.api.applications(DRIVER_STATUS_NO['under_review']));
      } else {
        const p = await firstValueFrom(this.api.drivers({ q: this.q.trim() || undefined, status: this.status, page: this.page }));
        this.drivers = [...this.drivers, ...p.items];
        this.total = p.total;
      }
      this.error = null;
    } catch (e) {
      this.error = e;
    }
    this.loading = false;
  }
}

/** /a/ride/drivers/:id: a driver's file. Papers to accept or refuse, the cars, the decisions, and the status. */
@Component({
  selector: 'ts-ride-driver',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="f?.name ?? ('RIDE.driver' | translate)" [subtitle]="f ? driverStatus(f.status) : null"></ts-appbar>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ts-loading *ngIf="!f && !error"></ts-loading>
      <ng-container *ngIf="f as x">
        <div class="ride-grid">
          <ts-card [title]="'RIDE.driverInfo' | translate" icon="ti ti-id">
            <ts-info [label]="'RIDE.phone' | translate" [value]="x.phone"></ts-info>
            <ts-info [label]="'RIDE.kindLabel' | translate" [value]="'RIDE.kind.' + key(x.kind) | translate" [numeric]="false"></ts-info>
            <ts-info [label]="'RIDE.statusLabel' | translate" [value]="driverStatus(x.status)" [numeric]="false"></ts-info>
            <ts-info *ngIf="x.submittedAt" [label]="'RIDE.submittedAt' | translate" [value]="x.submittedAt | ts: 'datetime'"></ts-info>
            <ts-info [label]="'RIDE.terms' | translate" [value]="(x.termsAccepted ? 'RIDE.yes' : 'RIDE.no') | translate" [numeric]="false"></ts-info>
            <ts-info *ngIf="x.payoutMethod" [label]="'RIDE.payout' | translate" [value]="x.payoutMethod + ' · ' + (x.payoutAccountMasked ?? '')"></ts-info>
            <p class="ride-missing" *ngIf="x.missing.length"><i class="ti ti-alert-circle"></i>{{ 'RIDE.missing' | translate }}: {{ x.missing.join('، ') }}</p>
          </ts-card>

          <ts-card [title]="'RIDE.statusChange' | translate" icon="ti ti-adjustments" *ngIf="can(P.driversApprove)">
            <p class="ts-muted">{{ 'RIDE.statusHint' | translate }}</p>
            <div class="ride-actions">
              <button type="button" class="btn btn-primary" *ngIf="key(x.status) !== 'active'" (click)="setStatus('active')"><i class="ti ti-check"></i>{{ 'RIDE.activate' | translate }}</button>
              <button type="button" class="btn btn-secondary" *ngIf="key(x.status) === 'active'" (click)="setStatus('suspended')"><i class="ti ti-player-pause"></i>{{ 'RIDE.suspend' | translate }}</button>
              <button type="button" class="btn btn-link text-danger" *ngIf="key(x.status) !== 'ended'" (click)="setStatus('ended')">{{ 'RIDE.end' | translate }}</button>
            </div>
          </ts-card>
        </div>

        <ts-card [title]="'RIDE.driverDocs' | translate" icon="ti ti-files">
          <ts-empty *ngIf="!x.documents.length" icon="ti ti-file" [message]="'RIDE.noDocs' | translate"></ts-empty>
          <ng-container *ngFor="let doc of x.documents">
            <ng-container *ngTemplateOutlet="docRow; context: { $implicit: doc, kind: 'driver' }"></ng-container>
          </ng-container>
        </ts-card>

        <ts-card *ngFor="let v of x.vehicles" [title]="v.car + ' · ' + v.plateNo" [subtitle]="v.year + ' · ' + v.fuelType + ' · ' + v.status" icon="ti ti-car">
          <p class="ride-missing" *ngIf="v.missing.length"><i class="ti ti-alert-circle"></i>{{ 'RIDE.missing' | translate }}: {{ v.missing.join('، ') }}</p>
          <ng-container *ngFor="let doc of v.documents">
            <ng-container *ngTemplateOutlet="docRow; context: { $implicit: doc, kind: 'vehicle' }"></ng-container>
          </ng-container>
        </ts-card>

        <ts-card *ngIf="x.actions.length" [title]="'RIDE.decisions' | translate" icon="ti ti-gavel">
          <div class="ride-rows">
            <div class="ride-row" *ngFor="let a of x.actions">
              <ts-tag tone="neutral">{{ a.kind }}</ts-tag>
              <span class="ride-row__main"><span>{{ a.reason }}</span><span class="ts-muted">{{ a.at | ts: 'datetime' }}<ng-container *ngIf="a.suspendedUntil"> · {{ 'RIDE.until' | translate }} {{ a.suspendedUntil | ts: 'date' }}</ng-container></span></span>
            </div>
          </div>
        </ts-card>
      </ng-container>
    </div>

    <ng-template #docRow let-doc let-kind="kind">
      <div class="ride-row">
        <ts-pill [tone]="docTone(doc)">{{ 'RIDE.docStatus.' + key(doc.status) | translate }}</ts-pill>
        <span class="ride-row__main">
          <span class="ts-card-title">{{ doc.type }}</span>
          <span class="ts-muted">{{ doc.uploadedAt | ts: 'datetime' }}<ng-container *ngIf="doc.expiresAt"> · {{ 'RIDE.expires' | translate }} {{ doc.expiresAt | ts: 'date' }}</ng-container></span>
          <span class="text-danger" *ngIf="doc.rejectReason">{{ doc.rejectReason }}</span>
        </span>
        <span class="ride-row__actions">
          <button type="button" class="btn btn-secondary btn-sm" (click)="open(kind, doc)"><i class="ti ti-eye"></i>{{ 'RIDE.view' | translate }}</button>
          <ng-container *ngIf="can(P.driversApprove) && key(doc.status) !== 'accepted'">
            <button type="button" class="btn btn-primary btn-sm" (click)="review(kind, doc, true)">{{ 'RIDE.accept' | translate }}</button>
            <button type="button" class="btn btn-link text-danger btn-sm" (click)="review(kind, doc, false)">{{ 'RIDE.reject' | translate }}</button>
          </ng-container>
        </span>
      </div>
    </ng-template>
  `,
  styleUrls: ['./ride.component.scss']
})
export class RideDriverComponent extends RideScreen implements OnInit {
  readonly P = RIDE_P;
  readonly key = key;
  private readonly route = inject(ActivatedRoute);
  f: DriverFileView | null = null;
  error: unknown = null;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      this.f = await firstValueFrom(this.api.driver(Number(this.route.snapshot.paramMap.get('id'))));
      this.error = null;
    } catch (e) {
      this.error = e;
    }
  }

  docTone(d: DocView): Tone {
    const s = key(d.status);
    return s === 'accepted' ? 'ok' : s === 'rejected' ? 'danger' : s === 'expired' ? 'cancelled' : 'pending';
  }

  /** The paper opens in a new tab (fetched with the sign-in token). */
  async open(kind: 'driver' | 'vehicle', d: DocView): Promise<void> {
    try {
      const blob = await firstValueFrom(this.api.document(kind, d.id));
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      this.text.showError(e);
    }
  }

  async review(kind: 'driver' | 'vehicle', d: DocView, accept: boolean): Promise<void> {
    let reason: string | null = null;
    let expires: string | null = null;
    if (accept) {
      // The expiry date of a licence or an insurance, when the paper has one (yyyy-mm-dd); empty: none
      expires = await this.dialogs.ask({ title: this.text.tr('RIDE.acceptTitle', { type: d.type }), label: this.text.tr('RIDE.expiresHint'), required: false });
      if (expires === null) return;
      expires = expires.trim() || null;
    } else {
      reason = await this.dialogs.ask({ title: this.text.tr('RIDE.rejectTitle', { type: d.type }), label: this.text.tr('RIDE.rejectReason'), required: true, lines: 2 });
      if (!reason) return;
    }
    if (await this.act(() => firstValueFrom(this.api.review(kind, d.id, accept, reason, expires)))) void this.load();
  }

  async setStatus(name: 'active' | 'suspended' | 'ended'): Promise<void> {
    const x = this.f;
    if (!x) return;
    const reason = await this.dialogs.ask({ title: this.text.tr('RIDE.statusTo', { status: this.driverStatus(name) }), label: this.text.tr('RIDE.reason'), required: true, lines: 2 });
    if (!reason) return;
    if (await this.act(() => firstValueFrom(this.api.setStatus(x.driverId, DRIVER_STATUS_NO[name], reason)))) void this.load();
  }
}

/** /a/ride/safety: the safety center. SOS, long stops, off-route rides: take one, call, and close it with a note. */
@Component({
  selector: 'ts-ride-safety',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'RIDE.safetyCenter' | translate" [subtitle]="updated ? ('RIDE.updatedAt' | translate: { time: (updated | ts: 'time') }) : null" [back]="false">
        <button type="button" class="ts-icon-btn" (click)="load()" [attr.aria-label]="'APP.retry' | translate"><i class="ti ti-refresh"></i></button>
      </ts-appbar>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ts-loading *ngIf="!events && !error"></ts-loading>
      <ts-empty *ngIf="events && !events.length" icon="ti ti-shield-check" [message]="'RIDE.noSafety' | translate"></ts-empty>
      <div class="ride-list">
        <div class="ts-list-card ride-safety" *ngFor="let e of events" [class.ride-safety--sos]="key(e.kind) === 'sos'">
          <div class="ride-safety__head">
            <ts-pill [tone]="key(e.kind) === 'sos' ? 'danger' : 'pending'">{{ 'RIDE.safetyKind.' + key(e.kind) | translate }}</ts-pill>
            <ts-pill [tone]="key(e.status) === 'escalated' ? 'danger' : key(e.status) === 'handling' ? 'info' : 'pending'">{{ 'RIDE.safetyStatus.' + key(e.status) | translate }}</ts-pill>
            <a [routerLink]="['/a/ride/rides', e.rideId]" class="ts-card-title">{{ e.rideCode }}</a>
            <span class="ts-muted">{{ e.createdAt | ts: 'time' }} · {{ 'RIDE.raisedBy.' + key(e.raisedBy) | translate }}</span>
          </div>
          <div class="ride-safety__body">
            <span *ngIf="e.customerReply"><i class="ti ti-message"></i>{{ 'RIDE.reply.' + key(e.customerReply) | translate }}</span>
            <span *ngIf="e.customerName"><i class="ti ti-user"></i>{{ e.customerName }} · <span class="ts-num" dir="ltr">{{ e.customerPhone }}</span></span>
            <span *ngIf="e.driverName"><i class="ti ti-steering-wheel"></i>{{ e.driverName }} · <span class="ts-num" dir="ltr">{{ e.driverPhone }}</span> · {{ e.plateNo }}</span>
            <a *ngIf="e.carNow || e.place" [href]="mapLink(e.carNow ?? e.place)" target="_blank" rel="noopener"><i class="ti ti-map-pin"></i>{{ 'RIDE.whereNow' | translate }}</a>
          </div>
          <div class="ride-actions" *ngIf="can(P.safetyHandle)">
            <button type="button" class="btn btn-primary btn-sm" *ngIf="!e.assignedUserId" (click)="take(e)"><i class="ti ti-hand-grab"></i>{{ 'RIDE.take' | translate }}</button>
            <button type="button" class="btn btn-secondary btn-sm" (click)="close(e)"><i class="ti ti-check"></i>{{ 'RIDE.close' | translate }}</button>
          </div>
        </div>
      </div>
    </div>
  `,
  styleUrls: ['./ride.component.scss']
})
export class RideSafetyComponent extends RideScreen implements OnInit, OnDestroy {
  readonly P = RIDE_P;
  readonly key = key;
  events: SafetyEventView[] | null = null;
  error: unknown = null;
  updated: Date | null = null;
  private timer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    void this.load();
    this.timer = setInterval(() => void this.load(true), 10_000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  async load(quiet = false): Promise<void> {
    try {
      const list = await firstValueFrom(this.api.safety());
      // SOS first, then the oldest
      this.events = [...list].sort((a, b) => Number(key(b.kind) === 'sos') - Number(key(a.kind) === 'sos') || a.createdAt.localeCompare(b.createdAt));
      this.error = null;
      this.updated = new Date();
    } catch (e) {
      if (!quiet || !this.events) this.error = e;
    }
  }

  async take(e: SafetyEventView): Promise<void> {
    if (await this.act(() => firstValueFrom(this.api.take(e.id)), this.text.tr('RIDE.taken'))) void this.load();
  }

  async close(e: SafetyEventView): Promise<void> {
    const note = await this.dialogs.ask({ title: this.text.tr('RIDE.closeTitle', { code: e.rideCode }), label: this.text.tr('RIDE.closeNote'), required: true, lines: 3 });
    if (!note) return;
    if (await this.act(() => firstValueFrom(this.api.closeSafety(e.id, note)), this.text.tr('RIDE.closed'))) void this.load();
  }
}

