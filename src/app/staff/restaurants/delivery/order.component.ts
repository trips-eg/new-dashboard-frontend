import { ChangeDetectionStrategy, Component, Directive, EventEmitter, Input, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subscription } from 'rxjs';
import { KIT, StaffText } from '../../ui/kit';
import { SheetComponent, StaffDialogs } from '../../ui/dialogs';
import { ApiError } from '../../core/staff-http';
import { fmtNum, fmtTime } from '../../core/format';
import { DeliveryApi, DeliveryOrder, OrderLine, ordersQuery, OrdersPage, restaurantTicketCode } from './delivery-api';
import { RD_UI, RdScreen, rdMoney } from './delivery-ui';
import { runOrderAction } from './orders.component';

/**
 * One delivery or pickup order (Trips Partners' branch_orders_screens.dart, 10 Dec 2026): ج «تفاصيل طلب التوصيل» with
 * its actions by state, ج٢ «العميل غيّر الصنف الناقص», د «المندوب: التوصيل» and the courier's orders.
 */

const mapsAt = (o: DeliveryOrder): string | null => (o.latitude != null && o.longitude != null ? `https://www.google.com/maps?q=${o.latitude},${o.longitude}` : null);

const routeTo = (o: DeliveryOrder): string | null =>
  o.latitude != null && o.longitude != null ? `https://www.google.com/maps/dir/?api=1&destination=${o.latitude},${o.longitude}&travelmode=driving` : null;

/** The order's state is over: nothing more to do on it. */
const finished = (o: DeliveryOrder): boolean => o.status === 'Completed' || o.status === 'Cancelled' || o.status === 'Refunded';

// ---------------- pieces ----------------

/** _LineRow: «2× كشري» with «مش موجود» (struck) or «البديل», and the price. */
@Component({
  selector: 'ts-rd-line-row',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ts-rd-line">
      <span class="ts-rd-line__main" [style.text-decoration]="line.missing ? 'line-through' : null" [style.color]="line.missing ? 'var(--ts-ink-faint)' : null">
        {{ line.quantity }}× {{ line.name }}
      </span>
      <ts-tag *ngIf="line.missing" tone="danger">{{ 'RD.notAvailable' | translate }}</ts-tag>
      <ts-tag *ngIf="line.isSubstitute" tone="ok">{{ 'RD.substitute' | translate }}</ts-tag>
      <span class="ts-muted ts-num">{{ num(line.price) }}</span>
    </div>
  `
})
export class RdLineRowComponent {
  @Input({ required: true }) line!: OrderLine;
  num = fmtNum;
}

/** What is collected, struck through before a missing dish or a substitute changed it. */
@Component({
  selector: 'ts-rd-cash-row',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ts-spread rd-cash-row">
      <strong class="ts-grow">{{ label }}</strong>
      <s *ngIf="order.cashBefore != null && order.cashBefore !== order.cash" class="ts-muted ts-num">{{ money(order.cashBefore) }}</s>
      <strong class="ts-num rd-cash-row__value">{{ money(order.cash) }}</strong>
    </div>
  `,
  styles: [
    `
      .rd-cash-row { gap: 8px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--ts-line-table); }
      .rd-cash-row__value { font-size: 18px; color: var(--ts-accent-text); }
    `
  ]
})
export class RdCashRowComponent {
  private readonly text = inject(StaffText);
  @Input({ required: true }) order!: DeliveryOrder;
  @Input() label = '';
  money(v: number | null): string {
    return rdMoney(v, this.text.arabic, this.order.currency);
  }
}

/**
 * «سلّم الطلب للعميل»: the cash to take and the code on the customer's ticket (10 Dec 2026, the owner: the cashier
 * types the code; no hand-over without it). A wrong code (422 TICKET_CODE_WRONG) stays on the field.
 */
