import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ProductViewsRow, StaffAnalyticsService } from '../staff-analytics.service';
import { shownViews } from './staff-product-views.component';

/** 12 Dec 2026: «المنتجات الأكثر مشاهدة», each product's views today, 7 days, 30 days and the picked period. */
describe('most viewed products', () => {
  const row = (name: string, today: number, week: number, month: number, inRange: number, vendorName: string | null = null): ProductViewsRow => ({
    itemType: 1,
    itemId: name.length,
    name,
    vendorName,
    today,
    week,
    month,
    inRange,
    viewersInRange: inRange
  });
  const items = [row('دهب', 1, 5, 9, 9, 'سفاري'), row('الغردقة', 4, 4, 4, 4), row('سيوة', 0, 2, 12, 12, 'سفاري')];

  it('sorts by the picked column, most first', () => {
    expect(shownViews(items, 'inRange', '').map((r) => r.name)).toEqual(['سيوة', 'دهب', 'الغردقة']);
    expect(shownViews(items, 'today', '').map((r) => r.name)).toEqual(['الغردقة', 'دهب', 'سيوة']);
    expect(shownViews(items, 'week', '').map((r) => r.name)).toEqual(['دهب', 'الغردقة', 'سيوة']);
  });

  it('filters by the product or the company name, and leaves the list as it was', () => {
    expect(shownViews(items, 'inRange', 'سفاري').map((r) => r.name)).toEqual(['سيوة', 'دهب']);
    expect(shownViews(items, 'inRange', ' غردقة ').map((r) => r.name)).toEqual(['الغردقة']);
    expect(items.map((r) => r.name)).toEqual(['دهب', 'الغردقة', 'سيوة']);
  });

  it('asks for the period, the module and up to 200 products', () => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    const api = TestBed.inject(StaffAnalyticsService);
    const http = TestBed.inject(HttpTestingController);
    const range = { key: 'custom' as const, from: new Date(2026, 10, 1), to: new Date(2026, 11, 12) };

    api.productViews(range, 2).subscribe();
    const req = http.expectOne((r) => r.url.endsWith('analytics/product-views'));
    expect(req.request.params.get('from')).toBe('2026-11-01');
    expect(req.request.params.get('to')).toBe('2026-12-12');
    expect(req.request.params.get('module')).toBe('2');
    expect(req.request.params.get('take')).toBe('200');
    req.flush({ data: { items: [] } });

    api.productViews(range).subscribe();
    const all = http.expectOne((r) => r.url.endsWith('analytics/product-views'));
    expect(all.request.params.has('module')).toBeFalse();
    all.flush({ data: { items: [] } });
    http.verify();
  });
});
