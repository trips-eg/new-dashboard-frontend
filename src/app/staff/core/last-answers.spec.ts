import { Subject, of, throwError } from 'rxjs';
import { LastAnswers } from './last-answers';
import { ListResult, PagedList } from './query';

const page = (...data: number[]): ListResult<number> => ({
  page: { pageIndex: 1, pageSize: 20, count: data.length, itemsCount: data.length, pagesCount: 1, hasNextPage: true, data }
});

describe('a list opened again', () => {
  beforeEach(() => {
    LastAnswers.clear();
    localStorage.removeItem('filters.spec');
  });
  afterEach(() => localStorage.removeItem('filters.spec'));

  it('shows its last rows at once, then the new ones', () => {
    new PagedList<number>(() => of(page(1, 2)), {}, 'spec');
    const next = new Subject<ListResult<number>>();
    const list = new PagedList<number>(() => next, {}, 'spec');
    expect(list.items).toEqual([1, 2]);
    expect([list.loading, list.updating]).toEqual([false, true]);
    list.loadMore();
    expect(list.loadingMore).withContext('no second page over old rows').toBeFalse();
    next.next(page(3));
    expect(list.items).toEqual([3]);
    expect(list.updating).toBeFalse();
  });

  it('keeps its rows and the error when the new ones do not come', () => {
    new PagedList<number>(() => of(page(1)), {}, 'spec');
    const list = new PagedList<number>(() => throwError(() => new Error('line')), {}, 'spec');
    expect(list.items).toEqual([1]);
    expect(list.error).toBeTruthy();
  });

  it("does not show another filter's rows, nor anything after signing out", () => {
    new PagedList<number>(() => of(page(1)), {}, 'spec');
    const never = new Subject<ListResult<number>>();
    expect(new PagedList<number>(() => never, { preset: 'x' }, 'spec').items).toEqual([]);
    LastAnswers.clear();
    expect(new PagedList<number>(() => never, {}, 'spec').items).toEqual([]);
  });

  it("does not show another account's or market's rows", () => {
    const kept: Record<string, string> = { user: '{"username":"a"}' };
    spyOn(sessionStorage, 'getItem').and.returnValue(null);
    spyOn(localStorage, 'getItem').and.callFake((k: string) => kept[k] ?? null);
    LastAnswers.write('x', 1);
    expect(LastAnswers.read('x')?.value).toBe(1);
    kept['user'] = '{"username":"b"}';
    expect(LastAnswers.read('x')).toBeNull();
    kept['user'] = '{"username":"a"}';
    kept['trips.market'] = 'SA';
    expect(LastAnswers.read('x')).toBeNull();
  });
});
