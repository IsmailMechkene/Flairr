import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { CardPanel } from '../../shared/components/card-panel/card-panel';
import { Post } from '../../shared/components/post-components/post/post';
import { ProfileHeader } from '../../shared/components/profile/profile-header/profile-header';
import { SpaceFlurrCreationCard } from '../../shared/components/space-flurr-creation-card/space-flurr-creation-card';

import { supabase } from '../../core/supabase/supabase.client';
import { UserService } from '../../core/services/user.service';
import { FeedEventsService } from '../../core/services/feed-events.service';
import { loadCommentCountsByFlurr } from '../../shared/utils/comment-counts';
import { DEFAULT_AVATAR } from '../../shared/utils/panels';
import { sortPosts } from '../../shared/utils/feed-sort';
import { Skeleton } from '../../shared/ui/skeleton';
import { SortMenu, SortType } from '../../shared/ui/sort-menu';
import { Icon } from '../../shared/ui/icon';
import { ToastService } from '../../shared/ui/toast';
import { ItemPanelInfo } from '../../shared/model/item-panel.type';

@Component({
  selector: 'app-flurr-space-profile',
  standalone: true,
  imports: [ProfileHeader, SpaceFlurrCreationCard, CardPanel, Post, Skeleton, SortMenu, Icon, RouterLink],
  templateUrl: './flurr-space-profile.html',
  styleUrls: ['./flurr-space-profile.css']
})
export class FlurrSpaceProfile implements OnInit {
  private route = inject(ActivatedRoute);
  private userService = inject(UserService);
  private feedEvents = inject(FeedEventsService);
  private toast = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  loading = signal(true);
  notFound = signal(false);
  error = signal('');

  space = signal<any>(null);
  allPosts = signal<any[]>([]);
  members = signal<ItemPanelInfo[]>([]);
  sortType = signal<SortType>('Top');

  posts = computed(() => sortPosts(this.allPosts(), this.sortType()));

  /** Owner or member: allowed to post. */
  canPost = signal(false);

  private spaceId: string | null = null;
  private loadSeq = 0;

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadSpaceFromRoute());

    this.feedEvents.flurrCreated
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(e => e.spaceId && e.spaceId === this.spaceId && this.loadSpaceFromRoute(true));
    this.feedEvents.profileUpdated
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(e => e.spaceId && e.spaceId === this.spaceId && this.loadSpaceFromRoute(true));
    this.feedEvents.flurrDeleted
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(id => this.allPosts.update(list => list.filter(p => p.id !== id)));
  }

  async loadSpaceFromRoute(quiet = false) {
    const seq = ++this.loadSeq;
    this.spaceId = this.route.snapshot.paramMap.get('spaceId');
    this.notFound.set(false);
    this.error.set('');

    if (!quiet) {
      this.loading.set(true);
      this.space.set(null);
      this.allPosts.set([]);
      this.members.set([]);
    }

    if (!this.spaceId) {
      this.notFound.set(true);
      this.loading.set(false);
      return;
    }

    try {
      const me = this.userService.currentUser()?.userID ?? (await supabase.auth.getSession()).data.session?.user?.id ?? null;

      const [spaceRes, flurrsRes, membersRes] = await Promise.all([
        supabase.from('spaces').select('*').eq('space_id', this.spaceId).single(),
        supabase
          .from('flurrs')
          .select('*, poster:poster_id(user_id, full_name, avatar_img)')
          .eq('space_id', this.spaceId)
          .order('created_at', { ascending: false }),
        supabase
          .from('join_spaces')
          .select('user_id, user:user_id(user_id, full_name, avatar_img)')
          .eq('space_id', this.spaceId)
      ]);

      if (seq !== this.loadSeq) return;

      const row = spaceRes.data;
      if (spaceRes.error || !row) {
        this.notFound.set(true);
        return;
      }

      const memberRows = (membersRes.data ?? []) as any[];
      this.members.set(
        memberRows.slice(0, 8).map(m => {
          const u = Array.isArray(m.user) ? m.user[0] : m.user;
          return {
            id: m.user_id,
            title: u?.full_name || 'Member',
            imageUrl: u?.avatar_img || DEFAULT_AVATAR,
            withSubtitle: false,
            withIcon: false,
            withButton: false,
            link: ['/profile', m.user_id]
          };
        })
      );

      const isMember = !!me && memberRows.some(m => m.user_id === me);
      this.canPost.set(row.space_owner === me || isMember);

      const posts = await this.hydrate((flurrsRes.data ?? []) as any[], me);
      if (seq !== this.loadSeq) return;
      this.allPosts.set(posts);

      this.space.set({
        space_id: row.space_id,
        fullName: row.space_name,
        bio: row.space_bio,
        avatar_img: row.avatar_img,
        cover_img: row.cover_img,
        owner_id: row.space_owner,
        created_at: row.created_at,
        membersCount: memberRows.length
      });
    } catch (err) {
      console.error('[SpaceProfile] load error', err);
      if (seq === this.loadSeq) this.error.set('This space didn’t load.');
    } finally {
      if (seq === this.loadSeq) this.loading.set(false);
    }
  }

  private async hydrate(rows: any[], me: string | null) {
    const ids = rows.map(r => r.flurr_id);
    if (!ids.length) return [];

    const [comments, { data: likes }, { data: myLikes }] = await Promise.all([
      loadCommentCountsByFlurr(supabase, ids),
      supabase.from('flurr_action').select('flurr_id').in('flurr_id', ids).eq('is_liked', true).is('comment_id', null),
      me
        ? supabase.from('flurr_action').select('flurr_id').eq('user_id', me).in('flurr_id', ids).eq('is_liked', true).is('comment_id', null)
        : Promise.resolve({ data: [] as any[] })
    ]);

    const likeCount = new Map<string, number>();
    for (const l of likes ?? []) likeCount.set(l.flurr_id, (likeCount.get(l.flurr_id) ?? 0) + 1);
    const mine = new Set((myLikes ?? []).map((l: any) => l.flurr_id));

    return rows.map(r => {
      const poster = Array.isArray(r.poster) ? r.poster[0] : r.poster;
      return {
        id: r.flurr_id,
        content: r.content,
        createdAt: new Date(r.created_at ?? r.date_publish),
        poster: { user_id: poster?.user_id ?? r.poster_id },
        author: {
          id: poster?.user_id ?? r.poster_id,
          name: poster?.full_name || 'Unknown',
          avatarUrl: poster?.avatar_img || DEFAULT_AVATAR
        },
        reactions: { like: likeCount.get(r.flurr_id) ?? 0 },
        commentsCount: comments.get(r.flurr_id) ?? 0,
        userHasLiked: mine.has(r.flurr_id)
      };
    });
  }

  onMembershipChanged(joined: boolean) {
    this.canPost.set(joined || this.space()?.owner_id === this.userService.currentUser()?.userID);
    this.loadSpaceFromRoute(true);
  }

  async copyInvite() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/spaces/${this.spaceId}`);
      this.toast.success('Invite link copied. Send it to a friend.');
    } catch {
      this.toast.error('Couldn’t copy the link.');
    }
  }
}
