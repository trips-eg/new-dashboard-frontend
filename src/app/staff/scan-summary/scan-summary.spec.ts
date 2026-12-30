import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Observable, of, throwError } from 'rxjs';
import { LastAnswers } from '../core/last-answers';
import { StaffHttp } from '../core/staff-http';
import { ScanSummaryComponent } from './scan-summary.component';

// 30 Dec 2026, the owner: «إجمالي التذاكر وإجمالي الحجوزات وإجمالي المستخدم والغير مستخدم»
describe('ScanSummaryComponent', () => {
  beforeEach(() => LastAnswers.clear());

  const numbers = {
    bookings: 420, tickets: 1000, usedBookings: 300, usedTickets: 640, notUsedBookings: 120,
    notUsedTickets: 360, notUsedStillValidTickets: 110, notUsedDayPassedTickets: 250
  };

  function make(answer: Observable<unknown>, inputs: Record<string, unknown> = {}) {
    const get = jasmine.createSpy('get').and.returnValue(answer);
    TestBed.configureTestingModule({
      imports: [ScanSummaryComponent, TranslateModule.forRoot()],
      providers: [provideRouter([]), { provide: StaffHttp, useValue: { get } }]
    });
    const words = TestBed.inject(TranslateService);
    words.setTranslation('ar', { STAFF_UI: { OF_BOOKINGS: '{{n}} حجز · {{p}}' } });
    words.use('ar');
    const f = TestBed.createComponent(ScanSummaryComponent);
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    f.detectChanges();
    expect(get).toHaveBeenCalledOnceWith('/api/staff/scanner/summary');
    return f.nativeElement as HTMLElement;
  }
  const all = (e: HTMLElement, css: string) => Array.from(e.querySelectorAll(css), (x) => x.textContent!.trim());

  it('shows bookings, tickets, used and not used, with what is left of the unused', () => {
    const e = make(of(numbers));
    expect(all(e, '.ts-kpi__value')).toEqual(['420', '1,000', '640', '360']);
    expect(all(e, '.ts-kpi__note')).toEqual(['300 حجز · 64%', '120 حجز · 36%']);
    expect(all(e, '.ts-kpi__box strong')).toEqual(['110', '250']);
    expect(e.querySelector('h2')).not.toBeNull();
    expect(e.querySelector('a')).toBeNull();
  });

  it('has no title in the scan history, and links to it from the home', () => {
    expect(make(of(numbers), { heading: false }).querySelector('h2')).toBeNull();
    TestBed.resetTestingModule();
    LastAnswers.clear();
    expect(make(of(numbers), { historyLink: true }).querySelector('a')!.getAttribute('href')).toBe('/v/scanner/history');
  });

  it('takes no place without outing bookings, or when the server fails', () => {
    expect(make(of({ ...numbers, bookings: 0 })).textContent!.trim()).toBe('');
    TestBed.resetTestingModule();
    LastAnswers.clear();
    expect(make(throwError(() => new Error('404'))).textContent!.trim()).toBe('');
  });
});
