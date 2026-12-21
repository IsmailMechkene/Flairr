import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CardPanel } from '../../shared/components/card-panel/card-panel';
import { MiniProfileCard } from '../../shared/components/mini-profile-card/mini-profile-card';
import { Post } from '../../shared/components/post-components/post/post';
import { supabase } from '../../core/supabase/supabase.client';
import { AuthService } from '../../core/auth/auth.service';
import { UserService } from '../../core/services/user.service';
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
  selector: 'app-explore',
  imports: [CardPanel, MiniProfileCard, Post, Skeleton, SortMenu, SiteFooter, Icon, RouterLink],
  templateUrl: './explore.html',
  styleUrl: './explore.css'
})
export class Explore implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private authService = inject(AuthService);
  private userService = inject(UserService);
  private friendsService = inject(FriendsService);
  private feedEvents = inject(FeedEventsService);
  private destroyRef = inject(DestroyRef);

  loading = true;
  panelsLoading = true;
  error = '';

  shortcuts: ItemPanelInfo[] = [];
  notifications: ItemPanelInfo[] = [];
  friendsSuggestions: ItemPanelInfo[] = [];

  posts = signal<any[]>([]);
  sortType = signal<SortType>('Top');
  tag = signal<string | null>(null);

  /** With a #tag: every post using it (anyone's). Without: the discover feed. */
  taggedPosts = signal<any[]>([]);
  tagLoading = signal(false);

  visiblePosts = computed(() =>
    sortPosts(this.tag() ? this.taggedPosts() : this.posts(), this.sortType())
  );

  /** Most used hashtags in the loaded posts, for quick filtering. */
  trendingTags = computed(() => {
    const counts = new Map<string, number>();
    for (const p of this.posts()) {
      for (const m of (p.content ?? '').matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu)) {
        const t = m[1].toLowerCase();
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t]) => t);
  });

  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(q => {
        const tag = q.get('tag');
        this.tag.set(tag);
        if (tag) this.loadTagged(tag);
      });

    this.feedEvents.flurrDeleted
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(id => {
        this.posts.update(list => list.filter(p => p.id !== id));
        this.taggedPosts.update(list => list.filter(p => p.id !== id));
      });

    this.loadAllData();
  }

  setTag(tag: string | null) {
    this.router.navigate([], { relativeTo: this.route, queryParams: { tag }, replaceUrl: !!this.tag() === !!tag });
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
        this.posts.set([]);
        return;
      }

      if (!this.userService.currentUser()) this.userService.loadFromAuthUserId(uid);

      Promise.all([
        loadSpaceSuggestions(uid).then(s => (this.shortcuts = s)),
        loadNotificationsPanel(uid).then(n => (this.notifications = n)),
        this.loadSuggestionsPanel(uid)
      ])
        .catch(err => console.warn('panels error', err))
        .finally(() => (this.panelsLoading = false));

      await this.loadPosts(uid);
    } catch (e: any) {
      console.error('explore load error:', e);
      this.error = e?.message ?? 'Error loading data';
    } finally {
      this.loading = false;
    }
  }

  /** Posts from people I don't follow yet (and not mine): things to discover. */
  private async loadPosts(uid: string) {
    const { data: friends } = await supabase
      .from('request_follow')
      .select('requested_id')
      .eq('requester_id', uid)
      .eq('status', 'accepted');

    const excluded = Array.from(new Set([uid, ...(friends ?? []).map((f: any) => f.requested_id as string)]));

    const { data, error } = await supabase
      .from('flurrs')
      .select(POST_FIELDS)
      .not('poster_id', 'in', `(${excluded.join(',')})`)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw error;
    this.posts.set(await this.hydrate((data ?? []) as any[], uid));
  }

  /** Every post containing #tag, from anyone. */
  private async loadTagged(tag: string) {
    const seq = ++this.tagSeq;
    this.tagLoading.set(true);
    try {
      const uid = await this.uid();
      const { data } = await supabase
        .from('flurrs')
        .select(POST_FIELDS)
        .ilike('content', `%#${tag.replace(/[%_]/g, '')}%`)
        .order('created_at', { ascending: false })
        .limit(100);

      // ilike also matches longer tags (#art in #artist): keep exact tags only.
      const exact = new RegExp(`(^|\\s)#${escapeRegex(tag)}(?![\\p{L}\\p{N}_-])`, 'iu');
      const rows = ((data ?? []) as any[]).filter(r => exact.test(r.content ?? ''));
      const hydrated = uid ? await this.hydrate(rows, uid) : [];
      if (seq === this.tagSeq) this.taggedPosts.set(hydrated);
    } finally {
      if (seq === this.tagSeq) this.tagLoading.set(false);
    }
  }

  private tagSeq = 0;

  /** Adds author, like and comment data to raw flurr rows. */
  private async hydrate(flurrs: any[], uid: string): Promise<any[]> {
    const ids = flurrs.map(r => r.flurr_id);

    const [commentsMap, { data: likesData }, { data: myLikes }] = await Promise.all([
      loadCommentCountsByFlurr(supabase, ids),
      ids.length
        ? supabase.from('flurr_action').select('flurr_id').in('flurr_id', ids).eq('is_liked', true).is('comment_id', null)
        : Promise.resolve({ data: [] as any[] }),
      ids.length
        ? supabase.from('flurr_action').select('flurr_id').eq('user_id', uid).in('flurr_id', ids).eq('is_liked', true).is('comment_id', null)
        : Promise.resolve({ data: [] as any[] })
    ]);

    const likes = new Map<string, number>();
    for (const l of likesData ?? []) likes.set(l.flurr_id, (likes.get(l.flurr_id) || 0) + 1);
    const mine = new Set((myLikes ?? []).map((l: any) => l.flurr_id));

    return flurrs.map(r => {
        const poster = Array.isArray(r.poster) ? r.poster[0] : r.poster;
        return {
          ...r,
          id: r.flurr_id,
          author: {
            id: poster?.user_id ?? r.poster_id,
            name: poster?.full_name || poster?.email?.split('@')[0] || 'Unknown',
            avatarUrl: poster?.avatar_img || DEFAULT_AVATAR,
            isFollowed: false
          },
          createdAt: new Date(r.created_at),
          reactions: { like: likes.get(r.flurr_id) ?? 0 },
          commentsCount: commentsMap.get(r.flurr_id) ?? 0,
          userHasLiked: mine.has(r.flurr_id)
        };
      });
  }

  private async loadSuggestionsPanel(uid: string) {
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
  }

  async followUser(userId: string) {
    const uid = await this.uid();
    if (!uid) throw new Error('Not signed in');
    await this.friendsService.sendFollowRequest(userId, uid);
  }
}

// '*' so visibility comes along once the 005 migration has run.
const POST_FIELDS = '*, poster:poster_id(user_id, full_name, avatar_img, email)';

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
