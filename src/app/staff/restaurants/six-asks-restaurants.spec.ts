import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { StaffSession } from '../core/session';
import { DraftAutosave, FormDraftStore, draftKey, draftUserId } from '../ui/form-draft';
import { ratingSummary } from '../ui/stars';
import { MenuDraft, RestaurantReportRow, RestaurantsApi } from './restaurants-api';
import { MenuImportDraft, RestaurantDishSheetComponent, RestaurantMenuImportSheetComponent } from './restaurant-manage';
import {
  agreementDates,
  dealLabel,
  discountRange,
  feeExtras,
  feeLine,
  filterReport,
  reportCsv,
  reportCurrency,
  reportFilter,
  reportStatus,
  reportSummary,
  shortNotes
} from './restaurants-report';
import { RestaurantsReportComponent } from './restaurants-report.component';
import { activeFilters, ordersQuery, ratingParams } from './delivery/delivery-api';

const tr = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);

const row = (x: Partial<RestaurantReportRow> = {}): RestaurantReportRow => ({
  id: 1,
  name: 'مشويات الشيخ',
  logoUrl: null,
  companyId: 9,
  companyName: 'الشيخ للمطاعم',
  city: 'القاهرة',
  area: 'المعادي',
  markets: ['EG'],
  isPublished: true,
  isBlocked: false,
  isVisible: true,
  dineIn: true,
  delivery: true,
  pickup: true,
  branchesCount: 3,
  deliveryBranchesCount: 2,
  partnerModel: 'discount',
  commissionRate: null,
  hasCommissionDeal: false,
  minDiscountPercent: 10,
  maxDiscountPercent: 25,
  sectionDiscounts: [{ section: 'الحلويات', percent: 15 }],
  dishesCount: 40,
  tripsFeeType: null,
  tripsFeeValue: null,
  sectionFees: [],
  dishFees: [],
  rating: 4.33,
  ratingCount: 12,
  ordersCount: 120,
  ordersLast30Days: 31,
  agreement: { notes: null, startsAt: null, endsAt: null, fileUrl: null, commercialDocuments: 2 },
  ...x
});

