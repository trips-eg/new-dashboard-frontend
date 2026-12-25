import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { BookingItem } from './bookings-api';
import { ItemCardComponent } from './booking-parts';

/**
 * 25 Dec 2026 (the owner: «اظهر كود التيكت للادمن في الحجز»): the booking details show the ticket as the scanner does:
 * «رقم التذكرة» (the number on the customer's own ticket, the one the scanner takes) and the serial number of each outing
 * ticket. The server sends both to admins only, so a card without them shows neither row.
 */
describe('booking details: the ticket number and an outing ticket\'s codes (25 Dec 2026)', () => {
  const item = (x: Partial<BookingItem> = {}): BookingItem => ({ itemType: 2, itemId: 1, name: 'سفاري', adults: 2, childs: 0, productPrice: 0, clientPaid: 0, ...x });

  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      // the card's text service reports a failed language load through the toaster
      providers: [{ provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } }]
    })
  );

  function card(x: Partial<BookingItem>): HTMLElement {
    const f = TestBed.createComponent(ItemCardComponent);
    f.componentInstance.item = item(x);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  it('shows «رقم التذكرة» as #number', () => {
    const row = card({ ticketNumber: 6567 }).querySelector('[data-ticket-number]') as HTMLElement;
    expect(row.textContent).toContain('APP.ticketNumber');
    expect(row.textContent).toContain('#6567');
  });

  it('lists every code under «الأرقام التسلسلية» and marks the one already checked in', () => {
    const el = card({
      ticketNumber: 6567,
      ticketCodes: [
        { code: 'OT-20261225113422-W8H5Q', isUsed: true, usedAt: '2026-12-25T19:05:00' },
        { code: 'DP-000417', isUsed: false }
      ]
    });
    const row = el.querySelector('[data-ticket-codes]') as HTMLElement;
    expect(row.querySelector('.ts-row__label')?.textContent).toContain('APP.scanSerials');
    const chips = Array.from(row.querySelectorAll('.ts-scan-serial')) as HTMLElement[];
    expect(chips.map((c) => c.textContent?.trim())).toEqual(['OT-20261225113422-W8H5Q', 'DP-000417']);
    expect(chips.map((c) => c.classList.contains('is-used'))).toEqual([true, false]);
    expect(chips[0].querySelector('.ti-check')).not.toBeNull();
    expect(chips[1].querySelector('.ti-ticket')).not.toBeNull();
  });

  it('shows neither row when the server sends none (a vendor)', () => {
    expect(card({}).querySelector('[data-ticket-number]')).toBeNull();
    expect(card({ ticketNumber: null }).querySelector('[data-ticket-number]')).toBeNull();
    expect(card({}).querySelector('[data-ticket-codes]')).toBeNull();
    expect(card({ ticketCodes: [] }).querySelector('[data-ticket-codes]')).toBeNull();
    expect(card({ ticketCodes: null }).querySelector('[data-ticket-codes]')).toBeNull();
  });
});