@Component({
  selector: 'ts-rd-hand-over',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, SheetComponent],
  template: `
    <ts-sheet [open]="true" [title]="'RD.handOver' | translate" (openChange)="!busy && closed.emit()">
      <p style="margin-top: 0">{{ 'RD.handOverQ' | translate: { cash: cash } }}</p>
      <label class="ts-field">
        <span>{{ 'RD.handOverCode' | translate }}</span>
        <input
          class="form-control"
          dir="ltr"
          autocomplete="off"
          [placeholder]="'RD.handOverCodeHint' | translate"
          [(ngModel)]="code"
          (ngModelChange)="error = null"
          (keydown.enter)="send()"
          [class.is-invalid]="!!error"
        />
        <small class="err" *ngIf="error">{{ error }}</small>
      </label>
      <p class="ts-muted" style="font-size: 12px">{{ 'RD.handOverCodeWhere' | translate }}</p>
      <div sheet-foot class="ts-wide-row">
        <button type="button" class="btn btn-secondary" [disabled]="busy" (click)="closed.emit()">{{ 'APP.cancel' | translate }}</button>
        <button type="button" class="btn btn-primary" [disabled]="busy" (click)="send()">
          <i *ngIf="busy" class="pi pi-spin pi-spinner"></i>{{ 'RD.delivered' | translate }}
        </button>
      </div>
    </ts-sheet>
  `
})
export class RdHandOverComponent {
  private readonly api = inject(DeliveryApi);
  private readonly text = inject(StaffText);
  @Input({ required: true }) order!: DeliveryOrder;
  @Output() done = new EventEmitter<DeliveryOrder>();
  @Output() closed = new EventEmitter<void>();
  code = '';
  error: string | null = null;
  busy = false;

  get cash(): string {
    return rdMoney(this.order.cash, this.text.arabic, this.order.currency);
  }

  send(): void {
    if (this.busy) return;
    if (!this.code.trim()) {
      this.error = this.text.tr('RD.handOverCode');
      return;
    }
    const code = restaurantTicketCode(this.code);
    if (!code) {
      this.error = this.text.tr('RD.notATicket');
      return;
    }
    this.busy = true;
    this.error = null;
    this.api.pickedUp(this.order.id, code).subscribe({
      next: (o) => {
        this.busy = false;
        this.done.emit(o);
      },
      error: (e) => {
        this.busy = false;
        if (e instanceof ApiError) {
          const key = Object.keys(e.fields).find((k) => k.toLowerCase() === 'code');
          const field = (key ? e.fields[key] : null) ?? (e.code === 'TICKET_CODE_WRONG' ? e.message || this.text.error(e) : null);
          this.error = field;
          if (field) return;
        }
        this.text.showError(e);
      }
    });
  }
}

/** One order read on open (the details, the swap and the courier's screen). */
@Directive()
abstract class RdOrderScreen extends RdScreen implements OnInit {
  protected readonly dialogs = inject(StaffDialogs);
  protected readonly location = inject(Location);
  o: DeliveryOrder | null = null;
  loading = true;
  error: unknown = null;
  busy = false;
  private req?: Subscription;

  ngOnInit(): void {
    this.load();
  }

  load(quiet = false): void {
    if (!quiet) {
      this.loading = true;
      this.error = null;
    }
    this.req?.unsubscribe();
    this.req = this.api.order(this.orderId).subscribe({
      next: (o) => {
        this.o = o;
        this.loading = false;
        this.error = null;
      },
      error: (e) => {
        this.loading = false;
        if (quiet && this.o) return;
        this.error = e;
      }
    });
    this.subs.add(this.req);
  }

  /** Runs an action with the button busy, then reads the order again; resolves with the order or null. */
  protected async act(call: Observable<DeliveryOrder>, done: string): Promise<DeliveryOrder | null> {
    this.busy = true;
    const res = await runOrderAction(this.text, call, done, () => this.load(true));
    this.busy = false;
    if (res) {
      this.o = res.id ? res : this.o;
      this.load(true);
    }
    return res;
  }

  om(v: number | null | undefined): string {
    return this.money(v, this.o?.currency);
  }

  subNames(o: DeliveryOrder): string {
    return o.lines
      .filter((x) => x.isSubstitute)
      .map((x) => x.name)
      .join('، ');
  }

  /** «مشكلة في التوصيل؟»: the text goes to the branch and the Trips team. */
  async problem(): Promise<void> {
    const o = this.o;
    if (!o) return;
    const t = await this.dialogs.ask({ title: this.text.tr('RD.problem'), label: this.text.tr('RD.problemWhat') });
    if (t == null) return;
    this.api.reportProblem(o.id, t).subscribe({
      next: () => {
        this.text.showDone(this.text.tr('RD.problemSent'));
        this.load(true);
      },
      error: (e) => this.text.showError(e)
    });
  }
}

