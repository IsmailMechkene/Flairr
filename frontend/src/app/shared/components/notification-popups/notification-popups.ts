import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotificationsService } from '../../../core/services/notifications.service';
import { Notification } from '../../model/notification.type';
import { notificationIcon } from '../../utils/panels';
import { Icon } from '../../ui/icon';

interface Popup {
  key: number;
  n: Notification;
  icon: string;
  /** Messages from one person stack into one card: "sent you 3 messages". */
  count: number;
}

const MAX_VISIBLE = 3;

/**
 * Cards that slide in at the side when a notification arrives. Each one
 * closes on its own after a few seconds (hovering or focusing it holds it
 * open); clicking it opens what it's about.
 */
@Component({
  selector: 'app-notification-popups',
  standalone: true,
  imports: [Icon],
  templateUrl: './notification-popups.html',
  styleUrl: './notification-popups.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NotificationPopups {
  private notifications = inject(NotificationsService);

  readonly fallback = 'assets/images/default-profile-picture.png';
  popups = signal<Popup[]>([]);
  private nextKey = 1;

  constructor() {
    this.notifications.incoming$.pipe(takeUntilDestroyed()).subscribe(n => this.show(n));
  }

  private show(n: Notification) {
    this.popups.update(list => {
      let count = 1;
      if (n.type === 'message' && n.actorId) {
        const same = list.find(p => p.n.type === 'message' && p.n.actorId === n.actorId);
        if (same) {
          count = same.count + 1;
          list = list.filter(p => p !== same);
        }
      }
      // A new key restarts the card's countdown.
      const popup: Popup = { key: this.nextKey++, n, icon: notificationIcon(n.type), count };
      return [popup, ...list].slice(0, MAX_VISIBLE);
    });
  }

  text(p: Popup): string {
    return p.count > 1 ? `sent you ${p.count} messages` : p.n.action;
  }

  open(p: Popup) {
    this.notifications.open(p.n);
    this.dismiss(p.key);
  }

  dismiss(key: number) {
    this.popups.update(list => list.filter(p => p.key !== key));
  }

  onImgError(ev: Event) {
    const img = ev.target as HTMLImageElement;
    if (!img.src.endsWith(this.fallback)) img.src = this.fallback;
  }
}
