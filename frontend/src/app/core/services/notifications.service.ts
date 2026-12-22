import { Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { BehaviorSubject, Subject } from 'rxjs';
import { getSupabase } from '../supabase/supabase.client';
import { Notification } from '../../shared/model/notification.type';

const DEFAULT_AVATAR = 'assets/images/default-profile-picture.png';
const SELECT = 'notification_id, type, content, actor_id, flurr_id, created_at, read_at, actor:actor_id(full_name, avatar_img)';

interface Actor {
  full_name: string | null;
  avatar_img: string | null;
}

/**
 * The signed-in user's notifications: the list, the unread count for the bell,
 * and a live stream of new ones (for the side popup).
 *
 * The header calls subscribeToNotifications() once the user is known.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsService {
  public supabase: any = getSupabase();
  private zone = inject(NgZone);
  private router = inject(Router);

  private notificationsSubject = new BehaviorSubject<Notification[]>([]);
  readonly notifications$ = this.notificationsSubject.asObservable();

  private unreadCountSubject = new BehaviorSubject<number>(0);
  readonly unreadCount$ = this.unreadCountSubject.asObservable();

  /** Each notification that arrives while the app is open. */
  private incomingSubject = new Subject<Notification>();
  readonly incoming$ = this.incomingSubject.asObservable();

  private channel?: RealtimeChannel;
  private channelUserId: string | null = null;
  private actorCache = new Map<string, Actor | null>();

  /** The person whose chat is open on /messages: their messages arrive already read. */
  private activeChatUserId: string | null = null;

  async getUserId(): Promise<string | null> {
    // getSession() reads the local session; getUser() would call the auth server every time.
    const { data } = await this.supabase.auth.getSession();
    return data.session?.user?.id ?? null;
  }

  /** Latest 50 notifications, plus the exact unread count (which may be higher). */
  async fetchNotifications(): Promise<Notification[]> {
    const userId = await this.getUserId();
    if (!userId) return [];

    try {
      const [{ data, error }, unread] = await Promise.all([
        this.supabase
          .from('notifications')
          .select(SELECT)
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(50),
        this.getUnreadCount()
      ]);

      if (error) {
        console.error('fetchNotifications error:', error);
        return this.notificationsSubject.value;
      }

      const list = (data ?? []).map((row: any) => this.toNotification(row, row.actor));
      this.notificationsSubject.next(list);
      this.unreadCountSubject.next(unread);
      return list;
    } catch (err) {
      console.error('fetchNotifications unexpected error:', err);
      return this.notificationsSubject.value;
    }
  }

  async getUnreadCount(): Promise<number> {
    const userId = await this.getUserId();
    if (!userId) return 0;

    const { count, error } = await this.supabase
      .from('notifications')
      .select('notification_id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('read_at', null);

    if (error) {
      console.error('getUnreadCount error:', error);
      return this.unreadCountSubject.value;
    }
    return count ?? 0;
  }

  async markAsRead(notificationId: string): Promise<void> {
    const target = this.notificationsSubject.value.find(n => n.id === notificationId);
    if (target?.status === 'read') return;

    const { error } = await this.supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('notification_id', notificationId);

    if (error) {
      console.error('markAsRead error:', error);
      return;
    }
    this.setRead(n => n.id === notificationId);
  }

  async markAllAsRead(): Promise<void> {
    const userId = await this.getUserId();
    if (!userId) return;

    const { error } = await this.supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('read_at', null);

    if (error) throw error;

    this.notificationsSubject.next(this.notificationsSubject.value.map(n => ({ ...n, status: 'read' as const })));
    this.unreadCountSubject.next(0);
  }

  /** Opening a chat reads the message notifications from that person. */
  async markMessagesReadFrom(actorId: string): Promise<void> {
    const userId = await this.getUserId();
    if (!userId || !actorId) return;

    const { error } = await this.supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('actor_id', actorId)
      .eq('type', 'message')
      .is('read_at', null);

    if (error) {
      console.error('markMessagesReadFrom error:', error);
      return;
    }
    // Rows past the first 50 aren't in the list, so recount from the database.
    this.setRead(n => n.type === 'message' && n.actorId === actorId);
    this.unreadCountSubject.next(await this.getUnreadCount());
  }

  async deleteNotification(notificationId: string): Promise<void> {
    const { error } = await this.supabase
      .from('notifications')
      .delete()
      .eq('notification_id', notificationId);

    if (error) throw error;

    const current = this.notificationsSubject.value;
    const removed = current.find(n => n.id === notificationId);
    this.notificationsSubject.next(current.filter(n => n.id !== notificationId));
    if (removed?.status === 'unread') this.bumpUnread(-1);
  }

  /** Marks it read and goes to what it's about. */
  open(n: Notification): void {
    if (n.status === 'unread') this.markAsRead(n.id);

    if (n.type === 'message' && n.actorId) {
      this.router.navigate(['/messages'], {
        state: { openConversation: { id: n.actorId, name: n.name, avatar: n.profileUrl } }
      });
    } else if (n.type === 'follow_request') {
      this.router.navigate(['/friends'], { queryParams: { tab: 'requests' } });
    } else if (n.flurrId) {
      this.router.navigate(['/flurr', n.flurrId]);
    } else if (n.actorId) {
      this.router.navigate(['/profile', n.actorId]);
    } else {
      this.router.navigate(['/notifications']);
    }
  }

  /** Called by the messages page as chats open and close. */
  setActiveChat(userId: string | null): void {
    this.activeChatUserId = userId;
  }

  /* ---------- realtime ---------- */

  subscribeToNotifications(userId: string): void {
    if (this.channel && this.channelUserId === userId) return;
    this.unsubscribeFromNotifications();

    this.channelUserId = userId;
    let connected = false;
    this.channel = this.supabase
      .channel(`notifications:${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload: any) => this.zone.run(() => this.onInsert(payload.new))
      )
      .subscribe((status: string) => {
        if (status !== 'SUBSCRIBED') return;
        // After a dropped connection, catch up on anything missed meanwhile.
        if (connected) this.zone.run(() => this.fetchNotifications());
        connected = true;
      });
  }

  unsubscribeFromNotifications(): void {
    if (this.channel) {
      this.supabase.removeChannel(this.channel);
      this.channel = undefined;
      this.channelUserId = null;
    }
  }

  private async onInsert(row: any) {
    if (!row?.notification_id) return;
    if (this.notificationsSubject.value.some(n => n.id === row.notification_id)) return;

    const actor = await this.loadActor(row.actor_id);
    let n = this.toNotification(row, actor);

    const inOpenChat =
      n.type === 'message' &&
      !!n.actorId &&
      n.actorId === this.activeChatUserId &&
      this.router.url.startsWith('/messages');

    if (inOpenChat && n.status === 'unread') {
      n = { ...n, status: 'read' };
      this.supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('notification_id', n.id)
        .then(() => {}, () => {});
    }

    this.notificationsSubject.next([n, ...this.notificationsSubject.value]);
    if (n.status === 'unread') {
      this.bumpUnread(1);
      this.incomingSubject.next(n);
    }
  }

  private async loadActor(actorId: string | null): Promise<Actor | null> {
    if (!actorId) return null;
    if (this.actorCache.has(actorId)) return this.actorCache.get(actorId) ?? null;

    const { data } = await this.supabase
      .from('users')
      .select('full_name, avatar_img')
      .eq('user_id', actorId)
      .maybeSingle();

    this.actorCache.set(actorId, data ?? null);
    return data ?? null;
  }

  /* ---------- helpers ---------- */

  private toNotification(row: any, actorRaw: any): Notification {
    const actor: Actor | null = Array.isArray(actorRaw) ? actorRaw[0] : actorRaw;
    return {
      id: row.notification_id,
      name: actor?.full_name || 'Someone',
      profileUrl: actor?.avatar_img || DEFAULT_AVATAR,
      action: row.content ?? '',
      date: row.created_at,
      status: row.read_at ? 'read' : 'unread',
      flurrId: row.flurr_id ?? undefined,
      actorId: row.actor_id ?? undefined,
      type: row.type
    };
  }

  private setRead(match: (n: Notification) => boolean) {
    let changed = 0;
    const next = this.notificationsSubject.value.map(n => {
      if (n.status === 'unread' && match(n)) {
        changed++;
        return { ...n, status: 'read' as const };
      }
      return n;
    });
    if (!changed) return;
    this.notificationsSubject.next(next);
    this.bumpUnread(-changed);
  }

  private bumpUnread(delta: number) {
    this.unreadCountSubject.next(Math.max(0, this.unreadCountSubject.value + delta));
  }
}
