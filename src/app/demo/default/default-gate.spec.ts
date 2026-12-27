import { Component, Input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { CommonModule } from '@angular/common';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';
import { DefaultComponent } from './default.component';

@Component({ selector: 'app-staff-home', standalone: true, template: '' })
class HomeStub {}
@Component({ selector: 'app-vendor-detail', standalone: true, template: '' })
class DetailStub {
  @Input() CompanyId: unknown;
}

// 27 Dec 2026: «تفاصيل أكتر» is the company's money, so its scanner account does not get it (as in the Partners app)
describe('DefaultComponent details', () => {
  function details(role: string, permissions: string[]) {
    TestBed.resetTestingModule();
    TestBed.overrideComponent(DefaultComponent, { set: { imports: [CommonModule, TranslateModule, HomeStub, DetailStub] } });
    TestBed.configureTestingModule({
      imports: [DefaultComponent, TranslateModule.forRoot()],
      providers: [
        {
          provide: ConfigureService,
          useValue: { userRoles: () => [role], userPermissions: () => permissions.map((p) => `Permissions.${p}`), vendorId: () => 16 }
        }
      ]
    });
    const f = TestBed.createComponent(DefaultComponent);
    f.componentInstance.showDetails = true;
    f.detectChanges();
    const e = f.nativeElement as HTMLElement;
    expect(e.querySelector('app-staff-home')).not.toBeNull();
    return [!!e.querySelector('.home-details-title'), !!e.querySelector('app-vendor-detail')];
  }

  it('is hidden for a scanner account only', () => {
    expect(details('scaner', ['Scanner.View'])).toEqual([false, false]);
    expect(details('Vendor.Owner', ['Scanner.View', 'Booking.View'])).toEqual([true, true]);
    expect(details('Admin.Super', ['Scanner.View', 'Booking.View'])).toEqual([true, true]);
  });
});
