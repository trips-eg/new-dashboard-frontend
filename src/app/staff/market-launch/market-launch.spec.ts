import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { StaffDialogs } from '../ui/dialogs';
import { StaffSession } from '../core/session';
import { MarketService } from '../core/market';
import { LaunchInterested, LaunchSettings, MarketLaunch, MarketLaunchApi, MarketLaunchComponent, interestedCsv, waDigits } from './market-launch.component';

/** 2 Dec 2026: the market launch page: the settings it sends, the confirmation before opening, the WhatsApp number. */
describe('market launch page', () => {
  const launch = (x: Partial<MarketLaunch> = {}): MarketLaunch => ({
    code: 'SA', isOpen: false, isOpenForCustomers: false, openedAt: null, minLivePlaces: 20, livePlaces: 6, launchCredit: 25,
    inviteCredit: 10, egpPerUnit: 13.2, currency: 'SAR', interested: 342, notified: 0, creditGranted: 0, partnersJoining: 9,
    partnersJoined: 6, byInterest: [], byDistrict: [], ...x
  });
  let sent: LaunchSettings[];
  let asked: any;
  let answer: boolean;
  let permissions: string[];
  let askedLoads: number;
  let errors: string[];
  let serverSays: Partial<MarketLaunch>;
  const person = (x: Partial<LaunchInterested> = {}): LaunchInterested => ({
    userId: 7, name: 'Fahd Otaibi', phone: '+966551234567', phoneConfirmed: false, email: 'fahd@x.test', interests: ['كافيهات', 'عائلي'],
    district: 'العليا', promisedCredit: 25, createdAt: '2026-12-05T10:00:00', notifiedAt: null, creditGrantedAt: null, deleted: false, ...x
  });

  beforeEach(() => {
    sent = [];
    asked = null;
    answer = true;
    permissions = ['Permissions.Financial.Edit'];
    askedLoads = 0;
    errors = [];
    serverSays = {};
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: (m: string) => errors.push(m), success: () => undefined } },
        { provide: MarketService, useValue: { current: () => 'SA', info: () => ({ currencySymbol: 'ر.س' }) } },
        { provide: StaffSession, useValue: { can: (p: string) => permissions.includes(p) } },
        { provide: StaffDialogs, useValue: { confirm: (o: any) => { asked = o; return Promise.resolve(answer); } } },
        { provide: MarketLaunchApi, useValue: {
          get: () => of(launch()),
          partners: () => of([]),
          interested: () => { askedLoads++; return of([person(), person({ userId: 8, name: 'Sara Ali', phone: '+201001234567', phoneConfirmed: true, email: null, interests: ['مطاعم'], district: null })]); },
          save: (_: string, body: LaunchSettings) => { sent.push(body); return of(launch({ ...body, isOpenForCustomers: !!body.isOpen, ...serverSays })); } } }
      ]
    });
    const t = TestBed.inject(TranslateService);
    t.setTranslation('ar', { LAUNCH: { openPoint2: '{{n}} عميل', openPoint3: 'المجموع {{total}} {{currency}}.' } });
    t.use('ar');
  });

  const make = () => {
    const c = TestBed.runInInjectionContext(() => new MarketLaunchComponent());
    c.ngOnInit();
    return c;
  };

  it('sends only the settings that changed, and refuses negative numbers', async () => {
    const c = make();
    expect(c.dirty()).toBeFalse();
    c.f.launchCredit = 30;
    c.f.minLivePlaces = 15;
    expect(c.changes()).toEqual({ launchCredit: 30, minLivePlaces: 15 });
    c.f.inviteCredit = -1;
    expect(c.valid()).toBeFalse();
    c.f.inviteCredit = 10;
    c.f.minLivePlaces = 1.5;
    expect(c.valid()).toBeFalse();
    c.f.minLivePlaces = 15;
    await c.save();
    expect(sent).toEqual([{ launchCredit: 30, minLivePlaces: 15 }]);
  });

  it('asks with the numbers before opening, and opens only on yes', async () => {
    const c = make();
    answer = false;
    await c.toggleOpen();
    expect(asked.points.length).toBe(4);
    expect(asked.points.join(' ')).toContain('342');
    expect(asked.points.join(' ')).toContain('8,550 ر.س');
    expect(sent).toEqual([]);
    answer = true;
    await c.toggleOpen();
    expect(sent).toEqual([{ isOpen: true }]);
    expect(c.d!.isOpen).toBeTrue();
  });

  it('cannot save or open without Financial.Edit', async () => {
    permissions = [];
    const c = make();
    expect(c.canEdit).toBeFalse();
    c.f.launchCredit = 99;
    await c.save();
    await c.toggleOpen();
    expect(sent).toEqual([]);
    expect(asked).toBeNull();
  });

  it('makes wa.me digits from the phone as typed', () => {
    expect(waDigits('+966 55 123 4567')).toBe('966551234567');
    expect(waDigits('0551234567')).toBe('966551234567');
    expect(waDigits('00966551234567')).toBe('966551234567');
    expect(waDigits('')).toBeNull();
  });

  it('lists who asked «بلّغني», searches them, and only for Customers.View', () => {
    // 6 Dec 2026: the owner wanted the customers themselves, not only the counts
    permissions = ['Permissions.Customers.View'];
    const c = make();
    expect(askedLoads).toBe(1);
    expect(c.askedRows().length).toBe(2);
    c.askedQ = 'sara';
    expect(c.askedRows().map((r) => r.userId)).toEqual([8]);
    c.askedQ = '55 123';
    expect(c.askedRows().map((r) => r.userId)).toEqual([7]);
    c.askedQ = 'العليا';
    expect(c.askedRows().map((r) => r.userId)).toEqual([7]);

    permissions = ['Permissions.Financial.Edit'];
    askedLoads = 0;
    const noCustomers = make();
    expect(noCustomers.canSeeCustomers).toBeFalse();
    expect(askedLoads).toBe(0);
  });

  it('writes the «بلّغني» list as a CSV Excel opens in Arabic', () => {
    const csv = interestedCsv([person({ name: 'A "B"' })], ['العميل', 'الموبايل']);
    expect(csv.startsWith('﻿"العميل","الموبايل"\r\n')).toBeTrue();
    expect(csv).toContain('"A ""B"""');
    expect(csv).toContain('"‎+966551234567"');
    expect(csv).toContain('"كافيهات، عائلي"');
    expect(csv).toContain('"2026-12-05"');
  });

  it('turns the automatic rate on with the margin, then sends the margin and not the typed rate (6 Dec 2026)', async () => {
    const c = make();
    c.f.rateMarginPercent = 2;
    expect(c.changes()).toEqual({}); // the margin waits for the switch
    const box = { checked: true } as HTMLInputElement;
    serverSays = { autoRate: true, rateMarginPercent: 2, egpPerUnit: 14.67, marketRate: 14.3791, marketRateAt: '2026-12-06T12:00:00Z' };
    await c.setAutoRate(box);
    expect(sent).toEqual([{ autoRate: true, rateMarginPercent: 2 }]);
    expect(box.checked).toBeTrue();
    expect(c.f.egpPerUnit).toBe(14.67);
    expect(errors).toEqual([]);

    c.f.egpPerUnit = 13; // the field is off while automatic: never sent
    c.f.rateMarginPercent = 3;
    expect(c.changes()).toEqual({ rateMarginPercent: 3 });
    c.f.rateMarginPercent = 25;
    expect(c.valid()).toBeFalse();
    expect(c.rate(14.3791)).toBe('14.38');
  });

  it('says so when the market rate could not be read, and accepts a rate that waits', async () => {
    const c = make();
    serverSays = { autoRate: true, rateReadFailed: true };
    await c.setAutoRate({ checked: true } as HTMLInputElement);
    expect(errors.length).toBe(1);

    serverSays = { autoRate: true, pendingEgpPerUnit: null };
    c.d = launch({ autoRate: true, pendingEgpPerUnit: 19.38 });
    await c.acceptPendingRate();
    expect(sent[sent.length - 1]).toEqual({ acceptPendingRate: true });
  });

  it('cannot turn the automatic rate on without Financial.Edit', async () => {
    permissions = [];
    const c = make();
    const box = { checked: true } as HTMLInputElement;
    await c.setAutoRate(box);
    expect(sent).toEqual([]);
    expect(box.checked).toBeFalse();
  });

  it('fills the live places bar against the minimum', () => {
    const c = make();
    expect(c.placesPct(launch())).toBe(30);
    expect(c.placesPct(launch({ minLivePlaces: 0 }))).toBe(100);
    expect(c.barPct([{ code: 'a', name: 'a', count: 40 }, { code: 'b', name: 'b', count: 10 }], { code: 'b', name: 'b', count: 10 })).toBe(25);
  });
});
