import { ActivatedRouteSnapshot, DetachedRouteHandle } from '@angular/router';
import { BaseRouteReuseStrategy } from './base-route-reuse-strategy.service';

export class CustomRouteReuseStrategy extends BaseRouteReuseStrategy {
  private storedRoutes = new Map<string, DetachedRouteHandle>();
  private readonly cacheablePaths = new Set([
    '',
    'messages',
    'spaces',
    'friends',
    'notifications',
    'explore',
    'profile',
    'profile/:profileId',
    'saved',
  ]);

  override shouldDetach(route: ActivatedRouteSnapshot): boolean {
    const path = route.routeConfig?.path;
    return !route.firstChild && this.cacheablePaths.has(path ?? '');
  }

  override store(route: ActivatedRouteSnapshot, handle: DetachedRouteHandle): void {
    const key = this.getRouteKey(route);

    if (key !== null) {
      this.storedRoutes.set(key, handle);
    }
  }

  override shouldAttach(route: ActivatedRouteSnapshot): boolean {
    const key = this.getRouteKey(route);
    return key !== null && this.storedRoutes.has(key);
  }

  override retrieve(route: ActivatedRouteSnapshot): DetachedRouteHandle | null {
    const key = this.getRouteKey(route);
    return key !== null ? this.storedRoutes.get(key) || null : null;
  }

  clearCache() {
    this.storedRoutes.clear();
  }

  private getRouteKey(route: ActivatedRouteSnapshot): string | null {
    const path = route.routeConfig?.path;

    if (path === undefined) {
      return null;
    }

    const params = Object.keys(route.params)
      .sort()
      .map((key) => `${key}:${route.params[key]}`)
      .join('|');

    return params ? `${path}|${params}` : path;
  }
}
