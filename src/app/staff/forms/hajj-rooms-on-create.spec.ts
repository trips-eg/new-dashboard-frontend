import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { Observable, of, throwError } from 'rxjs';
import { StaffSession } from '../core/session';
import { ProductsApi } from '../products/products-api';
import { FormsApi } from './form-kit';
import { HajjFormComponent } from './hajj-form.component';

/**
 * 1 Dec 2026: Umrah packages made in the dashboard were saved without their rooms (they went inside AddHajj, which
 * doesn't read them; packages 120, 123, 127-129). The rooms are now saved on their own right after the package.
 */
describe('new Umrah package rooms', () => {
  let calls: { path: string; body: unknown }[];
  let roomsFail: boolean;
  let back: number;

  beforeEach(() => {
    calls = [];
    roomsFail = false;
    back = 0;
    const record = (path: string, body: unknown): Observable<unknown> => {
      calls.push({ path, body });
      if (path.includes('UpdateListHajjTicket') && roomsFail) return throwError(() => new Error('no'));
      if (path.includes('AddHajj/')) return of(129);
      return of(null);
    };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParams: {} } } },
        { provide: Location, useValue: { back: () => back++ } },
        { provide: StaffSession, useValue: { isVendor: true } },
        { provide: ProductsApi, useValue: {} },
        {
          provide: FormsApi,
          useValue: {
            lookupGet: () => of([]),
            postForm: (path: string, body: unknown) => record(path, body),
            postJson: (path: string, body: unknown) => record(path, body),
            get: (path: string) => record(path, null).pipe(() => of({ tickets: [], dates: [] })),
            gatheringPoints: () => of(null),
            bookingRule: () => of(null),
            foreignPrice: () => of(null),
            dateSeats: () => of(null),
            saveHajjPackageTickets: () => of(null)
          }
        }
      ]
    });
  });

  function filledForm(): HajjFormComponent {
    const c = TestBed.runInInjectionContext(() => new HajjFormComponent());
    c.f.name = 'عمرة 10 ايام مميز';
    c.f.days = '10';
    c.groups = [{ start: new Date(2026, 11, 2), seats: null }];
    c.rooms = [
      { type: 'ثنائية', description: '', price: 63950, quantity: 10, active: true } as never,
      { type: 'رباعية', description: '', price: 52950, quantity: 20, active: true } as never
    ];
    c.step = 3;
    return c;
  }

  it('saves the rooms right after the package, not inside it', async () => {
    const c = filledForm();
    await c.next();
    const add = calls.findIndex((x) => x.path.includes('/api/Hajj/AddHajj/'));
    const rooms = calls.findIndex((x) => x.path.includes('/api/HajjTickets/UpdateListHajjTicket/'));
    expect(add).toBeGreaterThanOrEqual(0);
    expect(rooms).toBeGreaterThan(add);
    expect((calls[add].body as Record<string, unknown>)['Tickets']).toBeUndefined();
    const sent = calls[rooms].body as { hajjId: number; tickets: Record<string, unknown>[] };
    expect(sent.hajjId).toBe(129);
    expect(sent.tickets.map((t) => t['ticketType'])).toEqual(['ثنائية', 'رباعية']);
    expect(sent.tickets.map((t) => t['price'])).toEqual([63950, 52950]);
    // read back after the rooms, so each room's foreign price and minimum find its new id
    expect(calls.findIndex((x) => x.path.includes('GetHajjById'))).toBeGreaterThan(rooms);
    expect(back).toBe(1);
  });

  it('keeps going when the rooms fail: the package exists, so a retry would make it twice', async () => {
    roomsFail = true;
    const c = filledForm();
    await c.next();
    expect(calls.some((x) => x.path.includes('UpdateListHajjTicket'))).toBeTrue();
    expect(back).toBe(1);
  });
});
