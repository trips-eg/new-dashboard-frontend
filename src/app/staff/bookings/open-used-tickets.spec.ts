import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { BookingItem, BookingRow } from './bookings-api';
import { BookingCardComponent, ItemCardComponent, itemWhen, ticketsUsed } from './booking-parts';

/**
 * 30 Dec 2026, the owner: an outing booked with no set day says so (its last day read as the day of the outing), and a
 * scanned ticket says «مستخدمة» with its day and time.
 */
describe('bookings: no set day and used tickets (30 Dec 2026)', () => {
  const tr = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);
  const item = (x: Partial<BookingItem> = {}): BookingItem => ({ itemType: 2, itemId: 1, name: 'دريم بارك', adults: 2, childs: 0, productPrice: 0, clientPaid: 0, ...x });

  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [{ provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } }]
    })
  );

  it('an outing with no day says so; a table «أي وقت» keeps its own words', () => {
    expect(itemWhen(item({ to: '2027-04-30T00:00:00' }), false, tr)).toBe('APP.noSetDayUntil:{"date":"30 Apr 2027"}');
    const table = item({ itemType: 7, restaurant: { kind: 'ترابيزة', isTable: true, anyTime: true, validUntil: '2027-04-30T00:00:00' } });
    expect(itemWhen(table, false, tr)).toContain('APP.openTicketValid');
  });

  it('is used once every outing ticket was scanned, at the last scan', () => {
    const a = item({ scanned: true, scannedAt: '2026-12-29T19:15:00' });
    const b = item({ scanned: true, scannedAt: '2026-12-29T19:40:00' });
    expect(ticketsUsed([a, b], false, tr)).toContain('7:40');
    expect(ticketsUsed([a, item({ scanned: false })], false, tr)).toBe('');
    expect(ticketsUsed([a, item({ itemType: 1 })], false, tr)).toContain('APP.ticketsUsedOn');
    expect(ticketsUsed([item({ scanned: true })], false, tr)).toBe('APP.ticketsUsedNow');
    expect(ticketsUsed([item()], false, tr)).toBe('');
    expect(ticketsUsed(null, false, tr)).toBe('');
  });

  it('shows the badge on the list card and the details card, only when used', () => {
    for (const scanned of [true, false]) {
      const i = item({ scanned, scannedAt: scanned ? '2026-12-29T19:15:00' : null });
      const card = TestBed.createComponent(BookingCardComponent);
      card.componentInstance.b = { id: 1, reference: 'BK-1', status: 4, statusName: 'مكتمل', customer: { name: 'Mona' }, items: [i], subtotal: 0, netTotal: 850, paidFromBonus: 0 } as unknown as BookingRow;
      card.detectChanges();
      expect(!!card.nativeElement.querySelector('[data-used]')).toBe(scanned);
      const details = TestBed.createComponent(ItemCardComponent);
      details.componentInstance.item = i;
      details.detectChanges();
      expect(!!details.nativeElement.querySelector('[data-item-used]')).toBe(scanned);
    }
  });
});
