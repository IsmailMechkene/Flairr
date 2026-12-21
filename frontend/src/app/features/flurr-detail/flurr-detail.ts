import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Post } from '../../shared/components/post-components/post/post';
import { MiniProfileCard } from '../../shared/components/mini-profile-card/mini-profile-card';
import { CardPanel } from '../../shared/components/card-panel/card-panel';
import { supabase } from '../../core/supabase/supabase.client';
import { UserService } from '../../core/services/user.service';
import { AuthService } from '../../core/auth/auth.service';
import { PostInfo } from '../../shared/model/post/post-info.type';
import { loadCommentCountsByFlurr } from '../../shared/utils/comment-counts';
import { DEFAULT_AVATAR, loadNotificationsPanel, loadSpaceSuggestions } from '../../shared/utils/panels';
import { Skeleton } from '../../shared/ui/skeleton';
import { SiteFooter } from '../../shared/ui/site-footer';
import { Icon } from '../../shared/ui/icon';
import { ItemPanelInfo } from '../../shared/model/item-panel.type';

@Component({
  selector: 'app-flurr-detail',
  standalone: true,
  imports: [Post, MiniProfileCard, CardPanel, Skeleton, SiteFooter, Icon, RouterLink],
  templateUrl: './flurr-detail.html',
  styleUrls: ['./flurr-detail.css']
})
export class FlurrDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private userService = inject(UserService);
  private authService = inject(AuthService);
  private destroyRef = inject(DestroyRef);

  shortcuts: ItemPanelInfo[] = [];
  notifications: ItemPanelInfo[] = [];
  panelsLoading = true;

  post: PostInfo | null = null;
  loading = true;

  ngOnInit() {
    this.loadPanels();
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = p.get('id');
      if (id) this.loadFlurr(id);
      else this.loading = false;
    });
  }

  private async loadPanels() {
    const { data } = await supabase.auth.getSession();
    const uid = data.session?.user?.id ?? this.authService.getUserId();
    if (!uid) {
      this.panelsLoading = false;
      return;
    }
    if (!this.userService.currentUser()) this.userService.loadFromAuthUserId(uid);

    try {
      [this.shortcuts, this.notifications] = await Promise.all([
        loadSpaceSuggestions(uid),
        loadNotificationsPanel(uid)
      ]);
    } catch (err) {
      console.warn('panels error', err);
    } finally {
      this.panelsLoading = false;
    }
  }

  async loadFlurr(flurrId: string) {
    this.loading = true;
    this.post = null;

    try {
      const [{ data: row, error }, { data: likes }, comments] = await Promise.all([
        supabase
          .from('flurrs')
          .select('*, poster:poster_id(user_id, full_name, avatar_img, email), space:space_id(space_id, space_name)')
          .eq('flurr_id', flurrId)
          .maybeSingle(),
        supabase.from('flurr_action').select('flurr_id').eq('flurr_id', flurrId).eq('is_liked', true).is('comment_id', null),
        loadCommentCountsByFlurr(supabase, [flurrId])
      ]);

      if (error || !row) return;

      const poster: any = Array.isArray(row.poster) ? row.poster[0] : row.poster;
      const space: any = Array.isArray(row.space) ? row.space[0] : row.space;

      this.post = {
        id: row.flurr_id,
        content: row.content,
        createdAt: new Date(row.created_at),
        author: {
          id: poster?.user_id ?? row.poster_id,
          name: poster?.full_name || poster?.email?.split('@')[0] || 'Unknown',
          avatarUrl: poster?.avatar_img || DEFAULT_AVATAR
        },
        reactions: { like: likes?.length ?? 0 },
        commentsCount: comments.get(flurrId) ?? 0,
        spaceId: space?.space_id,
        spaceName: space?.space_name,
        visibility: (row as any).visibility
      };
      (this.post as any).type = row.type;
      (this.post as any).journeyId = row.journey_id;
      (this.post as any).poster = { user_id: poster?.user_id ?? row.poster_id };
    } catch (err) {
      console.error('loadFlurr error:', err);
    } finally {
      this.loading = false;
    }
  }

  goBack() {
    // Came from inside the app: go back. Opened from a shared link: go home.
    if (typeof window !== 'undefined' && window.history.length > 1) this.location.back();
    else this.router.navigate(['/']);
  }

  onDeleted() {
    this.router.navigate(['/']);
  }
}
