import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of, throwError } from 'rxjs';
import { StaffDialogs } from '../ui/dialogs';
import { StaffSession } from '../core/session';
import { StaffHttp } from '../core/staff-http';
import { RestaurantsApi } from '../restaurants/restaurants-api';
import { NeedsDatesApi, NeedsDatesRow } from './needs-dates-api';
import { NeedsDatesComponent } from './needs-dates.component';

/** 28 Dec 2026: «محتاجة تجديد أو إيقاف»: the four kinds in one list, where each is renewed, and what stopping sends. */
describe('products to renew or stop', () => {
  const row = (x: Partial<NeedsDatesRow>): NeedsDatesRow => ({
    itemType: 2, itemId: 1, name: 'x', vendorId: 5, vendorName: 'شركة', imageUrl: null, kind: 0, reason: 'ended', lastDate: '2026-11-29T00:00:00', daysSince: 29, upcomingBookings: 0, ...x
  });
  const rows = [
    row({ itemId: 275, name: 'الاسبيد بوت' }),
    row({ itemId: 224, name: 'القفز بالمظلات', reason: 'noDates', lastDate: null, daysSince: null }),
    row({ itemId: 90, name: 'سينما', kind: 1 }),
    row({ itemType: 1, itemId: 12, name: 'دهب', kind: null, upcomingBookings: 3 }),
    row({ itemType: 4, itemId: 120, name: 'عمرة', kind: null }),
    row({ itemType: 7, itemId: 7, name: 'كاردو', kind: null, reason: 'agreementEnded' })
  ];
  let posts: any[];
  let published: any[];
  let asked: any;
  let answer: boolean;
  let permissions: string[];
  let fail: boolean;

  beforeEach(() => {
    posts = [];
    published = [];
    asked = null;
    answer = true;
    fail = false;
    permissions = ['Permissions.Travel.Edit', 'Permissions.Outings.Edit', 'Permissions.Hajj.Edit', 'Permissions.Company.Create'];
    TestBed.configureTestingModule({
      imports: [NeedsDatesComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        { provide: StaffSession, useValue: { can: (p: string) => permissions.includes(p) } },
        { provide: StaffDialogs, useValue: { confirm: (o: any) => { asked = o; return Promise.resolve(answer); } } },
        { provide: RestaurantsApi, useValue: { setPublished: (id: number, on: boolean) => { published.push([id, on]); return of({}); } } },
        { provide: StaffHttp, useValue: { get: () => of({ items: rows }), post: (u: string, b: any) => { posts.push([u, b]); return fail ? throwError(() => new Error('x')) : of({}); } } }
      ]
    });
    const t = TestBed.inject(TranslateService);
    t.setTranslation('ar', { NEEDSDATES: { ended: 'خلص يوم {{d}}', noDates: 'مفيش ليه مواعيد', agreementEnded: 'الاتفاق خلص يوم {{d}}', stopQBookings: '{{n}} حجز جاي' } });
    t.use('ar');
  });

  const make = () => {
    const f = TestBed.createComponent(NeedsDatesComponent);
    f.detectChanges();
    return { f, c: f.componentInstance, el: f.nativeElement as HTMLElement };
  };

  it('lists every kind with its reason, and the chips keep one kind', () => {
    const { f, c, el } = make();
    expect(el.querySelectorAll('article').length).toBe(6);
    expect(c.chips.map((x) => [x.key, x.count])).toEqual([['0', 6], ['1', 1], ['2', 3], ['4', 1], ['7', 1]]);
    expect(el.querySelector('[data-item="2-224"]')!.textContent).toContain('مفيش ليه مواعيد');
    expect(el.querySelector('[data-item="2-275"]')!.textContent).toContain('خلص يوم');
    expect(el.querySelector('[data-item="7-7"]')!.textContent).toContain('الاتفاق خلص يوم');
    c.type = '7';
    f.detectChanges();
    expect(Array.from(el.querySelectorAll('article')).map((a) => a.getAttribute('data-item'))).toEqual(['7-7']);
  });

  it('opens each where its dates are changed', () => {
    const { el } = make();
    const href = (k: string) => el.querySelector(`[data-item="${k}"] [data-renew]`)!.getAttribute('href');
    expect(href('1-12')).toBe('/form/trip?id=12');
    expect(href('2-275')).toBe('/form/outing?id=275');
    expect(href('4-120')).toBe('/form/hajj?id=120');
    expect(href('7-7')).toBe('/a/products/restaurants/report?agreement=7');
    expect(el.querySelector('[data-item="2-90"] a.nd-main')!.getAttribute('href')).toBe('/a/products/cinemas/90');
  });

  it('stops one after a yes, takes it off the list and lowers the menu count', async () => {
    const { c } = make();
    const counts: (number | null)[] = [];
    TestBed.inject(NeedsDatesApi).count$.subscribe((n) => counts.push(n));
    await c.stop(rows[3]);
    expect(asked.message).toContain('3');
    expect(posts).toEqual([['/api/staff/products/bulk-deactivate', { itemType: 1, itemIds: [12] }]]);
    await c.stop(rows[5]);
    expect(published).toEqual([[7, false]]);
    expect(posts.length).toBe(1);
    expect(c.rows.length).toBe(4);
    expect(counts).toEqual([6, 5, 4]);
  });

  it('sends nothing without a yes, and keeps the product when the server refuses', async () => {
    const { c } = make();
    answer = false;
    await c.stop(rows[0]);
    expect(posts).toEqual([]);
    answer = true;
    fail = true;
    await c.stop(rows[0]);
    expect(posts.length).toBe(1);
    expect(c.rows.length).toBe(6);
    expect(c.busy.size).toBe(0);
  });

  it('shows the buttons only for the kinds the account may change', () => {
    permissions = ['Permissions.Outings.Edit'];
    const { el } = make();
    expect(el.querySelectorAll('[data-stop]').length).toBe(3);
    expect(el.querySelector('[data-item="1-12"] [data-renew]')).toBeNull();
  });
});
