import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { RestaurantMenuImportSheetComponent } from './restaurant-manage';
import { MenuDraft, RestaurantsApi } from './restaurants-api';

/**
 * 2 Jan 2027 (the owner, Le Mix): the server cut every dish's photo out of the uploaded menu, and this page dropped them:
 * no dish got one. They are shown, can be removed, and are sent; a dish already in the menu is sent for its photo only.
 */
describe('menu import keeps the photos cut out of the menu', () => {
  let applied: any[], done: string[], sheet: RestaurantMenuImportSheetComponent, el: HTMLElement, detect: () => void;
  const draft: MenuDraft = {
    source: 'images', pages: 2, dishes: 4, needsReview: 0, minimumDiscountPercent: 0, discountAdvice: [10], warnings: [],
    sections: [
      { name: 'Hot drinks', dishes: [
        { name: 'Espresso', priceBefore: 77, imageUrl: '/images/menu/a.jpg' },
        { name: 'Tea', priceBefore: 54 },
        { name: 'Latte', priceBefore: 93, alreadyInMenu: true, imageUrl: '/images/menu/b.jpg' },
        { name: 'Mocha', priceBefore: 99, alreadyInMenu: true }
      ] }
    ]
  };

  beforeEach(() => {
    localStorage.clear();
    [applied, done] = [[], []];
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), RestaurantMenuImportSheetComponent],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: (m: string) => done.push(m) } },
        {
          provide: RestaurantsApi,
          useValue: {
            readMenu: () => of(JSON.parse(JSON.stringify(draft))),
            applyMenu: (_: number, body: any) => (applied.push(body), of({ created: body.dishes.length - 1, skipped: [], photosAdded: 1 }))
          }
        }
      ]
    });
    const f = TestBed.createComponent(RestaurantMenuImportSheetComponent);
    f.componentInstance.restaurantId = 13;
    f.detectChanges();
    sheet = f.componentInstance;
    sheet.read();
    f.detectChanges();
    el = f.nativeElement;
    detect = () => f.detectChanges();
  });

  it('shows them and sends them, for the dishes already there too', () => {
    const shown = Array.from(el.querySelectorAll<HTMLImageElement>('[data-import-photo] img')).map((i) => i.getAttribute('src')!);
    expect(shown.length).toBe(2);
    expect(shown[0]).toContain('/images/menu/a.jpg');

    sheet.apply();
    expect(applied[0].dishes.map((d: any) => [d.name, d.imageUrl])).toEqual([
      ['Espresso', '/images/menu/a.jpg'], ['Tea', undefined], ['Latte', '/images/menu/b.jpg']
    ]);
    expect(done[0]).toContain('APP.rsImportPhotosAdded');
  });

  it('a removed photo is not sent', () => {
    el.querySelectorAll<HTMLButtonElement>('[data-import-photo] button').forEach((b) => b.click());
    detect();
    expect(el.querySelector('[data-import-photo]')).toBeNull();
    sheet.apply();
    expect(applied[0].dishes.map((d: any) => [d.name, d.imageUrl])).toEqual([['Espresso', undefined], ['Tea', undefined]]);
  });

  it('a menu all of whose dishes are there can still be saved for the photos', () => {
    sheet.rows = sheet.rows.filter((r) => r.already);
    detect();
    expect(sheet.toSave().length).toBe(0);
    expect(sheet.photosToAdd().length).toBe(1);
    sheet.apply();
    expect(applied[0].dishes).toEqual([{ section: 'Hot drinks', name: 'Latte', description: null, priceBefore: 93, imageUrl: '/images/menu/b.jpg' }]);
  });
});
