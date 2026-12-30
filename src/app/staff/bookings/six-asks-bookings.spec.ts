import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { FiltersApi } from '../core/query';
import { StaffSession } from '../core/session';
import { fmtClock } from '../core/format';
import { BookingDetails, BookingItem, BookingRow, BookingsApi } from './bookings-api';
import { BOOKING_MODULES, BookingCardComponent, ItemCardComponent, MoneyCardComponent, billAmount, itemTime, itemWhen, itemWhenLabel } from './booking-parts';
import { BookingWatch } from './booking-watch';
import { BookingsComponent } from './bookings.component';

/**
 * 20 Dec 2026 (the owner: «الرسوم بتتحسب غلط في الداش», «شاشة الحجوزات لسه مفيهاش اوردرات المطاعم», the time the
 * customer goes): the bill adds up (a negative «الباقي بعد العربون» line, the wallet as "of which"), every item shows
 * its day and time, and the list has a «مطاعم» chip and restaurant cards.
 */
describe('bookings: bill, time and restaurant orders (20 Dec 2026)', () => {
  const tr = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);
  const item = (x: Partial<BookingItem> = {}): BookingItem => ({ itemType: 2, itemId: 1, name: 'سفاري', adults: 2, childs: 0, productPrice: 0, clientPaid: 0, ...x });

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true), events: of() } },
        { provide: ActivatedRoute, useValue: { snapshot: { data: {}, params: {}, paramMap: { get: () => null } } } },
        { provide: StaffSession, useValue: { can: () => true, isVendor: false } },
        { provide: BookingsApi, useValue: { list: () => of({ page: { items: [], total: 0 } }) } },
        { provide: FiltersApi, useValue: { schema: () => of(null) } },
        { provide: BookingWatch, useValue: { changed: of(), sound: true } }
      ]
    });
  });

  it('writes a negative bill line as "− 64,000", not "-64,000"', () => {
    expect(billAmount(-64000)).toBe('− 64,000');
    expect(billAmount(100000)).toBe('100,000');
    expect(billAmount(null)).toBe('0');
  });

  it('shows the deposit rest muted and the wallet as an "of which" line after the total, without a minus', () => {
    const b = {
      money: {
        lines: [
          { label: 'عمرة رجب', amount: 80000 },
          { label: 'عمرة رجب · الباقي بعد العربون (بيتدفع بعدين)', amount: -64000 }
        ],
        fees: 320,
        paidFromBonus: 0,
        paidFromWallet: 500,
        netTotal: 16320
      }
    } as unknown as BookingDetails;
    const f = TestBed.createComponent(MoneyCardComponent);
    f.componentInstance.b = b;
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    const later = el.querySelector('[data-later]') as HTMLElement;
    expect(later.textContent).toContain('− 64,000');
    expect(later.classList).toContain('is-later');
    const rows = Array.from(el.querySelectorAll('.ts-money-row'));
    const total = rows.findIndex((r) => r.classList.contains('is-total'));
    const wallet = el.querySelector('[data-of-wallet]') as HTMLElement;
    expect(rows.indexOf(wallet)).toBe(total + 1);
    expect(wallet.textContent).toContain('APP.ofWhichWallet');
    expect(wallet.textContent).toContain('500');
    expect(wallet.textContent).not.toContain('−');
  });

  it('has no wallet line when nothing came from the wallet', () => {
    const f = TestBed.createComponent(MoneyCardComponent);
    f.componentInstance.b = { money: { lines: [{ label: 'x', amount: 100 }], paidFromWallet: 0, netTotal: 100 } } as unknown as BookingDetails;
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-of-wallet]')).toBeNull();
    expect(f.nativeElement.textContent).not.toContain('APP.fromWallet');
  });

  it('formats "HH:mm" as a 12-hour time with ص / م', () => {
    expect(fmtClock('19:00', true)).toContain('7:00');
    expect(fmtClock('19:00', true)).toContain('م');
    expect(fmtClock('07:05', true)).toContain('ص');
    expect(fmtClock('07:05', false)).toBe('7:05 AM');
    expect(fmtClock('21:30:00', false)).toBe('9:30 PM');
    expect(fmtClock(null, true)).toBe('');
    expect(fmtClock('25:00', true)).toBe('');
  });

  it('says when the customer goes: day and time, an open ticket, «أول ما يجهز»', () => {
    const outing = item({ travelDate: '2027-04-02T00:00:00', startTime: '19:00', endTime: '21:30' });
    const when = itemWhen(outing, false, tr);
    expect(when).toContain('Friday 2 April');
    expect(when).toContain('7:00 PM – 9:30 PM');
    expect(itemWhen(outing, false, tr, true)).toBe('2 Apr 2027 · 7:00 PM – 9:30 PM');
    // an open outing ticket: no date, usable until its last day
    expect(itemWhen(item({ travelDate: null, from: null, to: '2027-04-30T00:00:00' }), false, tr)).toBe('APP.noSetDayUntil:{"date":"30 Apr 2027"}');
    expect(itemWhen(item({ travelDate: null, to: '2027-04-30T00:00:00' }), false, tr, true)).toBe('APP.noSetDayUntil:{"date":"30 Apr 2027"}');
    // a pickup «أول ما يجهز» and a timed table
    const asap = item({ itemType: 7, travelDate: '2027-04-02T13:00:00', restaurant: { kind: 'استلام من الفرع', isPickup: true, pickupAsap: true } });
    expect(itemTime(asap, true, tr)).toBe('APP.pickupAsap');
    expect(itemWhen(asap, false, tr)).toContain('APP.pickupAsap');
    // once paid: when it should be ready (30 Dec 2026)
    const about = item({ ...asap, restaurant: { ...asap.restaurant!, expectedFrom: '2027-04-02T13:25:00', expectedTo: '2027-04-02T13:25:00' } });
    expect(itemTime(about, false, tr)).toBe('RD.readyAbout:{"time":"1:25 PM"}');
    expect(itemWhenLabel(asap.restaurant)).toBe('APP.bkPickupTime');
    expect(itemWhenLabel({ kind: 'ترابيزة', isTable: true })).toBe('APP.bkTableTime');
    // a delivery: the picked time, or «في أقرب وقت» with its window (the list's card without it)
    const courier = { kind: 'دليفري', isDelivery: true };
    expect(itemWhenLabel(courier)).toBe('RD.deliveryTime');
    expect(itemTime(item({ itemType: 7, startTime: '20:30', restaurant: courier }), false, tr)).toBe('8:30 PM');
    const soon = item({ itemType: 7, travelDate: '2027-04-02T13:00:00', restaurant: { ...courier, deliveryAsap: true, expectedFrom: '2027-04-02T14:30:00', expectedTo: '2027-04-02T14:45:00' } });
    expect(itemTime(soon, false, tr)).toBe('RD.deliverSoon · RD.expectedBetween:{"from":"2:30 PM","to":"2:45 PM"}');
    expect(itemWhen(soon, false, tr, true)).toBe('2 Apr 2027 · RD.deliverSoon');
    expect(itemWhenLabel(null)).toBe('APP.dayAndTime');
    // no date at all
    expect(itemWhen(item({ travelDate: null, from: null, to: null }), true, tr)).toBe('');
  });

  it('shows the time on the details item card and the restaurant rating', () => {
    const f = TestBed.createComponent(ItemCardComponent);
    f.componentInstance.item = item({
      itemType: 7,
      name: 'مشويات الشيخ',
      travelDate: '2027-04-02T20:00:00',
      startTime: '20:00',
      restaurant: { kind: 'ترابيزة', isTable: true, ticketCode: 'T-4411', rating: 4, ratingNote: 'الأكل كان سخن' }
    });
    f.detectChanges();
    const text = f.nativeElement.textContent as string;
    expect(text).toContain('APP.bkTableTime');
    expect(text).toContain('8:00');
    expect(text).toContain('T-4411');
    const rating = f.nativeElement.querySelector('[data-rest-rating]') as HTMLElement;
    expect(rating.querySelectorAll('.ti-star-filled').length).toBe(4);
    expect(rating.textContent).toContain('الأكل كان سخن');
  });

  it('offers «مطاعم» (module 5) next to the other module chips', () => {
    expect([...BOOKING_MODULES]).toEqual([1, 2, 3, 4, 5]);
    const c = TestBed.createComponent(BookingsComponent).componentInstance;
    const chips = c.moduleChips;
    expect(chips.map((x) => x.key)).toEqual(['', '1', '2', '3', '4', '5']);
    expect(chips[5].label).toBe('APP.restaurantsChip');
  });

  it('shows a restaurant order\'s kind and ticket code on its card, and strikes the price before discounts', () => {
    const row: BookingRow = {
      id: 9,
      reference: 'R-9',
      createDate: '2026-12-20T12:00:00',
      status: 2,
      statusName: 'مؤكد',
      payChannel: 'easykash',
      hasPaymentProof: false,
      customer: { id: 1, name: 'منى', bookingsCount: 1, completedCount: 0 },
      items: [item({ itemType: 7, name: 'مشويات الشيخ', travelDate: '2026-12-21T19:30:00', startTime: '19:30', restaurant: { kind: 'دليفري', ticketCode: 'D-7781' } })],
      coupon: { code: 'TRIPS10' },
      subtotal: 420,
      couponDiscount: 20,
      paidFromBonus: 0,
      paidFromWallet: 0,
      netTotal: 400
    };
    const f = TestBed.createComponent(BookingCardComponent);
    f.componentInstance.b = row;
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('[data-rest-kind]')?.textContent).toContain('دليفري');
    expect(el.querySelector('[data-rest-code]')?.textContent).toContain('D-7781');
    expect(el.querySelector('.ts-strike')?.textContent).toContain('420');
    expect(f.componentInstance.date).toContain('7:30');

    // 28 Dec 2026: «حجز قبل كده» counts the completed bookings before this one, not every try
    expect(f.componentInstance.customerHistory).toBe('APP.firstBooking');
    f.componentInstance.b = { ...row, customer: { id: 1, name: 'منى', bookingsCount: 13, completedCount: 0, completedBefore: 0 } };
    expect(f.componentInstance.customerHistory).toBe('APP.firstBooking');
    f.componentInstance.b = { ...row, customer: { id: 1, name: 'منى', bookingsCount: 25, completedCount: 4, completedBefore: 3 } };
    expect(f.componentInstance.customerHistory).toBe('APP.bookedBeforeN');
  });
});
