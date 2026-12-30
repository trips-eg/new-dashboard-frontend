import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { KIT, StaffText } from '../ui/kit';
import { LISTS } from '../ui/lists';
import { BookingStatus, PayMethod, Tone, itemType } from '../core/enums';
import { StarsComponent } from '../ui/stars';
import { BookingCustomer, BookingDetails, BookingItem, BookingRestaurant, BookingRow, BookingTicketLine } from './bookings-api';
import { fmtClock, fmtDate, fmtDay, fmtNum, fmtTime } from '../core/format';

type Tr = (key: string, params?: Record<string, unknown>) => string;

/** A bill line's amount: "− 64,000" for a negative line (a deposit's rest, paid later), not a broken "-64,000". */
export function billAmount(v: number | null | undefined): string {
  const n = v ?? 0;
  return n < 0 ? `− ${fmtNum(-n)}` : fmtNum(n);
}

/** "7:00 م – 9:30 م" of an item, "7:00 م" without an end, «أول ما يجهز» of a pickup with no time; empty without one. */
/**
 * A booked ticket line, "دبل × 2". A trip's ticket carries the children who came with it (26 Dec 2026, the owner:
 * children are picked inside the ticket): "دبل × 2 + 2 طفل (5، 9)"; `short` leaves the ages out (the list's cards).
 */
export function ticketLine(k: BookingTicketLine, tr: Tr, short = false): string {
  const line = `${k.name} × ${short ? fmtNum(k.count) : k.count}`;
  const children = k.children ?? 0;
  if (children <= 0) return line;
  const ages = !short && k.childAges?.length ? ` (${k.childAges.join('، ')})` : '';
  return `${line} + ${tr('APP.childsCount', { n: fmtNum(children) })}${ages}`;
}

export function itemTime(i: BookingItem, ar: boolean, tr: Tr, short = false): string {
  const r = i.restaurant;
  if (r?.pickupAsap) {
    // when it should be ready (30 Dec 2026, the owner: show when the customer collects the food)
    return r.expectedFrom ? tr('RD.readyAbout', { time: fmtTime(r.expectedFrom, ar) }) : tr('APP.pickupAsap');
  }
  if (r?.deliveryAsap) {
    const soon = tr('RD.deliverSoon');
    if (short || !r.expectedFrom || !r.expectedTo) return soon;
    return `${soon} · ${tr('RD.expectedBetween', { from: fmtTime(r.expectedFrom, ar), to: fmtTime(r.expectedTo, ar) })}`;
  }
  const start = fmtClock(i.startTime, ar);
  if (!start) return '';
  const end = fmtClock(i.endTime, ar);
  return end ? `${start} – ${end}` : start;
}

/**
 * When the customer goes (20 Dec 2026, the owner: admins and vendors see the day and the time): «الجمعة 5 أبريل · 7:00 م
 * – 9:30 م». An outing without a date reads «من غير ميعاد محدد · صالحة لحد 30 أبريل 2027» (30 Dec 2026, the owner: its last
 * day alone read as the day of the outing); a table «أي وقت» reads «تذكرة مفتوحة · صالحة لحد …».
 * [short]: the list card's shorter date ("5 Apr 2026") and «مفتوحة لحد …».
 */
export function itemWhen(i: BookingItem | null | undefined, ar: boolean, tr: Tr, short = false): string {
  if (!i) return '';
  const open = (until: string) => tr(short ? 'APP.openTicketUntil' : 'APP.openTicketValid', { date: fmtDate(until, ar) });
  if (i.restaurant?.anyTime && i.restaurant.validUntil) return open(i.restaurant.validUntil);
  const date = i.travelDate ?? i.from;
  if (!date) return i.to ? tr('APP.noSetDayUntil', { date: fmtDate(i.to, ar) }) : '';
  return [short ? fmtDate(date, ar) : fmtDay(date, ar), itemTime(i, ar, tr, short)].filter((x) => !!x).join(' · ');
}

/**
 * «مستخدمة · 30 ديسمبر 2026 · 7:12 م» once every outing ticket of the booking was checked in; empty before that, and for a
 * booking with no outing (30 Dec 2026, the owner).
 */
