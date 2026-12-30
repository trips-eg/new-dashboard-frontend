import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { BookingItem } from './bookings-api';
import { ItemCardComponent } from './booking-parts';

/** 30 Dec 2026 (the owner: «اظهر ال addons في الحجز عند الادمن والفيندور»): the booking details name an outing's add-ons. */
describe("booking details: an outing's add-ons (30 Dec 2026)", () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [{ provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } }]
    })
  );

  function rows(addOns?: BookingItem['addOns']): HTMLElement[] {
    const f = TestBed.createComponent(ItemCardComponent);
    f.componentInstance.item = { itemType: 2, itemId: 12, name: 'Dream Park', adults: 2, childs: 0, productPrice: 0, clientPaid: 0, addOns } as BookingItem;
    f.detectChanges();
    return Array.from((f.nativeElement as HTMLElement).querySelectorAll('[data-add-on]'));
  }

  it('shows a line per add-on with how many and what they cost together, the label once', () => {
    const lines = rows([
      { addOnId: 1, name: 'تصوير', count: 2, price: 50 },
      { addOnId: 2, name: 'وجبة', count: 1, price: 75.5 }
    ]);
    expect(lines.length).toBe(2);
    expect(lines[0].textContent).toContain('APP.addOns');
    expect(lines[0].textContent).toContain('تصوير × 2 · 100 APP.egp');
    expect(lines[1].textContent).not.toContain('APP.addOns');
    expect(lines[1].textContent).toContain('وجبة × 1 · 75.5');
  });

  it('shows no line without add-ons, or from an older server', () => {
    expect(rows([]).length).toBe(0);
    expect(rows(null).length).toBe(0);
    expect(rows().length).toBe(0);
  });
});
