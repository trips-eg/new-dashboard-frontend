import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { NavigationItem } from 'src/app/theme/layout/admin/navigation/navigation';
import { of, throwError } from 'rxjs';
import { StaffSession } from '../core/session';
import { BookingsApi } from '../bookings/bookings-api';
import { ProductsApi } from '../products/products-api';
import { VendorCommsApi } from '../vendor-comms/vendor-comms.component';
import { VendorMoreComponent, VendorNotificationsComponent } from './more.component';

// 27 Dec 2026: a scanner account met «حصل خطأ غير متوقع» in its reports and its notifications
describe('a partner account without the bookings', () => {
  const list = jasmine.createSpy('list');
  function make<T>(type: new () => T, permissions: string[]) {
    list.calls.reset();
    list.and.returnValue(throwError(() => new Error('403')));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [type as any, TranslateModule.forRoot()],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: StaffSession,
          useValue: {
            can: (p: string) => permissions.some((x) => p.endsWith(x)),
            isVendor: true,
            permissions,
            roles: ['scaner'],
            username: 'x',
            companyId: 16,
            acceptsCustomTrips: false
          }
        },
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        { provide: NavigationItem, useValue: { legacyScreens: () => [] } },
        { provide: BookingsApi, useValue: { list } },
        { provide: ProductsApi, useValue: { approvals: () => of({ data: [] }) } },
        { provide: VendorCommsApi, useValue: { myNotifications: () => of({ data: [] }) } }
      ]
    });
    const f = TestBed.createComponent(type as any);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }
  const text = (e: HTMLElement) => e.textContent ?? '';

  it('sees its scan history, not the reports, settlements or reviews', () => {
    const e = make(VendorMoreComponent as any, ['Scanner.View']);
    expect(text(e)).toContain('APP.scanHistory');
    for (const label of ['APP.myReports', 'APP.mySettlements', 'APP.myProductReviews']) expect(text(e)).not.toContain(label);
    const all = text(make(VendorMoreComponent as any, ['Scanner.View', 'Booking.View', 'CompanyWallet.View', 'Reviews.View']));
    for (const label of ['APP.myReports', 'APP.mySettlements', 'APP.myProductReviews']) expect(all).toContain(label);
  });

  it('opens its notifications without asking for the bookings', () => {
    const e = make(VendorNotificationsComponent as any, ['Scanner.View']);
    expect(list).not.toHaveBeenCalled();
    expect(e.querySelector('ts-error')).toBeNull();
    expect(e.querySelector('ts-empty')).not.toBeNull();
    make(VendorNotificationsComponent as any, ['Booking.View']);
    expect(list).toHaveBeenCalled();
  });
});
