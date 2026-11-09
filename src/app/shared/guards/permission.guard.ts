import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';

/** A route that needs a permission: `{ canActivate: [permissionGuard], data: { permission: 'Permissions.X.View' } }`. */
export const permissionGuard: CanActivateFn = (route) => {
  const config = inject(ConfigureService);
  const router = inject(Router);
  if (!config.UserToken()) return router.parseUrl('/login');
  const required = route.data?.['permission'] as string | undefined;
  return !required || (config.userPermissions() || []).includes(required) ? true : router.parseUrl('/unauthorized');
};
