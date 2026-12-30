import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';
import { LastAnswers } from 'src/app/staff/core/last-answers';
import { StaffAnalyticsService } from '../staff-analytics.service';
import { StaffHomeComponent } from './staff-home.component';

// 30 Dec 2026, the owner: «يتكتب في الكارد دي المستحق لكام تيكت مستخدمة وكام تيكت مش مستخدمة»
describe('StaffHomeComponent due to vendors: used and unused tickets', () => {
  // the home shows its last numbers at once: none may come from another test
  beforeEach(() => LastAnswers.clear());

  function card(more: Record<string, unknown>) {
    const today = { instaPayPending: 0, productsPendingReview: 0, reviewsToReply: 0, settlementsDueAmount: 94700, settlementsOverdue60: 99, bookings: 0, bookingsChangePct: null, ...more };
    TestBed.configureTestingModule({
      imports: [StaffHomeComponent, TranslateModule.forRoot()],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ConfigureService, useValue: { userRoles: () => [], userPermissions: () => [], vendorId: () => null, UserName: () => 'Omar' } },
        {
          provide: StaffAnalyticsService,
          useValue: {
            overview: () => of({ kpis: [], today, range: { from: '', to: '' } }),
            series: () => of([]),
            modules: () => of([]),
            ranking: () => of([]),
            departuresToday: () => of([]),
            logins: () => of({ total: 0, android: 0, ios: 0, web: 0, days: [] })
          }
        }
      ]
    });
    const words = TestBed.inject(TranslateService);
    words.setTranslation('ar', { STAFF_UI: { OVERDUE_COUNT: '{{n}} متأخرة', DUE_USED: 'مستخدمة', DUE_NOT_USED: 'مش مستخدمة', DUE_COUNT: '{{n}} تذكرة' } });
    words.use('ar');
    const f = TestBed.createComponent(StaffHomeComponent);
    f.detectChanges();
    return (f.nativeElement as HTMLElement).querySelector<HTMLElement>('a[href="/a/more/due-to-vendors"].ts-kpi')!;
  }

  const boxes = (c: HTMLElement) => Array.from(c.querySelectorAll('.ts-kpi__box'), (b) => Array.from(b.children, (x) => x.textContent!.trim()));

  // later that day: «مربعين كل مربع فيه توتال سعر المستخدم وتوتال الغير مستخدم»
  it('has a box with the money and tickets of each kind, under the overdue count', () => {
    const c = card({ dueTicketsUsed: 1240, dueTicketsNotUsed: 35, dueUsedAmount: 62620.5, dueNotUsedAmount: 3500 });
    expect(c.querySelector('.ts-kpi__foot')!.textContent!.trim()).toBe('99 متأخرة');
    expect(boxes(c)).toEqual([
      ['مستخدمة', '62,620.5', '1,240 تذكرة'],
      ['مش مستخدمة', '3,500', '35 تذكرة']
    ]);
  });

  it('writes a zero when only one kind is due', () =>
    expect(boxes(card({ dueTicketsUsed: 0, dueTicketsNotUsed: 7, dueUsedAmount: 0, dueNotUsedAmount: 700 }))).toEqual([
      ['مستخدمة', '0', '0 تذكرة'],
      ['مش مستخدمة', '700', '7 تذكرة']
    ]));

  it('has no boxes without outing tickets, or from an older server', () => {
    expect(boxes(card({ dueTicketsUsed: 0, dueTicketsNotUsed: 0, dueUsedAmount: 0, dueNotUsedAmount: 0 }))).toEqual([]);
    TestBed.resetTestingModule();
    LastAnswers.clear();
    expect(boxes(card({ dueTicketsUsed: 3, dueTicketsNotUsed: 4 }))).toEqual([]);
  });
});
