import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { KIT } from '../ui/kit';
import { SheetComponent } from '../ui/dialogs';
import { Tone } from '../core/enums';
import { RIDE_P, RideScreen } from './ride.component';
import {
  DEPOSIT_METHOD,
  REFUND_APPROVAL_OVER,
  SETTLEMENT_STATUS_NO,
  SettlementView,
  StaffDriverRow,
  TICKET_ACTION,
  TICKET_STATUS_NO,
  TicketActionView,
  TicketView,
  key
} from './ride-api';

const TICKET_TONE: Record<string, Tone> = { new: 'pending', inprogress: 'info', waitingcustomer: 'gold', resolved: 'ok' };

/** yyyy-mm-dd of a date, in the browser's day. */
function day(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Last week, Saturday to Friday (the Egyptian week the partners are paid by). */
export function lastWeek(today = new Date()): { from: string; to: string } {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const sinceSaturday = (t.getDay() + 1) % 7;
  const thisSaturday = new Date(t);
  thisSaturday.setDate(t.getDate() - sinceSaturday);
  const from = new Date(thisSaturday);
  from.setDate(thisSaturday.getDate() - 7);
  const to = new Date(thisSaturday);
  to.setDate(thisSaturday.getDate() - 1);
  return { from: day(from), to: day(to) };
}

/** /a/ride/support: rider complaints and requests. Reply, add a note, refund to the wallet, waive a fee, resolve. */
@Component({
  selector: 'ts-ride-support',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, SheetComponent, ...KIT],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'RIDE.support' | translate" [back]="false"></ts-appbar>
      <div class="ride-tabs" role="tablist">
        <button type="button" role="tab" *ngFor="let s of statuses" [attr.aria-selected]="status === s.no" [class.on]="status === s.no" (click)="show(s.no)">
          {{ 'RIDE.ticketStatus.' + key(s.name) | translate }}
        </button>
      </div>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ts-loading *ngIf="loading && !tickets.length"></ts-loading>
      <ts-empty *ngIf="!loading && !error && !tickets.length" icon="ti ti-lifebuoy" [message]="'RIDE.noTickets' | translate"></ts-empty>

      <div class="ride-card-box" *ngIf="pendingRefunds().length && can(P.refund)">
        <ts-card [title]="'RIDE.refundsToApprove' | translate" icon="ti ti-cash" iconColor="var(--ts-gold, #A15C00)">
          <div class="ride-rows">
            <div class="ride-row" *ngFor="let p of pendingRefunds()">
              <span class="ride-row__main">
                <span class="ts-card-title">#{{ p.ticket.id }} · {{ 'RIDE.ticketType.' + key(p.ticket.type) | translate }}</span>
                <span class="ts-muted">{{ p.action.text }} · {{ p.action.createdAt | ts: 'datetime' }}</span>
              </span>
              <strong class="ts-num">{{ p.action.amount | ts: 'money2' }}</strong>
              <button type="button" class="btn btn-primary btn-sm" (click)="approve(p.action)">{{ 'RIDE.approve' | translate }}</button>
            </div>
          </div>
        </ts-card>
      </div>

      <div class="ride-list">
        <button type="button" class="ts-list-card ride-card ride-ticket" *ngFor="let t of tickets" (click)="open(t)">
          <ts-pill [tone]="ticketTone(t.status)">{{ 'RIDE.ticketStatus.' + key(t.status) | translate }}</ts-pill>
          <span class="ts-card-row__main">
            <span class="ts-card-title">#{{ t.id }} · {{ 'RIDE.ticketType.' + key(t.type) | translate }}</span>
            <span class="ts-muted ride-clip">{{ t.text }}</span>
          </span>
          <ts-tag *ngIf="t.overdue" tone="danger" icon="ti ti-clock-exclamation">{{ 'RIDE.overdue' | translate }}</ts-tag>
          <span class="ts-muted">{{ 'RIDE.due' | translate }} {{ t.dueAt | ts: 'datetime' }}</span>
        </button>
      </div>
    </div>

    <ts-sheet [open]="!!current" (openChange)="current = null" [wide]="true" [title]="current ? '#' + current.id + ' · ' + ('RIDE.ticketType.' + key(current.type) | translate) : ''" [footer]="false">
      <ng-container *ngIf="current as t">
        <p class="ride-ticket-text">{{ t.text }}</p>
        <a *ngIf="t.rideId" class="btn btn-link" [routerLink]="['/a/ride/rides', t.rideId]" (click)="current = null">{{ 'RIDE.openRide' | translate }}</a>
        <ts-info *ngIf="t.lostItem" [label]="'RIDE.lostItem' | translate" [value]="lostText(t)" [numeric]="false"></ts-info>
        <ts-info *ngIf="t.resolution" [label]="'RIDE.resolution' | translate" [value]="t.resolution" [numeric]="false"></ts-info>

        <h3 class="ride-h3">{{ 'RIDE.history' | translate }}</h3>
        <ol class="ride-steps">
          <li *ngFor="let a of t.actions">
            <ts-tag [tone]="a.kind === 'refund' ? (a.approved ? 'ok' : 'gold') : 'neutral'">{{ 'RIDE.action.' + key(a.kind) | translate }}</ts-tag>
            <span *ngIf="a.amount" class="ts-num">{{ a.amount | ts: 'money2' }}</span>
            <span>{{ a.text }}</span>
            <span class="ts-muted">{{ a.createdAt | ts: 'datetime' }}</span>
            <span class="ts-muted" *ngIf="a.kind === 'refund' && !a.approved">{{ 'RIDE.waitsApproval' | translate }}</span>
          </li>
        </ol>

        <div class="ride-form" *ngIf="can(P.supportHandle) && key(t.status) !== 'resolved'">
          <div class="ride-tabs" role="tablist">
            <button type="button" role="tab" *ngFor="let k of kinds" [class.on]="kind === k.no" [attr.aria-selected]="kind === k.no" (click)="kind = k.no">{{ k.label | translate }}</button>
          </div>
          <label class="ts-field" *ngIf="kind === A.refund">
            <span>{{ 'RIDE.amount' | translate }}</span>
            <input class="form-control" type="number" min="1" step="1" [(ngModel)]="amount" />
            <small class="ts-muted" *ngIf="(amount ?? 0) > refundOver">{{ 'RIDE.refundNeedsApproval' | translate: { n: refundOver } }}</small>
          </label>
          <label class="ts-field">
            <span>{{ (kind === A.reply ? 'RIDE.replyText' : kind === A.statusChange ? 'RIDE.resolutionText' : 'RIDE.noteText') | translate }}</span>
            <textarea class="form-control" rows="3" [(ngModel)]="note"></textarea>
          </label>
          <button type="button" class="btn btn-primary" [disabled]="busy" (click)="send(t)">{{ 'RIDE.send' | translate }}</button>
        </div>
      </ng-container>
    </ts-sheet>
  `,
  styleUrls: ['./ride.component.scss']
})
export class RideSupportComponent extends RideScreen implements OnInit {
  readonly P = RIDE_P;
  readonly A = TICKET_ACTION;
  readonly key = key;
  readonly refundOver = REFUND_APPROVAL_OVER;
  readonly statuses = Object.entries(TICKET_STATUS_NO).map(([name, no]) => ({ name, no }));
  readonly kinds = [
    { no: TICKET_ACTION.reply, label: 'RIDE.action.reply' },
    { no: TICKET_ACTION.note, label: 'RIDE.action.note' },
    { no: TICKET_ACTION.refund, label: 'RIDE.action.refund' },
    { no: TICKET_ACTION.feeWaived, label: 'RIDE.action.feewaived' },
    { no: TICKET_ACTION.statusChange, label: 'RIDE.resolve' }
  ];
  status = TICKET_STATUS_NO['new'];
  tickets: TicketView[] = [];
  loading = false;
  error: unknown = null;
  current: TicketView | null = null;
  kind: number = TICKET_ACTION.reply;
  note = '';
  amount: number | null = null;
  busy = false;

  ngOnInit(): void {
    void this.load();
  }

  show(status: number): void {
    this.status = status;
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    try {
      this.tickets = await firstValueFrom(this.api.tickets(this.status));
      this.error = null;
    } catch (e) {
      this.error = e;
    }
    this.loading = false;
  }

  ticketTone(s: string): Tone {
    return TICKET_TONE[key(s)] ?? 'neutral';
  }

  /** Refunds over the limit someone else asked for, waiting for this person. */
  pendingRefunds(): { ticket: TicketView; action: TicketActionView }[] {
    return this.tickets.flatMap((t) => t.actions.filter((a) => a.kind === 'refund' && !a.approved).map((action) => ({ ticket: t, action })));
  }

  lostText(t: TicketView): string {
    const l = t.lostItem;
    if (!l) return '';
    const found = l.found == null ? this.text.tr('RIDE.lostWaiting') : l.found ? this.text.tr('RIDE.lostFound') : this.text.tr('RIDE.lostNotFound');
    return [l.item, found, l.returnPlace].filter(Boolean).join(' · ');
  }

  open(t: TicketView): void {
    this.current = t;
    this.kind = TICKET_ACTION.reply;
    this.note = '';
    this.amount = null;
  }

  async send(t: TicketView): Promise<void> {
    const text = this.note.trim();
    if (this.kind === TICKET_ACTION.refund && !(this.amount && this.amount > 0)) {
      this.text.showError(new Error(this.text.tr('RIDE.amountNeeded')));
      return;
    }
    if (this.kind !== TICKET_ACTION.refund && this.kind !== TICKET_ACTION.feeWaived && !text) {
      this.text.showError(new Error(this.text.tr('RIDE.textNeeded')));
      return;
    }
    this.busy = true;
    try {
      const updated = await firstValueFrom(this.api.ticketAction(t.id, this.kind, text || null, this.kind === TICKET_ACTION.refund ? this.amount : null));
      this.text.showDone();
      this.current = updated ?? null;
      this.note = '';
      this.amount = null;
      void this.load();
    } catch (e) {
      this.text.showError(e);
    }
    this.busy = false;
  }

  async approve(a: TicketActionView): Promise<void> {
    const ok = await this.dialogs.confirm({
      title: this.text.tr('RIDE.approveTitle'),
      message: this.text.tr('RIDE.approveMessage', { amount: a.amount }),
      confirm: this.text.tr('RIDE.approve')
    });
    if (!ok) return;
    if (await this.act(() => firstValueFrom(this.api.approveRefund(a.id)), this.text.tr('RIDE.approved'))) void this.load();
  }
}

/** /a/ride/money: the cash drivers hold (partner deposits, fleet shift hand-ins) and the weekly settlements. */
@Component({
  selector: 'ts-ride-money',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, SheetComponent, ...KIT],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'RIDE.money' | translate" [back]="false">
        <button type="button" class="btn btn-secondary btn-sm" *ngIf="can(P.financeEdit)" (click)="openHandover()"><i class="ti ti-building-bank"></i>{{ 'RIDE.shiftHandover' | translate }}</button>
      </ts-appbar>
      <div class="ride-tabs" role="tablist">
        <button type="button" role="tab" [class.on]="tab === 'cash'" [attr.aria-selected]="tab === 'cash'" (click)="show('cash')">{{ 'RIDE.cashWithDrivers' | translate }}</button>
        <button type="button" role="tab" [class.on]="tab === 'settle'" [attr.aria-selected]="tab === 'settle'" (click)="show('settle')">{{ 'RIDE.settlements' | translate }}</button>
      </div>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ts-loading *ngIf="loading"></ts-loading>

      <ng-container *ngIf="tab === 'cash' && !loading">
        <p class="ts-muted">{{ 'RIDE.cashHint' | translate }}</p>
        <ts-empty *ngIf="!holding.length && !error" icon="ti ti-cash-off" [message]="'RIDE.noCash' | translate"></ts-empty>
        <div class="ride-list">
          <div class="ts-list-card ride-card" *ngFor="let d of holding">
            <ts-avatar [name]="d.name" [size]="36"></ts-avatar>
            <span class="ts-card-row__main">
              <a class="ts-card-title" [routerLink]="['/a/ride/drivers', d.id]">{{ d.name }}</a>
              <span class="ts-muted">{{ d.phone }} · {{ 'RIDE.kind.' + key(d.kind) | translate }}</span>
            </span>
            <strong class="ts-num">{{ d.cashOwed | ts: 'money2' }}</strong>
            <button type="button" class="btn btn-primary btn-sm" *ngIf="can(P.financeEdit)" (click)="openDeposit(d)">{{ 'RIDE.receiveDeposit' | translate }}</button>
          </div>
        </div>
      </ng-container>

      <ng-container *ngIf="tab === 'settle' && !loading">
        <div class="ride-filters">
          <select class="form-select" [(ngModel)]="settleStatus" (change)="load()">
            <option *ngFor="let s of settleStatuses" [ngValue]="s.no">{{ 'RIDE.settleStatus.' + s.name | translate }}</option>
          </select>
          <ng-container *ngIf="can(P.financeEdit)">
            <input class="form-control" type="date" [(ngModel)]="from" [attr.aria-label]="'RIDE.from' | translate" />
            <input class="form-control" type="date" [(ngModel)]="to" [attr.aria-label]="'RIDE.to' | translate" />
            <button type="button" class="btn btn-secondary" [disabled]="busy" (click)="run()"><i class="ti ti-calculator"></i>{{ 'RIDE.runWeek' | translate }}</button>
            <button type="button" class="btn btn-secondary" [disabled]="busy || !settlements.length" (click)="export()"><i class="ti ti-download"></i>{{ 'RIDE.exportCsv' | translate }}</button>
          </ng-container>
        </div>
        <div class="ride-total" *ngIf="settlements.length">
          {{ 'RIDE.settleTotal' | translate: { n: settlements.length } }} <strong class="ts-num">{{ total() | ts: 'money2' }}</strong>
        </div>
        <ts-empty *ngIf="!settlements.length && !error" icon="ti ti-receipt" [message]="'RIDE.noSettlements' | translate"></ts-empty>
        <div class="ride-list">
          <div class="ts-list-card ride-card" *ngFor="let s of settlements">
            <ts-pill [tone]="key(s.status) === 'paid' ? 'ok' : key(s.status) === 'cancelled' ? 'cancelled' : 'pending'">{{ 'RIDE.settleStatus.' + key(s.status) | translate }}</ts-pill>
            <span class="ts-card-row__main">
              <a class="ts-card-title" [routerLink]="['/a/ride/drivers', s.driverId]">{{ s.driverName }}</a>
              <span class="ts-muted">{{ s.from | ts: 'date' }} – {{ s.to | ts: 'date' }} · {{ s.payoutMethod ?? ('RIDE.noPayout' | translate) }}<ng-container *ngIf="s.reference"> · {{ s.reference }}</ng-container></span>
            </span>
            <strong class="ts-num" [class.text-danger]="s.amount < 0">{{ s.amount | ts: 'money2' }}</strong>
            <button type="button" class="btn btn-primary btn-sm" *ngIf="can(P.financeEdit) && key(s.status) === 'draft'" (click)="paid(s)">{{ 'RIDE.markPaid' | translate }}</button>
          </div>
        </div>
      </ng-container>
    </div>

    <ts-sheet [open]="!!depositFor" (openChange)="depositFor = null" [title]="('RIDE.receiveDeposit' | translate) + ' · ' + (depositFor?.name ?? '')">
      <div class="ts-form" *ngIf="depositFor">
        <ts-info [label]="'RIDE.holding' | translate" [value]="depositFor.cashOwed | ts: 'money2'"></ts-info>
        <label class="ts-field"><span>{{ 'RIDE.amount' | translate }}</span><input class="form-control" type="number" min="1" step="1" [(ngModel)]="depositAmount" /></label>
        <label class="ts-field">
          <span>{{ 'RIDE.method' | translate }}</span>
          <select class="form-select" [(ngModel)]="depositMethod">
            <option *ngFor="let m of methods" [ngValue]="m.no">{{ 'RIDE.depositMethod.' + m.name | translate }}</option>
          </select>
        </label>
        <label class="ts-field"><span>{{ 'RIDE.reference' | translate }}</span><input class="form-control" [(ngModel)]="depositRef" /></label>
      </div>
      <div sheet-foot><button type="button" class="btn btn-primary" [disabled]="busy" (click)="deposit()">{{ 'RIDE.save' | translate }}</button></div>
    </ts-sheet>

    <ts-sheet [open]="handoverOpen" (openChange)="handoverOpen = false" [title]="'RIDE.shiftHandover' | translate">
      <div class="ts-form">
        <label class="ts-field">
          <span>{{ 'RIDE.shiftNo' | translate }}</span>
          <input class="form-control" type="number" min="1" [(ngModel)]="shiftId" (change)="lookup()" />
        </label>
        <ts-info *ngIf="expected != null" [label]="'RIDE.expected' | translate" [value]="expected | ts: 'money2'"></ts-info>
        <label class="ts-field"><span>{{ 'RIDE.received' | translate }}</span><input class="form-control" type="number" min="0" step="1" [(ngModel)]="received" /></label>
        <small class="text-danger" *ngIf="expected != null && received != null && received !== expected">{{ 'RIDE.shortBy' | translate: { n: expected - received } }}</small>
        <label class="ts-field"><span>{{ 'RIDE.noteText' | translate }}</span><input class="form-control" [(ngModel)]="handoverNote" /></label>
      </div>
      <div sheet-foot><button type="button" class="btn btn-primary" [disabled]="busy" (click)="handover()">{{ 'RIDE.save' | translate }}</button></div>
    </ts-sheet>
  `,
  styleUrls: ['./ride.component.scss']
})
export class RideMoneyComponent extends RideScreen implements OnInit {
  readonly P = RIDE_P;
  readonly key = key;
  readonly settleStatuses = Object.entries(SETTLEMENT_STATUS_NO).map(([name, no]) => ({ name, no }));
  readonly methods = Object.entries(DEPOSIT_METHOD).map(([name, no]) => ({ name, no }));
  tab: 'cash' | 'settle' = 'cash';
  loading = false;
  error: unknown = null;
  busy = false;
  holding: StaffDriverRow[] = [];
  settlements: SettlementView[] = [];
  settleStatus = SETTLEMENT_STATUS_NO['draft'];
  from = lastWeek().from;
  to = lastWeek().to;
  depositFor: StaffDriverRow | null = null;
  depositAmount: number | null = null;
  depositMethod = DEPOSIT_METHOD['office'];
  depositRef = '';
  handoverOpen = false;
  shiftId: number | null = null;
  expected: number | null = null;
  received: number | null = null;
  handoverNote = '';

