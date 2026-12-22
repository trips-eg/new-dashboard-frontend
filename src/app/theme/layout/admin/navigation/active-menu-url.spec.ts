import { isMenuUrlActive } from './active-menu-url';
import { MENU_URLS } from './navigation';

// 22 Dec 2026, the owner: «المطاعم» and «تقرير المطاعم» were both lit in the menu
describe('the lit menu item', () => {
  const lit = (url: string) => MENU_URLS.filter((u) => isMenuUrlActive(url, u, MENU_URLS));

  it('the report, the orders and the complaints light alone', () => {
    for (const p of ['report', 'orders', 'complaints']) {
      expect(lit(`/a/products/restaurants/${p}`)).toEqual([`/a/products/restaurants/${p}`]);
    }
  });

  it('the restaurants list and one restaurant light «المطاعم»', () => {
    expect(lit('/a/products/restaurants')).toEqual(['/a/products/restaurants']);
    expect(lit('/a/products/restaurants/5?tab=menu#top')).toEqual(['/a/products/restaurants']);
  });

  it('a screen below «المزيد» with no item of its own lights «المزيد», and a longer name is another screen', () => {
    expect(lit('/a/more/custom-requests-old')).toEqual(['/a/more']);
    expect(lit('/a/more/lucky-wheel')).toEqual(['/a/more/lucky-wheel']);
    expect(isMenuUrlActive('/customers-x', '/customers', ['/customers'])).toBeFalse();
  });
});
