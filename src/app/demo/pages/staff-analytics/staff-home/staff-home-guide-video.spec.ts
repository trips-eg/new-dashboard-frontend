import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';
import { StaffAnalyticsService } from '../staff-analytics.service';
import { StaffHomeComponent } from './staff-home.component';

// 21 Dec 2026, the owner: the «فيديو شرح المطاعم» button in the dashboard too
describe('StaffHomeComponent guide video', () => {
  function make(roles: string[]) {
    const today = { instaPayPending: 0, productsPendingReview: 0, reviewsToReply: 0, settlementsOverdue60: 0, bookings: 0, bookingsChangePct: null };
    const overview = { kpis: [], today, range: { from: '', to: '' } };
    TestBed.configureTestingModule({
      imports: [StaffHomeComponent, TranslateModule.forRoot()],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ConfigureService, useValue: { userRoles: () => roles, userPermissions: () => [], vendorId: () => null, UserName: () => 'Omar' } },
        {
          provide: StaffAnalyticsService,
          useValue: {
            overview: () => of(overview),
            series: () => of([]),
            modules: () => of([]),
            ranking: () => of([]),
            departuresToday: () => of([]),
            logins: () => of({ total: 0, android: 0, ios: 0, web: 0, days: [] })
          }
        }
      ]
    });
    const f = TestBed.createComponent(StaffHomeComponent);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  it('the admin home opens the admin video on the Partners site in a new tab', () => {
    const a = make([]).querySelector<HTMLAnchorElement>('a[data-guide-video]');
    expect(a).withContext('video card').not.toBeNull();
    expect(a!.getAttribute('href')).toBe('https://partners.trips.eg/guide/restaurants-admin.mp4');
    expect(a!.getAttribute('target')).toBe('_blank');
  });

  it('a vendor home does not show the admin video', () => {
    expect(make(['Vendor.Owner']).querySelector('a[data-guide-video]')).toBeNull();
  });
});