  ngOnInit(): void {
    void this.load();
  }

  show(tab: 'cash' | 'settle'): void {
    this.tab = tab;
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    try {
      if (this.tab === 'cash') {
        // Active drivers, the first 5 pages, holding any cash: the biggest first
        const rows: StaffDriverRow[] = [];
        for (let page = 1; page <= 5; page++) {
          const p = await firstValueFrom(this.api.drivers({ status: 5, page }));
          rows.push(...p.items);
          if (rows.length >= p.total || !p.items.length) break;
        }
        this.holding = rows.filter((d) => d.cashOwed > 0).sort((a, b) => b.cashOwed - a.cashOwed);
      } else {
        this.settlements = await firstValueFrom(this.api.settlements(this.settleStatus));
      }
      this.error = null;
    } catch (e) {
      this.error = e;
    }
    this.loading = false;
  }

  total(): number {
    return Math.round(this.settlements.reduce((s, x) => s + x.amount, 0) * 100) / 100;
  }

  openDeposit(d: StaffDriverRow): void {
    this.depositFor = d;
    this.depositAmount = d.cashOwed;
    this.depositMethod = DEPOSIT_METHOD['office'];
    this.depositRef = '';
  }

  async deposit(): Promise<void> {
    const d = this.depositFor;
    if (!d || !(this.depositAmount && this.depositAmount > 0)) {
      this.text.showError(new Error(this.text.tr('RIDE.amountNeeded')));
      return;
    }
    this.busy = true;
    const ok = await this.act(() => firstValueFrom(this.api.deposit(d.id, this.depositAmount!, this.depositMethod, this.depositRef.trim() || null)));
    this.busy = false;
    if (ok) {
      this.depositFor = null;
      void this.load();
    }
  }

