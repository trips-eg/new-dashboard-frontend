import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { StaffSession } from '../core/session';
import { TranslationsComponent } from './translations.component';
import { TranslationRow, lostSlots } from './translations-api';
import ar from 'src/assets/i18n/ar.json';
import en from 'src/assets/i18n/en.json';

/** «ترجمة الأبلكيشن» (25 Dec 2026). */
describe('app translations', () => {
  let http: HttpTestingController;
  let can = true;
  const toast = { success: jasmine.createSpy('success'), error: () => undefined };
  const row = (x: Partial<TranslationRow> = {}): TranslationRow => ({
    id: 1, arabic: 'خصم ⟦0⟧% على رحلة سيوة', english: '⟦0⟧% off the Siwa trip', isEdited: false, editedByName: null, updatedAt: '2026-12-25T13:05:00', ...x
  });
  const page = (data: TranslationRow[]) => ({ success: true, data: { pageIndex: 1, pageSize: 30, count: data.length, itemsCount: data.length, pagesCount: 1, hasNextPage: false, data } });
  const listCall = () => http.expectOne((r) => r.method === 'GET' && r.url.endsWith('/api/staff/translations'));

  beforeEach(() => {
    can = true;
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: StaffSession, useValue: { isVendor: false, can: () => can } }, { provide: ToastrService, useValue: toast }]
    });
    const t = TestBed.inject(TranslateService);
    t.setTranslation('ar', ar as any);
    t.use('ar');
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  const open = () => {
    const f = TestBed.createComponent(TranslationsComponent);
    f.detectChanges();
    listCall().flush(page([row(), row({ id: 2, arabic: 'دهب', english: 'Dahab', isEdited: true, editedByName: 'Mai' })]));
    f.detectChanges();
    return f;
  };

  it('shows the Arabic beside its English, and who corrected it', () => {
    const el: HTMLElement = open().nativeElement;
    expect(el.querySelector('[data-row="1"]')!.textContent).toContain('⟦0⟧% off the Siwa trip');
    expect(el.querySelector('[data-row="2"]')!.textContent).toContain('Mai');
    expect(el.querySelector('[data-row="2"] ts-pill')).toBeTruthy();
    expect(el.querySelector('[data-row="1"] ts-pill')).toBeNull();
  });

  it('asks for the corrected ones only', () => {
    const f = open();
    f.nativeElement.querySelector('[data-show="edited"]').click();
    const call = listCall();
    expect(call.request.params.get('show')).toBe('edited');
    call.flush(page([]));
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain((ar as any).TRN.noneFiltered);
  });

  it('refuses an English without the number, in Arabic or empty, then saves in place', () => {
    const f = open();
    const c = f.componentInstance;
    f.nativeElement.querySelector('[data-row="1"]').click();
    for (const [english, why] of [['Siwa trip offer', 'TRN.lostSlots'], ['⟦0⟧% سيوة', 'TRN.stillArabic'], [' ', 'TRN.empty']]) {
      c.english = english;
      expect(c.problem).toBe(why);
      c.save();
    }
    http.expectNone((r) => r.method === 'PUT');

    c.english = ' Save ⟦0⟧% on Siwa ';
    c.save();
    const put = http.expectOne((r) => r.method === 'PUT' && r.url.endsWith('/api/staff/translations/1'));
    expect(put.request.body).toEqual({ english: 'Save ⟦0⟧% on Siwa' });
    put.flush({ success: true, data: row({ english: 'Save ⟦0⟧% on Siwa', isEdited: true, editedByName: 'Mai' }) });
    f.detectChanges();
    expect(c.open).toBeNull();
    expect(f.nativeElement.querySelector('[data-row="1"]').textContent).toContain('Save ⟦0⟧% on Siwa');
    expect(toast.success).toHaveBeenCalled();
  });

  it('a refused save keeps what was typed', () => {
    const f = open();
    const c = f.componentInstance;
    c.edit(row());
    c.english = 'Up to ⟦0⟧%';
    c.save();
    http.expectOne((r) => r.method === 'PUT').flush({ message: 'x' }, { status: 500, statusText: 'x' });
    expect(c.open).not.toBeNull();
    expect(c.english).toBe('Up to ⟦0⟧%');
    expect(c.failed).toBeTruthy();
  });

  it('is read only without the edit permission', () => {
    can = false;
    expect(open().nativeElement.querySelector('[data-row="1"]').disabled).toBeTrue();
  });

  it('finds the numbers that were lost or made up', () => {
    expect(lostSlots('من ⟦0⟧ لـ ⟦1⟧', '⟦1⟧ to ⟦0⟧')).toEqual([]);
    expect(lostSlots('من ⟦0⟧ لـ ⟦1⟧', 'from ⟦0⟧ to ⟦2⟧')).toEqual(['⟦1⟧', '⟦2⟧']);
  });

  it('has the same texts in both languages', () => {
    expect(Object.keys((en as any).TRN).sort()).toEqual(Object.keys((ar as any).TRN).sort());
  });
});