/** 20 Dec 2026: «تقرير المطاعم», the restaurants' ratings and the menu / dish drafts. */
describe('restaurants report (20 Dec 2026)', () => {
  it('reads a row: the deal, the discounts and the Trips fee', () => {
    expect(dealLabel(row({ partnerModel: 'legacy' }), tr)).toBe('RREP.dealLegacy');
    expect(dealLabel(row({ partnerModel: 'discount' }), tr)).toBe('RREP.dealDiscount');
    expect(dealLabel(row({ partnerModel: 'commission', commissionRate: 12 }), tr)).toBe('RREP.dealCommissionN:{"n":"12"}');
    expect(dealLabel(row({ partnerModel: 'Commission', commissionRate: null }), tr)).toBe('RREP.dealCommission');
    expect(discountRange(row())).toBe('10–25%');
    expect(discountRange(row({ minDiscountPercent: 20, maxDiscountPercent: 20 }))).toBe('20%');
    expect(discountRange(row({ minDiscountPercent: null, maxDiscountPercent: null }))).toBe('—');
    expect(feeLine(row(), tr)).toBe('RREP.feeGeneral');
    expect(feeLine(row({ tripsFeeType: 'fixed', tripsFeeValue: 30 }), tr, 'ج.م')).toBe('RREP.feeFixed:{"v":"30","c":"ج.م"}');
    expect(feeLine(row({ tripsFeeType: 'percent', tripsFeeValue: 5 }), tr)).toBe('RREP.feePercent:{"v":"5"}');
    expect(feeExtras(row(), tr)).toBe('');
    const extras = feeExtras(row({ sectionFees: [{ name: 'a', type: 'fixed', value: 5 }, { name: 'b', type: 'percent', value: 3 }], dishFees: [{ name: 'c', type: 'fixed', value: 1 }] }), tr);
    expect(extras).toBe('RREP.feeSectionsN:{"n":"2"} · RREP.feeDishesN:{"n":"1"}');
    expect(reportCurrency(row({ markets: ['SA'] }), { generalFees: [{ market: 'SA', currency: 'ر.س', rate: 5, minimum: 3 }] })).toBe('ر.س');
    expect(reportCurrency(row({ markets: [] }), null)).toBe('ج.م');
  });

  it('reads the status and the agreement', () => {
    expect(reportStatus(row())).toBe('visible');
    expect(reportStatus(row({ isVisible: false }))).toBe('hidden');
    expect(reportStatus(row({ isBlocked: true, isVisible: false }))).toBe('blocked');
    expect(agreementDates(row(), false, tr)).toBe('');
    expect(agreementDates(row({ agreement: { startsAt: '2027-01-01T00:00:00', endsAt: '2027-12-31T00:00:00' } }), false, tr)).toBe('RREP.fromTo:{"from":"1 Jan 2027","to":"31 Dec 2027"}');
    expect(agreementDates(row({ agreement: { endsAt: '2027-12-31T00:00:00' } }), false, tr)).toBe('RREP.toOnly:{"to":"31 Dec 2027"}');
    expect(shortNotes('خصم 20%   على كل المنيو\nوالرسوم 30 جنيه', 20)).toBe('خصم 20% على كل المن…');
  });

  it('filters by search, system, status and deal, and sums up', () => {
    const rows = [
      row({ id: 1 }),
      row({ id: 2, name: 'Yugen Sushi', delivery: false, pickup: false, partnerModel: 'commission', commissionRate: 12 }),
      row({ id: 3, name: 'كشري التحرير', area: 'وسط البلد', dineIn: false, isBlocked: true, isVisible: false, partnerModel: 'legacy' }),
      row({ id: 4, name: 'فطاطري', companyName: 'شركة الفطير', isVisible: false })
    ];
    const ids = (f: Partial<ReturnType<typeof reportFilter>>) => filterReport(rows, reportFilter(f)).map((r) => r.id);
    expect(ids({})).toEqual([1, 2, 3, 4]);
    expect(ids({ system: 'delivery' })).toEqual([1, 3, 4]);
    expect(ids({ system: 'dineIn' })).toEqual([1, 2, 4]);
    expect(ids({ status: 'blocked' })).toEqual([3]);
    expect(ids({ status: 'hidden' })).toEqual([4]);
    expect(ids({ deal: 'commission' })).toEqual([2]);
    expect(ids({ deal: 'legacy' })).toEqual([3]);
    expect(ids({ search: 'yugen' })).toEqual([2]);
    // أ/ا and ة/ه read the same; the company and the area are searched too
    expect(ids({ search: 'الفطيره' })).toEqual([]);
    expect(ids({ search: 'شركه الفطير' })).toEqual([4]);
    expect(ids({ search: 'وسط' })).toEqual([3]);
    expect(reportSummary(rows)).toEqual({ total: 4, delivery: 3, pickup: 3, dineIn: 3 });
  });

  it('exports the rows shown as a CSV Excel opens in Arabic', () => {
    const csv = reportCsv([row({ name: 'مطعم "الحسين"', agreement: { notes: 'سطر\nتاني', fileUrl: '/a.pdf' } })], null, tr, true);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).trim().split('\r\n');
    expect(lines.length).toBe(2);
    expect(lines[0]).toContain('"RREP.colRestaurant"');
    expect(lines[1]).toContain('"مطعم ""الحسين"""');
    expect(lines[1]).toContain('"سطر تاني"');
    expect(lines[1]).toContain('"10–25%"');
    expect(lines[1]).toContain('"RREP.yes"');
  });

  it('is for admins only: a vendor gets no report call', () => {
    let calls = 0;
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        provideRouter([]),
        { provide: StaffSession, useValue: { isVendor: true, can: () => true } },
        { provide: RestaurantsApi, useValue: { report: () => (calls++, of({ rows: [], generalFees: [], minimumDiscountPercent: 0 })) } }
      ]
    });
    const f = TestBed.createComponent(RestaurantsReportComponent);
    f.detectChanges();
    expect(calls).toBe(0);
    expect(f.nativeElement.textContent).toContain('STAFF_UI.ADMIN_ONLY');
  });

  it('opens a row for its details and saves the agreement', async () => {
    const saved: unknown[] = [];
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        provideRouter([]),
        { provide: StaffSession, useValue: { isVendor: false, can: () => true } },
        {
          provide: RestaurantsApi,
          useValue: {
            report: () => of({ rows: [row(), row({ id: 2, name: 'Yugen Sushi' })], generalFees: [{ market: 'EG', currency: 'ج.م', rate: 5, minimum: 10 }], minimumDiscountPercent: 0 }),
            setAgreement: (id: number, body: unknown) => (saved.push(['agreement', id, body]), of({})),
            setAgreementFile: (id: number, file: File | null) => (saved.push(['file', id, file?.name ?? null]), of({}))
          }
        }
      ]
    });
    const f = TestBed.createComponent(RestaurantsReportComponent);
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelectorAll('[data-report-row]').length).toBe(2);
    expect(el.querySelector('[data-report-detail]')).toBeNull();
    (el.querySelector('[data-report-row="2"]') as HTMLElement).click();
    f.detectChanges();
    expect(el.querySelector('[data-report-detail="2"]')).not.toBeNull();
    const c = f.componentInstance;
    c.edit(c.report!.rows[1]);
    c.form = { notes: ' خصم 20% ', startsAt: '2027-01-01', endsAt: '2027-12-31' };
    c.removeFile = true;
    await c.save();
    expect(saved).toEqual([
      ['agreement', 2, { notes: 'خصم 20%', startsAt: '2027-01-01', endsAt: '2027-12-31' }],
      ['file', 2, null]
    ]);
    expect(c.editing).toBeNull();
    // an end before the start is refused here
    c.edit(c.report!.rows[0]);
    c.form = { notes: '', startsAt: '2027-02-01', endsAt: '2027-01-01' };
    await c.save();
    expect(saved.length).toBe(2);
  });
});

