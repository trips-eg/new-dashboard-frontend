import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { KIT } from '../../ui/kit';
import { ChipBarComponent, ChipItem } from '../../ui/lists';
import { SwitchRowComponent } from '../../ui/controls';
import { StaffDialogs } from '../../ui/dialogs';
import { FieldComponent } from '../../forms/form-kit';
import { fmtNum, fmtTime, latinDigits, parseAmount, parseDate } from '../../core/format';
import { Branch, DeliveryPeriod, DeliverySettings, PAUSE_MINUTES, PauseFor, minutesOf, pastMidnight } from './delivery-api';
import { RD_UI, RdScreen, dayNames, daysLabel } from './delivery-ui';

const PAUSES: PauseFor[] = ['30m', '1h', '2h', 'tomorrow', 'manual'];
const PAUSE_KEY: Record<PauseFor, string> = {
  '30m': 'RD.pauseHalfHour',
  '1h': 'RD.pauseHour',
  '2h': 'RD.pauseTwoHours',
  tomorrow: 'RD.pauseTomorrow',
  manual: 'RD.pauseManual'
};

/** A number as the field shows it at first (fmtPlainNum: no thousands separator, no trailing zeros). */
const plain = (v: number | null | undefined): string => (v == null ? '' : String(Math.round(v * 100) / 100));

/**
 * ز «إعدادات التوصيل» of a branch (Trips Partners' DeliverySettingsScreen, 10 Dec 2026): taking orders and the pause,
 * the minimum order (delivery and pickup), the extra minutes for delays, free delivery from an amount (every area or
 * some), and the delivery hours as periods (which can differ from the opening hours). The Trips team and the vendor
 * (the owner) edit all of it, as the app's owner does.
 */
