import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { SpacesCard, SpacesTab, SPACES_TABS } from '../../shared/components/spaces-card/spaces-card';
import { MatDialog } from '@angular/material/dialog';
import { SpaceCreationCardDialog } from '../../shared/components/space-creation-card/space-creation-card';
import { CardPanel } from '../../shared/components/card-panel/card-panel';
import { Post } from '../../shared/components/post-components/post/post';
import { supabase } from '../../core/supabase/supabase.client';
import { FeedEventsService } from '../../core/services/feed-events.service';
import { loadCommentCountsByFlurr } from '../../shared/utils/comment-counts';
import { DEFAULT_AVATAR, loadNotificationsPanel, spaceItem } from '../../shared/utils/panels';
import { sortPosts } from '../../shared/utils/feed-sort';
import { Skeleton } from '../../shared/ui/skeleton';
import { SortMenu, SortType } from '../../shared/ui/sort-menu';
import { SiteFooter } from '../../shared/ui/site-footer';
import { Icon } from '../../shared/ui/icon';
import { ToastService } from '../../shared/ui/toast';
import { ItemPanelInfo } from '../../shared/model/item-panel.type';
import { flairrDialog } from '../../shared/ui/dialog-config';

interface SpaceSummary {
  id: string;
  name: string;
  bio: string;
  avatar: string;
  joining?: boolean;
}

const TAB_COPY: Record<SpacesTab, { title: string; sub: string; empty: string; emptySub: string }> = {
  feed: {
    title: 'Your spaces',
    sub: 'Latest posts from spaces you’ve joined or created.',
    empty: 'No space posts yet',
    emptySub: 'Join a space from Discover, or create your own.'
  },
  discover: {
    title: 'Discover',
    sub: 'Spaces you haven’t joined yet, and what they’re talking about.',
    empty: 'Nothing to discover',
    emptySub: 'You’ve joined every space. Create one for a new topic.'
  },
  mySpaces: {
    title: 'My spaces',
    sub: 'Posts from the spaces you own.',
    empty: 'Your spaces are quiet',
    emptySub: 'Create a space and start the first discussion.'
  }
};

