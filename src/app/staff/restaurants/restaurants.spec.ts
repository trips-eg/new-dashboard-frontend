import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { StaffSession } from '../core/session';
import { StaffDialogs } from '../ui/dialogs';
import { RestaurantComponent, RestaurantsApi, RestaurantsComponent, StaffRestaurant, restaurantState } from './restaurants.component';

/** 6 Dec 2026, the owner: the dashboard had no restaurants at all; «المطاعم» now sits with the products. */
describe('dashboard restaurants', () => {
  const base: StaffRestaurant = {
    id: 3,
    companyId: 9,
    companyName: 'مشويات',
    name: 'مشويات الشيخ',
    cuisines: ['مشويات'],
    area: 'المعادي',
    isPublished: true,
    isBlocked: false,
    isVisible: true,
    acceptsDineIn: true,
    deliveryEnabled: false,
    maxDiscountPercent: 20,
    dishesCount: 2,
    hiddenDishesCount: 0
  };
  let calls: { what: string; body: unknown }[];
  let rows: StaffRestaurant[];

  beforeEach(() => {
    calls = [];
    rows = [
      base,
      { ...base, id: 4, name: 'Yugen Sushi', isVisible: false, isPublished: false, area: 'الزمالك' },
      { ...base, id: 5, name: 'Blocked', isVisible: false, isBlocked: true }
    ];
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '3' } } } },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true), events: of() } },
        { provide: StaffSession, useValue: { can: () => true, isVendor: false } },
        { provide: StaffDialogs, useValue: { confirm: () => Promise.resolve(true) } },
        {
          provide: RestaurantsApi,
          useValue: {
            list: () => of(rows),
            get: () =>
              of({
                ...base,
                openingHours: [{ dayOfWeek: 5, opens: '12:00:00', closes: '23:30:00' }],
                menu: [
                  { id: 1, section: 'مشويات', name: 'كفتة', priceBefore: 200, price: 160, discountPercent: 20, isAvailable: true },
                  { id: 2, section: null, name: 'عيش', priceBefore: 10, price: 10, discountPercent: 0, isAvailable: false },
                  { id: 3, section: 'مشويات', name: 'draft', priceBefore: 1, price: 1, discountPercent: 0, isAvailable: true, isDraft: true }
                ]
              }),
            setBlocked: (id: number, v: boolean) => {
              calls.push({ what: 'blocked', body: { id, v } });
              return of(null);
            },
            setFeatured: (id: number, body: unknown) => {
              calls.push({ what: 'featured', body: { id, body } });
              return of(null);
            }
          }
        }
      ]
    });
  });

  it('says why a restaurant is not shown', () => {
    expect(restaurantState(rows[0]).label).toBe('APP.restaurantVisible');
    expect(restaurantState(rows[1]).label).toBe('APP.restaurantDraft');
    expect(restaurantState(rows[2]).label).toBe('APP.restaurantHidden');
    expect(restaurantState({ ...base, isVisible: false }).label).toBe('APP.restaurantWaitsCompany');
  });

  it('lists them with a visible / not visible switch and a search', () => {
    const c = TestBed.runInInjectionContext(() => new RestaurantsComponent());
    c.ngOnInit();
    expect(c.shown().length).toBe(3);
    c.tab = 'visible';
    expect(c.shown().map((r) => r.id)).toEqual([3]);
    c.tab = 'notVisible';
    expect(c.shown().map((r) => r.id)).toEqual([4, 5]);
    c.tab = 'all';
    c.term = 'الزمالك';
    expect(c.shown().map((r) => r.id)).toEqual([4]);
  });

  it('shows the menu by section without drafts, and the week from Saturday', () => {
    const c = TestBed.runInInjectionContext(() => new RestaurantComponent());
    c.ngOnInit();
    expect(c.sections.map((s) => [s.name, s.items.map((i) => i.name)])).toEqual([
      ['مشويات', ['كفتة']],
      ['', ['عيش']]
    ]);
    expect(c.days.length).toBe(7);
    expect(c.days.filter((d) => d.hours).map((d) => d.hours)).toEqual(['12:00 – 23:30']);
    expect(c.days[6].hours).toBe('12:00 – 23:30'); // Friday is the last row
  });

  it('features for 3 months and hides from the page', async () => {
    const c = TestBed.runInInjectionContext(() => new RestaurantComponent());
    c.ngOnInit();
    await c.feature();
    await c.toggleBlocked();
    expect(calls).toEqual([
      { what: 'featured', body: { id: 3, body: { months: 3 } } },
      { what: 'blocked', body: { id: 3, v: true } }
    ]);
  });
});
