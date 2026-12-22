import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { Router, RouterModule, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';
import { NavItemComponent } from './nav-item.component';

@Component({ standalone: true, template: '' })
class BlankComponent {}

describe('NavItemComponent', () => {
  it('lights for its own screens and goes off when a closer item is open', async () => {
    TestBed.configureTestingModule({
      declarations: [NavItemComponent],
      imports: [CommonModule, RouterModule, TranslateModule.forRoot()],
      providers: [
        provideRouter([{ path: '**', component: BlankComponent }]),
        {
          provide: ConfigureService,
          useValue: { UserId: () => '1', User: () => ({}), userRoles: () => [], userPermissions: () => ['x'], userState$: of(null) }
        }
      ]
    });
    const f = TestBed.createComponent(NavItemComponent);
    f.componentInstance.item = { id: 'rs-list', title: 'x', type: 'item', url: '/a/products/restaurants' } as never;
    const open = async (url: string) => {
      await TestBed.inject(Router).navigateByUrl(url);
      f.detectChanges();
      const li = (f.nativeElement as HTMLElement).querySelector('li')!;
      const a = li.querySelector('a')!;
      return [li.classList.contains('active'), a.classList.contains('active'), a.getAttribute('aria-current')];
    };
    f.detectChanges();
    // the item reads the user's permissions a moment after it starts
    await new Promise((r) => setTimeout(r));
    expect(await open('/a/products/restaurants/5')).toEqual([true, true, 'page']);
    expect(await open('/a/products/restaurants/report')).toEqual([false, false, null]);
    expect(await open('/a/products/restaurants')).toEqual([true, true, 'page']);
  });
});
