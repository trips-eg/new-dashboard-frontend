import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { ApiError, StaffHttp } from '../../core/staff-http';
import { StaffText } from '../../ui/kit';
import { rdDeliveryWhen } from './delivery-ui';
import { RestaurantsApi, tripsFeeOf } from '../restaurants-api';
import {
  DeliveryApi,
  restaurantTicketCode,
  branchInputJson,
  dateRange,
  emptyBranchInput,
  ordersQuery,
  periodsFromRows,
  settingsJson,
  toOrder,
  toSettings,
  waNumber
} from './delivery-api';

/** 10 Dec 2026: Trips Partners' restaurant delivery screens in the dashboard call the same staff endpoints. */
describe('restaurant delivery api', () => {
  let calls: { method: string; path: string; body?: unknown; query?: unknown }[];
  let answer: (method: string, path: string) => Observable<unknown>;
  let api: DeliveryApi;

  beforeEach(() => {
    calls = [];
    answer = () => of({});
    const rec =
      (method: string) =>
      (path: string, a?: unknown, b?: unknown): Observable<unknown> => {
        calls.push(method === 'GET' ? { method, path, query: a } : { method, path, body: a ?? {}, query: b });
        return answer(method, path);
      };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: StaffHttp,
          useValue: { get: rec('GET'), post: rec('POST'), put: rec('PUT'), postEn: rec('POST'), putEn: rec('PUT'), blob: rec('GET'), postBlob: rec('POST'), form: (m: string, p: string, d: unknown) => rec(m)(p, d) }
        },
        { provide: RestaurantsApi, useValue: { get: () => of({ id: 3, name: 'مشويات' }) } }
      ]
    });
    api = TestBed.inject(DeliveryApi);
  });

  it('reads the stage as the branch reads it', () => {
    const o = (j: Record<string, unknown>) => toOrder({ bookingId: 1, kind: 'delivery', ...j }).status;
    expect(o({ stage: 'preparing', branchSeenAt: null })).toBe('New');
    expect(o({ stage: 'preparing', branchSeenAt: '2026-12-10T12:00:00' })).toBe('Preparing');
    expect(o({ stage: 'preparing', readyAt: '2026-12-10T12:10:00' })).toBe('Ready');
    expect(o({ stage: 'preparing', missing: { canDecide: true, decision: null } })).toBe('MissingItem');
    expect(o({ stage: 'onTheWay' })).toBe('WithCourier');
    expect(o({ stage: 'delivered' })).toBe('Completed');
    expect(o({ stage: 'pickedUp' })).toBe('Completed');
    expect(o({ stage: 'noShow' })).toBe('NoShow');
    expect(o({ stage: 'cancelled' })).toBe('Cancelled');
  });

  it('reads the order DTO: phones, lines, cash, auto-delivered, swap', () => {
    const o = toOrder({
      bookingId: 7,
      kind: 'Pickup',
      stage: 'preparing',
      contactPhone: '0100',
      extraPhone: '0111',
      cashDue: 320,
      deliveredAutomatically: true,
      missing: { decision: 'swap' },
      substituteSeenAt: null,
      pickupAsap: false,
      reservedFor: '2026-12-10T14:30:00',
      items: [
        { lineId: 3, name: 'كفتة', quantity: 2, unitPrice: 100, status: 'ok' },
        { lineId: 4, name: 'طحينة', quantity: 1, unitPrice: 20, status: 'missing' },
        { lineId: 5, name: 'بابا غنوج', quantity: 1, unitPrice: 25, status: 'substitute', substituteForLineId: 4 }
      ]
    });
    expect(o.id).toBe(7);
    expect(o.isPickup).toBeTrue();
    expect(o.customerPhone).toBe('0100');
    expect(o.customerPhone2).toBe('0111');
    expect(o.cash).toBe(320);
    expect(o.deliveredAutomatically).toBeTrue();
    expect(o.swapPending).toBeTrue();
    expect(o.pickupAt).toBe('2026-12-10T14:30:00');
    expect(o.lines.map((l) => [l.id, l.missing, l.isSubstitute])).toEqual([
      [3, false, false],
      [4, true, false],
      [5, false, true]
    ]);
  });

  it('reads the picked time, or the window the customer was told (28 Dec 2026)', () => {
    const base = { bookingId: 8, kind: 'delivery', stage: 'preparing', pickupAsap: false, reservedFor: '2026-12-28T14:00:00' };
    const picked = toOrder({ ...base, wantedAt: '2026-12-29T20:30:00' });
    expect(picked.wantedAt).toBe('2026-12-29T20:30:00');
    const asap = toOrder({ ...base, wantedAt: null, expectedFrom: '2026-12-28T14:30:00', expectedTo: '2026-12-28T14:45:00' });
    expect([asap.wantedAt, asap.expectedFrom, asap.expectedTo]).toEqual([null, '2026-12-28T14:30:00', '2026-12-28T14:45:00']);
    expect(toOrder({ ...base, kind: 'pickup' }).wantedAt).toBe('2026-12-28T14:00:00');
    const text = { arabic: false, tr: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k) } as unknown as StaffText;
    const today = new Date();
    today.setHours(20, 30, 0, 0);
    const p2 = (n: number) => String(n).padStart(2, '0');
    const iso = `${today.getFullYear()}-${p2(today.getMonth() + 1)}-${p2(today.getDate())}T20:30:00`;
    expect(rdDeliveryWhen(text, { ...asap, wantedAt: iso })).toBe('8:30 PM');
    expect(rdDeliveryWhen(text, { ...asap, wantedAt: '2020-01-01T20:30:00' })).toBe('Wednesday 1 January · 8:30 PM');
    expect(rdDeliveryWhen(text, asap)).toBe('RD.deliverSoon · RD.expectedBetween:{"from":"2:30 PM","to":"2:45 PM"}');
    expect(rdDeliveryWhen(text, { ...asap, expectedTo: null })).toBe('RD.deliverSoon');
    // a pickup «أول ما يجهز»: when it should be ready (30 Dec 2026)
    expect(rdDeliveryWhen(text, { ...asap, isPickup: true })).toContain('RD.readyAbout');
    expect(rdDeliveryWhen(text, { ...asap, isPickup: true, expectedFrom: null })).toBe('RD.asSoonAsReady');
  });

  it('sends the settings in the server keys, extra minutes -1 for the default', () => {
    const s = toSettings({
      isPaused: false,
      minOrderDelivery: 150,
      freeDeliveryAbove: 600,
      freeDeliveryAreas: ['النزهة'],
      deliveryHours: [
        { dayOfWeek: 6, opens: '12:00', closes: '23:30' },
        { dayOfWeek: 0, opens: '12:00', closes: '23:30' },
        { dayOfWeek: 5, opens: '14:00', closes: '01:00' }
      ],
      deliveryExtraMinutes: null
    });
    expect(s.freeDelivery).toBeTrue();
    expect(s.freeAllAreas).toBeFalse();
    expect(s.periods).toEqual([
      { days: [0, 1], from: '12:00', to: '23:30' },
      { days: [6], from: '14:00', to: '01:00' }
    ]);
    const body = settingsJson(s);
    expect(body['deliveryExtraMinutes']).toBe(-1);
    expect(body['freeDeliveryAreas']).toEqual(['النزهة']);
    expect(body['deliveryHours']).toEqual([
      { dayOfWeek: 6, opens: '12:00', closes: '23:30' },
      { dayOfWeek: 0, opens: '12:00', closes: '23:30' },
      { dayOfWeek: 5, opens: '14:00', closes: '01:00' }
    ]);
    expect(settingsJson({ ...s, extraMinutes: 20, freeDelivery: false })['deliveryExtraMinutes']).toBe(20);
    expect(settingsJson({ ...s, freeDelivery: false })['freeDeliveryAbove']).toBeNull();
    expect(periodsFromRows([])).toEqual([]);
  });

  it('pauses until resumed, for a time, and resumes', () => {
    api.pause(3, 11, 'manual').subscribe();
    api.pause(3, 11, '1h').subscribe();
    api.resume(3, 11).subscribe();
    expect(calls.map((c) => [c.path, c.body])).toEqual([
      ['/api/staff/restaurants/3/branches/11/pause', { minutes: null, untilTomorrow: true, untilResumed: true }],
      ['/api/staff/restaurants/3/branches/11/pause', { minutes: 60, untilTomorrow: false }],
      ['/api/staff/restaurants/3/branches/11/pause', { minutes: null, untilTomorrow: false }]
    ]);
  });

  it('hands a pickup order over with the ticket code; a courier sends none', () => {
    api.pickedUp(9, ' TR-48207153 ').subscribe();
    api.pickedUp(10).subscribe();
    expect(calls).toEqual([
      { method: 'POST', path: '/api/staff/restaurants/orders/9/picked-up', body: { code: 'TR-48207153' }, query: undefined },
      { method: 'POST', path: '/api/staff/restaurants/orders/10/picked-up', body: {}, query: undefined }
    ]);
  });

  it('accepts: marks the missing dishes, then seen; a 404 on seen is ignored', () => {
    answer = (m, p) => (p.endsWith('/seen') ? throwError(() => new ApiError(404, null, null)) : of({ bookingId: 9, stage: 'preparing' }));
    let got = 0;
    api.accept(9, [3]).subscribe((o) => (got = o.id));
    expect(calls.map((c) => c.path)).toEqual(['/api/staff/restaurants/orders/9/missing', '/api/staff/restaurants/orders/9/seen']);
    expect(calls[0].body).toEqual({ lineIds: [3] });
    expect(got).toBe(9);
  });

  it('lists one restaurant (a plain list) or all (a page) and counts every state', () => {
    answer = () =>
      of([
        { bookingId: 1, stage: 'preparing', branchSeenAt: null },
        { bookingId: 2, stage: 'delivered' },
        { bookingId: 3, stage: 'delivered' }
      ]);
    let page: any;
    api.orders(ordersQuery({ restaurantId: 3, statuses: ['Completed'], kinds: ['Delivery'], search: ' 77 ' })).subscribe((p) => (page = p));
    expect(page.total).toBe(3);
    expect(page.counts).toEqual({ New: 1, Completed: 2 });
    expect(page.items.map((o: any) => o.id)).toEqual([2, 3]);
    expect(calls[0].path).toBe('/api/staff/restaurants/3/orders');
    expect((calls[0].query as any).kind).toBe('delivery');
    expect((calls[0].query as any).q).toBe('77');

    answer = () => of({ items: [{ bookingId: 4, stage: 'ready' }], restaurants: [{ id: 3, name: 'مشويات' }], couriers: ['أحمد'] });
    api.orders(ordersQuery()).subscribe((p) => (page = p));
    expect(calls[1].path).toBe('/api/staff/restaurants/orders');
    expect(page.restaurants).toEqual([{ id: 3, name: 'مشويات' }]);
    expect(page.couriers).toEqual(['أحمد']);
  });

  it('builds the branch body and the days of «امبارح»', () => {
    const b = branchInputJson({ ...emptyBranchInput(), name: ' فرع التجمع ', deliveryEveryDay: false, deliveryDays: [3, 0] });
    expect(b['name']).toBe('فرع التجمع');
    expect(b['deliveryDays']).toEqual([0, 3]);
    expect(b['mapLink']).toBeUndefined();
    expect(branchInputJson({ ...emptyBranchInput(), deliveryEnabled: false })['deliveryDays']).toBeUndefined();
    expect(dateRange('yesterday', new Date(2026, 11, 10, 15))).toEqual({ from: '2026-12-09', to: '2026-12-09' });
    expect(dateRange('7d', new Date(2026, 11, 10, 15))).toEqual({ from: '2026-12-04', to: '2026-12-10' });
    expect(waNumber('010 1234 5678', 'Egypt')).toBe('201012345678');
    expect(waNumber('0551234567', 'SaudiArabia')).toBe('966551234567');
  });
  it('reads a restaurant ticket code: 6 digits, or an old TR- code', () => {
    expect(restaurantTicketCode('482071')).toBe('482071');
    expect(restaurantTicketCode(' ٤٨٢ ٠٧١ ')).toBe('482071');
    expect(restaurantTicketCode('tr-482071')).toBe('482071');
    expect(restaurantTicketCode('TR-48207153')).toBe('TR-48207153');
    expect(restaurantTicketCode('48207153')).toBe('TR-48207153');
    expect(restaurantTicketCode('4820')).toBeNull();
    expect(restaurantTicketCode('')).toBeNull();
  });
  it('reads a restaurant Trips fee: fixed, percent or the general one', () => {
    expect(tripsFeeOf({ tripsFeeType: 'Fixed', tripsFeeValue: 25 })).toEqual({ type: 'fixed', value: 25 });
    expect(tripsFeeOf({ tripsFeeType: 'percent', tripsFeeValue: 7.5 })).toEqual({ type: 'percent', value: 7.5 });
    expect(tripsFeeOf({ tripsFeeType: null, tripsFeeValue: 10 })).toEqual({ type: null, value: null });
    expect(tripsFeeOf(null)).toEqual({ type: null, value: null });
  });
});
