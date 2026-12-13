import type { RouteLocationNormalized } from 'vue-router';
import { Notify } from 'quasar';
import useUser from 'src/stores/user.store';
import translate from 'src/utils/translate';

declare module 'vue-router' {
  interface RouteMeta {
    requiresAdmin?: boolean;
  }
}

// Logged-out users are left on the page: the layout shows the login dialog and
// this check runs again once they are in, so deep links survive logging in.
export function isRouteForbidden(route: RouteLocationNormalized): boolean {
  const userStore = useUser();
  return userStore.isLoggedIn && !userStore.isAdmin && route.matched.some((record) => record.meta.requiresAdmin);
}

export function notifyAdminOnly(): void {
  Notify.create({ type: 'warning', message: translate('adminOnlyPage') });
}
