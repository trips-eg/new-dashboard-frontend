import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { LastAnswers } from '../core/last-answers';
import { StaffSession } from '../core/session';
import { StaffHttp } from '../core/staff-http';
import { StaffDialogs } from '../ui/dialogs';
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
    expect(all('.dv-pay')).toEqual(['1,550', '70']);
    expect(all('.dv-parts > *')).toEqual(['DUE.nowN', 'DUE.laterN', 'DUE.laterN']);
    expect(e.querySelector('.dv-real')).toBeNull(); // no permission to edit it
    expect(all('.dv-item small')).toEqual(['DUE.ticketsUsed', 'DUE.dayPassed', 'DUE.ticketsNotUsed', 'DUE.dayToCome']);
    expect(all('.dv-item strong')).toEqual(['1,240', '50', '260', '70']);
    expect(e.querySelector('.dv-vendor a')!.getAttribute('href')).toContain('/a/more/settlements?vendorId=5');
  });

  // «الإجمالي 67,492، وتحته المستخدم واللي لسه ما اتستخدمش»
  it('shows and saves the real balance the admin types', async () => {
    const dream = { vendorId: 30, vendorName: 'دريم بارك', total: 67492, now: 58850.2, later: 8641.8, adjustment: 7310.2,
      items: [item(2, 'دريم بارك', true, 194, 51540), item(2, 'دريم بارك', false, 33, 8641.8)] };
    const get = jasmine.createSpy('get').and.returnValue(of({ ...answer, vendors: [dream] }));
    const put = jasmine.createSpy('put').and.returnValue(of({}));
    const ask = jasmine.createSpy('ask').and.returnValues(Promise.resolve('67,492'), Promise.resolve(''), Promise.resolve(null), Promise.resolve('-5'));
    const toast = { success: () => null, error: () => null };
    TestBed.configureTestingModule({
      imports: [DueToVendorsComponent, TranslateModule.forRoot()],
      providers: [provideRouter([]), { provide: ToastrService, useValue: toast }, { provide: StaffHttp, useValue: { get, put } },
        { provide: StaffDialogs, useValue: { ask } }, { provide: StaffSession, useValue: { can: () => true } }]
    });
    const f = TestBed.createComponent(DueToVendorsComponent);
    f.detectChanges();
    const e = f.nativeElement as HTMLElement;
    const all = (css: string) => Array.from(e.querySelectorAll(css), (x) => x.textContent!.trim());
    expect(all('.dv-pay')).toEqual(['67,492']);
    expect(all('.dv-parts > *')).toEqual(['DUE.usedN', 'DUE.notUsedN']);
    expect(all('.dv-item strong')[2]).toBe('+7,310.2');
    expect(e.querySelector('.dv-real')).not.toBeNull();
    for (let i = 0; i < 4; i++) await f.componentInstance.setReal(dream);
    const url = '/api/staff/analytics/due-to-vendors/30/real-balance';
    expect(put.calls.allArgs()).toEqual([[url, { amount: 67492 }], [url, { amount: null }]]); // cancelled and below zero send nothing
    expect(get).toHaveBeenCalledTimes(3);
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
