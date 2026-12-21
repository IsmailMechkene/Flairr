import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MiniProfileCard } from '../../shared/components/mini-profile-card/mini-profile-card';
import { CardPanel } from '../../shared/components/card-panel/card-panel';
import { NotificationsSelector, NotificationFilter } from '../../shared/components/notifications/notifications-selector/notifications-selector';
import { NotificationsContainer } from '../../shared/components/notifications/notifications-container/notifications-container';
import { NotificationsService } from '../../core/services/notifications.service';
import { Notification } from '../../shared/model/notification.type';
import { loadSpaceSuggestions } from '../../shared/utils/panels';
import { supabase } from '../../core/supabase/supabase.client';
import { Skeleton } from '../../shared/ui/skeleton';
import { SiteFooter } from '../../shared/ui/site-footer';
import { Icon } from '../../shared/ui/icon';
import { ToastService } from '../../shared/ui/toast';
import { ItemPanelInfo } from '../../shared/model/item-panel.type';

@Component({
  selector: 'app-notifications',
  imports: [MiniProfileCard, CardPanel, NotificationsSelector, NotificationsContainer, Skeleton, SiteFooter, Icon, RouterLink],
  templateUrl: './notifications.html',
  styleUrl: './notifications.css'
})
export class Notifications implements OnInit {
  private notificationsService = inject(NotificationsService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  filter = signal<NotificationFilter>('all');
  notifications = signal<Notification[]>([]);
  loading = signal(true);
  marking = signal(false);
  shortcuts: ItemPanelInfo[] = [];

  unreadCount = computed(() => this.notifications().filter(n => n.status === 'unread').length);
  counts = computed(() => ({
    all: this.notifications().length,
    unread: this.unreadCount(),
    read: this.notifications().length - this.unreadCount()
  }));

  async ngOnInit() {
    // The header keeps the realtime subscription; this page just reads the stream.
    this.notificationsService.notifications$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(list => this.notifications.set(list));

    const { data } = await supabase.auth.getSession();
    const uid = data.session?.user?.id;
    if (uid) loadSpaceSuggestions(uid).then(s => (this.shortcuts = s)).catch(() => {});

    await this.notificationsService.fetchNotifications();
    this.loading.set(false);
  }

  async markAllAsRead() {
    this.marking.set(true);
    try {
      await this.notificationsService.markAllAsRead();
      this.toast.success('All caught up.');
    } catch {
      this.toast.error('Couldn’t mark notifications as read.');
    } finally {
      this.marking.set(false);
    }
  }
}
