import { Component, HostListener, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Notification } from '../../../model/notification.type';
import { NotificationsService } from '../../../../core/services/notifications.service';
import { notificationIcon } from '../../../utils/panels';
import { TimeAgoPipe } from '../../../pipes/time-ago.pipe';
import { Icon } from '../../../ui/icon';
import { ToastService } from '../../../ui/toast';

interface Group {
  label: string;
  items: Notification[];
}

@Component({
  selector: 'app-notifications-container',
  imports: [TimeAgoPipe, Icon],
  templateUrl: './notifications-container.html',
  styleUrl: './notifications-container.css'
})
export class NotificationsContainer {
  private notificationsService = inject(NotificationsService);
  private router = inject(Router);
  private toast = inject(ToastService);

  currentFilter = input<string>('all');
  Notifications = input<Notification[]>([]);
  openMenuId = signal<string | null>(null);

  readonly fallback = 'assets/images/default-profile-picture.png';

  private filtered = computed(() => {
    const filter = this.currentFilter();
    const all = this.Notifications();
    return filter === 'all' ? all : all.filter(n => n.status === filter);
  });

  /** Today / This week / Earlier, newest first. */
  groups = computed<Group[]>(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const today = startOfToday.getTime();
    const weekAgo = today - 6 * 86_400_000;

    const buckets: Group[] = [
      { label: 'Today', items: [] },
      { label: 'This week', items: [] },
      { label: 'Earlier', items: [] }
    ];
    for (const n of this.filtered()) {
      const t = new Date(n.date).getTime();
      buckets[t >= today ? 0 : t >= weekAgo ? 1 : 2].items.push(n);
    }
    return buckets.filter(b => b.items.length);
  });

  isEmpty = computed(() => this.filtered().length === 0);

  icon(n: Notification) {
    return notificationIcon(n.type);
  }

  @HostListener('document:click')
  onDocumentClick() {
    this.openMenuId.set(null);
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    this.openMenuId.set(null);
  }

  async onNotificationClick(n: Notification) {
    if (n.status === 'unread') this.notificationsService.markAsRead(n.id);

    if (n.flurrId) this.router.navigate(['/flurr', n.flurrId]);
    else if (n.actorId) this.router.navigate(['/profile', n.actorId]);
  }

  openProfile(ev: Event, n: Notification) {
    ev.stopPropagation();
    if (n.actorId) this.router.navigate(['/profile', n.actorId]);
  }

  toggleMenu(ev: Event, id: string) {
    ev.stopPropagation();
    this.openMenuId.set(this.openMenuId() === id ? null : id);
  }

  async markRead(ev: Event, n: Notification) {
    ev.stopPropagation();
    this.openMenuId.set(null);
    await this.notificationsService.markAsRead(n.id);
  }

  async deleteNotification(ev: Event, n: Notification) {
    ev.stopPropagation();
    this.openMenuId.set(null);
    try {
      await this.notificationsService.deleteNotification(n.id);
      this.toast.info('Notification deleted.');
    } catch {
      this.toast.error('Couldn’t delete the notification.');
    }
  }

  onImgError(ev: Event) {
    (ev.target as HTMLImageElement).src = this.fallback;
  }
}
