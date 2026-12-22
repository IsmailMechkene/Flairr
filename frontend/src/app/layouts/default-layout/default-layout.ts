import { Component, DestroyRef, inject, signal } from '@angular/core';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
  RouterOutlet
} from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FlurrHeaderComponent } from '../../shared/components/flurr-header/flurr-header';
import { ToastHost } from '../../shared/ui/toast';
import { NotificationPopups } from '../../shared/components/notification-popups/notification-popups';

@Component({
  selector: 'app-default-layout',
  imports: [RouterOutlet, FlurrHeaderComponent, ToastHost, NotificationPopups],
  templateUrl: './default-layout.html',
  styleUrl: './default-layout.css'
})
export class DefaultLayout {
  /** Thin progress bar while a route (and its lazy chunk) resolves. */
  navigating = signal(false);
  finishing = signal(false);

  private showTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const router = inject(Router);
    router.events.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(ev => {
      if (ev instanceof NavigationStart) {
        this.finishing.set(false);
        // Fast navigations (cached pages) don't flash the bar.
        if (this.showTimer) clearTimeout(this.showTimer);
        this.showTimer = setTimeout(() => this.navigating.set(true), 90);
      } else if (
        ev instanceof NavigationEnd ||
        ev instanceof NavigationCancel ||
        ev instanceof NavigationError
      ) {
        if (this.showTimer) clearTimeout(this.showTimer);
        this.showTimer = null;
        if (this.navigating()) {
          this.finishing.set(true);
          setTimeout(() => {
            this.navigating.set(false);
            this.finishing.set(false);
          }, 260);
        }
      }
    });
  }
}