export function ticketsUsed(items: BookingItem[] | null | undefined, ar: boolean, tr: Tr): string {
  const outings = (items ?? []).filter((i) => i.scanned != null);
  if (!outings.length || outings.some((i) => !i.scanned)) return '';
  const at = outings.map((i) => i.scannedAt ?? '').sort().pop();
  return at ? tr('APP.ticketsUsedOn', { when: `${fmtDate(at, ar)} · ${fmtTime(at, ar)}` }) : tr('APP.ticketsUsedNow');
}

/** The label of an item's day and time: a table's time, a pickup's time, else «اليوم والميعاد». */
export function itemWhenLabel(r: BookingRestaurant | null | undefined): string {
  if (r?.isTable) return 'APP.bkTableTime';
  if (r?.isPickup) return 'APP.bkPickupTime';
  if (r?.isDelivery) return 'RD.deliveryTime';
  return 'APP.dayAndTime';
}

/** The booking list's module chips: الكل, then رحلات / خروجات / فنادق / حج وعمرة, then مطاعم ("5", 20 Dec 2026). */
export const BOOKING_MODULES = [1, 2, 3, 4, 5] as const;

/** BookingCard: one booking in the list, as in the design. */
@Component({
  selector: 'ts-booking-card',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...LISTS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-ticket class="ts-pass" [borderColor]="waiting ? 'var(--ts-pend-line)' : null" (click)="open.emit()" (keydown.enter)="open.emit()">
      <div top>
        <!-- The boarding pass of 28 Nov 2026: a barcode down the side (decoration only) -->
        <span class="ts-pass__barcode" aria-hidden="true"></span>
        <div class="ts-card-row">
          <ts-avatar [name]="b.customer.name"></ts-avatar>
          <div class="ts-card-row__main">
            <div class="ts-wrap">
              <span class="ts-card-title">{{ b.customer.name }}</span>
              <ts-tag *ngIf="!b.customer.historyHidden" [tone]="(b.customer.completedBefore ?? 0) > 0 ? 'info' : 'neutral'">{{ customerHistory }}</ts-tag>
            </div>
            <p class="ts-card-sub">{{ subtitle }}</p>
          </div>
          <ts-pill [tone]="tone">{{ waiting ? ('APP.checkReceipt' | translate) : b.statusName }}</ts-pill>
        </div>
        <div class="ts-bk-facts" tsOneLine>
          <span *ngIf="people > 0"><i class="ti ti-users"></i>{{ 'APP.peopleN' | translate: { n: num(people) } }}</span>
          <span *ngIf="date"><i class="ti ti-calendar-event"></i>{{ date }}</span>
          <span *ngIf="b.customer.phone" class="ts-num" dir="ltr"><i class="ti ti-phone"></i>{{ b.customer.phone }}</span>
          <span *ngIf="!b.customer.phone && b.customer.contactHidden" class="ts-muted"><i class="ti ti-lock"></i>{{ 'APP.contactHiddenShort' | translate }}</span>
          <span class="ts-more ts-muted"></span>
        </div>
        <!-- One line of chips; what doesn't fit is counted in "+N" so every pass is the same height -->
        <div class="ts-chipline" tsOneLine>
          <!-- a restaurant order (20 Dec 2026): its kind and ticket code first -->
          <ts-tag *ngIf="restaurant?.kind" icon="ti ti-tools-kitchen-2" tone="neutral" data-rest-kind>{{ restaurant?.kind }}</ts-tag>
          <ts-tag *ngIf="restaurant?.ticketCode" icon="ti ti-ticket" tone="neutral" data-rest-code><bdi class="ts-num">{{ restaurant?.ticketCode }}</bdi></ts-tag>
          <ts-tag *ngIf="used" icon="ti ti-circle-check" tone="ok" data-used>{{ used }}</ts-tag>
          <ts-tag [icon]="pay.icon" [tone]="pay.tone">{{ pay.label }}</ts-tag>
          <ts-tag *ngIf="payMethod" tone="info">{{ payMethod }}</ts-tag>
          <ts-tag *ngIf="item?.vendorName" icon="ti ti-building-store">{{ item?.vendorName }}</ts-tag>
          <ts-tag *ngIf="b.coupon?.code" icon="ti ti-tag" tone="ok">{{ b.coupon?.code }} −{{ b.couponDiscount | ts }}</ts-tag>
          <ts-tag *ngIf="b.paidFromBonus > 0" icon="ti ti-gift" tone="gold">{{ 'APP.bonus' | translate }} −{{ b.paidFromBonus | ts }}</ts-tag>
          <span class="ts-tag ts-tone-neutral ts-more"></span>
        </div>
      </div>
      <div bottom class="ts-spread">
        <ts-dot *ngIf="item" [color]="type.color">{{ type.label | translate }}</ts-dot>
        <span class="ts-grow ts-num ts-muted">#{{ b.reference }}</span>
        <span *ngIf="b.subtotal > b.netTotal" class="ts-strike ts-num">{{ b.subtotal | ts }}</span>
        <span class="ts-total">{{ b.netTotal | ts }}</span>
      </div>
    </ts-ticket>
  `,
  styles: [
    `
      .ts-bk-facts {
        display: flex;
        flex-wrap: wrap;
        gap: 6px 16px;
        margin-top: 10px;
        font-size: 13px;
        color: var(--ts-ink-soft, #4a5568);
      }
      .ts-bk-facts span {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .ts-bk-facts i {
        font-size: 15px;
        color: var(--ts-ink-faint);
      }
    `
  ]
})
export class BookingCardComponent {
  @Input({ required: true }) b!: BookingRow;
  @Output() open = new EventEmitter<void>();
  num = fmtNum;

  get item(): BookingItem | undefined {
    return this.b.items?.[0];
  }

  get type() {
    return itemType(this.item?.itemType);
  }

  /** The first restaurant order of the booking, if it is one. */
  get restaurant(): BookingRestaurant | null {
    return (this.b.items ?? []).find((i) => !!i.restaurant)?.restaurant ?? null;
  }

  /** Everyone on the booking: adults + children, else the tickets' counts (outings), else the quantity. */
  get people(): number {
    return (this.b.items ?? []).reduce((sum, i) => {
      const persons = (i.adults ?? 0) + (i.childs ?? 0);
      const tickets = (i.tickets ?? []).reduce((n, t) => n + (t.count ?? 0), 0);
      return sum + (persons || tickets || i.quantity || 0);
    }, 0);
  }

  /**
   * The travel or outing date of the first reservation, with the time the customer goes (20 Dec 2026). An open outing
   * ticket: no date, usable until its last day.
   */
  get date(): string {
    return itemWhen(this.item, this.text.arabic, this.t, true);
  }

  get used(): string {
    return ticketsUsed(this.b.items, this.text.arabic, this.t);
  }

  get waiting(): boolean {
    return this.b.status === BookingStatus.instaPending;
  }

  get tone(): Tone {
    return BookingStatus.tone(this.b.status);
  }

  /** The payment channel tag: InstaPay, wallet, or EasyKash with its method. */
  get pay(): { label: string; icon: string; tone: Tone } {
    if (this.b.payChannel === 'instapay') return { label: this.t('APP.payInstaPay'), icon: 'ti ti-receipt', tone: 'pending' };
    if (this.b.payChannel === 'wallet') return { label: this.t('APP.wallet'), icon: 'ti ti-wallet', tone: 'neutral' };
    const m = this.b.payMethod;
    return { label: 'EasyKash', icon: 'ti ti-credit-card', tone: 'info' };
  }

  /** The way of paying through EasyKash (card, installments…), as a chip of its own beside "EasyKash". */
  get payMethod(): string | null {
    if (this.b.payChannel === 'instapay' || this.b.payChannel === 'wallet' || this.b.payMethod == null) return null;
    return this.t(PayMethod.label(this.b.payMethod));
  }

  /** How many completed bookings the customer had before this one; cancelled and unpaid tries don't count (28 Dec 2026). */
  get customerHistory(): string {
    const before = this.b.customer.completedBefore ?? 0;
    return before > 0 ? this.t('APP.bookedBeforeN', { n: fmtNum(before) }) : this.t('APP.firstBooking');
  }

  /** The product, then what was booked: each ticket type with its quantity (an outing's tickets), else adults + children. */
  get subtitle(): string {
    const i = this.item;
    if (!i) return '';
    // The tickets the customer chose (several types per outing), else the reservation's one type × seats
    const tickets = (this.b.items ?? []).flatMap((x: any) =>
      x.tickets?.length ? x.tickets.map((k: any) => ticketLine(k, this.t, true)) : x.ticketName ? [`${x.ticketName} × ${fmtNum(x.quantity ?? 1)}`] : []
    );
    const parts = tickets.length
      ? tickets.join(' · ')
      : [
          ...(i.adults > 0 ? [this.t('APP.adultsCount', { n: fmtNum(i.adults) })] : []),
          ...(i.childs > 0 ? [this.t('APP.childsCount', { n: fmtNum(i.childs) })] : [])
        ].join(' + ');
    return [i.name, parts].filter((s) => !!s).join(' · ');
  }

  private readonly text = inject(StaffText);
  private t = (key: string, params?: Record<string, unknown>) => this.text.tr(key, params);
}

/** CustomerCard: the customer with a call button and their booking counts. */
@Component({
  selector: 'ts-customer-card',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-card>
      <div class="ts-card-row" style="align-items: center">
        <ts-avatar [name]="customer.name" [size]="52"></ts-avatar>
        <div class="ts-card-row__main">
          <p class="ts-card-title">{{ customer.name }}</p>
          <p class="ts-muted ts-num" *ngIf="customer.phone" dir="ltr" style="text-align: start">{{ customer.phone }}</p>
          <p class="ts-muted" *ngIf="customer.email">{{ customer.email }}</p>
          <p class="ts-muted" *ngIf="customer.contactHidden" style="font-size: 12.5px"><i class="ti ti-lock"></i> {{ 'APP.contactHiddenNote' | translate }}</p>
        </div>
        <a *ngIf="customer.phone" class="btn btn-secondary" [href]="'tel:' + customer.phone" [attr.aria-label]="'WEB.call' | translate"><i class="ti ti-phone"></i></a>
      </div>
      <div class="ts-three" style="margin-top: 12px" *ngIf="!customer.historyHidden">
        <div class="ts-count-box"><strong>{{ customer.bookingsCount | ts }}</strong><span>{{ 'APP.allTheirBookings' | translate }}</span></div>
        <div class="ts-count-box"><strong>{{ customer.completedCount | ts }}</strong><span>{{ 'APP.completed' | translate }}</span></div>
        <div class="ts-count-box"><strong>{{ customer.cancelledCount ?? 0 | ts }}</strong><span>{{ 'APP.cancelled' | translate }}</span></div>
      </div>
    </ts-card>
  `
})
export class CustomerCardComponent {
  @Input({ required: true }) customer!: BookingCustomer;
}

/** ItemCard: one reservation of the booking. */
@Component({
  selector: 'ts-item-card',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, StarsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-card>
      <div class="ts-card-row" style="align-items: center; margin-bottom: 8px">
        <ts-icon-tile [icon]="type.icon" [color]="type.color" [bg]="type.bg" [size]="56"></ts-icon-tile>
        <div class="ts-card-row__main">
          <span style="font-size: 12px; font-weight: 600" [style.color]="type.color">{{ type.label | translate }}</span>
          <p class="ts-card-title">{{ item.name }}</p>
          <span *ngIf="item.vendorName" style="font-size: 12px; color: var(--ts-navy)">{{ 'APP.vendor' | translate }}: {{ item.vendorName }}</span>
        </div>
      </div>
      <ts-info [label]="whenLabel | translate" [value]="when" [numeric]="false"></ts-info>
      <ts-tag *ngIf="used" icon="ti ti-circle-check" tone="ok" data-item-used>{{ used }}</ts-tag>
      <ts-info
        *ngIf="item.ticketName && !$any(item).tickets?.length"
        [label]="'APP.tickets' | translate"
        [value]="item.ticketName + (item.quantity == null ? '' : ' × ' + item.quantity)"
        [numeric]="false"
      ></ts-info>
      <ng-container *ngIf="$any(item).tickets?.length">
        <ts-info *ngFor="let k of $any(item).tickets; let first = first" [label]="first ? ('APP.tickets' | translate) : ''" [value]="ticketText(k)" [numeric]="false"></ts-info>
      </ng-container>
      <!-- 30 Dec 2026, the owner: «اظهر ال addons في الحجز عند الادمن والفيندور» -->
      <ts-info
        *ngFor="let a of item.addOns ?? []; let first = first"
        [label]="first ? ('APP.addOns' | translate) : ''"
        [value]="addOnText(a)"
        [numeric]="false"
        data-add-on
      ></ts-info>
      <ts-info [label]="'APP.travellers' | translate" [value]="travellers" [numeric]="false"></ts-info>
      <ts-info *ngIf="item.gatheringPoint?.name" [label]="'APP.gatheringPoint' | translate" [value]="item.gatheringPoint?.name" [numeric]="false"></ts-info>
      <!--
        The ticket as the scanner shows it, admins only: the server sends a vendor neither (25 Dec 2026, the owner:
        «اظهر كود التيكت للادمن في الحجز»). «رقم التذكرة» is the number on the customer's own ticket («كود التأكيد» in
        their app) and the one the scanner takes; the serial numbers are an outing's codes, one per ticket.
      -->
      <ts-info *ngIf="item.ticketNumber" [label]="'APP.ticketNumber' | translate" [value]="'#' + item.ticketNumber" data-ticket-number></ts-info>
      <div *ngIf="item.ticketCodes?.length" class="ts-row ts-bk-codes" data-ticket-codes>
        <span class="ts-row__label">{{ 'APP.scanSerials' | translate }}</span>
        <span class="ts-row__value ts-row__value--text">
          <bdi *ngFor="let c of item.ticketCodes" class="ts-scan-serial ts-num" [class.is-used]="c.isUsed" [attr.title]="c.isUsed ? ('APP.ticketUsed' | translate) : null">
            <i class="ti" [ngClass]="c.isUsed ? 'ti-check' : 'ti-ticket'"></i>{{ c.code }}
          </bdi>
        </span>
      </div>
      <!-- a restaurant order (20 Dec 2026): its kind, ticket, what is paid at the restaurant, and the customer's rating -->
      <ng-container *ngIf="item.restaurant as r">
        <ts-info [label]="'APP.bkRestKind' | translate" [value]="r.kind" [numeric]="false"></ts-info>
        <ts-info *ngIf="r.ticketCode" [label]="'APP.rsTicketCode' | translate" [value]="r.ticketCode"></ts-info>
        <ts-info *ngIf="r.payment" [label]="'APP.bkRestPayment' | translate" [value]="r.payment" [numeric]="false"></ts-info>
        <ts-info *ngIf="(r.dueAtRestaurant ?? 0) > 0" [label]="'APP.rsCollect' | translate" [value]="r.dueAtRestaurant | ts"></ts-info>
        <ts-info *ngIf="r.state" [label]="'APP.status' | translate" [value]="r.state" [numeric]="false"></ts-info>
        <ts-info *ngIf="r.deliveryArea || r.deliveryAddress" [label]="'APP.bkRestAddress' | translate" [value]="address(r)" [numeric]="false"></ts-info>
        <ts-info *ngIf="r.notes" [label]="'APP.notes' | translate" [value]="r.notes" [numeric]="false"></ts-info>
        <div *ngIf="r.rating" class="ts-row ts-bk-rating" data-rest-rating>
          <span class="ts-row__label">{{ 'APP.rating' | translate }}</span>
          <span class="ts-row__value ts-row__value--text">
            <ts-stars [value]="r.rating" [showValue]="true"></ts-stars>
            <small *ngIf="r.ratingNote" class="ts-muted ts-bk-rating__note">«{{ r.ratingNote }}»</small>
          </span>
        </div>
      </ng-container>
    </ts-card>
  `,
  styles: [
    `
      .ts-bk-rating .ts-row__value { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
      .ts-bk-rating__note { font-size: 12.5px; text-align: end; white-space: normal; }
      /* the codes are long ("OT-20261225113422-W8H5Q"): the label on its own line, the chips wrapping under it */
      .ts-bk-codes { flex-direction: column; align-items: stretch; gap: 8px; }
      .ts-bk-codes .ts-row__label { flex: none; }
      .ts-bk-codes .ts-row__value { display: flex; flex-wrap: wrap; gap: 6px; max-width: none; min-width: 0; flex-shrink: 1; }
    `
  ]
})
export class ItemCardComponent {
  @Input({ required: true }) item!: BookingItem;
  private readonly text = inject(StaffText);
  private t = (key: string, params?: Record<string, unknown>) => this.text.tr(key, params);

  get type() {
    return itemType(this.item.itemType);
  }

  /** «الجمعة 5 أبريل · 7:00 م – 9:30 م» (20 Dec 2026), an open ticket's last day, «—» without a date. */
  get when(): string {
    return itemWhen(this.item, this.text.arabic, this.t) || '—';
  }

  get used(): string {
    return ticketsUsed([this.item], this.text.arabic, this.t);
  }

  get whenLabel(): string {
    return itemWhenLabel(this.item.restaurant);
  }

  address(r: BookingRestaurant): string {
    return [r.deliveryArea, r.deliveryAddress].filter((x) => !!x).join(' — ');
  }

  /** A ticket line of the item, with the children who came with it. */
  ticketText(k: BookingTicketLine): string {
    return ticketLine(k, this.t);
  }

  /** «تصوير × 2 · 100 ج.م»: the amount is what all of them cost together. */
  addOnText(a: { name: string; count: number; price: number }): string {
    return `${a.name} × ${fmtNum(a.count)} · ${fmtNum(a.count * a.price)} ${this.t('APP.egp')}`;
  }

  get travellers(): string {
    const i = this.item;
    const ages = i.childAges?.length ? ` (${i.childAges.join('، ')})` : '';
    return [
      ...(i.adults > 0 ? [this.t('APP.adultsCount', { n: fmtNum(i.adults) })] : []),
      ...(i.childs > 0 ? [this.t('APP.childsCount', { n: fmtNum(i.childs) }) + ages] : [])
    ].join(' + ');
  }
}

/** MoneyCard: the bill exactly as the backend computed it. */
@Component({
  selector: 'ts-money-card',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-card [title]="'APP.theBill' | translate">
      <!-- 20 Dec 2026: a deposit booking's «الباقي بعد العربون» is a negative line, shown muted as "− 64,000" -->
      <div class="ts-money-row" *ngFor="let l of b.money.lines ?? []" [class.is-later]="l.amount < 0" [attr.data-later]="l.amount < 0 ? '' : null">
        <span>{{ l.label }}</span><strong dir="ltr">{{ amount(l.amount) }}</strong>
      </div>
      <div class="ts-money-row" *ngIf="(b.money.fees ?? 0) > 0">
        <span>{{ 'APP.serviceFees' | translate }}</span><strong>{{ b.money.fees | ts }}</strong>
      </div>
      <div class="ts-money-row" *ngIf="b.money.coupon?.code">
        <span>{{ 'APP.coupon' | translate }} <ts-tag tone="ok">{{ b.money.coupon?.code }}</ts-tag></span>
        <strong style="color: var(--ts-ok-fg)">− {{ b.money.coupon?.discount ?? 0 | ts }}</strong>
      </div>
      <div class="ts-money-row" *ngIf="(b.money.paidFromBonus ?? 0) > 0">
        <span>{{ 'APP.paidFromBonus' | translate }}</span><strong style="color: var(--ts-ok-fg)">− {{ b.money.paidFromBonus | ts }}</strong>
      </div>
      <div class="ts-money-row is-total">
        <span>{{ 'APP.totalAfterDiscounts' | translate }}</span>
        <strong>{{ b.money.netTotal ?? 0 | ts }} <small class="ts-muted">{{ 'APP.egp' | translate }}</small></strong>
      </div>
      <!-- 20 Dec 2026: the wallet is not a discount but the part of the total paid from it ("of which"), so no minus -->
      <div class="ts-money-row is-of" *ngIf="wallet > 0" data-of-wallet>
        <span>{{ 'APP.ofWhichWallet' | translate }}</span><strong>{{ wallet | ts }}</strong>
      </div>
    </ts-card>
  `,
  styles: [
    `
      .ts-money-row.is-later,
      .ts-money-row.is-later strong { color: var(--ts-ink-faint, #9a98a3); }
      .ts-money-row.is-later span { font-size: 13px; }
      .ts-money-row.is-of { padding-top: 2px; color: var(--ts-ink-muted, #6e6c78); font-size: 13px; }
    `
  ]
})
export class MoneyCardComponent {
  @Input({ required: true }) b!: BookingDetails;
  amount = billAmount;

  /** What of the total was paid from the wallet. */
  get wallet(): number {
    return this.b.money.paidFromWallet ?? 0;
  }
}

export const BOOKING_PARTS = [BookingCardComponent, CustomerCardComponent, ItemCardComponent, MoneyCardComponent] as const;
