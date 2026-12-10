import { Routes } from '@angular/router';

/**
 * A restaurant's delivery screens (10 Dec 2026), under the restaurant's own path as in Trips Partners'
 * delivery_routes.dart (`:id/setup`, `:id/branches/…`, `:id/orders/…`, `:id/staff`). [root] is
 * 'a/products/restaurants' or, for a vendor, 'v/products/restaurants'. The fixed paths come before `:branch` / `:order`.
 */
export function restaurantDeliveryRoutes(root: string, data: Record<string, unknown> = {}): Routes {
  const r = (path: string, load: () => Promise<any>): Routes[number] => ({ path: `${root}/${path}`, loadComponent: load, data });
  return [
    r(':id/setup', () => import('./setup.component').then((c) => c.RdSetupComponent)),
    r(':id/branches', () => import('./branches.component').then((c) => c.RdBranchesComponent)),
    r(':id/branches/new', () => import('./branches.component').then((c) => c.RdBranchAddComponent)),
    r(':id/branches/excel', () => import('./branches.component').then((c) => c.RdBranchExcelComponent)),
    r(':id/branches/accounts', () => import('./branches.component').then((c) => c.RdBranchAccountsComponent)),
    r(':id/branches/:branch', () => import('./branches.component').then((c) => c.RdBranchHomeComponent)),
    r(':id/branches/:branch/delivery', () => import('./areas.component').then((c) => c.RdBranchDeliveryComponent)),
    r(':id/branches/:branch/place', () => import('./place.component').then((c) => c.RdBranchPlaceComponent)),
    r(':id/branches/:branch/settings', () => import('./settings.component').then((c) => c.RdDeliverySettingsComponent)),
    r(':id/branches/:branch/shift', () => import('./shift.component').then((c) => c.RdShiftComponent)),
    r(':id/branches/:branch/orders', () => import('./orders.component').then((c) => c.RdBranchOrdersComponent)),
    r(':id/orders', () => import('./orders.component').then((c) => c.RdOrdersComponent)),
    r(':id/orders/:order', () => import('./order.component').then((c) => c.RdOrderComponent)),
    r(':id/orders/:order/swap', () => import('./order.component').then((c) => c.RdSwapComponent)),
    r(':id/orders/:order/courier', () => import('./order.component').then((c) => c.RdCourierComponent)),
    r(':id/courier', () => import('./order.component').then((c) => c.RdCourierOrdersComponent)),
    r(':id/staff', () => import('./staff.component').then((c) => c.RdStaffComponent))
  ];
}