  openHandover(): void {
    this.handoverOpen = true;
    this.shiftId = null;
    this.expected = null;
    this.received = null;
    this.handoverNote = '';
  }

  async lookup(): Promise<void> {
    this.expected = null;
    if (!this.shiftId) return;
    try {
      this.expected = (await firstValueFrom(this.api.shiftCash(this.shiftId))).expected;
      this.received ??= this.expected;
    } catch (e) {
      this.text.showError(e);
    }
  }

  async handover(): Promise<void> {
    if (!this.shiftId || this.received == null || this.received < 0) {
      this.text.showError(new Error(this.text.tr('RIDE.shiftNeeded')));
      return;
    }
    this.busy = true;
    const ok = await this.act(() => firstValueFrom(this.api.handover(this.shiftId!, this.received!, this.handoverNote.trim() || null)));
    this.busy = false;
    if (ok) this.handoverOpen = false;
  }

  async run(): Promise<void> {
    if (!this.from || !this.to || this.from > this.to) {
      this.text.showError(new Error(this.text.tr('RIDE.datesNeeded')));
      return;
    }
    this.busy = true;
    const ok = await this.act(() => firstValueFrom(this.api.runSettlements(this.from, this.to)), this.text.tr('RIDE.weekRun'));
    this.busy = false;
    if (ok) {
      this.settleStatus = SETTLEMENT_STATUS_NO['draft'];
      void this.load();
    }
  }

  /** The bank's CSV, saved as a file. */
  async export(): Promise<void> {
    this.busy = true;
    try {
      const blob = await firstValueFrom(this.api.exportSettlements(this.settleStatus));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `trips-ride-settlements-${this.from}-${this.to}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      this.text.showError(e);
    }
    this.busy = false;
  }

  async paid(s: SettlementView): Promise<void> {
    const ref = await this.dialogs.ask({ title: this.text.tr('RIDE.paidTitle', { name: s.driverName }), label: this.text.tr('RIDE.reference'), required: true });
    if (!ref) return;
    if (await this.act(() => firstValueFrom(this.api.settlementPaid(s.id, ref.trim())))) void this.load();
  }
}
