import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { Observable, of, throwError } from 'rxjs';
import { StaffSession } from '../core/session';
import { ApiError } from '../core/staff-http';
import { StaffDialogs } from '../ui/dialogs';
import { RESTAURANTS_TAB, VendorProductsComponent } from '../products/product-lists.component';
import { RestaurantComponent, RestaurantsApi, RestaurantsComponent, StaffRestaurant, mayStartRestaurant } from './restaurants.component';
import { RestaurantFormComponent, mapLinkState } from './restaurant-form.component';
import { isShortMapLink, latLngInMapLink, mapLinkOf } from './map-link';
import { discountOf, hoursEditor, hoursError, hoursToSend, tripsPriceFor } from './restaurant-manage';

/**
 * 6 Dec 2026, the owner: «عاوز في الداش… المطاعم تبقى مضافة في المنتجات زي الخروجات والسفريات»: restaurants are created,
 * edited and managed from the dashboard (admins and partners), with a «مطاعم» tab in the partner's products.
 */
describe('restaurants as products', () => {
  const base: StaffRestaurant = {
    id: 3,
    companyId: 9,
    companyName: 'مشويات',
    name: 'مشويات الشيخ',
    cuisines: ['grill'],
    area: 'المعادي',
    isPublished: true,
    isBlocked: false,
    isVisible: true,
    acceptsDineIn: true,
    deliveryEnabled: false,
    maxDiscountPercent: 20,
    dishesCount: 1,
    hiddenDishesCount: 0
  };

  let session: any;
  let calls: { what: string; args: unknown[] }[];
  let rows: StaffRestaurant[];
  let navigated: unknown[][];
  let confirms: number;
  let createAnswers: (() => Observable<StaffRestaurant>)[];

  const call = <T>(what: string, answer: T) => (...args: unknown[]) => {
    calls.push({ what, args });
    return of(answer);
  };

  beforeEach(() => {
    session = { isVendor: false, travel: false, outings: false, hajj: false, hotels: false, perms: ['Permissions.Company.View', 'Permissions.Company.Create'] };
    session.can = (p: string) => session.perms.includes(p);
    calls = [];
    navigated = [];
    confirms = 0;
    createAnswers = [];
    rows = [
      base,
      { ...base, id: 4, name: 'Draft', isPublished: false, isVisible: false },
      { ...base, id: 5, name: 'Blocked', isBlocked: true, isVisible: false },
      { ...base, id: 6, name: 'Star', featuredUntil: '2099-01-01T00:00:00' }
    ];
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: (k: string) => (k === 'id' ? routeId : null) } } } },
        {
          provide: Router,
          useValue: {
            navigate: (cmds: unknown[]) => {
              navigated.push(cmds);
              return Promise.resolve(true);
            },
            events: of()
          }
        },
        { provide: StaffSession, useValue: session },
        {
          provide: StaffDialogs,
          useValue: {
            confirm: () => {
              confirms++;
              return Promise.resolve(true);
            },
            ask: () => Promise.resolve('30')
          }
        },
        {
          provide: RestaurantsApi,
          useValue: {
            list: () => of(rows),
            get: () => of({ ...base, logoUrl: '/images/Restaurants/logo.jpg', coverImageUrl: '/images/Restaurants/c.jpg', latitude: 30.1, longitude: 31.2, slotMinutes: 30, openingHours: [{ dayOfWeek: 5, opens: '12:00:00', closes: '01:00:00' }], menu: [{ id: 1, section: 'مشويات', name: 'كفتة', imageUrl: '/images/menu/k.jpg', priceBefore: 200, price: 160, discountPercent: 20, isAvailable: true, sortOrder: 2 }] }),
            create: (body: unknown) => {
              calls.push({ what: 'create', args: [body] });
              return createAnswers.length ? createAnswers.shift()!() : of({ ...base, id: 11 });
            },
            update: call('update', { ...base }),
            uploadFiles: call('files', { ...base }),
            enableRestaurants: call('enable', null),
            setPublished: call('publish', null),
            updateDish: call('dish', null),
            setSectionDiscount: call('sectionDiscount', { dishesRepriced: 4 })
          }
        }
      ]
    });
  });

  let routeId: string | null = null;

  const list = () => TestBed.runInInjectionContext(() => new RestaurantsComponent());

  describe('the list (a/products/restaurants)', () => {
    it('offers «مطعم جديد» to an admin with Company.Create, not to one with Company.View only', () => {
      const c = list();
      expect(c.canCreate).toBeTrue();
      expect(c.base).toBe('/a/products/restaurants');
      c.create();
      expect(navigated).toEqual([['/a/products/restaurants', 'new']]);
      session.perms = ['Permissions.Company.View'];
      expect(list().canCreate).toBeFalse();
    });

    it('lets every vendor add its own restaurant, under /v/products', () => {
      session.isVendor = true;
      session.perms = [];
      const c = list();
      expect(c.canCreate).toBeTrue();
      expect(c.base).toBe('/v/products/restaurants');
    });

    it('filters published, unpublished, blocked and featured, with counts', () => {
      const c = list();
      c.ngOnInit();
      const tabs = c.tabs();
      const count = (k: string) => tabs.find((t) => t.key === k)?.count;
      expect(count('published')).toBe(3);
      expect(count('unpublished')).toBe(1);
      expect(count('blocked')).toBe(1);
      expect(count('featured')).toBe(1);
      c.tab = 'unpublished';
      expect(c.shown().map((r) => r.id)).toEqual([4]);
      c.tab = 'blocked';
      expect(c.shown().map((r) => r.id)).toEqual([5]);
      c.tab = 'featured';
      expect(c.shown().map((r) => r.id)).toEqual([6]);
      // the tabs that were there stay
      c.tab = 'visible';
      expect(c.shown().map((r) => r.id)).toEqual([3, 6]);
    });
  });

  describe('the Google Maps link', () => {
    it('reads the place of a full link, a search link and a pasted "lat, lng"', () => {
      expect(latLngInMapLink('https://www.google.com/maps/place/Kebda/@30.0444,31.2357,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d30.0450!4d31.2360')).toEqual({ lat: 30.045, lng: 31.236 });
      expect(latLngInMapLink('https://www.google.com/maps/@29.9792,31.1342,15z')).toEqual({ lat: 29.9792, lng: 31.1342 });
      expect(latLngInMapLink('https://www.google.com/maps/search/?api=1&query=30.1%2C31.2')).toEqual({ lat: 30.1, lng: 31.2 });
      expect(latLngInMapLink('https://maps.google.com/?q=24.7136,46.6753')).toEqual({ lat: 24.7136, lng: 46.6753 });
      expect(latLngInMapLink(' 30.0444, 31.2357 ')).toEqual({ lat: 30.0444, lng: 31.2357 });
      expect(latLngInMapLink(mapLinkOf(30.5, 31.5))).toEqual({ lat: 30.5, lng: 31.5 });
    });

    it('finds no place in a short link, plain text or 0,0', () => {
      expect(latLngInMapLink('https://maps.app.goo.gl/AbCdEf123')).toBeNull();
      expect(isShortMapLink('https://maps.app.goo.gl/AbCdEf123')).toBeTrue();
      expect(isShortMapLink('https://www.google.com/maps/@30,31,15z')).toBeFalse();
      expect(latLngInMapLink('مطعم في المعادي')).toBeNull();
      expect(latLngInMapLink('0,0')).toBeNull();
      expect(latLngInMapLink('95.1, 31.2')).toBeNull();
      expect(mapLinkState('')).toBe('empty');
      expect(mapLinkState('https://maps.app.goo.gl/x')).toBe('short');
      expect(mapLinkState('hello')).toBe('invalid');
      expect(mapLinkState('30.1,31.2')).toBe('found');
    });
  });

  describe('the form', () => {
    const form = () => TestBed.runInInjectionContext(() => new RestaurantFormComponent());

    it('asks an admin for the company and sends it with the place from the link', async () => {
      routeId = null;
      const c = form();
      c.ngOnInit();
      expect(c.pickCompany).toBeTrue();
      c.f.name = 'Kebda';
      c.f.area = 'المعادي';
      c.f.mapLink = 'https://www.google.com/maps/@30.0444,31.2357,17z';
      await c.save();
      expect(calls.length).toBe(0); // no company yet
      c.company = { id: '9', name: 'مشويات' };
      c.cuisines = ['grill'];
      await c.save();
      const body = calls.find((x) => x.what === 'create')!.args[0] as any;
      expect(body.companyId).toBe(9);
      expect(body.latitude).toBe(30.0444);
      expect(body.longitude).toBe(31.2357);
      expect(body.cuisines).toEqual(['grill']);
      expect(body.acceptsDineIn).toBeTrue();
      expect(navigated.pop()).toEqual(['/a/products/restaurants', 11]);
    });

    it('stops on a short link and says to paste the full one', async () => {
      routeId = null;
      session.isVendor = true;
      const c = form();
      c.ngOnInit();
      expect(c.pickCompany).toBeFalse();
      c.f.name = 'Kebda';
      c.f.area = 'المعادي';
      c.f.mapLink = 'https://maps.app.goo.gl/AbC';
      await c.save();
      expect(c.mapError).toBe('APP.rsMapShortLink');
      expect(calls.length).toBe(0);
    });

    it('edits with the pictures and booking settings kept, and uploads the files after saving', async () => {
      routeId = '3';
      const c = form();
      c.ngOnInit();
      expect(c.f.mapLink).toBe(mapLinkOf(30.1, 31.2));
      c.f.name = 'مشويات الشيخ 2';
      c.photoFiles = [new File(['x'], 'p.jpg', { type: 'image/jpeg' })];
      await c.save();
      const body = calls.find((x) => x.what === 'update')!.args[1] as any;
      expect(body.name).toBe('مشويات الشيخ 2');
      expect(body.logoUrl).toBe('/images/Restaurants/logo.jpg');
      expect(body.coverImageUrl).toBe('/images/Restaurants/c.jpg');
      expect(body.slotMinutes).toBe(30);
      expect(body.latitude).toBe(30.1);
      expect(body.companyId).toBeUndefined();
      const files = calls.find((x) => x.what === 'files')!.args[1] as any;
      expect(files.images.length).toBe(1);
      expect(navigated.pop()).toEqual(['/a/products/restaurants', 3]);
    });

    it("switches a company's restaurants on when the server says it is not a restaurant partner", async () => {
      routeId = null;
      createAnswers = [() => throwError(() => new ApiError(422, 'NOT_A_RESTAURANT_PARTNER', 'not a restaurant'))];
      const c = form();
      c.ngOnInit();
      c.company = { id: '9', name: 'مشويات' };
      c.f.name = 'Kebda';
      c.f.area = 'المعادي';
      await c.save();
      expect(calls.map((x) => x.what)).toEqual(['create', 'enable', 'create']);
      expect(calls[1].args[0]).toBe(9);
      expect(confirms).toBe(1);
    });
  });

  describe('the details page', () => {
    const page = () => {
      routeId = '3';
      const c = TestBed.runInInjectionContext(() => new RestaurantComponent());
      c.ngOnInit();
      return c;
    };

    it('lets an admin with Company.Create manage it, not one with Company.View only', () => {
      expect(page().canWrite).toBeTrue();
      session.perms = ['Permissions.Company.View'];
      const c = page();
      expect(c.canWrite).toBeFalse();
      expect(c.canAdmin).toBeFalse();
    });

    it('lets a vendor manage its own, without the admin switches', () => {
      session.isVendor = true;
      session.perms = [];
      const c = page();
      expect(c.canWrite).toBeTrue();
      expect(c.canAdmin).toBeFalse();
      expect(c.base).toBe('/v/products/restaurants');
    });

    it('unpublishes after a yes, hides a dish keeping its picture, and sets a section discount', async () => {
      const c = page();
      expect(c.ready).toBeTrue();
      await c.togglePublished();
      c.toggleDish(c.sections[0].items[0]);
      await c.editSectionDiscount('مشويات');
      expect(calls.map((x) => x.what)).toEqual(['publish', 'dish', 'sectionDiscount']);
      expect(calls[0].args).toEqual([3, false]);
      expect(calls[1].args[2]).toEqual(jasmine.objectContaining({ isAvailable: false, imageUrl: '/images/menu/k.jpg', sortOrder: 2, price: 160 }));
      expect(calls[2].args).toEqual([3, 'مشويات', 30]);
      expect(c.cuisinesLine()).toBe('APP.rsCu_grill');
    });
  });

  describe('hours and dishes', () => {
    it('edits the week from Saturday and sends HH:mm', () => {
      const days = hoursEditor([{ dayOfWeek: 5, opens: '12:00:00', closes: '01:00:00' }]);
      expect(days.map((d) => d.day)).toEqual([6, 0, 1, 2, 3, 4, 5]);
      expect(days[6].periods).toEqual([{ opens: '12:00', closes: '01:00' }]);
      days[0].periods.push({ opens: '09:00', closes: '17:00' });
      expect(hoursToSend(days)).toEqual([
        { dayOfWeek: 6, opens: '09:00', closes: '17:00' },
        { dayOfWeek: 5, opens: '12:00', closes: '01:00' }
      ]);
      expect(hoursError(days)).toBeNull();
      days[1].periods.push({ opens: '10:00', closes: '10:00' });
      expect(hoursError(days)).toBe('APP.rsHoursSame');
    });

    it('prices a dish as the backend does', () => {
      // exact to the piastre (19 Dec 2026: the percent the admin typed, no rounding)
      expect(tripsPriceFor(35, 30)).toBe(24.5);
      expect(tripsPriceFor(37, 20, 20)).toBe(29.6);
      expect(tripsPriceFor(200, 10, 20)).toBe(160); // never under the minimum
      expect(tripsPriceFor(33.33, 10, 10)).toBe(29.99);
      expect(tripsPriceFor(135, 15)).toBe(114.75);
      for (const [before, typed] of [[135, 15], [37, 12], [37, 12.5], [41, 10], [149.99, 17], [250, 22.25]]) {
        expect(discountOf(before, tripsPriceFor(before, typed))).withContext(`${before} at ${typed}%`).toBe(typed);
      }
      expect(discountOf(135, 100)).toBe(25.93); // a price typed by hand: two decimals
      expect(discountOf(200, 160)).toBe(20);
      expect(discountOf(null, 160)).toBe(0);
    });
  });

  describe('the partner\'s products (v/products)', () => {
    const tabs = () => {
      const c = TestBed.runInInjectionContext(() => new VendorProductsComponent());
      c.ngOnInit();
      return c;
    };

    it('opens a restaurant-only partner on «مطاعم»', () => {
      session.isVendor = true;
      session.perms = [];
      expect(mayStartRestaurant(session)).toBeTrue();
      const c = tabs();
      expect(c.restaurants).toBeTrue();
      expect(c.tab).toBe(RESTAURANTS_TAB);
    });

    it('adds «مطاعم» to a travel partner once it has a restaurant, and leaves it out without one', () => {
      session.isVendor = true;
      session.travel = true;
      const c = tabs();
      expect(c.restaurants).toBeTrue();
      expect(c.tab).toBe(1);
      rows = [];
      expect(tabs().restaurants).toBeFalse();
    });
  });
});
