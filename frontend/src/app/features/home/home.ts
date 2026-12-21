import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FlurrCreationCard } from '../../shared/components/flurr-creation-card/flurr-creation-card';
import { CardPanel } from '../../shared/components/card-panel/card-panel';
import { MiniProfileCard } from '../../shared/components/mini-profile-card/mini-profile-card';
import { Post } from '../../shared/components/post-components/post/post';
import { supabase } from '../../core/supabase/supabase.client';
import { UserService } from '../../core/services/user.service';
import { AuthService } from '../../core/auth/auth.service';
import { FriendsService } from '../../core/services/friends.service';
import { FeedEventsService } from '../../core/services/feed-events.service';
import { loadCommentCountsByFlurr } from '../../shared/utils/comment-counts';
import { DEFAULT_AVATAR, loadNotificationsPanel, loadSpaceSuggestions } from '../../shared/utils/panels';
import { sortPosts } from '../../shared/utils/feed-sort';
import { Skeleton } from '../../shared/ui/skeleton';
import { SortMenu, SortType } from '../../shared/ui/sort-menu';
import { SiteFooter } from '../../shared/ui/site-footer';
import { Icon } from '../../shared/ui/icon';
import { ItemPanelInfo } from '../../shared/model/item-panel.type';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [FlurrCreationCard, CardPanel, MiniProfileCard, Post, Skeleton, SortMenu, SiteFooter, Icon, RouterLink],
  templateUrl: './home.html',
  styleUrls: ['./home.css']
})
export class Home implements OnInit {
  private userService = inject(UserService);
  private authService = inject(AuthService);
  private friendsService = inject(FriendsService);
  private feedEvents = inject(FeedEventsService);
  private destroyRef = inject(DestroyRef);

  loading = true;
  panelsLoading = true;
  error = '';

  shortcuts: ItemPanelInfo[] = [];
  notifications: ItemPanelInfo[] = [];
  friendsSuggestions: ItemPanelInfo[] = [];
  posts: any[] = [];

  sortType: SortType = 'Top';

  ngOnInit(): void {
    this.loadAllData();

    this.feedEvents.flurrDeleted
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(id => (this.posts = this.posts.filter(p => p.id !== id)));
  }

  /** A follow/unfollow on a card changes who's in the feed. */
  onPostChanged() {
    setTimeout(() => this.refreshFeed(), 300);
  }

  private async uid(): Promise<string | null> {
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.id ?? this.authService.getUserId() ?? null;
  }

  async loadAllData() {
    this.loading = true;
    this.panelsLoading = true;
    this.error = '';

    try {
      const uid = await this.uid();
      if (!uid) {
        this.userService.clearUser();
        this.posts = [];
        return;
      }

      // The feed decides when the skeleton goes; side panels fill in on their own.
      const panels = Promise.all([
        loadSpaceSuggestions(uid).then(s => (this.shortcuts = s)),
        loadNotificationsPanel(uid).then(n => (this.notifications = n)),
        this.loadSuggestionsPanel(uid)
      ]).finally(() => (this.panelsLoading = false));

      if (!this.userService.currentUser()) this.userService.loadFromAuthUserId(uid);

      await this.loadFeed(uid);
      panels.catch(err => console.warn('panels error', err));
    } catch (e: any) {
      console.error('loadAllData error:', e);
      this.error = e?.message ?? 'Error loading data';
    } finally {
      this.loading = false;
    }
  }

  async refreshFeed() {
    const uid = await this.uid();
    if (uid) await this.loadFeed(uid);
  }

  /** Posts from people I follow (not my own), with like/comment counts. */
  private async loadFeed(uid: string) {
    const { data: friends } = await supabase
      .from('request_follow')
      .select('requested_id')
      .eq('requester_id', uid)
      .eq('status', 'accepted')
      .neq('requested_id', uid);

    const authorIds = Array.from(new Set((friends ?? []).map((f: any) => f.requested_id as string)));
    if (authorIds.length === 0) {
      this.posts = [];
      return;
    }

    const { data: flurrsData, error } = await supabase
      .from('flurrs')
      // '*' rather than a column list: includes visibility once the 005
      // migration has run, and still works before it.
      .select('*, poster:poster_id(user_id, full_name, avatar_img, email)')
      .in('poster_id', authorIds)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) console.warn('flurrsErr:', error);

    const flurrs = (flurrsData ?? []) as any[];
    const flurrIds = flurrs.map(f => f.flurr_id);
    if (flurrIds.length === 0) {
      this.posts = [];
      return;
    }

    const [{ data: likesData }, commentsMap, { data: userLikes }] = await Promise.all([
      supabase.from('flurr_action').select('flurr_id').in('flurr_id', flurrIds).eq('is_liked', true).is('comment_id', null),
      loadCommentCountsByFlurr(supabase, flurrIds),
      supabase.from('flurr_action').select('flurr_id').eq('user_id', uid).in('flurr_id', flurrIds).eq('is_liked', true).is('comment_id', null)
    ]);

    const likes = new Map<string, number>();
    for (const l of likesData ?? []) likes.set(l.flurr_id, (likes.get(l.flurr_id) || 0) + 1);
    const mine = new Set((userLikes ?? []).map((l: any) => l.flurr_id));

    this.posts = sortPosts(
      flurrs.map(r => {
        const poster = Array.isArray(r.poster) ? r.poster[0] : r.poster;
        return {
          ...r,
          id: r.flurr_id,
          author: {
            id: poster?.user_id ?? r.poster_id,
            name: poster?.full_name || poster?.email?.split('@')[0] || 'Unknown',
            avatarUrl: poster?.avatar_img || DEFAULT_AVATAR,
            isFollowed: true,
            followStatus: 'accepted'
          },
          createdAt: new Date(r.created_at),
          reactions: { like: likes.get(r.flurr_id) || 0 },
          commentsCount: commentsMap.get(r.flurr_id) || 0,
          userHasLiked: mine.has(r.flurr_id)
        };
      }),
      this.sortType
    );
  }

  private async loadSuggestionsPanel(uid: string) {
    try {
      await this.friendsService.loadSuggestions(uid);
      this.friendsSuggestions = this.friendsService
        .suggestions()
        .slice(0, 5)
        .map(u => ({
          id: u.id,
          title: u.name,
          imageUrl: u.avatar || DEFAULT_AVATAR,
          withSubtitle: true,
          subtitle: u.mutuals > 0 ? `${u.mutuals} mutual${u.mutuals > 1 ? 's' : ''}` : 'Suggested for you',
          withIcon: false,
          withButton: true,
          buttonText: 'Follow',
          buttonAction: () => this.followUser(u.id),
          link: ['/profile', u.id]
        }));
    } catch (err) {
      console.error('Error loading suggestions:', err);
      this.friendsSuggestions = [];
    }
  }

  setSort(type: SortType) {
    this.sortType = type;
    this.posts = sortPosts(this.posts, type);
  }

  /** Throws on failure so the panel button can reset. */
  async followUser(userId: string) {
    const uid = await this.uid();
    if (!uid) throw new Error('Not signed in');
    await this.friendsService.sendFollowRequest(userId, uid);
  }
}