@Component({
  selector: 'app-spaces',
  standalone: true,
  imports: [SpacesCard, CardPanel, Post, Skeleton, SortMenu, SiteFooter, Icon, RouterLink],
  templateUrl: './spaces.html',
  styleUrls: ['./spaces.css']
})
export class Spaces implements OnInit {
  private feedEvents = inject(FeedEventsService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  private dialog = inject(MatDialog);

  readonly copy = TAB_COPY;
  readonly tabs = SPACES_TABS;

  loading = true;
  panelsLoading = true;

  joinedSpaces: ItemPanelInfo[] = [];
  discoverSpaces: SpaceSummary[] = [];
  posts: any[] = [];
  notifications: ItemPanelInfo[] = [];
  suggestions: ItemPanelInfo[] = [];

  sortType: SortType = 'Top';
  activeTab: SpacesTab = 'feed';

  private uid: string | null = null;
  private loadSeq = 0;

  ngOnInit(): void {
    this.loadAllData();

    this.feedEvents.flurrCreated
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(e => e.type === 'space' && this.loadPosts());
    this.feedEvents.flurrDeleted
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(id => (this.posts = this.posts.filter(p => p.id !== id)));
  }

  setActiveTab(tab: SpacesTab) {
    if (tab === this.activeTab) return;
    this.activeTab = tab;
    this.loadPosts();
  }

  async loadAllData() {
    this.loading = true;
    this.panelsLoading = true;

    const { data: session } = await supabase.auth.getSession();
    this.uid = session.session?.user?.id ?? null;
    if (!this.uid) {
      this.loading = false;
      return;
    }

    loadNotificationsPanel(this.uid)
      .then(n => (this.notifications = n))
      .catch(() => {})
      .finally(() => (this.panelsLoading = false));

    await this.loadPosts();
  }

  /** Space ids for the current user: joined, owned. */
  private async mySpaceIds(uid: string) {
    const [{ data: joined }, { data: owned }] = await Promise.all([
      supabase
        .from('join_spaces')
        .select('space_id, spaces(space_id, space_name, space_bio, avatar_img, space_owner)')
        .eq('user_id', uid),
      supabase.from('spaces').select('space_id, space_name, space_bio, avatar_img').eq('space_owner', uid)
    ]);

    const joinedRows = (joined ?? []).map((r: any) => (Array.isArray(r.spaces) ? r.spaces[0] : r.spaces)).filter(Boolean);
    const ownedRows = owned ?? [];

    // The sidebar lists both, owned first, without duplicates.
    const seen = new Set<string>();
    this.joinedSpaces = [...ownedRows, ...joinedRows]
      .filter((s: any) => !seen.has(s.space_id) && seen.add(s.space_id))
      .map((s: any) => ({
        ...spaceItem(s, ''),
        withSubtitle: true,
        subtitle: ownedRows.some((o: any) => o.space_id === s.space_id) ? 'Owner' : 'Member'
      }));

    return {
      joinedIds: joinedRows.map((s: any) => s.space_id as string),
      ownedIds: ownedRows.map((s: any) => s.space_id as string)
    };
  }

  async loadPosts() {
    const uid = this.uid;
    if (!uid) return;

    const seq = ++this.loadSeq;
    this.loading = true;

    try {
      const { joinedIds, ownedIds } = await this.mySpaceIds(uid);
      const mine = Array.from(new Set([...joinedIds, ...ownedIds]));

      // Spaces I'm not in, for Discover and the suggestions panel.
      let others = supabase
        .from('spaces')
        .select('space_id, space_name, space_bio, avatar_img')
        .neq('space_owner', uid)
        .order('created_at', { ascending: false })
        .limit(12);
      if (mine.length) others = others.not('space_id', 'in', `(${mine.join(',')})`);
      const { data: otherSpaces } = await others;

      this.discoverSpaces = (otherSpaces ?? []).map((s: any) => ({
        id: s.space_id,
        name: s.space_name,
        bio: s.space_bio ?? '',
        avatar: s.avatar_img || DEFAULT_AVATAR
      }));
      this.suggestions = (otherSpaces ?? []).slice(0, 4).map((s: any) => spaceItem(s, 'Visit'));

      const ids =
        this.activeTab === 'feed' ? mine : this.activeTab === 'mySpaces' ? ownedIds : this.discoverSpaces.slice(0, 6).map(s => s.id);

      const posts = ids.length ? await this.fetchSpacePosts(ids, uid) : [];
      if (seq !== this.loadSeq) return; // a newer tab switch won
      this.posts = sortPosts(posts, this.sortType);
    } catch (err) {
      console.error('spaces load error', err);
      this.toast.error('Spaces didn’t load. Try again.');
    } finally {
      if (seq === this.loadSeq) this.loading = false;
    }
  }

  private async fetchSpacePosts(spaceIds: string[], uid: string) {
    const { data: flurrs } = await supabase
      .from('flurrs')
      .select(`
        flurr_id, content, created_at, date_publish, space_id,
        poster:poster_id (user_id, full_name, avatar_img),
        space:space_id (space_id, space_name, avatar_img)
      `)
      .eq('type', 'space')
      .in('space_id', spaceIds)
      .order('created_at', { ascending: false })
      .limit(100);

    const rows = (flurrs ?? []) as any[];
    const ids = rows.map(r => r.flurr_id);
    if (!ids.length) return [];

    const [commentCounts, { data: likes }, { data: myLikes }] = await Promise.all([
      loadCommentCountsByFlurr(supabase, ids),
      supabase.from('flurr_action').select('flurr_id').in('flurr_id', ids).eq('is_liked', true).is('comment_id', null),
      supabase.from('flurr_action').select('flurr_id').eq('user_id', uid).in('flurr_id', ids).eq('is_liked', true).is('comment_id', null)
    ]);

    const likeCount = new Map<string, number>();
    for (const l of likes ?? []) likeCount.set(l.flurr_id, (likeCount.get(l.flurr_id) ?? 0) + 1);
    const mine = new Set((myLikes ?? []).map((l: any) => l.flurr_id));

    return rows.map(r => {
      const poster = Array.isArray(r.poster) ? r.poster[0] : r.poster;
      const space = Array.isArray(r.space) ? r.space[0] : r.space;
      return {
        id: r.flurr_id,
        content: r.content,
        createdAt: new Date(r.created_at ?? r.date_publish),
        title: undefined,
        spaceId: r.space_id,
        spaceName: space?.space_name,
        poster: { user_id: poster?.user_id },
        author: {
          id: poster?.user_id,
          name: poster?.full_name || 'Unknown',
          avatarUrl: poster?.avatar_img || DEFAULT_AVATAR
        },
        reactions: { like: likeCount.get(r.flurr_id) ?? 0 },
        commentsCount: commentCounts.get(r.flurr_id) ?? 0,
        userHasLiked: mine.has(r.flurr_id)
      };
    });
  }

  async joinSpace(space: SpaceSummary) {
    if (!this.uid || space.joining) return;
    space.joining = true;
    const { error } = await supabase.from('join_spaces').insert({ user_id: this.uid, space_id: space.id });
    space.joining = false;

    if (error) {
      this.toast.error('Couldn’t join the space.');
      return;
    }
    this.toast.success(`You joined ${space.name}.`);
    this.loadPosts();
  }

  createSpace() {
    this.dialog.open(SpaceCreationCardDialog, flairrDialog(500));
  }

  setSort(type: SortType) {
    this.sortType = type;
    this.posts = sortPosts(this.posts, type);
  }
}
