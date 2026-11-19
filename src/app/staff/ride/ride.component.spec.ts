import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { ApiError } from '../core/staff-http';
import { StaffSession } from '../core/session';
import { StaffDialogs } from '../ui/dialogs';
import { LiveBoard, RideApi, SafetyEventView, key } from './ride-api';
import { RideDriverComponent, RideLiveComponent, RideSafetyComponent } from './ride.component';

const board: LiveBoard = {
  drivers: [
    { driverId: 1, name: 'كريم سعيد', kind: 'partner', plateNo: 'ط ر ب 4721', class: 'COMFORT', zoneId: 1, state: 'free', lat: 30.1, lng: 31.2, energyPct: null, lastSeen: '2026-11-19T12:00:00Z', rideId: null },
    { driverId: 2, name: 'منى علي', kind: 'employee', plateNo: 'ن م ع 1150', class: 'PREMIUM', zoneId: 1, state: 'on_ride', lat: 30.2, lng: 31.3, energyPct: 80, lastSeen: null, rideId: 9 }
  ],
  rides: [
    { id: 9, code: 'TR-26323-0009', status: 'started', zoneId: 1, vehicleClass: 'PREMIUM', payment: 'wallet', manualDispatch: false, safetyFlag: false, driverId: 2, pickup: { lat: 30, lng: 31, address: 'التحرير' }, drop: { lat: 30.1, lng: 31.1, address: 'الزمالك' }, requestedAt: '2026-11-19T11:50:00Z', waitingMinutes: 1 },
    { id: 10, code: 'TR-26323-0010', status: 'searching', zoneId: 1, vehicleClass: 'COMFORT', payment: 'cash', manualDispatch: false, safetyFlag: false, driverId: null, pickup: { lat: 30, lng: 31, address: 'المعادي' }, drop: { lat: 30.1, lng: 31.1, address: null }, requestedAt: '2026-11-19T11:55:00Z', waitingMinutes: 4 },
    { id: 11, code: 'TR-26323-0011', status: 'accepted', zoneId: 1, vehicleClass: 'COMFORT', payment: 'card', manualDispatch: false, safetyFlag: true, driverId: 1, pickup: { lat: 30, lng: 31 }, drop: { lat: 30.1, lng: 31.1 }, requestedAt: '2026-11-19T11:58:00Z', waitingMinutes: 0 }
  ]
};

function setup(api: Partial<RideApi>, asked: (string | null)[] = []) {
  const shown: string[] = [];
  TestBed.configureTestingModule({
    imports: [TranslateModule.forRoot()],
    providers: [
      provideRouter([]),
      { provide: RideApi, useValue: api },
      { provide: StaffSession, useValue: { can: () => true } },
      { provide: StaffDialogs, useValue: { ask: async () => asked.shift() ?? null, confirm: async () => true } },
      { provide: ToastrService, useValue: { error: (m: string) => shown.push('error:' + m), success: (m: string) => shown.push('done:' + m) } },
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: '5' }) } } }
    ]
  });
  return shown;
}

