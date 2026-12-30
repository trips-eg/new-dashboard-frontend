import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { LastAnswers } from '../core/last-answers';
import { StaffHttp } from '../core/staff-http';
import { DueToVendorsComponent } from './due-to-vendors.component';
import { SettlementsComponent } from './money.component';

// 30 Dec 2026, the owner: «الرقم 94 ألف ده محتاجين نعرف هو هيدفعه لإيه بالظبط ولمين»
const toasts = { provide: ToastrService, useValue: {} };

describe('Who to pay, and for what', () => {
  beforeEach(() => LastAnswers.clear());
  const item = (itemType: number, itemName: string, now: boolean, count: number, amount: number) => ({ itemType, itemId: 1, itemName, now, count, amount });
  const answer = {
    total: 1620, now: 1290, later: 330, nowTickets: 1240, nowOthers: 50, laterTickets: 260, laterOthers: 70,
    vendors: [
      { vendorId: 5, vendorName: 'دريم بارك', total: 1550, now: 1290, later: 260,
        items: [item(2, 'يوم في دريم بارك', true, 10, 1240), item(1, 'رحلة دهب', true, 1, 50), item(2, 'يوم في دريم بارك', false, 8, 260)] },
      { vendorId: 6, vendorName: 'شركة النيل', total: 70, now: 0, later: 70, items: [item(1, 'رحلة سيوة', false, 1, 70)] }
    ]
  };

  it('has what to pay now, what waits, and each vendor with the products behind it', () => {
    const get = jasmine.createSpy('get').and.returnValue(of(answer));
    TestBed.configureTestingModule({
      imports: [DueToVendorsComponent, TranslateModule.forRoot()],
      providers: [provideRouter([]), toasts, { provide: StaffHttp, useValue: { get } }]
    });
    const f = TestBed.createComponent(DueToVendorsComponent);
    f.detectChanges();
    const e = f.nativeElement as HTMLElement;
    const all = (css: string) => Array.from(e.querySelectorAll(css), (x) => x.textContent!.trim());
    expect(get).toHaveBeenCalledOnceWith('/api/staff/analytics/due-to-vendors');
    expect(all('.dv-big')).toEqual(['1,290', '330']);
    expect(all('.dv-vendor .ts-card-title')).toEqual(['دريم بارك', 'شركة النيل']);
    expect(all('.dv-pay')).toEqual(['1,290', '0']);
    expect(all('.dv-item small')).toEqual(['DUE.ticketsUsed', 'DUE.dayPassed', 'DUE.ticketsNotUsed', 'DUE.dayToCome']);
    expect(all('.dv-item strong')).toEqual(['1,240', '50', '260', '70']);
    expect(e.querySelector('.dv-vendor a')!.getAttribute('href')).toContain('/a/more/settlements?vendorId=5');
  });

  it('opens the settlements of that vendor, only what is still due', () => {
    const post = jasmine.createSpy('post').and.returnValue(of({ data: [], itemsCount: 0, hasNextPage: false }));
    const route = { snapshot: { data: {}, queryParamMap: convertToParamMap({ vendorId: '5', vendor: 'دريم بارك' }) } };
    TestBed.configureTestingModule({
      imports: [SettlementsComponent, TranslateModule.forRoot()],
      providers: [provideRouter([]), toasts, { provide: ActivatedRoute, useValue: route }, { provide: StaffHttp, useValue: { post, get: () => of([]) } }]
    }).overrideComponent(SettlementsComponent, { set: { template: '' } });
    TestBed.createComponent(SettlementsComponent);
    expect(post.calls.mostRecent().args[1].filters).toEqual([
      { field: 'vendorId', op: 'eq', values: ['5'] },
      { field: 'due', op: 'isTrue', values: [] }
    ]);
  });
});
