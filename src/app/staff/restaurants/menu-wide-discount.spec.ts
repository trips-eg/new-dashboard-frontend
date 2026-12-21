import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { StaffSession } from '../core/session';
import { StaffDialogs } from '../ui/dialogs';
import { RestaurantComponent, RestaurantsApi, StaffRestaurant } from './restaurants.component';

/**
 * 21 Dec 2026, the owner: «ضيف اوبشن اني اعدل الخصم المطبق على المنيو كامل» and «ضيف جنب كل سهم يفتح ويقفل عشان المنيو
 * لو كبير». One discount for the whole menu, and sections that fold (a long menu starts folded).
 */
describe('whole-menu discount and folding sections', () => {
  const dish = (id: number, section: string | null, priceBefore = 100, price = 80) => ({
    id,
    section,
    name: `صنف ${id}`,
    priceBefore,
    price,
    discountPercent: Math.round((1 - price / priceBefore) * 100),
    isAvailable: true,
    sortOrder: id
  });

  let restaurant: StaffRestaurant;
  let calls: { what: string; args: unknown[] }[];
  let answer: string | null;

  beforeEach(() => {
    calls = [];
    answer = '15';
    restaurant = {
      id: 3,
      companyId: 9,
      companyName: 'مشويات',
      name: 'مشويات الشيخ',
      cuisines: [],
      isPublished: true,
      isBlocked: false,
      isVisible: true,
      acceptsDineIn: true,
      deliveryEnabled: false,
      maxDiscountPercent: 20,
      minimumDiscountPercent: 0,
      dishesCount: 3,
      hiddenDishesCount: 0,
      menu: [dish(1, 'مشويات'), dish(2, 'مشويات'), dish(3, 'حلويات'), dish(4, null, 50, 50)],
      sectionDiscounts: [
        { section: 'مشويات', discountPercent: 20, dishes: 1, drafts: 0 },
        { section: 'حلويات', discountPercent: 10 }
      ]
    } as unknown as StaffRestaurant;
    const session: any = { isVendor: false, perms: ['Permissions.Company.View', 'Permissions.Company.Create'] };
    session.can = (p: string) => session.perms.includes(p);
    const record = (what: string, reply: unknown) => (...args: unknown[]) => {
      calls.push({ what, args });
      return of(reply);
    };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: (k: string) => (k === 'id' ? '3' : null) } } } },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true), events: of() } },
        { provide: StaffSession, useValue: session },
        { provide: StaffDialogs, useValue: { confirm: () => Promise.resolve(true), ask: () => Promise.resolve(answer) } },
        {
          provide: RestaurantsApi,
          useValue: {
            get: () => of(restaurant),
            setSectionDiscounts: record('sections', { dishesRepriced: 3 }),
            updateDish: record('dish', null)
          }
        }
      ]
    });
  });

  const page = () => {
    const c = TestBed.runInInjectionContext(() => new RestaurantComponent());
    c.ngOnInit();
    return c;
  };

  it('sends every section the discount and prices each dish without a section', async () => {
    const c = page();
    expect(c.menuDiscount()).toBeNull(); // 20%, 10% and none: no single discount
    await c.editMenuDiscount();
    expect(calls.map((x) => x.what)).toEqual(['sections', 'dish']);
    expect(calls[0].args).toEqual([
      3,
      [
        { section: 'مشويات', discountPercent: 15 },
        { section: 'حلويات', discountPercent: 15 }
      ]
    ]);
    expect(calls[1].args[1]).toBe(4);
    expect(calls[1].args[2]).toEqual(jasmine.objectContaining({ price: 42.5 }));
  });

  it('shows the menu discount when every section and loose dish has the same one', () => {
    restaurant.sectionDiscounts = [
      { section: 'مشويات', discountPercent: 20, dishes: 1, drafts: 0 },
      { section: 'حلويات', discountPercent: 20, dishes: 1, drafts: 0 }
    ];
    restaurant.menu = restaurant.menu!.filter((m) => m.section);
    expect(page().menuDiscount()).toEqual({ percent: 20 });
  });

  it('refuses a discount over 90% and sends nothing', async () => {
    answer = '95';
    await page().editMenuDiscount();
    expect(calls).toEqual([]);
  });

  it('keeps a short menu open and folds a long one; arrows open and close one section or all', () => {
    expect(page().isClosed('مشويات')).toBeFalse();
    restaurant.menu = Array.from({ length: 14 }, (_, i) => dish(i + 1, i % 2 ? 'مشويات' : 'حلويات'));
    const c = page();
    expect(c.isClosed('مشويات')).toBeTrue();
    expect(c.isClosed('حلويات')).toBeTrue();
    c.toggleSection('مشويات');
    expect(c.isClosed('مشويات')).toBeFalse();
    c.load(); // after a save the page reads the restaurant again: what is open stays open
    expect(c.isClosed('مشويات')).toBeFalse();
    expect(c.isClosed('حلويات')).toBeTrue();
    c.setAllOpen(true);
    expect(c.isClosed('حلويات')).toBeFalse();
    c.setAllOpen(false);
    expect(c.isClosed('مشويات')).toBeTrue();
  });
});
