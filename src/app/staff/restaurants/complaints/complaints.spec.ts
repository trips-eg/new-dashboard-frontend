import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { StaffHttp } from '../../core/staff-http';
import { ComplaintsApi, complaintStatus, telHref, toComplaintsPage } from './complaints-api';

/** 11 Dec 2026: «شكاوى المطاعم», customers' complaints on restaurant orders, closed by the Trips team. */
describe('restaurant complaints', () => {
  let calls: { method: string; path: string; body?: unknown; query?: unknown }[];
  let answer: unknown;
  let api: ComplaintsApi;

  beforeEach(() => {
    calls = [];
    answer = {};
    const rec =
      (method: string) =>
      (path: string, a?: unknown): Observable<unknown> => {
        calls.push(method === 'GET' ? { method, path, query: a } : { method, path, body: a });
        return of(answer);
      };
    TestBed.configureTestingModule({ providers: [{ provide: StaffHttp, useValue: { get: rec('GET'), post: rec('POST') } }] });
    api = TestBed.inject(ComplaintsApi);
  });

  it('reads the list with only the filters that are set', () => {
    api.list({ status: null, restaurantId: null }).subscribe();
    api.list({ status: 'seen', restaurantId: 7 }).subscribe();
    expect(calls).toEqual([
      { method: 'GET', path: '/api/staff/restaurants/complaints', query: {} },
      { method: 'GET', path: '/api/staff/restaurants/complaints', query: { status: 'seen', restaurantId: 7 } }
    ]);
  });

  it('closes a complaint with /resolve and answers with the item', () => {
    answer = { bookingId: 12, text: 'الأكل وصل بارد', status: 'Resolved', resolvedBy: 'Omar' };
    let status = '';
    api.resolve(12).subscribe((c) => (status = c.status));
    expect(calls).toEqual([{ method: 'POST', path: '/api/staff/restaurants/complaints/12/resolve', body: {} }]);
    expect(status).toBe('resolved');
  });

  it('reads the page, its counts and the restaurants of the filter', () => {
    const p = toComplaintsPage({
      items: [{ bookingId: '5', orderNumber: '482071', total: '240.5', status: 'new', customerPhone: '+201012345678', restaurantPhone: '' }],
      total: 1,
      newCount: 1,
      seenCount: 2,
      resolvedCount: 3,
      restaurants: [{ id: 3, name: 'مشويات' }, { name: 'no id' }]
    });
    expect(p.items[0].bookingId).toBe(5);
    expect(p.items[0].total).toBe(240.5);
    expect(p.items[0].restaurantPhone).toBeNull();
    expect([p.newCount, p.seenCount, p.resolvedCount]).toEqual([1, 2, 3]);
    expect(p.restaurants).toEqual([{ id: 3, name: 'مشويات' }]);
    expect(toComplaintsPage(null).items).toEqual([]);
  });

  it('reads the status whatever its case', () => {
    expect(complaintStatus('Seen')).toBe('seen');
    expect(complaintStatus('RESOLVED')).toBe('resolved');
    expect(complaintStatus('new')).toBe('new');
    expect(complaintStatus(null)).toBe('new');
  });

  it('makes a tel: link of a phone number', () => {
    expect(telHref('+20 10 1234 5678')).toBe('tel:+201012345678');
    expect(telHref('٠١٠١٢٣٤٥٦٧٨')).toBe('tel:01012345678');
    expect(telHref('02-2401-5566')).toBe('tel:0224015566');
    expect(telHref('')).toBeNull();
    expect(telHref(null)).toBeNull();
    expect(telHref('—')).toBeNull();
  });
});
