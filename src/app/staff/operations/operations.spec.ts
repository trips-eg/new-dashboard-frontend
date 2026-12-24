import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { StaffSession } from '../core/session';
import { ItemOperationsComponent, OperationsComponent } from './operations.component';
import { OperationRow, operationLink } from './operations-api';
import ar from 'src/assets/i18n/ar.json';
import en from 'src/assets/i18n/en.json';

/** «سجل العمليات» (24 Dec 2026). */
describe('operations log', () => {
  let http: HttpTestingController;
  let session: { isVendor: boolean; can: () => boolean };
  const row = (x: Partial<OperationRow> = {}): OperationRow => ({
    id: 1, at: '2026-12-24T13:05:00', userId: 7, userName: 'Mai', isPartner: false, companyName: null, action: 'update', actionText: 'تعديل', area: 'products', areaText: 'المنتجات',
    entityType: 'trip', entityTypeText: 'رحلة', entityId: 55, entityName: 'دهب', entityDeleted: false, source: 'dashboard',
    lines: [{ kind: 'changed', label: 'السعر', from: '4,050', to: '3,900', hidden: false }], ...x
  });
  const summary = {
    people: [
      { userId: 7, userName: 'Mai', isPartner: false, companyName: null, total: 3, created: 1, updated: 2, deleted: 0, other: 0, lastAt: null },
      { userId: 8, userName: 'Samira', isPartner: false, companyName: null, total: 0, created: 0, updated: 0, deleted: 0, other: 0, lastAt: null }
    ],
    actions: [{ key: 'delete', name: 'مسح' }],
    areas: [{ key: 'products', name: 'المنتجات' }]
  };
  const page = (data: OperationRow[], itemsCount = data.length) => ({ success: true, data: { pageIndex: 1, pageSize: 30, count: data.length, itemsCount, pagesCount: Math.ceil(itemsCount / 30), hasNextPage: itemsCount > 30, data } });

  beforeEach(() => {
    session = { isVendor: false, can: () => true };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: StaffSession, useValue: session }, { provide: ToastrService, useValue: {} }]
    });
    const t = TestBed.inject(TranslateService);
    t.setTranslation('ar', ar as any);
    t.use('ar');
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  const listCall = () => http.expectOne((r) => r.url.endsWith('/api/staff/operations'));
  const summaryCall = () => http.expectOne((r) => r.url.endsWith('/operations/summary'));

  it('shows each person with their counts, and the price before and after', () => {
    const f = TestBed.createComponent(OperationsComponent);
    f.detectChanges();
    const list = listCall();
    expect(list.request.params.get('from')).toBeTruthy();
    list.flush(page([row()]));
    summaryCall().flush({ success: true, data: summary });
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelectorAll('[data-person-card]').length).toBe(2);
    expect(el.querySelector('[data-person-card="8"]')!.textContent).toContain('Samira');
    const line = el.querySelector('[data-op="1"]')!.textContent!;
    for (const part of ['Mai', 'تعديل', 'رحلة', 'دهب', 'السعر', '4,050', '3,900', 'الداشبورد']) expect(line).toContain(part);
  });

  it('a click on a person filters by them, again shows everyone', () => {
    const f = TestBed.createComponent(OperationsComponent);
    f.detectChanges();
    listCall().flush(page([row()]));
    summaryCall().flush({ success: true, data: summary });
    f.detectChanges();
    const card: HTMLButtonElement = f.nativeElement.querySelector('[data-person-card="7"]');
    card.click();
    const one = listCall();
    expect(one.request.params.get('userId')).toBe('7');
    one.flush(page([row()]));
    card.click();
    const all = listCall();
    expect(all.request.params.has('userId')).toBeFalse();
    all.flush(page([]));
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain((ar as any).OPS.none);
  });

  it('the details open with a link to the product, and a deleted one has none', () => {
    const f = TestBed.createComponent(OperationsComponent);
    f.detectChanges();
    listCall().flush(page([row()]));
    summaryCall().flush({ success: true, data: summary });
    f.detectChanges();
    f.nativeElement.querySelector('[data-op="1"]').click();
    f.detectChanges();
    expect(document.querySelector('[data-open-item]')!.getAttribute('href')).toBe('/a/products/trips/55');
    expect(operationLink(row({ entityDeleted: true }))).toBeNull();
    expect(operationLink(row({ entityType: 'coupon' }))).toBeNull();
  });

  it('next asks for the second page and keeps the filters', () => {
    const f = TestBed.createComponent(OperationsComponent);
    f.detectChanges();
    listCall().flush(page([row()], 40));
    summaryCall().flush({ success: true, data: summary });
    f.detectChanges();
    f.componentInstance.f.action = 'delete';
    f.nativeElement.querySelector('[data-next]').click();
    const r = listCall();
    expect(r.request.params.get('pageIndex')).toBe('2');
    expect(r.request.params.get('action')).toBe('delete');
    r.flush(page([]));
  });

  it('the product card says who added it, hides a password and is not for a partner', () => {
    const f = TestBed.createComponent(ItemOperationsComponent);
    f.componentRef.setInput('type', 'trip');
    f.componentRef.setInput('id', 55);
    f.detectChanges();
    http.expectOne((r) => r.url.endsWith('/operations/item/trip/55')).flush({
      success: true,
      data: { createdBy: 'Samira', createdAt: '2026-12-20T10:00:00', lastEditedBy: null, lastEditedAt: null, total: 9, operations: [row({ lines: [{ kind: 'changed', label: 'الباسورد', from: null, to: null, hidden: true }] })] }
    });
    f.detectChanges();
    const text = f.nativeElement.textContent;
    expect(text).toContain('Samira');
    expect(text).toContain((ar as any).OPS.unknown);
    expect(text).toContain((ar as any).OPS.hiddenValue);
    f.nativeElement.querySelector('[data-item-more]').click();
    const more = http.expectOne((r) => r.url.endsWith('/operations/item/trip/55'));
    expect(more.request.params.get('take')).toBe('50');
    more.flush({ success: true, data: { createdBy: null, createdAt: null, lastEditedBy: null, lastEditedAt: null, total: 0, operations: [] } });

    session.isVendor = true;
    const v = TestBed.createComponent(ItemOperationsComponent);
    v.componentRef.setInput('type', 'trip');
    v.componentRef.setInput('id', 55);
    v.detectChanges();
    expect(v.nativeElement.textContent.trim()).toBe('');
  });

  it('every text exists in both languages', () => {
    expect(Object.keys((en as any).OPS).sort()).toEqual(Object.keys((ar as any).OPS).sort());
  });
});
