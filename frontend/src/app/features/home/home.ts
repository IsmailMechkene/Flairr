// home.ts - FIXED VERSION with proper suggestions
import { Component, ElementRef, OnInit } from '@angular/core';
import { FlurrCreationCard } from '../../shared/components/flurr-creation-card/flurr-creation-card';
import { CardPanel } from '../../shared/components/card-panel/card-panel';
import { MiniProfileCard } from '../../shared/components/mini-profile-card/mini-profile-card';
import { Post } from '../../shared/components/post-components/post/post';
import { NgIf, NgFor } from '@angular/common';
import { Router } from '@angular/router';
import { supabase } from '../../core/supabase/supabase.client';
import { UserService } from '../../core/services/user.service';
import { AuthService } from '../../core/auth/auth.service';
import { FriendsService } from '../../core/services/friends.service';
import { loadCommentCountsByFlurr } from '../../shared/utils/comment-counts';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    FlurrCreationCard,
    CardPanel,
    MiniProfileCard,
    Post,
    NgIf,
    NgFor
  ],
  templateUrl: './home.html',
  styleUrls: ['./home.css']
})
export class Home implements OnInit {

  loading = true;
  error = '';

  shortcuts: any[] = [];
  notifications: any[] = [];
  friendsSuggestions: any[] = [];
  posts: any[] = [];

  sortType: string = 'Top';
  sortingPostsMethodOpen: boolean = false;

  constructor(
    private elementRef: ElementRef<HTMLElement>,
    private router: Router,
    private userService: UserService,
    private authService: AuthService,
    private friendsService: FriendsService
  ) {}

  ngOnInit(): void {
    this.loadAllData();
  }

  // Handle when a post is changed (follow/unfollow)
  onPostChanged() {
    console.log('Post changed - refreshing feed');
    setTimeout(() => {
      this.loadAllData();
    }, 300);
  }