// ---------------- ج «تفاصيل طلب التوصيل» ----------------

@Component({
  selector: 'ts-rd-order',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, SheetComponent, ...RD_UI, RdLineRowComponent, RdCashRowComponent, RdHandOverComponent],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="o ? ('RD.orderCode' | translate: { code: o.code }) : ('RD.orderDetails' | translate)" [subtitle]="o ? join(vendor ? null : o.restaurantName, o.branchName) : restaurantName">
        <ts-rd-status *ngIf="o" [status]="o.status"></ts-rd-status>
      </ts-appbar>
      <ts-loading *ngIf="loading && !o"></ts-loading>
      <ts-error *ngIf="error && !o" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="o">
        <button *ngIf="o.swapPending" type="button" class="rd-plain" (click)="go('orders/' + o.id + '/swap')">
          <ts-rd-note tone="ok" icon="ti ti-arrows-exchange">{{ 'RD.customerPicked' | translate: { names: subNames(o) } }}</ts-rd-note>
        </button>

        <!-- the customer and where it goes -->
        <ts-card>
          <div class="ts-spread rd-person">
            <ts-avatar [name]="o.customerName" [size]="40"></ts-avatar>
            <div class="ts-grow">
              <h2 class="rd-person__name">{{ o.customerName }}</h2>
              <div class="ts-muted rd-phones" dir="ltr">
                <a *ngIf="o.customerPhone" [href]="'tel:' + o.customerPhone">{{ o.customerPhone }}</a>
                <ng-container *ngIf="o.customerPhone2">
                  &nbsp;·&nbsp;<a [href]="'tel:' + o.customerPhone2">{{ o.customerPhone2 }}</a>
                </ng-container>
              </div>
            </div>
            <a *ngIf="o.customerPhone" class="btn btn-secondary" [href]="'tel:' + o.customerPhone" [title]="'APP.call' | translate"><i class="ti ti-phone"></i>{{ 'APP.call' | translate }}</a>
          </div>
          <div class="rd-divider"></div>
          <ts-info *ngIf="o.isPickup" [label]="'RD.pickup' | translate" [numeric]="false" [value]="o.pickupAt ? ('RD.picksUpAt' | translate: { time: time(o.pickupAt) }) : o.expectedFrom ? ('RD.readyAbout' | translate: { time: time(o.expectedFrom) }) : ('RD.asSoonAsReady' | translate)"></ts-info>
          <ng-container *ngIf="!o.isPickup">
            <ts-info data-delivery-time [label]="'RD.deliveryTime' | translate" [numeric]="false" [value]="wantedTime(o)"></ts-info>
            <div class="rd-address">
              <i class="ti ti-map-pin" aria-hidden="true"></i>
              <div class="ts-grow">
                <div>{{ o.address || '—' }}</div>
                <small class="ts-muted">{{ join(o.landmark, o.area, o.distanceKm != null ? ('RD.kmAway' | translate: { km: num(o.distanceKm) }) : null) }}</small>
              </div>
            </div>
            <a *ngIf="mapLink(o) as link" class="btn btn-link rd-map" [href]="link" target="_blank" rel="noopener"><i class="ti ti-map"></i>{{ 'RD.openMaps' | translate }}</a>
          </ng-container>
        </ts-card>

        <!-- the dishes -->
        <ts-card [title]="'RD.items' | translate">
          <button card-action *ngIf="o.status === 'New' || o.status === 'Preparing'" type="button" class="btn btn-link" [disabled]="busy" (click)="openMissing()">
            <i class="ti ti-shopping-cart-off"></i>{{ 'RD.missingQ' | translate }}
          </button>
          <ts-rd-line-row *ngFor="let x of o.lines" [line]="x"></ts-rd-line-row>
          <ts-rd-note *ngIf="o.note" icon="ti ti-note" [bold]="('RD.note' | translate) + ':'">{{ o.note }}</ts-rd-note>
          <ts-rd-cash-row [order]="o" [label]="(o.isPickup ? 'RD.customerPaysCash' : 'RD.courierCollects') | translate"></ts-rd-cash-row>
        </ts-card>

        <ts-rd-step
          *ngIf="o.status === 'Preparing' && !o.isPickup"
          icon="ti ti-motorbike"
          color="var(--ts-teal)"
          bg="var(--ts-info-bg)"
          [title]="'RD.readyQ' | translate"
          [subtitle]="'RD.readyQHint' | translate"
        >
          <ts-rd-note icon="ti ti-users">{{ 'RD.branchCouriers' | translate: { n: num(o.couriersCount) } }}</ts-rd-note>
        </ts-rd-step>

        <div class="rd-notes">
          <ts-rd-note *ngIf="o.statusNote" tone="neutral">{{ o.statusNote }}</ts-rd-note>
          <ts-rd-note *ngIf="o.deliveredAutomatically" tone="neutral" icon="ti ti-clock-check">{{ 'RD.deliveredAuto' | translate }}</ts-rd-note>
          <ts-rd-note *ngIf="o.problemNote" tone="danger" [bold]="('RD.problemReported' | translate) + ':'">{{ o.problemNote }}</ts-rd-note>
        </div>

        <ts-card *ngIf="o.rating != null" [title]="'APP.rating' | translate" icon="ti ti-star">
          <div class="rd-stars" [attr.aria-label]="num(o.rating) + '/5'">
            <i *ngFor="let s of [1, 2, 3, 4, 5]" class="ti" [class.ti-star-filled]="s <= o.rating!" [class.ti-star]="s > o.rating!"></i>
            <span class="ts-num">{{ num(o.rating) }}</span>
          </div>
          <p *ngIf="o.ratingNote" class="ts-muted" style="margin: 6px 0 0">{{ o.ratingNote }}</p>
        </ts-card>

        <!-- the actions by state -->
        <div class="ts-sticky-foot">
          <div *ngIf="o.status === 'New'" class="ts-wide-row">
            <button type="button" class="btn btn-outline-danger" [disabled]="busy" (click)="reject()">{{ 'RD.reject' | translate }}</button>
            <button type="button" class="btn btn-primary ts-wide-btn" style="flex: 2" [disabled]="busy" (click)="accept()">
              <i class="ti ti-check" *ngIf="!busy"></i><i class="pi pi-spin pi-spinner" *ngIf="busy"></i>{{ 'RD.accept' | translate }}
            </button>
          </div>
          <button *ngIf="o.status === 'Preparing' && o.swapPending" type="button" class="btn btn-primary ts-wide-btn" (click)="go('orders/' + o.id + '/swap')">
            <i class="ti ti-check"></i>{{ 'RD.okWillPrepare' | translate }}
          </button>
          <button *ngIf="o.status === 'Preparing' && !o.swapPending" type="button" class="btn btn-primary ts-wide-btn" [disabled]="busy" (click)="ready()">
            <i class="ti ti-motorbike" *ngIf="!busy"></i><i class="pi pi-spin pi-spinner" *ngIf="busy"></i>{{ (o.isPickup ? 'RD.readyPickup' : 'RD.readySend') | translate }}
          </button>
          <button *ngIf="(o.status === 'Ready' || o.status === 'NoShow') && o.isPickup" type="button" class="btn btn-primary ts-wide-btn" [disabled]="busy" (click)="handOver = true">
            <i class="ti ti-shopping-bag"></i>{{ 'RD.handOver' | translate }}
          </button>
          <div *ngIf="(o.status === 'Ready' || o.status === 'WithCourier') && !o.isPickup" class="ts-wide-row">
            <button type="button" class="btn btn-secondary" (click)="go('orders/' + o.id + '/courier')"><i class="ti ti-motorbike"></i>{{ 'RD.courierView' | translate }}</button>
            <button *ngIf="o.status === 'Ready'" type="button" class="btn btn-primary ts-wide-btn" style="flex: 2" [disabled]="busy" (click)="takeOut()">
              <i class="ti ti-shopping-bag" *ngIf="!busy"></i><i class="pi pi-spin pi-spinner" *ngIf="busy"></i>{{ 'RD.pickUp' | translate }}
            </button>
            <button *ngIf="o.status === 'WithCourier'" type="button" class="btn btn-primary ts-wide-btn" style="flex: 2" [disabled]="busy" (click)="delivered()">
              <i class="ti ti-circle-check" *ngIf="!busy"></i><i class="pi pi-spin pi-spinner" *ngIf="busy"></i>{{ 'RD.delivered' | translate }}
            </button>
          </div>
          <div *ngIf="!finished(o)" class="rd-problem">
            <button type="button" class="btn btn-link btn-sm" (click)="problem()"><i class="ti ti-alert-triangle"></i>{{ 'RD.problem' | translate }}</button>
          </div>
        </div>
      </ng-container>
    </div>

    <!-- «صنف ناقص؟» -->
    <ts-sheet *ngIf="missingOpen && o" [open]="true" [title]="'RD.whichMissing' | translate" (openChange)="missingOpen = false">
      <p class="ts-muted" style="margin-top: 0">{{ 'RD.whichMissingHint' | translate }}</p>
      <label *ngFor="let x of available(o)" class="rd-check-line">
        <input type="checkbox" class="form-check-input" [checked]="picked.includes(x.id)" (change)="togglePicked(x.id)" />
        <span class="ts-grow">{{ x.quantity }}× {{ x.name }}</span>
      </label>
      <div sheet-foot class="ts-wide-row">
        <button type="button" class="btn btn-danger ts-wide-btn" [disabled]="!picked.length || busy" (click)="sendMissing()"><i class="ti ti-send"></i>{{ 'RD.sendMissing' | translate }}</button>
      </div>
    </ts-sheet>

    <ts-rd-hand-over *ngIf="handOver && o" [order]="o" (closed)="handOver = false" (done)="handedOver($event)"></ts-rd-hand-over>
  `,
  styles: [
    `
      .rd-plain { display: block; width: 100%; margin-bottom: 12px; padding: 0; border: 0; background: none; text-align: start; font: inherit; }
      .rd-person { gap: 10px; }
      .rd-person__name { margin: 0; font-size: 17px; font-weight: 700; }
      .rd-phones { text-align: start; font-size: 13px; }
      .rd-divider { height: 1px; margin: 12px 0; background: var(--ts-line-table); }
      .rd-address { display: flex; gap: 8px; align-items: flex-start; }
      .rd-address > .ti { font-size: 20px; color: var(--ts-accent-text); }
      .rd-map { padding-inline: 0; margin-top: 4px; }
      .rd-notes { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
      .rd-notes:empty { display: none; }
      .rd-stars { display: flex; align-items: center; gap: 2px; color: var(--ts-gold); font-size: 20px; }
      .rd-stars span { margin-inline-start: 8px; color: var(--ts-ink); font-size: 15px; }
      .rd-problem { display: flex; justify-content: center; margin-top: 4px; }
      .rd-check-line { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--ts-line-table); cursor: pointer; }
      .rd-check-line .form-check-input { margin: 0; flex-shrink: 0; }
    `
  ]
})
export class RdOrderComponent extends RdOrderScreen {
  missingOpen = false;
  picked: number[] = [];
  handOver = false;
  readonly finished = finished;
  readonly mapLink = mapsAt;

  time(at: string): string {
    return fmtTime(at, this.text.arabic);
  }

  available(o: DeliveryOrder): OrderLine[] {
    return o.lines.filter((x) => !x.missing);
  }

  openMissing(): void {
    this.picked = [];
    this.missingOpen = true;
  }

  togglePicked(id: number): void {
    this.picked = this.picked.includes(id) ? this.picked.filter((x) => x !== id) : [...this.picked, id];
  }

  async sendMissing(): Promise<void> {
    const o = this.o;
    if (!o || !this.picked.length) return;
    this.missingOpen = false;
    await this.act(this.api.markMissing(o.id, this.picked), this.text.tr('RD.missingSent'));
  }

  async reject(): Promise<void> {
    const o = this.o;
    if (!o) return;
    const reason = await this.dialogs.ask({ title: this.text.tr('RD.reject'), label: this.text.tr('RD.rejectReason') });
    if (reason != null) await this.act(this.api.reject(o.id, reason), this.text.tr('RD.rejected'));
  }

  accept(): void {
    if (this.o) this.act(this.api.accept(this.o.id), this.text.tr('RD.accepted'));
  }

  ready(): void {
    const o = this.o;
    if (o) this.act(this.api.ready(o.id), this.text.tr(o.isPickup ? 'RD.customerNotified' : 'RD.sentToCouriers'));
  }

  /** A courier took the delivery order out (no ticket code). */
  takeOut(): void {
    if (this.o) this.act(this.api.pickedUp(this.o.id), this.text.tr('RD.pickedUpDone'));
  }

  async delivered(): Promise<void> {
    const o = this.o;
    if (!o) return;
    const sure = await this.dialogs.confirm({
      title: this.text.tr('RD.delivered'),
      message: this.text.tr('RD.deliveredQ', { cash: this.om(o.cash) }),
      confirm: this.text.tr('RD.delivered'),
      success: true
    });
    if (sure) await this.act(this.api.delivered(o.id), this.text.tr('RD.deliveredDone'));
  }

  handedOver(o: DeliveryOrder): void {
    this.handOver = false;
    if (o?.id) this.o = o;
    this.text.showDone(this.text.tr('RD.deliveredDone'));
    this.load(true);
  }
}

// ---------------- ج٢ «العميل غيّر الصنف الناقص» ----------------

/** The customer picked a substitute from what the branch has, so it's already in the order; «تمام، هحضّره». */
@Component({
  selector: 'ts-rd-swap',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...RD_UI, RdLineRowComponent, RdCashRowComponent],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.swapTitle' | translate" [subtitle]="o ? join(('RD.orderCode' | translate: { code: o.code }), o.branchName) : null"></ts-appbar>
      <ts-loading *ngIf="loading && !o"></ts-loading>
      <ts-error *ngIf="error && !o" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="o">
        <section class="ts-section rd-swap-head">
          <div class="ts-spread" style="gap: 10px">
            <ts-icon-tile icon="ti ti-arrows-exchange" color="var(--ts-ok-fg)" bg="var(--ts-ok-bg)"></ts-icon-tile>
            <div class="ts-grow">
              <h2 class="rd-title">{{ 'RD.swapHead' | translate }}</h2>
              <small class="ts-muted">{{ join(o.customerName, ago(o.createdAt)) }}</small>
            </div>
          </div>
          <div *ngFor="let x of missingLines(o)" class="rd-swap-line is-bad">
            <strong>{{ 'RD.notAvailable' | translate }}</strong><span><s>{{ x.quantity }}× {{ x.name }}</s></span>
          </div>
          <div *ngFor="let x of subLines(o)" class="rd-swap-line">
            <strong>{{ 'RD.substitute' | translate }}</strong><span>{{ x.quantity }}× {{ x.name }}</span>
          </div>
        </section>
        <ts-card [title]="'RD.orderNow' | translate">
          <ts-rd-line-row *ngFor="let x of o.lines" [line]="x"></ts-rd-line-row>
          <ts-rd-cash-row [order]="o" [label]="'RD.courierCollects' | translate"></ts-rd-cash-row>
        </ts-card>
        <ts-rd-note tone="ok">{{ 'RD.swapNote' | translate }}</ts-rd-note>
        <div class="ts-sticky-foot">
          <button type="button" class="btn btn-primary ts-wide-btn" [disabled]="busy" (click)="ack()">
            <i class="ti ti-check" *ngIf="!busy"></i><i class="pi pi-spin pi-spinner" *ngIf="busy"></i>{{ 'RD.okWillPrepare' | translate }}
          </button>
        </div>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .rd-swap-head { border: 1px solid var(--ts-ok-line); }
      .rd-title { margin: 0; font-size: 16px; font-weight: 700; }
      .rd-swap-line { display: flex; gap: 10px; align-items: center; margin-top: 8px; padding: 12px; border: 1px solid var(--ts-ok-line); border-radius: 12px; background: var(--ts-ok-bg); }
      .rd-swap-line strong { font-size: 12px; color: var(--ts-ok-fg); }
      .rd-swap-line.is-bad { border-color: var(--ts-danger-line); background: var(--ts-danger-soft); }
      .rd-swap-line.is-bad strong { color: var(--ts-danger-ink); }
      .rd-swap-line span { font-weight: 600; }
    `
  ]
})
export class RdSwapComponent extends RdOrderScreen {
  missingLines(o: DeliveryOrder): OrderLine[] {
    return o.lines.filter((x) => x.missing);
  }

