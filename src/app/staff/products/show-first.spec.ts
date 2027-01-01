import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { StaffSession } from '../core/session';
import { ProductDetailsComponent } from './product-details.component';
import { ShowFirstButtonComponent } from './show-first-button.component';

/** «اعرضه أول القايمة» (1 Jan 2027, the owner): a trip, outing or Umrah package first in the app's list. */
describe('Show a product first in the app', () => {
  let session: { isVendor: boolean; can: () => boolean };
  let http: HttpTestingController;

  beforeEach(() => {
    session = { isVendor: false, can: () => true };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), ShowFirstButtonComponent, ProductDetailsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: StaffSession, useValue: session },
        { provide: ToastrService, useValue: { success: () => {}, error: () => {} } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: { type: 'outings', id: '318' }, data: {}, queryParams: {} } } }
      ]
    });
    http = TestBed.inject(HttpTestingController);
  });

  function button(type: number, item: { id: number; shownFirstAt?: string | null }) {
    const f = TestBed.createComponent(ShowFirstButtonComponent);
    f.componentInstance.type = type;
    f.componentInstance.item = item;
    f.detectChanges();
    return f;
  }

  it('raises the product, then puts it back', () => {
    const item: { id: number; shownFirstAt?: string | null } = { id: 318, shownFirstAt: null };
    const f = button(2, item);
    const b = () => (f.nativeElement as HTMLElement).querySelector('button')!;
    expect(b().title).toBe('APP.showFirst');

    b().click();
    const put = http.expectOne((r) => r.method === 'PUT' && r.url.includes('/api/staff/products/2/318/shown-first'));
    expect(put.request.body).toEqual({ on: true });
    put.flush({ success: true, data: { itemType: 2, itemId: 318, shownFirstAt: '2027-01-01T15:00:00' } });
    f.detectChanges();
    expect(item.shownFirstAt).toBe('2027-01-01T15:00:00');
    expect(b().classList).toContain('is-on');
    expect(b().title).toBe('APP.putBack');

    b().click();
    const back = http.expectOne((r) => r.url.includes('/shown-first'));
    expect(back.request.body).toEqual({ on: false });
    back.flush({ success: true, data: { shownFirstAt: null } });
    expect(item.shownFirstAt).toBeNull();
  });

  it('is not there for a vendor or without the edit permission', () => {
    session.isVendor = true;
    expect((button(1, { id: 1 }).nativeElement as HTMLElement).querySelector('button')).toBeNull();
    session.isVendor = false;
    session.can = () => false;
    expect((button(4, { id: 1 }).nativeElement as HTMLElement).querySelector('button')).toBeNull();
  });

  it("is one of the product page's actions, for admins only", () => {
    const c = TestBed.createComponent(ProductDetailsComponent).componentInstance;
    const first = () => c.actions.find((a) => a.key === 'first');
    c.d = { id: 318, isActive: true, shownFirstAt: null };
    expect(first()!.label).toBe('APP.showFirst');
    c.d = { id: 318, isActive: true, shownFirstAt: '2027-01-01T15:00:00' };
    expect(first()!.label).toBe('APP.putBack');
    session.isVendor = true;
    expect(first()).toBeUndefined();
  });
});
