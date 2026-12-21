import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';

import { FriendsOptions, FRIENDS_TABS } from '../../shared/components/friends-options/friends-options';
import { FriendRequest } from '../../shared/components/friend-request/friend-request';
import { ConfirmDialog } from './confirm-dialog/confirm-dialog';
import { FriendsService } from '../../core/services/friends.service';
import { MessagingService } from '../../core/services/messaging.service';
import { Skeleton } from '../../shared/ui/skeleton';
import { Icon } from '../../shared/ui/icon';
import { ToastService } from '../../shared/ui/toast';
import { FriendsProfile } from '../../shared/model/friends-profile.type';

type ConfirmMode = 'reject' | 'remove' | 'unfollow';

const EMPTY: Record<number, { icon: string; title: string; text: string }> = {
  0: { icon: 'user-plus', title: 'No follow requests', text: 'When someone asks to follow you, it shows up here.' },
  1: { icon: 'user-search', title: 'No suggestions right now', text: 'You’re following everyone we know about. Check back later.' },
  2: { icon: 'user-check', title: 'No followers yet', text: 'Share posts and join spaces so people can find you.' },
  3: { icon: 'user-heart', title: 'You’re not following anyone', text: 'Follow people to fill your feed with their posts.' }
};

@Component({
  selector: 'app-friends',
  standalone: true,
  imports: [FriendRequest, FriendsOptions, ConfirmDialog, RouterModule, FormsModule, Skeleton, Icon],
  templateUrl: './friends.html',
  styleUrl: './friends.css'
})
export class Friends implements OnInit {
  private friendsService = inject(FriendsService);
  private messagingService = inject(MessagingService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  private currentUserId!: string;

  readonly empty = EMPTY;

  loading = signal(true);
  key = signal(0);
  query = signal('');
  busyIds = signal<Set<string>>(new Set());
  dismissed = signal<Set<string>>(new Set());

  private lists = [
    this.friendsService.friendRequests,
    this.friendsService.suggestions,
    this.friendsService.followers,
    this.friendsService.following
  ];

  title = computed(() => FRIENDS_TABS[this.key()].name);

  counts = computed<Record<number, number>>(() => ({
    0: this.lists[0]().length,
    1: this.lists[1]().filter(p => !this.dismissed().has(p.id)).length,
    2: this.lists[2]().length,
    3: this.lists[3]().length
  }));

  people = computed<FriendsProfile[]>(() => {
    let list = this.lists[this.key()]();
    if (this.key() === 1) list = list.filter(p => !this.dismissed().has(p.id));
    const q = this.query().trim().toLowerCase();
    return q ? list.filter(p => p.name?.toLowerCase().includes(q)) : list;
  });

  // confirm dialog state
  confirmOpen = false;
  confirmBusy = false;
  confirmMode: ConfirmMode | null = null;
  target: FriendsProfile | null = null;

  async ngOnInit() {
    // ?tab=followers etc. selects the tab (links from profile stats).
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(q => {
      const tab = FRIENDS_TABS.find(t => t.slug === q.get('tab'));
      if (tab) this.key.set(tab.key);
    });

    const user = await this.messagingService.getCurrentUser();
    if (!user) {
      this.loading.set(false);
      return;
    }
    this.currentUserId = user.id;

    await Promise.all([
      this.friendsService.loadSuggestions(user.id),
      this.friendsService.loadFriendRequests(user.id),
      this.friendsService.loadFollowers(user.id),
      this.friendsService.loadFollowing(user.id)
    ]);

    // No requests waiting: open on suggestions instead of an empty tab.
    if (!this.route.snapshot.queryParamMap.get('tab') && this.counts()[0] === 0) this.key.set(1);
    this.loading.set(false);
  }

  onFriendOptionSelected(option: { key: number }) {
    this.key.set(option.key);
    this.query.set('');
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: FRIENDS_TABS[option.key].slug },
      replaceUrl: true
    });
  }

  isBusy(id: string) {
    return this.busyIds().has(id);
  }

  private async withBusy(id: string, fn: () => Promise<void>) {
    this.busyIds.update(s => new Set(s).add(id));
    try {
      await fn();
    } finally {
      this.busyIds.update(s => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  }

  async onFollow(p: FriendsProfile) {
    await this.withBusy(p.id, async () => {
      try {
        await this.friendsService.sendFollowRequest(p.id, this.currentUserId);
        this.toast.success(`Follow request sent to ${p.name}.`);
      } catch {
        this.toast.error('Couldn’t send the follow request.');
      }
    });
  }

  async onAccept(p: FriendsProfile) {
    await this.withBusy(p.id, async () => {
      try {
        await this.friendsService.acceptFollowRequest(p.id, this.currentUserId);
        this.toast.success(`${p.name} now follows you.`);
        this.friendsService.loadFollowers(this.currentUserId);
      } catch {
        this.toast.error('Couldn’t accept the request.');
      }
    });
  }

  dismissSuggestion(p: FriendsProfile) {
    this.dismissed.update(s => new Set(s).add(p.id));
    this.toast.info(`${p.name} removed from suggestions.`, {
      label: 'Undo',
      run: () =>
        this.dismissed.update(s => {
          const n = new Set(s);
          n.delete(p.id);
          return n;
        })
    });
  }

  ask(mode: ConfirmMode, p: FriendsProfile) {
    this.confirmMode = mode;
    this.target = p;
    this.confirmOpen = true;
  }

  onRemoveAction(p: FriendsProfile) {
    if (this.key() === 1) this.dismissSuggestion(p);
    else if (this.key() === 2) this.ask('remove', p);
    else if (this.key() === 3) this.ask('unfollow', p);
  }

  get confirmTitle(): string {
    const name = this.target?.name ?? 'this person';
    switch (this.confirmMode) {
      case 'reject': return 'Decline request?';
      case 'remove': return `Remove ${name}?`;
      case 'unfollow': return `Unfollow ${name}?`;
      default: return '';
    }
  }

  get confirmMessage(): string {
    const name = this.target?.name ?? 'They';
    switch (this.confirmMode) {
      case 'reject': return `${name} won’t be told, and can ask again later.`;
      case 'remove': return `${name} will stop following you. They won’t be notified.`;
      case 'unfollow': return `Their posts will leave your feed. You can follow again anytime.`;
      default: return '';
    }
  }

  get confirmLabel(): string {
    return this.confirmMode === 'reject' ? 'Decline' : this.confirmMode === 'remove' ? 'Remove' : 'Unfollow';
  }

  async onConfirmAction() {
    const p = this.target;
    if (!p || !this.confirmMode) return;

    this.confirmBusy = true;
    try {
      if (this.confirmMode === 'reject') await this.friendsService.rejectFollowRequest(p.id, this.currentUserId);
      if (this.confirmMode === 'remove') await this.friendsService.removeFollower(p.id, this.currentUserId);
      if (this.confirmMode === 'unfollow') await this.friendsService.unfollow(p.id, this.currentUserId);
      this.toast.success(
        this.confirmMode === 'reject' ? 'Request declined.' : this.confirmMode === 'remove' ? `${p.name} removed.` : `You unfollowed ${p.name}.`
      );
    } catch {
      this.toast.error('That didn’t work. Try again.');
    } finally {
      this.confirmBusy = false;
      this.resetConfirm();
    }
  }

  resetConfirm() {
    this.confirmOpen = false;
    this.confirmMode = null;
    this.target = null;
  }

  async openChat(p: FriendsProfile) {
    await this.withBusy(p.id, async () => {
      try {
        const conversationId = await this.messagingService.findOrCreateConversation(p.id);
        await this.router.navigate(['/messages'], {
          state: { openConversation: { id: p.id, name: p.name, avatar: p.avatar, conversationId } }
        });
      } catch {
        this.toast.error('Couldn’t open the conversation.');
      }
    });
  }
}
