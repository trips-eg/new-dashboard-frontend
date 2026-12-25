import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { BookingItem } from './bookings-api';
import { ItemCardComponent, ticketLine } from './booking-parts';

/**
 * 26 Dec 2026 (the owner): a trip booked by tickets takes children inside the ticket (no child tickets). Booking
 * details show them under the ticket they came with, with their ages; the list's card says how many.
 */
describe('booking details: the children who came with a trip ticket (26 Dec 2026)', () => {
  const tr = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);
  const item = (x: Partial<BookingItem> = {}): BookingItem => ({ itemType: 1, itemId: 1, name: 'رحلة مرسى علم', adults: 3, childs: 3, productPrice: 0, clientPaid: 0, ...x });

  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [{ provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } }]
    })
  );

  it('writes a ticket line with its children and their ages; a line without children as before', () => {
    expect(ticketLine({ name: 'دبل', count: 2 }, tr)).toBe('دبل × 2');
    expect(ticketLine({ name: 'دبل', count: 2, children: 0, childAges: null }, tr)).toBe('دبل × 2');
    expect(ticketLine({ name: 'دبل', count: 2, children: 2, childAges: [5, 9] }, tr)).toBe('دبل × 2 + APP.childsCount:{"n":"2"} (5، 9)');
    // the list's card: how many, without the ages
    expect(ticketLine({ name: 'دبل', count: 2, children: 2, childAges: [5, 9] }, tr, true)).toBe('دبل × 2 + APP.childsCount:{"n":"2"}');
    // an older server sends the count only
    expect(ticketLine({ name: 'سنجل', count: 1, children: 1 }, tr)).toBe('سنجل × 1 + APP.childsCount:{"n":"1"}');
  });

  it('shows each ticket of the item with the children who came with it', () => {
    const f = TestBed.createComponent(ItemCardComponent);
    f.componentInstance.item = item({
      travelDate: '2027-04-02T00:00:00',
      childAges: [5, 9, 7],
      tickets: [
        { name: 'تذكرة فرد في غرفة دبل', count: 2, children: 2, childAges: [5, 9], childrenPrice: 4000 },
        { name: 'سعر الغرفة السنجل', count: 1, children: 1, childAges: [7], childrenPrice: 1500 }
      ]
    });
    f.detectChanges();
    const text = f.nativeElement.textContent as string;
    expect(text).toContain('تذكرة فرد في غرفة دبل × 2 + APP.childsCount (5، 9)');
    expect(text).toContain('سعر الغرفة السنجل × 1 + APP.childsCount (7)');
  });
});