@Component({
  selector: 'ts-rd-settings',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...RD_UI, ChipBarComponent, SwitchRowComponent, FieldComponent],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.deliverySettings' | translate" [subtitle]="join(restaurantName, branch?.name)"></ts-appbar>

      <ts-loading *ngIf="!s && loading"></ts-loading>
      <ts-error *ngIf="!s && !loading && error" [error]="error" (retry)="load()"></ts-error>

      <ng-container *ngIf="s">
        <!-- Taking orders and the pause -->
        <ts-rd-step
          icon="ti ti-building-store"
          [color]="s.acceptingOrders ? 'var(--ts-ok-fg)' : 'var(--ts-danger)'"
          [bg]="s.acceptingOrders ? 'var(--ts-ok-bg)' : 'var(--ts-danger-soft)'"
          [title]="'RD.takingOrders' | translate"
          [subtitle]="'RD.takingOrdersHint' | translate"
        >
          <div class="rd-set-state">
            <i
              class="ti"
              [class.ti-circle-check-filled]="s.acceptingOrders"
              [class.ti-player-pause-filled]="!s.acceptingOrders"
              [style.color]="s.acceptingOrders ? 'var(--ts-ok-fg)' : 'var(--ts-danger)'"
              aria-hidden="true"
            ></i>
            <strong>{{ stateLine }}</strong>
          </div>
          <ng-container *ngIf="s.acceptingOrders">
            <div class="rd-set-label">{{ 'RD.pauseFor' | translate }}</div>
            <ts-chipbar [wrap]="true" [items]="pauseItems" [selected]="[pause]" (tap)="pause = $any($event)"></ts-chipbar>
          </ng-container>
          <ts-rd-note>{{ 'RD.pauseNote' | translate: { back: pauseBack } }}</ts-rd-note>
          <button *ngIf="s.acceptingOrders" type="button" class="btn btn-outline-danger ts-wide-btn" [disabled]="pausing" (click)="pauseNow()">
            <i *ngIf="pausing" class="pi pi-spin pi-spinner"></i><i *ngIf="!pausing" class="ti ti-player-pause"></i>
            {{ 'RD.pauseButton' | translate: { time: (pauseKey(pause) | translate) } }}
          </button>
          <button *ngIf="!s.acceptingOrders" type="button" class="btn btn-primary ts-wide-btn" [disabled]="pausing" (click)="pauseNow()">
            <i *ngIf="pausing" class="pi pi-spin pi-spinner"></i><i *ngIf="!pausing" class="ti ti-player-play"></i>
            {{ 'RD.resumeOrders' | translate }}
          </button>
        </ts-rd-step>

        <!-- Minimum order -->
        <ts-rd-step icon="ti ti-basket" [title]="'RD.minOrder' | translate" [subtitle]="'RD.minOrderHint' | translate">
          <div class="ts-two">
            <ts-field
              name="minOrderDelivery"
              [label]="'RD.forDelivery' | translate"
              [number]="true"
              [suffix]="currency"
              [value]="minDelivery"
              (valueChange)="minDelivery = $event; set({ minDelivery: amount($event) ?? 0 })"
            ></ts-field>
            <ts-field
              name="minOrderPickup"
              [label]="'RD.forPickup' | translate"
              [number]="true"
              [suffix]="currency"
              [value]="minPickup"
              (valueChange)="minPickup = $event; set({ minPickup: amount($event) ?? 0 })"
            ></ts-field>
          </div>
          <p class="rd-set-caption">{{ 'RD.minOrderNote' | translate }}</p>
        </ts-rd-step>

        <!-- Extra minutes for delays (10 Dec 2026) -->
        <ts-rd-step icon="ti ti-clock-plus" [title]="'RD.extraTitle' | translate" [subtitle]="'RD.extraHint' | translate">
          <ts-field
            name="deliveryExtraMinutes"
            [label]="'RD.extraField' | translate"
            [hint]="'RD.extraEmpty' | translate"
            [number]="true"
            [suffix]="'RD.minutesSuffix' | translate"
            [value]="extra"
            (valueChange)="extra = $event; set({ extraMinutes: whole($event) })"
          ></ts-field>
          <ts-rd-note tone="neutral">{{ 'RD.extraExample' | translate }}</ts-rd-note>
        </ts-rd-step>

        <!-- Free delivery -->
        <ts-rd-step icon="ti ti-gift" color="var(--ts-ok-fg)" bg="var(--ts-ok-bg)" [title]="'RD.freeDelivery' | translate" [subtitle]="'RD.freeDeliveryHint' | translate">
          <ts-switch-row [title]="'RD.freeDelivery' | translate" [value]="s.freeDelivery" (valueChange)="set({ freeDelivery: $event })"></ts-switch-row>
          <ng-container *ngIf="s.freeDelivery">
            <ts-field
              name="freeDeliveryAbove"
              [label]="'RD.freeFrom' | translate"
              [number]="true"
              [suffix]="currency"
              [value]="freeFrom"
              (valueChange)="freeFrom = $event; set({ freeFrom: amount($event) })"
            ></ts-field>
            <div class="rd-set-label">{{ 'RD.inAreas' | translate }}</div>
            <ts-chipbar [wrap]="true" [items]="areaItems" [selected]="areasSelected" (tap)="tapArea($event)"></ts-chipbar>
            <p class="rd-set-caption">{{ 'RD.freeNote' | translate }}</p>
          </ng-container>
        </ts-rd-step>

        <!-- Delivery hours -->
        <ts-rd-step icon="ti ti-clock" color="var(--ts-pend-ink)" bg="var(--ts-pend-bg)" [title]="'RD.deliveryHours' | translate" [subtitle]="'RD.deliveryHoursHint' | translate">
          <div class="rd-period" *ngFor="let p of s.periods; let i = index">
            <div class="ts-spread">
              <strong class="ts-grow">{{ daysText(p.days) }}</strong>
              <button
                *ngIf="s.periods.length > 1"
                type="button"
                class="ts-icon-btn rd-period__remove"
                (click)="removePeriod(i)"
                [attr.aria-label]="'APP.delete' | translate"
                [title]="'APP.delete' | translate"
              >
                <i class="ti ti-trash"></i>
              </button>
            </div>
            <ts-chipbar [wrap]="true" [items]="dayItems" [selected]="daysSelected(p)" (tap)="toggleDay(i, $event)"></ts-chipbar>
            <ts-tag *ngIf="isPastMidnight(p)" tone="info" icon="ti ti-moon">{{ 'RD.pastMidnight' | translate }}</ts-tag>
            <div class="ts-two">
              <ts-rd-time [label]="'RD.from' | translate" [value]="p.from" (valueChange)="setPeriod(i, { from: $event })"></ts-rd-time>
              <ts-rd-time [label]="'RD.to' | translate" [value]="p.to" (valueChange)="setPeriod(i, { to: $event })"></ts-rd-time>
            </div>
          </div>
          <div class="rd-set-buttons">
            <button type="button" class="btn btn-secondary" (click)="addPeriod()"><i class="ti ti-plus"></i>{{ 'RD.anotherPeriod' | translate }}</button>
            <button type="button" class="btn btn-secondary" [disabled]="!s.periods.length" (click)="sameHoursAllDays()">
              <i class="ti ti-calendar-repeat"></i>{{ 'RD.sameHoursAllDays' | translate }}
            </button>
          </div>
          <p class="rd-set-caption">{{ 'RD.outsideHoursNote' | translate }}</p>
        </ts-rd-step>

        <div class="ts-sticky-foot">
          <p *ngIf="formError" class="ts-form-error" role="alert"><i class="ti ti-alert-circle"></i>{{ formError }}</p>
          <button type="button" class="btn btn-primary ts-wide-btn" [disabled]="busy" (click)="save()">
            <i *ngIf="busy" class="pi pi-spin pi-spinner"></i><i *ngIf="!busy" class="ti ti-check"></i>{{ 'APP.save' | translate }}
          </button>
          <button type="button" class="btn btn-secondary ts-wide-btn rd-set-copy" [disabled]="copying || busy" (click)="copy()">
            <i *ngIf="copying" class="pi pi-spin pi-spinner"></i><i *ngIf="!copying" class="ti ti-copy"></i>{{ 'RD.sameSettingsAll' | translate }}
          </button>
        </div>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .rd-set-state { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
      .rd-set-state i { font-size: 22px; }
      .rd-set-label { font-size: 13px; font-weight: 600; color: var(--ts-ink-muted); margin: 6px 0; }
      .rd-set-caption { font-size: 12px; color: var(--ts-ink-faint); margin: 6px 0 0; }
      .rd-period { margin-bottom: 10px; padding: 8px 12px 4px; border-radius: 12px; background: var(--ts-subtle); border: 1px solid var(--ts-line); }
      .rd-period ts-tag { display: inline-block; margin: 6px 0 2px; }
      .rd-period__remove { color: var(--ts-danger-ink); }
      .rd-set-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
      .rd-set-buttons .btn { flex: 1 1 200px; }
      .rd-set-copy { margin-top: 8px; }
      .ts-wide-btn + ts-rd-note, ts-rd-note + .ts-wide-btn { display: block; margin-top: 10px; }
    `
  ]
})
export class RdDeliverySettingsComponent extends RdScreen implements OnInit {
  private readonly dialogs = inject(StaffDialogs);

  s: DeliverySettings | null = null;
  branch: Branch | null = null;
  loading = true;
  error: unknown = null;
  busy = false;
  pausing = false;
  copying = false;
  formError: string | null = null;
  pause: PauseFor = '1h';
  /** The money and minutes fields as typed (the app's TripsField keeps its text; the number goes to [s]). */
  minDelivery = '';
  minPickup = '';
  freeFrom = '';
  extra = '';

  readonly pauseItems: ChipItem[] = PAUSES.map((p) => ({ key: p, label: this.text.tr(PAUSE_KEY[p]) }));
  readonly dayItems: ChipItem[] = dayNames(this.text).map((label, i) => ({ key: String(i), label }));

  ngOnInit(): void {
    this.load();
    this.subs.add(
      this.api.branches(this.rid).subscribe({
        next: (list) => (this.branch = list.find((b) => b.id === this.branchId) ?? null),
        error: () => (this.branch = null)
      })
    );
  }

  load(): void {
    this.loading = true;
    this.error = null;
    this.subs.add(
      this.api.settings(this.rid, this.branchId).subscribe({
        next: (s) => {
          this.loading = false;
          this.s = s;
          this.setAreas(s.areaNames);
          this.minDelivery = plain(s.minDelivery);
          this.minPickup = plain(s.minPickup);
          this.freeFrom = plain(s.freeFrom);
          this.extra = s.extraMinutes == null ? '' : String(s.extraMinutes);
        },
        error: (e) => {
          this.loading = false;
          this.error = e;
        }
      })
    );
  }

  /** «ج.م» or «ر.س» by the branch's market. */
  get currency(): string {
    if (this.branch?.market === 'SaudiArabia') return this.text.arabic ? 'ر.س' : 'SAR';
    return this.text.tr('RD.rsCurrency');
  }

  amount(v: string): number | null {
    return v.trim() ? parseAmount(v) : null;
  }

  /** int.tryParse: a whole number, else none (the server's default). */
  whole(v: string): number | null {
    const t = latinDigits(v ?? '').trim();
    return /^-?\d+$/.test(t) ? +t : null;
  }

  set(patch: Partial<DeliverySettings>): void {
    if (!this.s) return;
    this.s = { ...this.s, ...patch };
    this.formError = null;
  }

  pauseKey(p: PauseFor): string {
    return PAUSE_KEY[p];
  }

  get stateLine(): string {
    const s = this.s!;
    if (s.acceptingOrders) return this.text.tr('RD.branchTakingOrders');
    if (s.pausedUntil == null) return this.text.tr('RD.pausedTillBack');
    return this.text.tr('RD.pausedUntil', { time: fmtTime(s.pausedUntil, this.text.arabic) });
  }

  /**
   * What the customer reads after «مش بياخد طلبات دلوقتي»: the real time it comes back. While paused, the time the
   * server keeps (not the chip still picked on the screen).
   */
  get pauseBack(): string {
    const s = this.s;
    if (s && !s.acceptingOrders) {
      const until = parseDate(s.pausedUntil);
      if (s.pausedManually || !until) return this.text.tr('RD.pauseBackManual');
      return until.toDateString() === new Date().toDateString()
        ? this.text.tr('RD.pauseBackAt', { time: fmtTime(until, this.text.arabic) })
        : this.text.tr('RD.pauseBackTomorrow');
    }
    const m = PAUSE_MINUTES[this.pause];
    if (m != null) return this.text.tr('RD.pauseBackAt', { time: fmtTime(new Date(Date.now() + m * 60000), this.text.arabic) });
    return this.text.tr(this.pause === 'tomorrow' ? 'RD.pauseBackTomorrow' : 'RD.pauseBackManual');
  }

  pauseNow(): void {
    const now = this.s;
    if (!now || this.pausing) return;
    this.pausing = true;
    const call = now.acceptingOrders ? this.api.pause(this.rid, this.branchId, this.pause) : this.api.resume(this.rid, this.branchId);
    this.subs.add(
      call.subscribe({
        next: (r) => {
          this.pausing = false;
          this.s = { ...this.s!, acceptingOrders: r.acceptingOrders, pausedUntil: r.pausedUntil, pausedManually: r.pausedManually };
          this.text.showDone(this.text.tr(r.acceptingOrders ? 'RD.ordersBack' : 'RD.ordersPaused'));
        },
        error: (e) => {
          this.pausing = false;
          this.text.showError(e);
        }
      })
    );
  }

  // ---------------- free delivery areas ----------------

  /** «كل المناطق» and the branch's areas (kept, so the chips aren't drawn again on every check). */
  areaItems: ChipItem[] = [];

  private setAreas(names: string[]): void {
    this.areaItems = [{ key: '*', label: this.text.tr('RD.allAreas') }, ...names.map((a) => ({ key: a, label: a }))];
  }

  get areasSelected(): string[] {
    return this.s?.freeAllAreas ? ['*'] : (this.s?.freeAreas ?? []);
  }

  tapArea(k: string): void {
    const s = this.s!;
    if (k === '*') return this.set({ freeAllAreas: true, freeAreas: [] });
    const set = new Set(s.freeAreas);
    if (set.has(k)) set.delete(k);
    else set.add(k);
    this.set({ freeAllAreas: set.size === 0, freeAreas: [...set] });
  }

  // ---------------- delivery hours ----------------

  daysText(days: number[]): string {
    return daysLabel(this.text, days);
  }

  daysSelected(p: DeliveryPeriod): string[] {
    return p.days.map(String);
  }

  isPastMidnight(p: DeliveryPeriod): boolean {
    return minutesOf(p.from) != null && minutesOf(p.to) != null && pastMidnight(p);
  }

  setPeriod(i: number, patch: Partial<DeliveryPeriod>): void {
    const periods = [...this.s!.periods];
    periods[i] = { ...periods[i], ...patch };
    this.set({ periods });
  }

  toggleDay(i: number, key: string): void {
    const d = +key;
    const days = this.s!.periods[i].days;
    this.setPeriod(i, { days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b) });
  }

  removePeriod(i: number): void {
    this.set({ periods: this.s!.periods.filter((_, j) => j !== i) });
  }

  /** «فترة تانية»: the days no period has yet, 12:00 to 00:00. */
  addPeriod(): void {
    const used = new Set(this.s!.periods.flatMap((p) => p.days));
    const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => !used.has(d));
    this.set({ periods: [...this.s!.periods, { days, from: '12:00', to: '00:00' }] });
  }

  /** «نفس المواعيد لكل الأيام»: the first period's hours, every day. */
  sameHoursAllDays(): void {
    const first = this.s!.periods[0];
    if (!first) return;
    this.set({ periods: [{ ...first, days: [0, 1, 2, 3, 4, 5, 6] }] });
  }

  // ---------------- save and copy ----------------

  private check(s: DeliverySettings): string | null {
    if (s.minDelivery < 0 || s.minPickup < 0) return this.text.tr('RD.errMin');
    if ((s.extraMinutes ?? 0) < 0 || (s.extraMinutes ?? 0) > 180) return this.text.tr('RD.errExtraMinutes');
    if (s.freeDelivery && !s.freeAllAreas && !s.freeAreas.length) return this.text.tr('RD.errFreeAreas');
    for (const p of s.periods) {
      if (!p.days.length) return this.text.tr('RD.errPeriodDays');
      if (minutesOf(p.from) == null || minutesOf(p.to) == null) return this.text.tr('RD.errPeriodTime');
    }
    const seen = new Set<number>();
    const names = dayNames(this.text);
    for (const p of s.periods) {
      for (const d of p.days) {
        if (seen.has(d)) return this.text.tr('RD.errPeriodTwice', { day: names[d] });
        seen.add(d);
      }
    }
    return null;
  }

  save(): void {
    const s = this.s;
    if (!s || this.busy) return;
    this.formError = this.check(s);
    if (this.formError) return;
    this.busy = true;
    this.subs.add(
      this.api.saveSettings(this.rid, this.branchId, s).subscribe({
        next: (saved) => {
          this.busy = false;
          this.s = { ...saved, areaNames: saved.areaNames.length ? saved.areaNames : s.areaNames, acceptingOrders: this.s!.acceptingOrders, pausedUntil: this.s!.pausedUntil, pausedManually: this.s!.pausedManually };
          this.setAreas(saved.areaNames.length ? saved.areaNames : s.areaNames);
          this.text.showDone(this.text.tr('RD.settingsSaved'));
        },
        error: (e) => {
          this.busy = false;
          this.text.showError(e);
        }
      })
    );
  }

  /** «نفس الإعدادات لباقي الفروع»: saves this branch's settings, then copies them to every other branch. */
  async copy(): Promise<void> {
    const s = this.s;
    if (!s || this.copying) return;
    this.formError = this.check(s);
    if (this.formError) return;
    const ok = await this.dialogs.confirm({
      title: this.text.tr('RD.sameSettingsAll'),
      message: this.text.tr('RD.sameSettingsAllQ'),
      confirm: this.text.tr('RD.copy')
    });
    if (!ok) return;
    this.copying = true;
    this.subs.add(
      this.api.saveSettings(this.rid, this.branchId, s).subscribe({
        next: () =>
          this.subs.add(
            this.api.copySettingsToAll(this.rid, this.branchId).subscribe({
              next: (n) => {
                this.copying = false;
                this.text.showDone(this.text.tr('RD.copiedTo', { n: fmtNum(n) }));
              },
              error: (e) => {
                this.copying = false;
                this.text.showError(e);
              }
            })
          ),
        error: (e) => {
          this.copying = false;
          this.text.showError(e);
        }
      })
    );
  }
}
