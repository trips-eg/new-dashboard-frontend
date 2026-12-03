import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of, throwError } from 'rxjs';
import { StaffSession } from '../core/session';
import { FeeGroup, MarketFee, MarketFeeChange, MarketFeesApi, MarketFeesComponent, feeChanges, feeKey, perMarketIds, unsetNoteKey } from './market-fees';
import { KeyValueSettingsComponent, SettingsApi } from './settings.component';

/** 3 Dec 2026: the booking fees with a value per country on the financial settings page. */
describe('booking fees per country', () => {
  const fee = (id: number, isPercent: boolean, eg: number, sa: number, saSet: boolean, group: FeeGroup = 'trips'): MarketFee => ({
    settingTypeId: id,
    settingType: `S${id}`,
    nameAr: `اسم ${id}`,
    nameEn: `Name ${id}`,
    group,
    isPercent,
    markets: [
      { market: 'EG', currency: 'EGP', value: eg, isSet: true },
      { market: 'SA', currency: 'SAR', value: sa, isSet: saSet }
    ]
  });
  // operation expense rate 1% (Saudi borrows it), minimum 30 pounds (Saudi has none yet), restaurant minimum 30 / 8
  const fees = (): MarketFee[] => [fee(5, true, 1, 1, false), fee(11, false, 30, 0, false), fee(14, false, 30, 8, true, 'restaurants')];

  it('sends only the values that changed, and a borrowed Saudi value once it is typed', () => {
    expect(feeChanges(fees(), {})).toEqual([]);
    expect(
      feeChanges(fees(), {
        [feeKey(11, 'SA')]: '10',
        [feeKey(14, 'SA')]: '8', // unchanged and already Saudi's own: not sent
        [feeKey(5, 'SA')]: '1' // the same as Egypt's, but now Saudi's own
      })
    ).toEqual([
      { settingTypeId: 5, market: 'SA', value: 1 },
      { settingTypeId: 11, market: 'SA', value: 10 }
    ]);
    expect(feeChanges(fees(), { [feeKey(11, 'EG')]: '٢٥' })).toEqual([{ settingTypeId: 11, market: 'EG', value: 25 }]);
  });

  it('refuses a value that is not a number, negative, or a percentage above 100', () => {
    expect(feeChanges(fees(), { [feeKey(11, 'SA')]: 'abc' })).toBeNull();
    expect(feeChanges(fees(), { [feeKey(11, 'SA')]: '-1' })).toBeNull();
    expect(feeChanges(fees(), { [feeKey(5, 'SA')]: '101' })).toBeNull();
    expect(feeChanges(fees(), { [feeKey(11, 'SA')]: '101' })).toEqual([{ settingTypeId: 11, market: 'SA', value: 101 }]);
  });

  it('says what an unset Saudi value means', () => {
    expect(unsetNoteKey(fees()[0])).toBe('MARKET_FEES.unsetPercent');
    expect(unsetNoteKey(fees()[1])).toBe('MARKET_FEES.unsetAmount');
    expect([...perMarketIds(fees())]).toEqual([5, 11, 14]);
    expect(perMarketIds(null).size).toBe(0);
  });

  describe('the financial settings page', () => {
    let posts: { path: string; body: any }[];
    let feeSaves: MarketFeeChange[][];
    let feeGets: number;
    let feesDown: boolean;
    let extraFees: MarketFee[];
    const list = [
      { id: 1, settingTypeId: 2, nameAr: 'نسبة أوباي', value: 2.75 },
      { id: 2, settingTypeId: 5, nameAr: 'نسبة مصاريف تشغيل', value: 1 },
      { id: 3, settingTypeId: 11, nameAr: 'أقل قيمة لمصاريف التشغيل (جنيه)', value: 30 }
    ];

    const make = (kv = 'finance') => {
      posts = [];
      feeSaves = [];
      feeGets = 0;
      feesDown = false;
      extraFees = [];
      TestBed.configureTestingModule({
        imports: [TranslateModule.forRoot()],
        providers: [
          { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
          { provide: StaffSession, useValue: { can: () => true } },
          { provide: ActivatedRoute, useValue: { snapshot: { data: { kv } } } },
          {
            provide: SettingsApi,
            useValue: {
              settings: (path: string) => of(path.includes('Financial') ? list : []),
              send: (_: string, path: string, body: any) => {
                posts.push({ path, body });
                return of([]);
              }
            }
          },
          {
            provide: MarketFeesApi,
            useValue: {
              get: () => {
                feeGets++;
                return feesDown ? throwError(() => new Error('404')) : of([...fees(), ...extraFees]);
              },
              save: (changes: MarketFeeChange[]) => {
                feeSaves.push(changes);
                return of(fees());
              }
            }
          }
        ]
      });
      const c = TestBed.runInInjectionContext(() => new KeyValueSettingsComponent());
      c.ngOnInit();
      return c;
    };

    it('shows the fees in the per-country card, not in the plain list', async () => {
      const c = make();
      await c.load();
      expect(c.fees?.length).toBe(3);
      expect(c.shown(0).map((x) => x.id)).toEqual([1]);
    });

    it('saves the card and never resends the old Egypt values from the plain list', async () => {
      const c = make();
      await c.load();
      c.feeEdits = { [feeKey(11, 'EG')]: '25', [feeKey(11, 'SA')]: '10' };
      c.edit('/api/Financial/UpdateFinancialSetting', 1, '3');
      await c.save();
      expect(feeSaves).toEqual([
        [
          { settingTypeId: 11, market: 'EG', value: 25 },
          { settingTypeId: 11, market: 'SA', value: 10 }
        ]
      ]);
      const financial = posts.find((p) => p.path === '/api/Financial/UpdateFinancialSetting')!;
      expect(financial.body).toEqual([{ id: 1, value: 3 }]);
      expect(c.feeEdits).toEqual({});
    });

    it('saves nothing when a fee is wrong', async () => {
      const c = make();
      await c.load();
      c.feeEdits = { [feeKey(5, 'SA')]: '150' };
      c.edit('/api/Financial/UpdateFinancialSetting', 1, '3');
      await c.save();
      expect(feeSaves).toEqual([]);
      expect(posts).toEqual([]);
    });

    it('a backend without the per-country fees shows every setting in the plain list, as before', async () => {
      const c = make();
      feesDown = true;
      await c.load();
      expect(c.error).toBeNull();
      expect(c.fees).toBeNull();
      expect(c.shown(0).map((x) => x.id)).toEqual([1, 2, 3]);
    });

    it('the card payment fee gets its own group per country, and leaves the plain list', async () => {
      const c = make();
      extraFees = [fee(2, true, 2.75, 2.75, false, 'gateway')];
      await c.load();
      expect(c.shown(0)).toEqual([]);

      const card = TestBed.runInInjectionContext(() => new MarketFeesComponent());
      card.fees = c.fees!;
      expect(card.groups).toEqual(['trips', 'gateway', 'restaurants']);
      expect(card.inGroup('gateway').map((f) => f.settingTypeId)).toEqual([2]);
    });

    it('other settings screens have no fee card', async () => {
      const c = make('customTrips');
      await c.load();
      expect(c.fees).toBeNull();
      expect(feeGets).toBe(0);
    });
  });
});
