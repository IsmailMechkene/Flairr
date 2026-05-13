import { Component, ElementRef, OnInit } from '@angular/core';
import { CardPanel } from '../../shared/components/card-panel/card-panel';
import { MiniProfileCard } from '../../shared/components/mini-profile-card/mini-profile-card';
import { Post } from '../../shared/components/post-components/post/post';
import { NgFor, NgIf } from '@angular/common';
import { UserService } from '../../core/services/user.service';
import { AuthService } from '../../core/auth/auth.service';
import { supabase } from '../../core/supabase/supabase.client';
import { Router } from '@angular/router';
import { FriendsService } from '../../core/services/friends.service';
import { loadCommentCountsByFlurr } from '../../shared/utils/comment-counts';

@Component({
  selector: 'app-explore',
  imports: [
    CardPanel,
    MiniProfileCard,
    Post,
    NgIf,
    NgFor
  ],
  templateUrl: './explore.html',
  styleUrl: './explore.css'
})
export class Explore implements OnInit {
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

    supabase.auth.onAuthStateChange(() => {
      this.loadAllData();
    });
  }

  async loadAllData() {
    this.error = '';

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const uid = sessionData.session?.user?.id ?? this.authService.getUserId() ?? null;

      if (uid) {
        await this.userService.loadFromAuthUserId(uid);
      } else {
        this.userService.clearUser();
      }

      // -------------------------------------------------
      // 1) GET FRIENDS (people I follow)
      // -------------------------------------------------
      let excludedAuthorIds: string[] = [];
      if (uid) {
        const { data: friends, error: friendsErr } = await supabase
          .from('request_follow')
          .select('requested_id')
          .eq('requester_id', uid)
          .eq('status', 'accepted');

        if (friendsErr) {
          console.warn('friendsErr:', friendsErr);
        } else if (friends) {
          const friendIds = friends.map((f: any) => f.requested_id as string);
          excludedAuthorIds = Array.from(new Set(friendIds));
        }
      }

      // If no logged user or no friends, you can decide:
      // Option A: show nothing
      // Option B: show only my own posts (if uid)
      if (!uid) {
        this.posts = [];
      } else if (excludedAuthorIds.length === 0) {
        // fall back: only my posts
        excludedAuthorIds = [uid];
      }
      console.log("UID =", uid);
console.log("FEED AUTHOR IDS =", excludedAuthorIds);


      // -------------------------------------------------
      // 2) FLURRS for those authors only
      // -------------------------------------------------
      let flurrs: any[] = [];

      if(uid) {
        excludedAuthorIds.push(uid);
      }

      if (excludedAuthorIds.length > 0) {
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
          .not('poster_id', 'in', `(${excludedAuthorIds.join(',')})`)
          .order('created_at', { ascending: false })
          .limit(100);

        if (flurrsErr) {
          console.warn('flurrsErr:', flurrsErr);
        } else if (flurrsData) {
          flurrs = flurrsData as any[];
        }
      }

      const flurrIds = flurrs.map((r: any) => r.flurr_id);
      const commentsMap = await loadCommentCountsByFlurr(supabase, flurrIds);

      // Map + normalize posts
      this.posts = flurrs.map((r: any) => {
        const posterRaw = r.poster;
        const poster = Array.isArray(posterRaw) ? posterRaw[0] : posterRaw;

        const author = poster
          ? {
              id: poster.user_id,
              name: poster.full_name || (poster.email?.split('@')[0] ?? 'Unknown'),
              avatarUrl: poster.avatar_img || './assets/images/hama.png',
              isFollowed: false,
              followStatus: 'none' as const
            }
          : {
              id: r.poster_id,
              name: 'Unknown',
              avatarUrl: './assets/images/hama.png',
              isFollowed: false,
              followStatus: 'none' as const
            };

        return {
          ...r,
          id: r.flurr_id,
          author,
          createdAt: new Date(r.created_at),
          // default stats; can be updated later when you add aggregation
          reactions: r.reactions ?? { like: 0 },
          commentsCount: commentsMap.get(r.flurr_id) ?? 0
        };
      });

      // Apply ranking (Top or Recent)
      this.applySorting();

      // -------------------------------------------------
      // SPACES — SHORTCUTS
      // -------------------------------------------------
      const currentUserId = this.userService.currentUser()?.userID;

      if (currentUserId) {
        // Get space IDs the user has already joined
        const { data: joinedSpaces } = await supabase
          .from('join_spaces')
          .select('space_id')
          .eq('user_id', currentUserId);

  const joinedIds: string[] = joinedSpaces?.map((js: any) => js.space_id) || [];

        // Fetch spaces NOT joined AND NOT owned
        const { data: spaces } = await supabase
          .from('spaces')
          .select('space_id, space_name, space_bio, avatar_img, space_owner')
          .not('space_id', 'in', `(${joinedIds.join(',')})`)      // exclude joined spaces
          .not('space_owner', 'eq', currentUserId)                // exclude spaces owned by the user
          .order('created_at', { ascending: false })
          .limit(3);

        // Map spaces into shortcuts
        if (spaces) {
          this.shortcuts = spaces.map((s: any) => ({
            id: s.space_id,
            title: s.space_name,
            imageUrl: s.avatar_img || './assets/images/hama.png',
            withSubtitle: !!s.space_bio,
            subtitle: s.space_bio ?? '',
            withButton: true,
            buttonText: 'Visit',
            buttonAction: () => {
              console.log('VISIT CLICKED', s.space_id);
              this.router.navigate(['/spaces', s.space_id]);
            }
          }));
        }
      } else {
        this.shortcuts = []; // not logged in
      }


      // -------------------------------------------------
      // NOTIFICATIONS
      // -------------------------------------------------
      if (uid) {
        const { data: notifs } = await supabase
          .from('notifications')
          .select('notification_id, type, content, actor_id, flurr_id, created_at')
          .eq('user_id', uid)
          .order('created_at', { ascending: false })
          .limit(3);

        if (notifs) {
          this.notifications = await Promise.all(
            notifs.map(async (n: any) => {
              let actor = { full_name: 'Someone', avatar_img: './assets/images/hama.png' };

              if (n.actor_id) {
                const { data: actorRow } = await supabase
                  .from('users')
                  .select('full_name, avatar_img')
                  .eq('user_id', n.actor_id)
                  .single();

                if (actorRow) {
                  actor.full_name = actorRow.full_name;
                  actor.avatar_img = actorRow.avatar_img || './assets/images/hama.png';
                }
              }

              return {
                id: n.notification_id,
                title: actor.full_name,
                imageUrl: actor.avatar_img,
                withSubtitle: true,
                subtitle: n.content,
                subtitleOnSameLevel: true,
                withIcon: true,
                iconUrl: this.iconForNotificationType(n.type)
              };
            })
          );
        }
      }

      // -------------------------------------------------
      // FRIENDS SUGGESTIONS (users you don't follow yet)
      // -------------------------------------------------
      if (uid) {
        try {
          await this.friendsService.loadSuggestions(uid);
          const suggestions = this.friendsService.suggestions();
          
          this.friendsSuggestions = suggestions.slice(0, 6).map(u => ({
            id: u.id,
            title: u.name,
            imageUrl: u.avatar || './assets/images/hama.png',
            withSubtitle: true,
            subtitle: u.mutuals > 0 ? `${u.mutuals} mutual${u.mutuals > 1 ? 's' : ''}` : 'Suggested user',
            withButton: true,
            buttonText: 'Follow',
            buttonAction: () => this.followUser(u.id)
          }));
          
          console.log('Loaded suggestions:', this.friendsSuggestions.length);
        } catch (suggestionError) {
          console.error('Error loading suggestions:', suggestionError);
          // Fallback to empty array if suggestions fail
          this.friendsSuggestions = [];
        }
      } else {
        this.friendsSuggestions = [];
      }

    } catch (e: any) {
      console.error('loadAllData error:', e);
      this.error = e?.message ?? 'Error loading data';
    } finally {
      this.loading = false;
    }
  }

  // ---------------------------
  // FEED SORTING / ALGORITHM
  // ---------------------------
  private applySorting() {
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
    const ageHours = Math.max(1, (now - created) / 3_600_000); // avoid div/0

    const likes = p.reactions?.['like'] ?? 0;
    const comments = p.commentsCount ?? 0;

    // Simple scoring formula: likes & comments vs age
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
    await supabase.from('request_follow').upsert([{
      requester_id: uid,
      requested_id: userId,
      status: 'pending',
      responded_at: null
    }], { onConflict: 'requester_id,requested_id' });
    this.friendsSuggestions = this.friendsSuggestions.filter(u => u.id !== userId);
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
