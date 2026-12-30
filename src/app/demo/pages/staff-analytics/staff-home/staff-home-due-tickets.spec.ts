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
    words.setTranslation('ar', { STAFF_UI: { OVERDUE_COUNT: '{{n}} متأخرة', DUE_TICKETS: 'تذاكر عليها مستحق: {{used}} مستخدمة · {{unused}} مش مستخدمة' } });
    words.use('ar');
    const f = TestBed.createComponent(StaffHomeComponent);
    f.detectChanges();
    return (f.nativeElement as HTMLElement).querySelector<HTMLElement>('a[href="/vendor-settlements"].ts-kpi')!;
  }

  it('writes both counts under the overdue one', () => {
    const c = card({ dueTicketsUsed: 1240, dueTicketsNotUsed: 35 });
    expect(c.querySelector('.ts-kpi__foot')!.textContent!.trim()).toBe('99 متأخرة');
    expect(c.querySelector('.ts-kpi__detail')!.textContent!.trim()).toBe('تذاكر عليها مستحق: 1,240 مستخدمة · 35 مش مستخدمة');
  });

  it('writes a zero when only one kind is due', () =>
    expect(card({ dueTicketsUsed: 0, dueTicketsNotUsed: 7 }).querySelector('.ts-kpi__detail')!.textContent).toContain('0 مستخدمة · 7 مش مستخدمة'));

  it('writes nothing without outing tickets, or from an older server', () => {
    expect(card({ dueTicketsUsed: 0, dueTicketsNotUsed: 0 }).querySelector('.ts-kpi__detail')).toBeNull();
    TestBed.resetTestingModule();
    LastAnswers.clear();
    expect(card({}).querySelector('.ts-kpi__detail')).toBeNull();
  });
});