describe('TRIPS Ride staff screens', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('reads one status in any spelling', () => {
    expect(key('UnderReview')).toBe('underreview');
    expect(key('under_review')).toBe('underreview');
    expect(key('no_signal')).toBe('nosignal');
  });

  it('calls the ride server with the sign-in token added by the app, and turns refusals into readable errors', async () => {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(RideApi);
    const http = TestBed.inject(HttpTestingController);

    const got = api.board().toPromise();
    const req = http.expectOne((r) => r.url === 'https://ride-api.trips.eg/api/ride/staff/live');
    expect(req.request.headers.get('Accept-Language')).toBeTruthy();
    req.flush(board);
    expect((await got)!.rides.length).toBe(3);

    const denied = api.safety().toPromise().catch((e) => e);
    http.expectOne('https://ride-api.trips.eg/api/ride/staff/safety').flush({ code: 'x', message: 'no' }, { status: 403, statusText: 'Forbidden' });
    expect(((await denied) as ApiError).code).toBe('RIDE_DENIED');

    const refused = api.assign(10, 1, 'قريب').toPromise().catch((e) => e);
    const post = http.expectOne('https://ride-api.trips.eg/api/ride/staff/rides/10/assign');
    expect(post.request.body).toEqual({ driverId: 1, reason: 'قريب' });
    post.flush({ code: 'driver_busy', message: 'السواق في رحلة' }, { status: 409, statusText: 'Conflict' });
    const e = (await refused) as ApiError;
    expect([e.status, e.code, e.message]).toEqual([409, 'driver_busy', 'السواق في رحلة']);
    http.verify();
  });

  it('ops room: counts the drivers, lists what needs a person, and assigns a free driver', async () => {
    const assigned: unknown[] = [];
    setup({ board: () => of(board), assign: (id: number, d: number, r: string) => (assigned.push([id, d, r]), of({})) } as Partial<RideApi>);
    const f = TestBed.createComponent(RideLiveComponent);
    const c = f.componentInstance;
    f.detectChanges();
    // The board reads itself again every 10 s, so the test waits for the read, not for Angular to settle
    await c.load();
    f.detectChanges();
    const text = (f.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('TR-26323-0010');
    // Searching 4 minutes, and the one with a safety flag
    expect(c.attention().map((r) => r.code)).toEqual(['TR-26323-0010', 'TR-26323-0011']);
    expect(c.freeDrivers().map((d) => d.name)).toEqual(['كريم سعيد']);
    expect(c.tiles().map((t) => t.n)).toEqual([1, 1, 0, 0, 1, 1]);

    c.openAssign(board.rides[1]);
    c.assignDriver = 1;
    c.assignReason = 'أقرب سواق';
    await c.assign();
    expect(assigned).toEqual([[10, 1, 'أقرب سواق']]);
    expect(c.assigning).toBeNull();
    c.ngOnDestroy();
  });

  it('ops room: a refusal is shown and the sheet stays open', async () => {
    const shown = setup({ board: () => of(board), assign: () => { throw new ApiError(409, 'driver_busy', 'السواق في رحلة'); } } as unknown as Partial<RideApi>);
    const f = TestBed.createComponent(RideLiveComponent);
    const c = f.componentInstance;
    f.detectChanges();
    await c.load();
    c.openAssign(board.rides[1]);
    c.assignDriver = 1;
    c.assignReason = 'x';
    await c.assign();
    expect(shown.some((s) => s.includes('السواق في رحلة'))).toBeTrue();
    expect(c.assigning).not.toBeNull();
    c.ngOnDestroy();
  });

  it('safety center: SOS first, then the oldest; closing needs a note', async () => {
    const closed: unknown[] = [];
    const ev = (id: number, kind: string, at: string): SafetyEventView => ({ id, rideId: id, rideCode: 'TR-' + id, kind, raisedBy: 'system', status: 'Open', createdAt: at } as SafetyEventView);
    setup(
      { safety: () => of([ev(1, 'LongStop', '2026-11-19T10:00:00Z'), ev(2, 'Sos', '2026-11-19T11:00:00Z'), ev(3, 'OffRoute', '2026-11-19T09:00:00Z')]), closeSafety: (id: number, n: string | null) => (closed.push([id, n]), of({})) } as Partial<RideApi>,
      ['', 'كلمت العميل وهو كويس']
    );
    const f = TestBed.createComponent(RideSafetyComponent);
    const c = f.componentInstance;
    f.detectChanges();
    await c.load();
    expect(c.events!.map((e) => e.id)).toEqual([2, 3, 1]);
    await c.close(c.events![0]); // empty note: nothing sent
    expect(closed).toEqual([]);
    await c.close(c.events![0]);
    expect(closed).toEqual([[2, 'كلمت العميل وهو كويس']]);
    c.ngOnDestroy();
  });

  it('driver file: accepting a paper sends its expiry date, refusing needs a reason', async () => {
    const reviews: unknown[] = [];
    setup(
      {
        driver: () => of({ driverId: 5, userId: 9, name: 'كريم', kind: 'partner', source: 'app', status: 'UnderReview', homeZoneId: 1, termsAccepted: true, overdue: false, documents: [{ id: 41, type: 'License', status: 'Pending', uploadedAt: '2026-11-18T10:00:00Z' }], missing: [], vehicles: [], actions: [], canSubmit: false }),
        review: (kind: string, id: number, accept: boolean, reason: string | null, exp: string | null) => (reviews.push([kind, id, accept, reason, exp]), of({}))
      } as unknown as Partial<RideApi>,
      ['2027-05-31', 'الصورة مش واضحة']
    );
    const f = TestBed.createComponent(RideDriverComponent);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    const c = f.componentInstance;
    expect((f.nativeElement as HTMLElement).textContent).toContain('License');
    await c.review('driver', c.f!.documents[0], true);
    await c.review('driver', c.f!.documents[0], false);
    expect(reviews).toEqual([
      ['driver', 41, true, null, '2027-05-31'],
      ['driver', 41, false, 'الصورة مش واضحة', null]
    ]);
  });
});
