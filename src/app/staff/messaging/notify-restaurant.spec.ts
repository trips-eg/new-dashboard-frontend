import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom, of } from 'rxjs';
import { StaffHttp } from '../core/staff-http';
import { StaffText } from '../ui/kit';
import { StaffDialogs } from '../ui/dialogs';
import { NotifyComponent } from './messaging.component';

/** 22 Dec 2026: a notification to customers can open a restaurant. */
describe('A notification that opens a restaurant', () => {
  const rows = [
    { id: 4, name: 'كاردو', area: 'الدقي', city: 'الجيزة', isVisible: true },
    { id: 5, name: 'مطعم مخفي', area: 'المعادي', isVisible: false }
  ];
  const http = {
    get: jasmine.createSpy('get').and.callFake(() => of(rows)),
    post: jasmine.createSpy('post').and.callFake(() => of([])),
    raw: jasmine.createSpy('raw').and.callFake(() => of({}))
  };
  const text = { tr: (k: string, p?: any) => (p?.n ? `${k}:${p.n}` : k), showError: jasmine.createSpy('err'), showDone: () => {} };
  const dialogs = { confirm: jasmine.createSpy('confirm').and.callFake(async () => true) };

  function create() {
    [http.get, http.post, http.raw, text.showError, dialogs.confirm].forEach((s) => s.calls.reset());
    TestBed.configureTestingModule({
      imports: [NotifyComponent, TranslateModule.forRoot()],
      providers: [
        { provide: StaffHttp, useValue: http },
        { provide: StaffText, useValue: text },
        { provide: StaffDialogs, useValue: dialogs }
      ]
    });
    const f = TestBed.createComponent(NotifyComponent);
    f.detectChanges();
    return f;
  }

  it('lists only the restaurants customers see, by name or area', async () => {
    const c = create().componentInstance;
    c.setTarget('restaurant');
    expect((await firstValueFrom(c.search(''))).map((r) => r.id)).toEqual([4]);
    expect((await firstValueFrom(c.search('الدقي'))).length).toBe(1);
    expect((await firstValueFrom(c.search('المعادي'))).length).toBe(0);
    expect(c.pickerSubtitle(rows[0])).toBe('الدقي، الجيزة');
  });

  it('sends the restaurant and asks ideas about it', async () => {
    const f = create();
    const c = f.componentInstance;
    (f.nativeElement.querySelector('[data-test="nt-target-restaurant"]') as HTMLElement).click();
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-test="nt-pick"]').textContent).toContain('APP.ntPickRestaurant');
    c.title = 'جعان؟';
    c.body = 'شوف المنيو';
    await c.send(); // nothing picked yet
    expect(text.showError).toHaveBeenCalledWith('APP.ntPickFirst');
    expect(http.raw).not.toHaveBeenCalled();

    c.pickRow(rows[0]);
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-test="nt-pick"]').textContent).toContain('كاردو');
    c.suggest();
    expect(http.post.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({ itemType: 'restaurant', itemId: 4 }));
    await c.send();
    expect(dialogs.confirm.calls.mostRecent().args[0].message).toContain('كاردو');
    const form = http.raw.calls.mostRecent().args[2] as FormData;
    expect([form.get('ItemType'), form.get('ItemId')]).toEqual(['restaurant', '4']);
  });

  it('keeps the other targets, and a coupon still asks no ideas about itself', () => {
    const c = create().componentInstance;
    expect(c.targets.map((t) => t.key)).toEqual(['none', 'trip', 'outing', 'hajj', 'restaurant', 'coupon', 'ad', 'wallet']);
    c.setTarget('coupon');
    c.pickRow({ id: 9, code: 'SAHEL4' });
    c.suggest();
    expect(http.post.calls.mostRecent().args[1].itemType).toBeNull();
  });
});
