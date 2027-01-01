import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { StaffSession } from '../core/session';
import { StaffDialogs } from '../ui/dialogs';
import { RestaurantComponent, RestaurantsApi, StaffRestaurant } from './restaurants.component';
import { MenuDraft } from './restaurants-api';
import { RestaurantMenuImportSheetComponent, discountChips, tripsPriceFor } from './restaurant-manage';
import { DeliveryApi } from './delivery/delivery-api';
import { OperationsApi } from '../operations/operations-api';
import { RdSetupComponent } from './delivery/setup.component';

/**
 * 17 Dec 2026, the owner (as in Trips Partners): a restaurant's discount may be anything from 0% (the server's
 * «أقل نسبة خصم للمطاعم», 0 unless an admin sets it); «ارفع المنيو» takes one discount for every section, one for a whole
 * section or a dish's own; the menu changes a dish's discount next to its switch; «جهّز التوصيل» shows nothing twice.
 */
describe('restaurant menu discounts', () => {
  let errors: string[];
  let applied: any[];
  let calls: { what: string; args: unknown[] }[];
  let answer: string | null;
  let minimum: number;
  let navigated: string[];
  let iconNow: string;

  const draft = (min: number): MenuDraft => ({
    source: 'pdf',
    pages: 1,
    dishes: 4,
    needsReview: 0,
    minimumDiscountPercent: min,
    discountAdvice: [20, 25, 30],
    warnings: [],
    sections: [
      { name: 'مشويات', dishes: [{ name: 'كفتة', priceBefore: 200 }, { name: 'طرب', priceBefore: 150 }] },
      { name: 'الحلويات', discountPercent: 15, dishes: [{ name: 'رز بلبن', priceBefore: 41 }] },
      { name: 'مشروبات', dishes: [{ name: 'شاي', priceBefore: 20 }] }
    ]
  });

  const restaurant: StaffRestaurant = {
    id: 3,
    companyId: 9,
    companyName: 'مشويات',
    name: 'مشويات الشيخ',
    cuisines: ['grill'],
    isPublished: true,
    isBlocked: false,
    isVisible: true,
    acceptsDineIn: true,
    deliveryEnabled: false,
    maxDiscountPercent: 20,
    dishesCount: 1,
    hiddenDishesCount: 0
  } as StaffRestaurant;

  beforeEach(() => {
    errors = [];
    applied = [];
    calls = [];
    answer = '10';
    minimum = 0;
    navigated = [];
    iconNow = 'grill';
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        // «سجل المنتج» at the end of the page (24 Dec 2026)
        { provide: OperationsApi, useValue: { item: () => of({ createdBy: null, createdAt: null, lastEditedBy: null, lastEditedAt: null, total: 0, operations: [] }) } },
        { provide: ToastrService, useValue: { error: (m: string) => errors.push(m), success: () => undefined } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: (k: string) => (k === 'id' ? '3' : null) } } } },
        {
          provide: Router,
          useValue: {
            navigate: () => Promise.resolve(true),
            navigateByUrl: (url: string) => {
              navigated.push(url);
              return Promise.resolve(true);
            },
            events: of(),
            createUrlTree: () => ({}),
            serializeUrl: () => ''
          }
        },
        { provide: StaffSession, useValue: { isVendor: false, perms: ['Permissions.Company.View', 'Permissions.Company.Create'], can: () => true } },
        { provide: StaffDialogs, useValue: { confirm: () => Promise.resolve(true), ask: () => Promise.resolve(answer) } },
        {
          provide: RestaurantsApi,
          useValue: {
            readMenu: () => of(draft(minimum)),
            applyMenu: (id: number, body: unknown) => {
              applied.push({ id, body });
              return of({ created: 4, skipped: [] });
            },
            get: () =>
              of({
                ...restaurant,
                minimumDiscountPercent: minimum,
                sectionTripsFees: [{ section: 'مشويات', type: 'percent', value: 10 }],
                sectionIcons: [{ section: 'مشويات', icon: iconNow, isSet: iconNow !== 'grill', dishes: 2 }],
                menu: [
                  { id: 1, section: 'مشويات', name: 'كفتة', priceBefore: 200, price: 160, discountPercent: 20, isAvailable: true, sortOrder: 2, imageUrl: '/images/menu/k.jpg', samplePhotoUrl: '/images/menu/samples/kofta-1.jpg' },
                  { id: 2, section: 'مشويات', name: 'طرب', priceBefore: 150, price: 150, discountPercent: 0, isAvailable: true, sortOrder: 3, tripsFeeType: 'fixed', tripsFeeValue: 7, samplePhotoUrl: '/images/menu/samples/tarb-1.jpg' }
                ]
              }),
            setTripsFee: (...args: unknown[]) => {
              calls.push({ what: 'fee', args });
              return of(restaurant);
            },
            updateDish: (...args: unknown[]) => {
              calls.push({ what: 'dish', args });
              return of(null);
            },
            reservations: () => of([]),
            setDishPhotoStyle: (...args: unknown[]) => {
              calls.push({ what: 'photoStyle', args });
              return of({});
            },
            setSectionIcon: (...args: unknown[]) => {
              calls.push({ what: 'icon', args });
              iconNow = (args[2] as string | null) ?? 'grill';
              return of({});
            },
            setSectionDiscount: (...args: unknown[]) => {
              calls.push({ what: 'section', args });
              return of({ dishesRepriced: 2 });
            }
          }
        },
        {
          provide: DeliveryApi,
          useValue: {
            restaurant: () => of({ ...restaurant, menu: [{ id: 1 }, { id: 2 }, { id: 3 }] }),
            branches: () => of([{ id: 1, username: 'a', area: 'المعادي', acceptingOrders: true, ordersNew: 0 }, { id: 2, username: 'b', area: 'الدقي', acceptingOrders: true, ordersNew: 0 }, { id: 3, username: null, area: 'التجمع', acceptingOrders: true, ordersNew: 0 }]),
            audit: () => of([])
          }
        }
      ]
    });
  });

  it('prices 0% at the menu price and offers 0, 10 and 15 only without a minimum', () => {
    expect(tripsPriceFor(200, 0)).toBe(200);
    expect(tripsPriceFor(41, 15)).toBe(34.85); // exact to the piastre (19 Dec 2026)
    expect(tripsPriceFor(200, 10, 20)).toBe(160);
    expect(discountChips(0, [20, 25, 30])).toEqual([0, 10, 15, 20, 25, 30]);
    expect(discountChips(20, [20, 25, 30])).toEqual([20, 25, 30]);
    expect(discountChips(0, [10, 20])).toEqual([0, 10, 15, 20]);
  });

  describe('«ارفع المنيو»', () => {
    const sheet = () => {
      const f = TestBed.createComponent(RestaurantMenuImportSheetComponent);
      f.componentInstance.restaurantId = 3;
      f.componentInstance.files = [new File(['x'], 'menu.pdf', { type: 'application/pdf' })];
      f.componentInstance.read();
      f.detectChanges();
      return f;
    };

    it('shows a section discount per section and a discount box next to every dish', () => {
      const f = sheet();
      const el: HTMLElement = f.nativeElement;
      expect(el.querySelectorAll('[data-dish-percent]').length).toBe(4);
      expect(Array.from(el.querySelectorAll('[data-section]')).map((x) => x.getAttribute('data-section'))).toEqual(['مشويات', 'الحلويات', 'مشروبات']);
      // a section that already has a discount starts with it
      expect(f.componentInstance.sectionPercent['الحلويات']).toBe('15');
      expect(el.querySelectorAll('[data-dish-preview]').length).toBe(4);
      expect(f.componentInstance.chips()).toEqual([0, 10, 15, 20, 25, 30]);
    });

    it('saves 0% for every section, a section at 10% and a dish with its own 15%', () => {
      const c = sheet().componentInstance;
      c.discount = '0';
      c.sectionPercent['مشروبات'] = '10';
      c.rows.find((r) => r.name === 'كفتة')!.percent = '15';
      expect(c.preview(c.rows.find((r) => r.name === 'طرب')!)).toEqual({ price: 150, percent: 0 });
      expect(c.preview(c.rows.find((r) => r.name === 'كفتة')!)).toEqual({ price: 170, percent: 15 });
      c.apply();
      expect(errors).toEqual([]);
      expect(applied.length).toBe(1);
      expect(applied[0].body).toEqual({
        dishes: [
          { section: 'مشويات', name: 'كفتة', description: null, priceBefore: 200, price: 170 },
          { section: 'مشويات', name: 'طرب', description: null, priceBefore: 150 },
          { section: 'الحلويات', name: 'رز بلبن', description: null, priceBefore: 41 },
          { section: 'مشروبات', name: 'شاي', description: null, priceBefore: 20 }
        ],
        // الحلويات keeps its saved 15% (not sent again: that would reprice it)
        sectionDiscounts: [{ section: 'مشروبات', discountPercent: 10 }],
        defaultDiscountPercent: 0
      });
    });

    it('needs no general discount when every dish has its own or its section has one', () => {
      const c = sheet().componentInstance;
      c.discount = '';
      c.sectionPercent['مشويات'] = '0';
      c.rows.find((r) => r.name === 'شاي')!.percent = '5';
      c.apply();
      expect(errors).toEqual([]);
      expect(applied[0].body.defaultDiscountPercent).toBeNull();
      expect(applied[0].body.sectionDiscounts).toEqual([{ section: 'مشويات', discountPercent: 0 }]);
      expect(applied[0].body.dishes[3]).toEqual({ section: 'مشروبات', name: 'شاي', description: null, priceBefore: 20, price: 19 });
    });

    it('asks for the general discount when a dish has none, and keeps a server minimum', () => {
      let c = sheet().componentInstance;
      c.discount = '';
      c.apply();
      expect(applied.length).toBe(0);
      expect(errors).toEqual(['APP.rsSectionDiscountRequired']);

      minimum = 20;
      errors = [];
      c = sheet().componentInstance;
      expect(c.chips()).toEqual([20, 25, 30]);
      c.discount = '20';
      c.rows[0].percent = '10';
      c.apply();
      expect(applied.length).toBe(0);
      expect(errors).toEqual(['«كفتة»: APP.rsDishDiscountRange']);
    });
  });

  describe('the menu on the restaurant page', () => {
    const page = () => {
      const c = TestBed.runInInjectionContext(() => new RestaurantComponent());
      c.ngOnInit();
      return c;
    };

    it("changes a dish's discount, to 0% too, keeping the rest of the dish", async () => {
      const c = page();
      const kofta = c.sections[0].items[0];
      await c.editDishDiscount(kofta);
      answer = '0';
      await c.editDishDiscount(kofta);
      expect(calls.map((x) => x.what)).toEqual(['dish', 'dish']);
      expect(calls[0].args.slice(0, 2)).toEqual([3, 1]);
      expect(calls[0].args[2]).toEqual(jasmine.objectContaining({ name: 'كفتة', priceBefore: 200, price: 180, isAvailable: true, imageUrl: '/images/menu/k.jpg', sortOrder: 2 }));
      expect(calls[1].args[2]).toEqual(jasmine.objectContaining({ price: 200 }));
    });

    it('refuses a discount under the server minimum and over 90%', async () => {
      minimum = 20;
      const c = page();
      await c.editDishDiscount(c.sections[0].items[0]);
      answer = '95';
      await c.editDishDiscount(c.sections[0].items[0]);
      expect(calls).toEqual([]);
      expect(errors).toEqual(['APP.rsDishDiscountRange', 'APP.rsDishDiscountRange']);
    });

    it('takes a 0% section discount', async () => {
      answer = '0';
      const c = page();
      await c.editSectionDiscount('مشويات');
      expect(calls).toEqual([{ what: 'section', args: [3, 'مشويات', 0] }]);
    });
  });

  describe('«شكل الصورة» (19 Dec 2026)', () => {
    it('a dish with a photo opens the three styles with how the app shows it now, and saves the one picked', async () => {
      const f = TestBed.createComponent(RestaurantComponent);
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
      const el = f.nativeElement as HTMLElement;
      expect(el.querySelector('[data-dish-photo-style="1"]')).not.toBeNull();
      expect(el.querySelector('[data-dish-photo-style="2"]')).toBeNull();

      (el.querySelector('[data-dish-photo-style="1"]') as HTMLButtonElement).click();
      f.detectChanges();
      const picker = el.querySelector('[data-photo-style-picker="1"]')!;
      expect(picker.querySelectorAll('[data-photo-style]').length).toBe(3);
      expect(picker.querySelector('[data-photo-style="auto"]')!.classList).toContain('is-on');
      expect(picker.querySelector('[data-photo-style-now]')!.textContent).toContain('APP.rsPhotoStyleNowWhole');

      (picker.querySelector('[data-photo-style="whole"]') as HTMLButtonElement).click();
      f.detectChanges();
      expect(calls.filter((c) => c.what === 'photoStyle')).toEqual([{ what: 'photoStyle', args: [3, 1, 'whole'] }]);
      expect(el.querySelector('[data-photo-style-picker]')).toBeNull();
    });
  });

  describe('the library photos (31 Dec 2026)', () => {
    it("a dish without its own photo shows the library's, marked by an icon and no words (1 Jan 2027); its own photo stands unmarked", async () => {
      const f = TestBed.createComponent(RestaurantComponent);
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
      const el = f.nativeElement as HTMLElement;
      const mark = el.querySelector('[data-dish-sample="2"]')!;
      expect(mark.textContent!.trim()).toBe('');
      expect(mark.getAttribute('title')).toBe('RSP.sampleHint');
      expect(el.querySelector('[data-dish-sample="1"]')).toBeNull();
      const pictures = Array.from(el.querySelectorAll('.ts-rp-dish__img img')).map((i) => i.getAttribute('src')!);
      expect(pictures[0]).toContain('/images/menu/k.jpg');
      expect(pictures[1]).toContain('/images/menu/samples/tarb-1.jpg');
      // the photo style is about the restaurant's own photo only
      expect(el.querySelector('[data-dish-photo-style="2"]')).toBeNull();
    });
  });

  describe('«أيقونة القسم» (19 Dec 2026)', () => {
    it("shows the section's icon, opens the 22, saves the one picked and gives it back to the name's", async () => {
      const f = TestBed.createComponent(RestaurantComponent);
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
      const el = f.nativeElement as HTMLElement;
      const badge = () => el.querySelector('[data-section-icon="مشويات"]') as HTMLButtonElement;
      expect(badge().querySelector('i')!.classList).toContain('ti-grill');
      expect(el.querySelector('[data-icon-picker]')).toBeNull();

      badge().click();
      f.detectChanges();
      expect(el.querySelectorAll('[data-icon-picker="مشويات"] [data-icon]').length).toBe(22);
      expect(el.querySelector('[data-icon="grill"]')!.classList).toContain('is-on');
      expect(el.querySelector('[data-icon-auto]')).toBeNull();

      (el.querySelector('[data-icon="kebab"]') as HTMLButtonElement).click();
      f.detectChanges();
      expect(calls.filter((c) => c.what === 'icon')).toEqual([{ what: 'icon', args: [3, 'مشويات', 'kebab'] }]);
      expect(el.querySelector('[data-icon-picker]')).toBeNull();
      expect(badge().querySelector('i')!.classList).toContain('ti-meat');

      badge().click();
      f.detectChanges();
      (el.querySelector('[data-icon-auto]') as HTMLButtonElement).click();
      f.detectChanges();
      expect(calls.filter((c) => c.what === 'icon').pop()!.args).toEqual([3, 'مشويات', null]);
      expect(badge().querySelector('i')!.classList).toContain('ti-grill');
    });
  });

  describe('«رسوم Trips» like the discount (17 Dec 2026)', () => {
    const page = async () => {
      const f = TestBed.createComponent(RestaurantComponent);
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
      return { f, el: f.nativeElement as HTMLElement, card: () => f.componentInstance.feeCard! };
    };

    it("shows a section's and a dish's own fee and saves a dish's fee per piece", async () => {
      const { f, el, card } = await page();
      expect(el.querySelector('[data-section-fee-tag="مشويات"]')).not.toBeNull();
      expect(el.querySelector('[data-dish-fee-line="2"]')).not.toBeNull();
      expect(el.querySelector('[data-dish-fee-line="1"]')).toBeNull();
      // the fee card lists the sections, then the dishes, with their own fee
      expect(Array.from(el.querySelectorAll('[data-own-fee]')).map((x) => x.getAttribute('data-own-fee'))).toEqual(['s:مشويات', 'd:2']);

      (el.querySelector('[data-dish-fee="1"]') as HTMLButtonElement).click();
      f.detectChanges();
      expect(card().editing).toBeTrue();
      expect(card().target).toEqual({ menuItemId: 1, name: 'كفتة' });
      expect(card().mode).toBe('general');
      expect(card().valueLabel()).toBe('RD.feePercentItemLabel');
      card().pick('fixed');
      expect(card().valueLabel()).toBe('RD.feeFixedPieceLabel');
      card().value = '7';
      card().save();
      expect(calls.find((c) => c.what === 'fee')!.args).toEqual([3, 'fixed', 7, { menuItemId: 1, name: 'كفتة' }]);
    });

    it("opens a section's fee at its own percent and clears it back to the restaurant's", async () => {
      const { f, el, card } = await page();
      (el.querySelector('[data-section-fee="مشويات"]') as HTMLButtonElement).click();
      f.detectChanges();
      expect(card().sheetTitle()).toBe('RD.feeSectionTitle');
      expect([card().mode, card().value]).toEqual(['percent', '10']);
      card().pick('general');
      card().save();
      expect(calls.find((c) => c.what === 'fee')!.args).toEqual([3, null, null, { section: 'مشويات', name: 'مشويات' }]);
    });

    it('keeps the restaurant fee as it was, and refuses a percent over 100', async () => {
      const { el, card } = await page();
      (el.querySelector('ts-restaurant-trips-fee [card-action]') as HTMLButtonElement).click();
      expect(card().target).toBeNull();
      expect(card().valueLabel()).toBe('RD.feePercentLabel');
      card().pick('percent');
      card().value = '120';
      card().save();
      expect(card().error).toBe('RD.feePercentRange');
      card().value = '5';
      card().save();
      expect(calls.filter((c) => c.what === 'fee').map((c) => c.args)).toEqual([[3, 'percent', 5, null]]);
    });
  });

  describe('«إدارة المطعم» has everything (17 Dec 2026)', () => {
    it('holds the delivery screens; «جهّز التوصيل» and «عدّل التوصيل» are gone; the hub keeps the switch and the orders', async () => {
      const f = TestBed.createComponent(RestaurantComponent);
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
      const el: HTMLElement = f.nativeElement;
      const text = el.textContent ?? '';
      const manage = Array.from(el.querySelectorAll('[data-manage]')).map((x) => x.getAttribute('data-manage'));
      // 20 Dec 2026: «أول الوردية» sits over the menu, the branch screens in the «الفروع والتوصيل» tab
      expect(manage).toEqual(['shift', 'branches', 'zones', 'settings']);
      expect(text).not.toContain('RD.setupTitle');
      expect(text).not.toContain('APP.rsDeliveryEdit');
      // nothing else went: the other chips, the delivery card's «تعديل» and the hub's switch and orders stay
      for (const k of ['APP.editData', 'APP.rsHoursEdit', 'APP.rsAddDish', 'APP.rsImportTitle', 'RD.hubTitle', 'RD.branchTakingOrders', 'RD.deliveryOrders']) expect(text).toContain(k);
      expect(f.componentInstance.branchesLink).toBe('/a/products/restaurants/3/branches');
      (el.querySelector('[data-manage="zones"]') as HTMLButtonElement).click();
      f.detectChanges();
      await f.whenStable();
      // one branch would open at once; with three the picker asks which
      expect(el.querySelector('ts-rd-branch-sheet')).not.toBeNull();
    });

    it('20 Dec 2026: every dish button carries its name, and the tabs show one part of the page at a time', async () => {
      const f = TestBed.createComponent(RestaurantComponent);
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
      const el: HTMLElement = f.nativeElement;
      const tools = el.querySelector('.ts-rp-tools') as HTMLElement;
      for (const k of ['APP.rsDishVisible', 'RSP.photo', 'RSP.discount', 'RD.feeTitle', 'APP.edit', 'APP.delete']) expect(tools.textContent).toContain(k);
      // the legend explains the same buttons («رسوم Trips» is there for an admin)
      expect(f.componentInstance.legend.map((x) => x.label)).toEqual(['APP.rsDishVisible', 'RSP.photo', 'RSP.style', 'RSP.discount', 'RD.feeTitle', 'APP.edit', 'APP.delete']);
      const shown = () => Array.from(el.querySelectorAll('.ts-rp-main [data-panel]')).filter((x) => !(x as HTMLElement).hidden).map((x) => x.getAttribute('data-panel'));
      expect(shown()).toEqual(['menu']);
      (el.querySelector('[data-tab="delivery"]') as HTMLButtonElement).click();
      f.detectChanges();
      expect(shown()).toEqual(['delivery']);
      (el.querySelector('[data-tab="bookings"]') as HTMLButtonElement).click();
      f.detectChanges();
      expect(shown()).toEqual(['bookings']);
      // «نظرة عامة» (a tab on a phone or tablet) is the details column; on a wide screen the menu stays beside it
      (el.querySelector('[data-tab="about"]') as HTMLButtonElement).click();
      f.detectChanges();
      expect(shown()).toEqual(['menu']);
      expect(el.querySelector('.ts-rp')!.classList.contains('is-tab-about')).toBeTrue();
      expect(el.querySelector('.ts-rp-side')!.textContent).toContain('RSP.about');
    });
  });

  describe('«جهّز التوصيل»', () => {
    it('shows the branches once, as a line that opens them, and «ارفع المنيو» once', () => {
      const f = TestBed.createComponent(RdSetupComponent);
      f.detectChanges();
      const el: HTMLElement = f.nativeElement;
      const text = el.textContent ?? '';
      expect(text).not.toContain('RD.seeBranches');
      expect(text).not.toContain('RD.readMenuPdf');
      expect(text.split('RD.setupBranchesAdded').length - 1).toBe(1);
      // nothing else went: the sheet, one by one, the menu box and the delivery rows stay
      for (const k of ['RD.uploadSheet', 'RD.addOneByOne', 'RD.uploadMenu', 'RD.setupMenuHas', 'RD.zonesAndFees', 'RD.deliverySettings']) expect(text).toContain(k);
      (el.querySelector('[data-setup-branches] button') as HTMLButtonElement).click();
      (el.querySelector('[data-setup-menu] button') as HTMLButtonElement).click();
      expect(navigated).toEqual(['/a/products/restaurants/3/branches', '/a/products/restaurants/3']);
    });
  });
});