describe('restaurant ratings (20 Dec 2026)', () => {
  it('reads «⭐ 4.3 (12 تقييم)» only once someone rated', () => {
    expect(ratingSummary(4.33, 12, tr)).toBe('⭐ 4.3 (APP.ratingsN:{"n":"12"})');
    expect(ratingSummary(0, 0, tr)).toBe('');
    expect(ratingSummary(undefined, undefined, tr)).toBe('');
  });

  it('asks the orders by rating: rated=true, and maxStars=2 for the unhappy ones', () => {
    expect(ratingParams(null)).toEqual({ rated: null, maxStars: null });
    expect(ratingParams('rated')).toEqual({ rated: true, maxStars: null });
    expect(ratingParams('low')).toEqual({ rated: true, maxStars: 2 });
    expect(activeFilters(ordersQuery({ rating: 'low' }), false)).toBe(1);
    expect(activeFilters(ordersQuery(), false)).toBe(0);
  });
});

describe('menu and dish drafts (20 Dec 2026)', () => {
  const clean = () => Object.keys(localStorage).filter((k) => /^(menu|dish)_draft\./.test(k)).forEach((k) => localStorage.removeItem(k));
  let applied: unknown[];

  beforeEach(() => {
    clean();
    applied = [];
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        { provide: StaffSession, useValue: { isVendor: false, can: () => true } },
        {
          provide: RestaurantsApi,
          useValue: {
            applyMenu: (id: number, body: unknown) => (applied.push(body), of({ created: 2, skipped: [] })),
            addDish: () => of({ id: 5, name: 'x' })
          }
        }
      ]
    });
  });

  afterEach(clean);

  it('keeps a draft per restaurant and user, with the time it was saved', () => {
    const at = new Date(2027, 3, 2, 19, 0);
    FormDraftStore.save('menu_draft.3.7', { a: 1 }, at);
    expect(FormDraftStore.load<{ a: number }>('menu_draft.3.7')).toEqual({ data: { a: 1 }, at });
    expect(FormDraftStore.load('menu_draft.3.8')).toBeNull();
    FormDraftStore.clear('menu_draft.3.7');
    expect(FormDraftStore.load('menu_draft.3.7')).toBeNull();
    expect(draftKey('dish_draft', 3, 7)).toBe('dish_draft.3.7');
    expect(draftKey('dish_draft', 3, null)).toBe('dish_draft.3.0');
    expect(typeof draftUserId()).toBe('number');
  });

  it('saves only when the form changed, and nothing more once finished', () => {
    let data: { n: number } | null = null;
    const a = new DraftAutosave('dish_draft.3.7', () => data);
    expect(a.flush()).toBeFalse();
    data = { n: 1 };
    expect(a.flush()).toBeTrue();
    expect(a.flush()).toBeFalse();
    data = { n: 2 };
    expect(a.flush()).toBeTrue();
    expect(FormDraftStore.load<{ n: number }>('dish_draft.3.7')?.data).toEqual({ n: 2 });
    a.reset();
    expect(FormDraftStore.load('dish_draft.3.7')).toBeNull();
    expect(a.flush()).toBeTrue();
    a.finish();
    expect(FormDraftStore.load('dish_draft.3.7')).toBeNull();
    data = { n: 3 };
    expect(a.flush()).toBeFalse();
  });

  it('offers the menu draft again, restores the edits and clears it after saving', () => {
    const menu: MenuDraft = {
      source: 'pdf',
      pages: 1,
      sections: [{ name: 'مشويات', dishes: [{ name: 'كفتة', priceBefore: 200 }, { name: 'طرب', priceBefore: 150 }] }],
      dishes: 2,
      needsReview: 0,
      minimumDiscountPercent: 0,
      discountAdvice: [20],
      warnings: []
    };
    const key = draftKey('menu_draft', 3);
    const kept: MenuImportDraft = {
      draft: menu,
      rows: [{ section: 'مشويات', name: 'كفتة مشوية', description: null, priceBefore: '210', percent: '25', already: false, review: false }],
      discount: '20',
      sectionPercent: { مشويات: '15' },
      savedPercent: {}
    };
    FormDraftStore.save(key, kept);
    const f = TestBed.createComponent(RestaurantMenuImportSheetComponent);
    f.componentInstance.restaurantId = 3;
    f.detectChanges();
    const c = f.componentInstance;
    expect(c.stored).not.toBeNull();
    expect(f.nativeElement.querySelector('[data-draft-banner]')?.textContent).toContain('APP.draftFound');
    c.restoreDraft();
    f.detectChanges();
    expect(c.stored).toBeNull();
    expect(c.rows.map((r) => r.name)).toEqual(['كفتة مشوية']);
    expect(c.rows[0].priceBefore).toBe('210');
    expect(c.discount).toBe('20');
    expect(c.sectionPercent['مشويات']).toBe('15');
    c.apply();
    expect(applied.length).toBe(1);
    expect(FormDraftStore.load(key)).toBeNull();
    f.destroy();
    expect(FormDraftStore.load(key)).toBeNull();
  });

  it('«ابدأ من جديد» throws the menu draft away', () => {
    const key = draftKey('menu_draft', 3);
    FormDraftStore.save(key, { draft: { sections: [] }, rows: [], discount: '', sectionPercent: {}, savedPercent: {} });
    const f = TestBed.createComponent(RestaurantMenuImportSheetComponent);
    f.componentInstance.restaurantId = 3;
    f.detectChanges();
    f.componentInstance.discardDraft();
    expect(f.componentInstance.stored).toBeNull();
    expect(FormDraftStore.load(key)).toBeNull();
    f.destroy();
  });

  it('keeps a new dish as a draft (not an edit) and clears it once saved', async () => {
    const key = draftKey('dish_draft', 3);
    const f = TestBed.createComponent(RestaurantDishSheetComponent);
    f.componentInstance.restaurantId = 3;
    f.detectChanges();
    const c = f.componentInstance;
    expect(c.stored).toBeNull();
    c.f = { ...c.f, name: 'شيش طاووق', priceBefore: '180', price: '150' };
    f.destroy();
    expect(FormDraftStore.load<any>(key)?.data.name).toBe('شيش طاووق');

    const g = TestBed.createComponent(RestaurantDishSheetComponent);
    g.componentInstance.restaurantId = 3;
    g.detectChanges();
    const d = g.componentInstance;
    expect(d.stored?.data.priceBefore).toBe('180');
    d.restoreDraft();
    expect(d.f.name).toBe('شيش طاووق');
    await d.save();
    expect(FormDraftStore.load(key)).toBeNull();
    g.destroy();

    // editing a dish keeps no draft
    const h = TestBed.createComponent(RestaurantDishSheetComponent);
    h.componentInstance.restaurantId = 3;
    h.componentInstance.dish = { id: 1, name: 'كفتة', priceBefore: 200, price: 160, discountPercent: 20, isAvailable: true };
    h.detectChanges();
    h.componentInstance.f.name = 'كفتة 2';
    h.destroy();
    expect(FormDraftStore.load(key)).toBeNull();
  });
});
