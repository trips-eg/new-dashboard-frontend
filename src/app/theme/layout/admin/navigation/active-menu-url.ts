/** The addresses of a menu's items, the groups' children included. */
export function menuUrls(items: readonly { url?: string; children?: any[] }[]): string[] {
  return items.flatMap((i) => [...(i.url ? [i.url] : []), ...menuUrls(i.children ?? [])]);
}

function under(path: string, url: string): boolean {
  return path === url || path.startsWith(url + '/');
}

/**
 * Whether the menu item at [url] is the open one: the address is its own or below it, and no other item is closer.
 * So /a/products/restaurants/report lights «تقرير المطاعم» alone, and /a/products/restaurants/5 lights «المطاعم».
 */
export function isMenuUrlActive(current: string, url: string, all: readonly string[]): boolean {
  const path = current.split(/[?#]/)[0];
  return under(path, url) && !all.some((u) => u.length > url.length && under(path, u));
}
