import { of } from 'rxjs';
import { PagedList, StaffQuery } from './query';

/** 2 Jan 2027, the owner: the home's «طلبات خاصة من غير عروض» opens the very requests it counts. */
describe('a list opened on a preset by a link', () => {
  const key = 'filters.opens-on-test';
  afterEach(() => localStorage.removeItem(key));

  it('leaves the filters kept from last time aside', () => {
    localStorage.setItem(key, JSON.stringify({ preset: 'booked', filters: [{ field: 'needsVisa', op: 'isTrue', values: [] }] }));
    const asked: StaffQuery[] = [];
    const fetch = (q: StaffQuery) => {
      asked.push(q);
      return of({ page: { data: [], itemsCount: 0, hasNextPage: false } } as any);
    };
    const linked = new PagedList<any>(fetch, {}, 'opens-on-test', 'needsOffers');
    expect([asked.length, asked[0].preset, asked[0].filters.length]).toEqual([1, 'needsOffers', 0]);
    linked.destroy();

    const plain = new PagedList<any>(fetch, {}, 'opens-on-test');
    expect([asked[1].preset, asked[1].filters.length]).toEqual(['booked', 1]);
    plain.destroy();
  });
});