  subLines(o: DeliveryOrder): OrderLine[] {
    return o.lines.filter((x) => x.isSubstitute);
  }

  async ack(): Promise<void> {
    const o = this.o;
    if (!o) return;
    const done = await this.act(this.api.ackSwap(o.id), this.text.tr('RD.swapAcked'));
    if (done) this.location.back();
  }
}

// ---------------- د «المندوب: التوصيل» ----------------

/**
 * The way on Google Maps, the customer and the address, the cash to collect, how far is left, «خرج مع المندوب» and «تم
 * التسليم» (the ticket is marked used), and «مشكلة في التوصيل؟».
 */
@Component({
  selector: 'ts-rd-courier',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...RD_UI],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="o ? ('RD.deliveryCode' | translate: { code: o.code }) : ('RD.courierTitle' | translate)" [subtitle]="o?.branchName">
        <ts-rd-status *ngIf="o" [status]="o.status"></ts-rd-status>
      </ts-appbar>
      <ts-loading *ngIf="loading && !o"></ts-loading>
      <ts-error *ngIf="error && !o" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="o">
        <!-- 10 Dec 2026: no courier GPS; the customer's time is the trip from the branch to them -->
        <ts-rd-note [tone]="o.status === 'WithCourier' ? 'ok' : 'info'" icon="ti ti-route">
          {{ o.status === 'WithCourier' && o.etaMinutes != null ? ('RD.tripOnWay' | translate: { min: num(o.etaMinutes) }) : ('RD.tripReady' | translate) }}
        </ts-rd-note>
        <a *ngIf="routeLink(o) as link" class="btn btn-primary ts-wide-btn rd-route" [href]="link" target="_blank" rel="noopener"><i class="ti ti-navigation"></i>{{ 'RD.openRoute' | translate }}</a>
        <ts-card>
          <div class="ts-spread rd-customer" style="gap: 10px">
            <ts-avatar [name]="o.customerName" [size]="40"></ts-avatar>
            <h2 class="ts-grow rd-title">{{ o.customerName }}</h2>
            <a *ngIf="o.customerPhone" class="btn btn-secondary" [href]="'tel:' + o.customerPhone"><i class="ti ti-phone"></i><bdi dir="ltr">{{ o.customerPhone }}</bdi></a>
          </div>
          <p style="margin: 10px 0 0">{{ o.address || '—' }}</p>
          <small class="ts-muted">{{ join(o.landmark, o.note ? ('RD.note' | translate) + ': ' + o.note : null) }}</small>
          <div *ngIf="mapLink(o) as link"><a class="btn btn-link" style="padding-inline: 0" [href]="link" target="_blank" rel="noopener"><i class="ti ti-map"></i>{{ 'RD.openMaps' | translate }}</a></div>
        </ts-card>
        <section class="ts-section rd-cash">
          <div class="ts-spread" style="gap: 10px">
            <ts-icon-tile icon="ti ti-cash" color="var(--ts-ok-fg)" bg="var(--ts-ok-bg)"></ts-icon-tile>
            <strong class="ts-grow">{{ 'RD.collectCash' | translate }}</strong>
            <strong class="ts-num rd-cash__value">{{ om(o.cash) }}</strong>
          </div>
        </section>
        <ts-rd-note *ngIf="o.metersLeft != null" tone="ok" icon="ti ti-navigation-share">{{ 'RD.left' | translate: { m: num(o.metersLeft), min: num(o.etaMinutes ?? 2) } }}</ts-rd-note>
        <ts-rd-note *ngIf="o.status === 'Completed'" tone="ok">{{ 'RD.deliveredDone' | translate }}</ts-rd-note>

        <div *ngIf="o.status !== 'Completed'" class="ts-sticky-foot">
          <button *ngIf="o.status === 'Ready'" type="button" class="btn btn-primary ts-wide-btn" [disabled]="busy" (click)="takeOut()">
            <i class="ti ti-shopping-bag" *ngIf="!busy"></i><i class="pi pi-spin pi-spinner" *ngIf="busy"></i>{{ 'RD.pickUp' | translate }}
          </button>
          <button *ngIf="o.status !== 'Ready'" type="button" class="btn btn-primary ts-wide-btn" [disabled]="busy || finished(o)" (click)="delivered()">
            <i class="ti ti-circle-check" *ngIf="!busy"></i><i class="pi pi-spin pi-spinner" *ngIf="busy"></i>{{ 'RD.delivered' | translate }}
          </button>
          <div class="rd-foot-line">
            <small class="ts-muted">{{ 'RD.ticketMarkedUsed' | translate }}</small>
            <button type="button" class="btn btn-link btn-sm" (click)="problem()">{{ 'RD.problem' | translate }}</button>
          </div>
        </div>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .rd-title { margin: 0; font-size: 17px; font-weight: 700; }
      .rd-customer .rd-title { min-width: 0; overflow-wrap: anywhere; }
      @media (max-width: 400px) {
        .rd-customer { flex-wrap: wrap; row-gap: 8px; }
        .rd-customer > .btn { flex: 1 1 100%; justify-content: center; }
      }
      .rd-route { display: flex; align-items: center; justify-content: center; gap: 6px; margin: 10px 0 12px; }
      .rd-cash { border: 1px solid var(--ts-ok-line); }
      .rd-cash__value { font-size: 20px; color: var(--ts-ok-fg); }
      .rd-foot-line { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
    `
  ]
})
export class RdCourierComponent extends RdOrderScreen {
  readonly routeLink = routeTo;
  readonly mapLink = mapsAt;
  readonly finished = finished;

  takeOut(): void {
    if (this.o) this.act(this.api.pickedUp(this.o.id), this.text.tr('RD.pickedUpDone'));
  }

  async delivered(): Promise<void> {
    const o = this.o;
    if (!o) return;
    const sure = await this.dialogs.confirm({
      title: this.text.tr('RD.delivered'),
      message: this.text.tr('RD.deliveredQ', { cash: this.om(o.cash) }),
      confirm: this.text.tr('RD.delivered'),
      success: true
    });
    if (!sure) return;
    const done = await this.act(this.api.delivered(o.id), this.text.tr('RD.deliveredDone'));
    if (done) this.location.back();
  }
}

// ---------------- the courier's orders ----------------

/** The ready delivery orders any courier of the restaurant's branches can take, and the ones on the way. */
@Component({
  selector: 'ts-rd-courier-orders',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...RD_UI],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.courierOrders' | translate" [subtitle]="restaurantName"></ts-appbar>
      <ts-loading *ngIf="loading && !page"></ts-loading>
      <ts-error *ngIf="error && !page" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="page">
        <ts-empty *ngIf="!page.items.length" icon="ti ti-motorbike" [message]="'RD.noOrdersHere' | translate"></ts-empty>
        <div class="ts-rd-grid">
          <button *ngFor="let o of page.items; trackBy: byId" type="button" class="ts-list-card" (click)="go('orders/' + o.id + '/courier')">
            <ts-icon-tile icon="ti ti-motorbike" color="var(--ts-teal)" bg="var(--ts-info-bg)"></ts-icon-tile>
            <span class="ts-card-row__main ts-grow">
              <strong class="ts-card-title">#{{ o.code }} · {{ o.customerName }}</strong>
              <span class="ts-muted">{{ join(o.area, money(o.cash, o.currency)) }}</span>
            </span>
            <ts-rd-status [status]="o.status"></ts-rd-status>
          </button>
        </div>
      </ng-container>
    </div>
  `
})
export class RdCourierOrdersComponent extends RdScreen implements OnInit, OnDestroy {
  private readonly q = ordersQuery({ restaurantId: this.rid, statuses: ['Ready', 'WithCourier'], kinds: ['Delivery'] });
  page: OrdersPage | null = null;
  loading = true;
  error: unknown = null;
  private req?: Subscription;
  private timer?: ReturnType<typeof setInterval>;
  readonly byId = (_: number, o: DeliveryOrder) => o.id;

  ngOnInit(): void {
    this.load();
    this.timer = setInterval(() => this.load(true), 30_000);
  }

  override ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.req?.unsubscribe();
    super.ngOnDestroy();
  }

  load(quiet = false): void {
    if (!quiet) {
      this.loading = true;
      this.error = null;
    }
    this.req?.unsubscribe();
    this.req = this.api.orders(this.q).subscribe({
      next: (p) => {
        this.page = p;
        this.loading = false;
        this.error = null;
      },
      error: (e) => {
        this.loading = false;
        if (quiet && this.page) return;
        this.page = null;
        this.error = e;
      }
    });
  }
}
