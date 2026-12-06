import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { StaffSession } from '../core/session';
import { StaffDialogs } from '../ui/dialogs';
import { StaffAnalyticsService } from 'src/app/demo/pages/staff-analytics/staff-analytics.service';
import { ProductsApi } from '../products/products-api';
import { VendorComponent, VendorsApi } from './vendors.component';

/**
 * 6 Dec 2026, the owner: a partner that signed up showed «موقوف» in the vendors list and «شغال» on its page (the page
 * read IsBlocked only). The page now reads IsActive (Company.Status) like the list, can switch it, and shows the logo
 * and the commercial register.
 */
describe('vendor details page', () => {
  let company: any;
  let switched: { id: number; on: boolean }[];
  let listed: { key: string; q: any }[];
  let stock: Record<string, number>;

  beforeEach(() => {
    switched = [];
    listed = [];
    stock = { trips: 0, outings: 3, hajj: 0 };
    company = {
      id: 7,
      name: 'Alfelucca',
      isBlocked: false,
      isActive: false,
      logoUrl: 'Company/logo.png',
      commercialDocuments: [{ id: 1, url: 'Company/cr-1.jpg' }, { id: 2, url: 'https://cdn.example/cr-2.pdf' }],
      licenceDocuments: []
    };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '7' } } } },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true), events: of() } },
        { provide: StaffSession, useValue: { can: () => true } },
        { provide: StaffDialogs, useValue: { confirm: () => Promise.resolve(true) } },
        { provide: StaffAnalyticsService, useValue: { vendorPerformance: () => of(null) } },
        {
          provide: ProductsApi,
          useValue: {
            list: (key: string, q: any) => {
              listed.push({ key, q });
              const n = stock[key];
              const data = Array.from({ length: Math.min(n, q.pageSize) }, (_, i) => ({ id: i + 1, name: `${key} ${i + 1}`, lifecycle: 1, isActive: true, isBlocked: false, status: 'active' }));
              return of({ page: { pageIndex: q.pageIndex, pageSize: q.pageSize, count: data.length, itemsCount: n, pagesCount: 1, hasNextPage: false, data } });
            }
          }
        },
        {
          provide: VendorsApi,
          useValue: {
            company: () => of({ ...company }),
            setCompanyActive: (id: number, on: boolean) => {
              switched.push({ id, on });
              company.isActive = on;
              return of({ companyId: id, isActive: on, credentialsSent: on });
            }
          }
        }
      ]
    });
  });

  function open(): VendorComponent {
    const c = TestBed.runInInjectionContext(() => new VendorComponent());
    c.ngOnInit();
    return c;
  }

  it('says «موقوف» like the list when the company is off, and «محظور» when blocked', () => {
    expect(open().state.label).toBe('APP.inactive');
    company.isActive = true;
    expect(open().state.label).toBe('APP.active');
    company.isBlocked = true;
    expect(open().state.label).toBe('APP.blocked');
  });

  it('shows the logo and every commercial register paper', () => {
    const c = open();
    expect(c.logo).toMatch(/Company\/logo\.png$/);
    expect(c.commercial.length).toBe(2);
    expect(c.commercial[0]).toMatch(/Company\/cr-1\.jpg$/);
    expect(c.isPdf(c.commercial[1])).toBeTrue();
    expect(c.licence).toEqual([]);
  });

  it('has no logo when the partner never uploaded one', () => {
    company.logoUrl = '';
    company.commercialDocuments = null;
    const c = open();
    expect(c.logo).toBeNull();
    expect(c.commercial).toEqual([]);
  });

  it('switches the company on from the page', async () => {
    const c = open();
    await c.toggleActive();
    expect(switched).toEqual([{ id: 7, on: true }]);
    expect(c.state.label).toBe('APP.active');
  });

  it("lists the vendor's own products and opens on the module that has some", () => {
    const c = open();
    expect(listed.map((x) => x.key)).toEqual(['trips', 'outings', 'hajj']);
    expect(listed.every((x) => x.q.filters[0].field === 'vendorId' && x.q.filters[0].values[0] === '7')).toBeTrue();
    expect(c.productTab).toBe('outings');
    expect(c.products['outings'].rows.length).toBe(3);
    expect(c.shownTypes.map((t) => t.listKey)).toEqual(['outings']);
  });
});
