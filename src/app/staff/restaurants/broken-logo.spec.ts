import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { StaffSession } from '../core/session';
import { RestaurantReportRow, RestaurantsApi } from './restaurants-api';
import { RestaurantsReportComponent } from './restaurants-report.component';

// 22 Dec 2026: «مشويات» showed the browser's broken picture in «تقرير المطاعم»
describe('a restaurant logo that does not open', () => {
  it('gives its place to the restaurant icon, the other logos stay', () => {
    const row = (id: number, logoUrl: string) => ({ id, name: `R${id}`, logoUrl, markets: ['EG'], agreement: {} }) as unknown as RestaurantReportRow;
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: {} },
        provideRouter([]),
        { provide: StaffSession, useValue: { isVendor: false, can: () => true } },
        { provide: RestaurantsApi, useValue: { report: () => of({ rows: [row(1, 'https://img.test/gone.jpg'), row(2, 'https://img.test/ok.jpg')], generalFees: [], minimumDiscountPercent: 0 }) } }
      ]
    });
    const f = TestBed.createComponent(RestaurantsReportComponent);
    f.detectChanges();
    const logo = (id: number) => (f.nativeElement as HTMLElement).querySelector(`[data-report-row="${id}"] .rr-logo`)!;
    expect(logo(1).querySelector('img')).not.toBeNull();
    logo(1).querySelector('img')!.dispatchEvent(new Event('error'));
    f.detectChanges();
    expect(logo(1).querySelector('img')).toBeNull();
    expect(logo(1).querySelector('i.ti-tools-kitchen-2')).not.toBeNull();
    expect(logo(2).querySelector('img')).not.toBeNull();
  });
});
