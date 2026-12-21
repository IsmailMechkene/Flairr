import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MiniProfileCard } from '../../shared/components/mini-profile-card/mini-profile-card';
import { Post } from '../../shared/components/post-components/post/post';
import { supabase } from '../../core/supabase/supabase.client';
import { SavedPostsService } from '../../core/services/saved-posts.service';
import { FeedEventsService } from '../../core/services/feed-events.service';
import { loadCommentCountsByFlurr } from '../../shared/utils/comment-counts';
import { DEFAULT_AVATAR } from '../../shared/utils/panels';
import { Skeleton } from '../../shared/ui/skeleton';
import { SiteFooter } from '../../shared/ui/site-footer';
import { Icon } from '../../shared/ui/icon';

type Filter = 'all' | 'posts' | 'spaces';

/** Posts I bookmarked, most recently saved first. */
@Component({
  selector: 'app-saved',
  standalone: true,
  imports: [MiniProfileCard, Post, Skeleton, SiteFooter, Icon, RouterLink],
  templateUrl: './saved.html',
  styleUrl: './saved.css'
})
export class Saved implements OnInit {
  private savedPosts = inject(SavedPostsService);
  private feedEvents = inject(FeedEventsService);
  private destroyRef = inject(DestroyRef);

  loading = signal(true);
  error = signal('');
  posts = signal<any[]>([]);
  filter = signal<Filter>('all');
  query = signal('');

  readonly available = this.savedPosts.available;

  shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.posts().filter(p => {
      if (this.filter() === 'posts' && p.spaceId) return false;
      if (this.filter() === 'spaces' && !p.spaceId) return false;
      if (!q) return true;
      return (p.content ?? '').toLowerCase().includes(q) || (p.author?.name ?? '').toLowerCase().includes(q);
    });
  });

  counts = computed(() => ({
    all: this.posts().length,
    posts: this.posts().filter(p => !p.spaceId).length,
    spaces: this.posts().filter(p => !!p.spaceId).length
  }));

  ngOnInit() {
    this.load();

    // Unsaved on this page or anywhere else: drop it. Saved elsewhere: reload quietly.
    this.savedPosts.changed.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(c => {
      if (c.saved) this.load(true);
      else this.posts.update(list => list.filter(p => p.id !== c.flurrId));
    });
    this.feedEvents.flurrDeleted
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(id => this.posts.update(list => list.filter(p => p.id !== id)));
  }

  async load(quiet = false) {
    if (!quiet) this.loading.set(true);
    this.error.set('');

    try {
      const { data } = await supabase.auth.getSession();
      const uid = data.session?.user?.id;
      if (!uid) return;

      const rows = await this.savedPosts.list(uid);
      const ids = rows.map(r => r.flurr.flurr_id);

      const [comments, { data: likes }, { data: myLikes }] = await Promise.all([
        loadCommentCountsByFlurr(supabase, ids),
        ids.length
          ? supabase.from('flurr_action').select('flurr_id').in('flurr_id', ids).eq('is_liked', true).is('comment_id', null)
          : Promise.resolve({ data: [] as any[] }),
        ids.length
          ? supabase.from('flurr_action').select('flurr_id').eq('user_id', uid).in('flurr_id', ids).eq('is_liked', true).is('comment_id', null)
          : Promise.resolve({ data: [] as any[] })
      ]);

      const likeCount = new Map<string, number>();
      for (const l of likes ?? []) likeCount.set(l.flurr_id, (likeCount.get(l.flurr_id) ?? 0) + 1);
      const mine = new Set((myLikes ?? []).map((l: any) => l.flurr_id));

      this.posts.set(
        rows.map(({ flurr: f, savedAt }) => {
          const poster = Array.isArray(f.poster) ? f.poster[0] : f.poster;
          const space = Array.isArray(f.space) ? f.space[0] : f.space;
          return {
            ...f,
            id: f.flurr_id,
            savedAt,
            createdAt: new Date(f.created_at ?? f.date_publish),
            author: {
              id: poster?.user_id ?? f.poster_id,
              name: poster?.full_name || poster?.email?.split('@')[0] || 'Unknown',
              avatarUrl: poster?.avatar_img || DEFAULT_AVATAR
            },
            spaceId: space?.space_id,
            spaceName: space?.space_name,
            journeyId: f.journey_id,
            reactions: { like: likeCount.get(f.flurr_id) ?? 0 },
            commentsCount: comments.get(f.flurr_id) ?? 0,
            userHasLiked: mine.has(f.flurr_id),
            saved: true
          };
        })
      );
    } catch (err) {
      console.error('saved load error', err);
      if (this.available()) this.error.set('Your saved posts didn’t load. Try again.');
    } finally {
      this.loading.set(false);
    }
  }
}
