import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { ProductsApi } from '../products/products-api';
import { FormsApi } from './form-kit';
import { OutingFormComponent, ticketJson } from './outing-form.component';

/** 26 Dec 2026 (the owner): the discount of an outing ticket is optional and has no limit. */
describe('outing ticket discount', () => {
  const ticket = (discount: number | null) => ({
    id: 9, type: 'باكدج الفرد', description: '', price: 750, quantity: 500, discount, serial: false, active: true, foreign: null, min: null, max: null, codes: []
  });

  it('is sent as typed, and an empty one clears the saved percent', () => {
    expect(ticketJson(ticket(null)).discountPercentage).toBeNull();
    for (const d of [0, 1, 12.5, 95]) expect(ticketJson(ticket(d)).discountPercentage).toBe(d);
  });

  it('the field says it is optional and is not marked as required', () => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), OutingFormComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { queryParams: {} } } },
        { provide: Location, useValue: {} },
        { provide: ProductsApi, useValue: {} },
        { provide: FormsApi, useValue: {} },
        { provide: ToastrService, useValue: {} }
      ]
    });
    const f = TestBed.createComponent(OutingFormComponent);
    f.componentInstance.step = 2;
    f.componentInstance.tickets = [ticket(null)];
    f.detectChanges();

    const field = Array.from((f.nativeElement as HTMLElement).querySelectorAll('ts-field')).find((x) => x.textContent?.includes('APP.discountPercent')) as HTMLElement;
    const input = field.querySelector('input') as HTMLInputElement;
    expect(input.placeholder).toBe('APP.optional');
    expect(field.textContent).not.toContain('*');

    input.value = '3';
    input.dispatchEvent(new Event('input'));
    expect(f.componentInstance.tickets[0].discount).toBe(3);
    input.value = '';
    input.dispatchEvent(new Event('input'));
    expect(f.componentInstance.tickets[0].discount).toBeNull();
  });
});
