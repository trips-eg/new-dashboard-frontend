import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { StaffDialogs } from '../ui/dialogs';
import { StaffSession } from '../core/session';
import { MarketService } from '../core/market';
import { LaunchSettings, MarketLaunch, MarketLaunchApi, MarketLaunchComponent, waDigits } from './market-launch.component';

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

  beforeEach(() => {
    sent = [];
    asked = null;
    answer = true;
    permissions = ['Permissions.Financial.Edit'];
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        { provide: MarketService, useValue: { current: () => 'SA', info: () => ({ currencySymbol: 'ر.س' }) } },
        { provide: StaffSession, useValue: { can: (p: string) => permissions.includes(p) } },
        { provide: StaffDialogs, useValue: { confirm: (o: any) => { asked = o; return Promise.resolve(answer); } } },
        { provide: MarketLaunchApi, useValue: {
          get: () => of(launch()),
          partners: () => of([]),
          save: (_: string, body: LaunchSettings) => { sent.push(body); return of(launch({ ...body, isOpenForCustomers: !!body.isOpen })); } } }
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

  it('fills the live places bar against the minimum', () => {
    const c = make();
    expect(c.placesPct(launch())).toBe(30);
    expect(c.placesPct(launch({ minLivePlaces: 0 }))).toBe(100);
    expect(c.barPct([{ code: 'a', name: 'a', count: 40 }, { code: 'b', name: 'b', count: 10 }], { code: 'b', name: 'b', count: 10 })).toBe(25);
  });
});
