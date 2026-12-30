import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { NEVER, of, throwError } from 'rxjs';
import { LastAnswers } from 'src/app/staff/core/last-answers';
import { isGateAccount, isPartnerAccount } from 'src/app/shared/model/partner';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';
import { StaffAnalyticsService } from '../staff-analytics.service';
import { StaffHomeComponent } from './staff-home.component';

describe('StaffHomeComponent, 27 Dec 2026', () => {
  beforeEach(() => LastAnswers.clear());
  const today = { instaPayPending: 0, bookings: 7, bookingsChangePct: null, remainingDue: 987 };
  const overview = { kpis: [], today, range: { from: '', to: '' } };

  function make(user: { roles?: string[]; company?: number | null; permissions?: string[] }, api: Record<string, unknown> = {}) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [StaffHomeComponent, TranslateModule.forRoot()],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ConfigureService,
          useValue: {
            userRoles: () => user.roles ?? [],
            userPermissions: () => (user.permissions ?? []).map((p) => `Permissions.${p}`),
            vendorId: () => user.company ?? null,
            UserName: () => 'x'
          }
        },
        {
          provide: StaffAnalyticsService,
          useValue: {
            overview: () => of(overview),
            series: () => of([]),
            modules: () => of([]),
            ranking: () => of([]),
            departuresToday: () => of([]),
            logins: () => of({ total: 0, android: 0, ios: 0, web: 0, days: [] }),
            ...api
          }
        }
      ]
    });
    const f = TestBed.createComponent(StaffHomeComponent);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }
  const text = (e: HTMLElement) => e.textContent ?? '';

  // 30 Dec 2026, the owner: the used and unused tickets of what is due, for the vendor too
  it('a vendor sees the tickets behind their money, and a scanner account does not', () => {
    const api = { overview: () => of({ ...overview, today: { ...today, dueTicketsUsed: 4, dueTicketsNotUsed: 0, dueUsedAmount: 320, dueNotUsedAmount: 0 } }) };
    const vendor = { roles: ['Vendor.Owner'], company: 16, permissions: ['Scanner.View', 'Booking.View'] };
    expect(make(vendor, api).querySelector('.ts-kpi__boxes')?.textContent).toContain('320');
    LastAnswers.clear();
    expect(make(vendor).querySelector('.ts-kpi__boxes')).toBeNull();
    LastAnswers.clear();
    expect(make({ roles: ['scaner'], company: 16, permissions: ['Scanner.View'] }, api).querySelector('.ts-kpi__boxes')).toBeNull();
  });

  it('one card that fails or is slow leaves the others', () => {
    const e = make({ roles: ['Admin.Super'] }, { ranking: () => throwError(() => new Error('line')), modules: () => NEVER });
    expect(text(e)).toContain('STAFF_UI.BOOKINGS_TODAY');
    expect(e.querySelectorAll('.ts-error').length).toBe(1);
    expect(e.querySelectorAll('ts-trend-chart').length).toBe(1);
    expect(e.querySelectorAll('.ts-skeleton').length).toBe(1);
  });

  it('the last numbers stay, with a note, when the new ones do not come', () => {
    make({ roles: ['Admin.Super'] });
    jasmine.clock().install();
    try {
      jasmine.clock().mockDate(new Date(Date.now() + 60_000));
      const e = make({ roles: ['Admin.Super'] }, { overview: () => throwError(() => new Error('line')) });
      expect(text(e)).toContain('STAFF_UI.BOOKINGS_TODAY');
      expect(e.querySelectorAll('ts-not-updated').length).toBe(1);
      expect(e.querySelector('.ts-error')).toBeNull();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it("a partner's scanner account gets the partner's home with no money", () => {
    const e = make({ roles: ['scaner'], company: 16, permissions: ['Scanner.View'] });
    expect(e.querySelector('#vendor-hero-title')).not.toBeNull();
    expect(e.querySelector('#home-hero-title')).toBeNull();
    expect(text(e)).toContain('STAFF_UI.BOOKINGS_TODAY');
    expect(text(e)).not.toContain('STAFF_UI.REMAINING_FOR_ME');
    expect(text(e)).not.toContain('987');
    expect(e.querySelector('a[href="/v/bookings"]')).toBeNull();
  });

  it('a partner keeps their money, also with the bookings alone switched off', () => {
    expect(text(make({ roles: ['Vendor.Owner'], company: 16, permissions: ['Scanner.View', 'Booking.View'] }))).toContain(
      'STAFF_UI.REMAINING_FOR_ME'
    );
    expect(text(make({ roles: ['Vendor.Owner'], company: 16, permissions: ['Scanner.View', 'CompanyWallet.View'] }))).toContain(
      'STAFF_UI.REMAINING_FOR_ME'
    );
  });

  it('knows a partner by the company, not by the role name', () => {
    expect(isPartnerAccount(['scaner'], 16)).toBeTrue();
    expect(isPartnerAccount(['Vendor.Agent'], null)).toBeTrue();
    expect(isPartnerAccount(['Admin.Team'], 16)).toBeFalse();
    expect(isPartnerAccount(['Reviewer'], 0)).toBeFalse();
    expect(isGateAccount(false, ['Permissions.Scanner.View'])).toBeFalse();
  });
});
