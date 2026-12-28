import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { NEVER, of } from 'rxjs';
import { NeedsDatesApi } from 'src/app/staff/products/needs-dates-api';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';
import { StaffAnalyticsService } from '../staff-analytics.service';
import { StaffHomeComponent } from './staff-home.component';

// 28 Dec 2026, the owner: the products to renew or stop as a card on the home too, opening the same list
describe('StaffHomeComponent products to renew or stop', () => {
  function make(roles: string[], rows: number | null) {
    TestBed.configureTestingModule({
      imports: [StaffHomeComponent, TranslateModule.forRoot()],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ConfigureService, useValue: { userRoles: () => roles, userPermissions: () => [], vendorId: () => null, UserName: () => 'x' } },
        {
          provide: StaffAnalyticsService,
          // the home's own numbers never come: the card does not wait for them
          useValue: { overview: () => NEVER, series: () => NEVER, modules: () => NEVER, ranking: () => NEVER, departuresToday: () => of([]), logins: () => NEVER }
        }
      ]
    });
    const f = TestBed.createComponent(StaffHomeComponent);
    f.detectChanges();
    // the menu asks for the same number: one call for both
    if (rows !== null) TestBed.inject(NeedsDatesApi).loadCount();
    const calls = TestBed.inject(HttpTestingController).match((r) => r.url.includes('needs-dates'));
    if (rows !== null) {
      expect(calls.length).toBe(1);
      calls[0].flush({ success: true, data: { items: Array.from({ length: rows }, () => ({})), total: rows } });
      f.detectChanges();
    } else expect(calls.length).toBe(0);
    return (f.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>('a[data-needs-dates]');
  }

  it('shows the count and opens the list', () => {
    const a = make(['Admin.Super'], 3);
    expect(a!.getAttribute('href')).toBe('/a/products/needs-dates');
    expect(a!.querySelector('.ts-action-row__count')!.textContent!.trim()).toBe('3');
  });

  it('is gone when nothing needs it', () => expect(make(['Admin.Super'], 0)).toBeNull());

  it('is not asked for or shown to a company', () => expect(make(['Vendor.Owner'], null)).toBeNull());
});
