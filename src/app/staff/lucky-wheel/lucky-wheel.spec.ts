import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { StaffDialogs } from '../ui/dialogs';
import { StaffSession } from '../core/session';
import { MarketService } from '../core/market';
import { LuckyWheelApi, LuckyWheelComponent, SliceBody, WheelData, WheelSettings, WheelSlice, spinOf, wheelGeometry } from './lucky-wheel.component';

/** 3 Dec 2026: the lucky wheel page: the slice form's checks and body, the confirmations, the money, the preview. */
describe('lucky wheel page', () => {
  const slice = (x: Partial<WheelSlice> = {}): WheelSlice => ({
    id: 1, label: '15% الغردقة', itemType: 2, itemId: 40, itemName: 'الغردقة 4 أيام', discountType: 2, discountAmount: 15,
    maxDiscount: null, weight: 3, isActive: true, sortOrder: 1, ...x
  });
  const data = (slices: WheelSlice[] = [slice(), slice({ id: 2, label: 'خروجة', itemType: 4, discountType: 1, discountAmount: 50, weight: 1, sortOrder: 2 })], enabled = false): WheelData => ({
    settings: { market: 2, enabled, cooldownHours: 24, couponValidHours: 48 },
    slices
  });
  let current: WheelData;
  let settingsSent: WheelSettings[];
  let added: SliceBody[];
  let updated: { id: number; body: SliceBody }[];
  let deleted: number[];
  let asked: any;
  let answer: boolean;
  let permissions: string[];
  let marketAsked: number[];

  beforeEach(() => {
    current = data();
    settingsSent = [];
    added = [];
    updated = [];
    deleted = [];
    asked = null;
    answer = true;
    permissions = ['Permissions.Coupons.View', 'Permissions.Coupons.Edit'];
    marketAsked = [];
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        { provide: MarketService, useValue: { current: () => 'SA', info: () => ({ code: 'SA', name: 'السعودية', enName: 'Saudi Arabia', currencySymbol: 'ر.س' }) } },
        { provide: StaffSession, useValue: { can: (p: string) => permissions.includes(p) } },
        { provide: StaffDialogs, useValue: { confirm: (o: any) => { asked = o; return Promise.resolve(answer); } } },
        {
          provide: LuckyWheelApi,
          useValue: {
            get: (m: number) => { marketAsked.push(m); return of(current); },
            spins: () => of({ rows: [], hasMore: false }),
            saveSettings: (b: WheelSettings) => { settingsSent.push(b); current = { ...current, settings: b }; return of(b); },
            addSlice: (b: SliceBody) => { added.push(b); return of({}); },
            updateSlice: (id: number, body: SliceBody) => { updated.push({ id, body }); return of({}); },
            deleteSlice: (id: number) => { deleted.push(id); return of({}); },
            searchItems: () => of([])
          }
        }
      ]
    });
    const t = TestBed.inject(TranslateService);
    t.setTranslation('ar', { WHEEL: { fewSlices: '{{n}} شريحة', onMsg: 'العملاء في {{market}}' } });
    t.use('ar');
  });

  const make = () => {
    const c = TestBed.runInInjectionContext(() => new LuckyWheelComponent());
    c.ngOnInit();
    return c;
  };

  it('asks for the market chosen in the header (Saudi Arabia is 2)', () => {
    const c = make();
    expect(marketAsked).toEqual([2]);
    expect(c.d!.slices.length).toBe(2);
  });

  it('shows the discount as a percent or in the market currency', () => {
    const c = make();
    expect(c.discountText({ discountType: 2, discountAmount: 15 })).toBe('15%');
    expect(c.discountText({ discountType: 1, discountAmount: 50 })).toBe('50 ر.س');
    expect(c.discountText({ discountType: 1, discountAmount: 1250 })).toBe('1,250 ر.س');
  });

  it('checks the slice form: label 1–24, an item, discount > 0 and ≤ 100 %, weight ≥ 1', async () => {
    const c = make();
    c.openAdd();
    await c.saveSlice();
    expect(Object.keys(c.sliceIssues()).sort()).toEqual(['amount', 'item', 'label']);
    expect(added).toEqual([]);

    c.sf.label = 'ا'.repeat(25);
    c.sf.item = { id: 7, name: 'مطعم البحر' };
    c.sf.itemType = 7;
    c.sf.amount = '120';
    c.sf.weight = '0';
    expect(Object.keys(c.sliceIssues()).sort()).toEqual(['amount', 'label', 'weight']);
    c.sf.discountType = 1;
    expect(c.sliceIssues()['amount']).toBeUndefined();
    c.sf.discountType = 2;
    c.sf.amount = '١٠٠';
    c.sf.weight = '1.5';
    expect(Object.keys(c.sliceIssues()).sort()).toEqual(['label', 'weight']);

    c.sf.label = '  10% مطعم البحر  ';
    c.sf.weight = '2';
    c.sf.maxDiscount = '80';
    expect(c.sliceIssues()).toEqual({});
    await c.saveSlice();
    expect(added).toEqual([
      { market: 2, label: '10% مطعم البحر', itemType: 7, itemId: 7, discountType: 2, discountAmount: 100, maxDiscount: 80, weight: 2, isActive: true, sortOrder: 3 }
    ]);
    expect(c.sheetOpen).toBeFalse();
  });

  it('edits a slice with a PUT, and a fixed discount sends no max', async () => {
    const c = make();
    c.openEdit(c.d!.slices[1]);
    expect(c.sf.item).toEqual({ id: 40, name: 'الغردقة 4 أيام' });
    c.sf.maxDiscount = '30';
    c.sf.weight = '4';
    await c.saveSlice();
    expect(updated.length).toBe(1);
    expect(updated[0].id).toBe(2);
    expect(updated[0].body).toEqual(jasmine.objectContaining({ discountType: 1, discountAmount: 50, maxDiscount: null, weight: 4, sortOrder: 2 }));
  });

  it('asks before switching the wheel on, and sends the whole settings only on yes', async () => {
    const c = make();
    answer = false;
    await c.toggleEnabled();
    expect(asked.message).toContain('السعودية');
    expect(asked.points).toBeUndefined();
    expect(settingsSent).toEqual([]);
    answer = true;
    await c.toggleEnabled();
    expect(settingsSent).toEqual([{ market: 2, enabled: true, cooldownHours: 24, couponValidHours: 48 }]);
    expect(c.d!.settings.enabled).toBeTrue();
    expect(c.shows()).toBeTrue();
  });

  it('warns that the wheel stays hidden with fewer than 2 active slices', async () => {
    current = data([slice(), slice({ id: 2, isActive: false })]);
    const c = make();
    await c.toggleEnabled();
    expect(asked.points).toEqual(['1 شريحة']);
    expect(c.d!.settings.enabled).toBeTrue();
    expect(c.shows()).toBeFalse();
    expect(c.statusNote()).toBe('1 شريحة');
  });

  it('saves the hours as whole numbers of 1 or more', async () => {
    const c = make();
    expect(c.hoursDirty()).toBeFalse();
    c.h.cooldown = '0';
    expect(c.hoursValid()).toBeFalse();
    c.h.cooldown = '12.5';
    expect(c.hoursValid()).toBeFalse();
    c.h.cooldown = '12';
    c.h.valid = '72';
    await c.saveHours();
    expect(settingsSent).toEqual([{ market: 2, enabled: false, cooldownHours: 12, couponValidHours: 72 }]);
  });

  it('deletes a slice only after a yes', async () => {
    const c = make();
    answer = false;
    await c.remove(c.d!.slices[0]);
    expect(asked.danger).toBeTrue();
    expect(deleted).toEqual([]);
    answer = true;
    await c.remove(c.d!.slices[0]);
    expect(deleted).toEqual([1]);
  });

  it('changes nothing without Coupons.Edit', async () => {
    permissions = ['Permissions.Coupons.View'];
    const c = make();
    expect(c.canEdit).toBeFalse();
    await c.toggleEnabled();
    await c.remove(c.d!.slices[0]);
    c.h.cooldown = '6';
    await c.saveHours();
    c.openAdd();
    expect(c.sheetOpen).toBeFalse();
    expect(asked).toBeNull();
    expect(settingsSent).toEqual([]);
    expect(deleted).toEqual([]);
  });

  it('gives each active slice its chance by weight', () => {
    const c = make();
    expect(c.chance(c.d!.slices[0])).toBe(75);
    expect(c.chance(c.d!.slices[1])).toBe(25);
  });

  it('draws one equal slice per label, the first from the top', () => {
    const p = wheelGeometry(['a', 'b', 'c', 'd']);
    expect(p.length).toBe(4);
    expect(p[0].path.startsWith('M0 0 L0 -100 A100 100 0 0 1 100 0')).toBeTrue();
    expect(p[3].color).not.toBe(p[0].color);
    expect(wheelGeometry(['واحد طويل جداً جداً جداً'])[0].text.endsWith('…')).toBeTrue();
    expect(wheelGeometry([])).toEqual([]);
  });

  it('reads a spin row with the contract names', () => {
    expect(spinOf({ customerName: 'منى', customerPhone: '+966551234567', sliceLabel: '15%', couponCode: 'TRP-AB23CD', expiresAt: '2026-12-05T10:00:00Z', used: true })).toEqual({
      customerName: 'منى', customerPhone: '+966551234567', sliceLabel: '15%', couponCode: 'TRP-AB23CD', expiresAt: '2026-12-05T10:00:00Z', used: true, spunAt: null
    });
    expect(spinOf({ code: 'TRP-X', label: 'خروجة', isUsed: false }).couponCode).toBe('TRP-X');
  });
});