  async loadAllData() {
    this.loading = true;
    this.error = '';

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const uid = sessionData.session?.user?.id ?? this.authService.getUserId() ?? null;

      if (!uid) {
        this.userService.clearUser();
        this.posts = [];
        this.shortcuts = [];
        this.notifications = [];
        this.friendsSuggestions = [];
        return;
      }

      // Every section is independent, so they all load at the same time.
      await Promise.all([
        this.userService.loadFromAuthUserId(uid),
        this.loadFeed(uid),
        this.loadShortcuts(uid),
        this.loadNotificationsPanel(uid),
        this.loadSuggestionsPanel(uid)
      ]);
    } catch (e: any) {
      console.error('loadAllData error:', e);
      this.error = e?.message ?? 'Error loading data';
    } finally {
      this.loading = false;
    }
  }

  /** Posts from people I follow (not my own), with like/comment counts. */
  private async loadFeed(uid: string) {
    const { data: friends, error: friendsErr } = await supabase
      .from('request_follow')
      .select('requested_id')
      .eq('requester_id', uid)
      .eq('status', 'accepted')
      .neq('requested_id', uid);

    if (friendsErr) {
      console.warn('friendsErr:', friendsErr);
    }

    const feedAuthorIds = Array.from(
      new Set((friends ?? []).map((f: any) => f.requested_id as string))
    ).filter(id => id !== uid);

    if (feedAuthorIds.length === 0) {
      this.posts = [];
      return;
    }

    const { data: flurrsData, error: flurrsErr } = await supabase
      .from('flurrs')
      .select(`
        flurr_id,
        type,
        content,
        date_publish,
        created_at,
        poster_id,
        poster:poster_id(
          user_id,
          full_name,
          avatar_img,
          email
        )
      `)
      .in('poster_id', feedAuthorIds)
      .neq('poster_id', uid)
      .order('created_at', { ascending: false })
      .limit(100);

    if (flurrsErr) {
      console.warn('flurrsErr:', flurrsErr);
    }

    const flurrs = ((flurrsData ?? []) as any[]).filter(f => f.poster_id !== uid);
    const flurrIds = flurrs.map(f => f.flurr_id);

    if (flurrIds.length === 0) {
      this.posts = [];
      return;
    }

    // Like counts, comment counts and my own likes don't depend on each other.
    const [{ data: likesData }, commentsMap, { data: userLikes }] = await Promise.all([
      supabase
        .from('flurr_action')
        .select('flurr_id')
        .in('flurr_id', flurrIds)
        .eq('is_liked', true),
      loadCommentCountsByFlurr(supabase, flurrIds),
      supabase
        .from('flurr_action')
        .select('flurr_id')
        .eq('user_id', uid)
        .in('flurr_id', flurrIds)
        .eq('is_liked', true)
    ]);

    const likesMap = new Map<string, number>();
    for (const like of likesData ?? []) {
      likesMap.set(like.flurr_id, (likesMap.get(like.flurr_id) || 0) + 1);
    }

    const userLikesMap = new Map<string, boolean>();
    for (const like of userLikes ?? []) {
      userLikesMap.set(like.flurr_id, true);
    }

    this.posts = flurrs.map((r: any) => {
      const poster = Array.isArray(r.poster) ? r.poster[0] : r.poster;

      const author = poster
        ? {
            id: poster.user_id,
            name: poster.full_name || (poster.email?.split('@')[0] ?? 'Unknown'),
            avatarUrl: poster.avatar_img || './assets/images/hama.png',
            isFollowed: true
          }
        : {
            id: r.poster_id,
            name: 'Unknown',
            avatarUrl: './assets/images/hama.png',
            isFollowed: false
          };

      return {
        ...r,
        id: r.flurr_id,
        author,
        createdAt: new Date(r.created_at),
        reactions: {
          like: likesMap.get(r.flurr_id) || 0
        },
        commentsCount: commentsMap.get(r.flurr_id) || 0,
        userHasLiked: userLikesMap.get(r.flurr_id) || false
      };
    });

    this.applySorting();
  }

  /** Spaces I haven't joined and don't own. */
  private async loadShortcuts(uid: string) {
    const { data: joinedSpaces } = await supabase
      .from('join_spaces')
      .select('space_id')
      .eq('user_id', uid);

    const joinedIds = joinedSpaces?.map((js: any) => js.space_id) || [];

    const { data: spaces } = await supabase
      .from('spaces')
      .select('space_id, space_name, space_bio, avatar_img, space_owner')
      .not('space_id', 'in', `(${joinedIds.join(',')})`)      // exclude joined spaces
      .not('space_owner', 'eq', uid)                          // exclude spaces owned by the user
      .order('created_at', { ascending: false })
      .limit(3);

    this.shortcuts = (spaces ?? []).map((s: any) => ({
      id: s.space_id,
      title: s.space_name,
      imageUrl: s.avatar_img || './assets/images/hama.png',
      withSubtitle: !!s.space_bio,
      subtitle: s.space_bio ?? '',
      withButton: true,
      buttonText: 'Visit',
      buttonAction: () => this.router.navigate(['/spaces', s.space_id])
    }));
  }

  /** Latest 3 notifications, with the actor embedded in the same query. */
  private async loadNotificationsPanel(uid: string) {
    const { data: notifs } = await supabase
      .from('notifications')
      .select('notification_id, type, content, actor_id, flurr_id, created_at, actor:actor_id(full_name, avatar_img)')
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(3);

    this.notifications = (notifs ?? []).map((n: any) => {
      const actorRow = Array.isArray(n.actor) ? n.actor[0] : n.actor;
      return {
        id: n.notification_id,
        title: actorRow?.full_name ?? 'Someone',
        imageUrl: actorRow?.avatar_img || './assets/images/hama.png',
        withSubtitle: true,
        subtitle: n.content,
        subtitleOnSameLevel: true,
        withIcon: true,
        iconUrl: this.iconForNotificationType(n.type)
      };
    });
  }

  private async loadSuggestionsPanel(uid: string) {
    try {
      await this.friendsService.loadSuggestions(uid);
      this.friendsSuggestions = this.friendsService.suggestions().slice(0, 6).map(u => ({
        id: u.id,
        title: u.name,
        imageUrl: u.avatar || './assets/images/hama.png',
        withSubtitle: true,
        subtitle: u.mutuals > 0 ? `${u.mutuals} mutual${u.mutuals > 1 ? 's' : ''}` : 'Suggested user',
        withButton: true,
        buttonText: 'Follow',
        buttonAction: () => this.followUser(u.id)
      }));
    } catch (suggestionError) {
      console.error('Error loading suggestions:', suggestionError);
      this.friendsSuggestions = [];
    }
  }

  applySorting() {
    if (!this.posts || this.posts.length === 0) return;

    if (this.sortType === 'Recent') {
      this.posts.sort((a: any, b: any) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    } else if (this.sortType === 'Top') {
      this.posts.sort((a: any, b: any) =>
        this.computeScore(b) - this.computeScore(a)
      );
    }
  }

  private computeScore(p: any): number {
    const now = Date.now();
    const created = new Date(p.createdAt).getTime();
    const ageHours = Math.max(1, (now - created) / 3_600_000);

    const likes = p.reactions?.['like'] ?? 0;
    const comments = p.commentsCount ?? 0;

    const engagement = likes * 3 + comments * 4;
    const decay = ageHours * 0.5;

    return engagement - decay;
  }

  private iconForNotificationType(type: string) {
    if (!type) return 'assets/icons/panel/notification.png';
    if (type.includes('like')) return 'assets/icons/panel/like.png';
    if (type.includes('comment')) return 'assets/icons/panel/comment.png';
    if (type.includes('reply')) return 'assets/icons/panel/comment.png';
    return 'assets/icons/panel/notification.png';
  }

  async followUser(userId: string) {
    const uid = await this.getUid();
    if (!uid) return;
    
    try {
      await this.friendsService.sendFollowRequest(userId, uid);
      this.friendsSuggestions = this.friendsSuggestions.filter(u => u.id !== userId);
    } catch (error) {
      // Suggestion stays visible so the user can retry.
      console.error('Error following user:', error);
    }
  }

  private async getUid() {
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.id ?? null;
  }

  toggleSortingMethodMenu(event?: Event) {
    event?.stopPropagation();
    this.sortingPostsMethodOpen = !this.sortingPostsMethodOpen;
  }
}
