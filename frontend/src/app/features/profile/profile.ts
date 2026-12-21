import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';

import { ProfileHeader } from '../../shared/components/profile/profile-header/profile-header';
import { CardPanel } from '../../shared/components/card-panel/card-panel';
import { FlurrCreationCard } from '../../shared/components/flurr-creation-card/flurr-creation-card';
import { Post } from '../../shared/components/post-components/post/post';
import { JourneysSelector, JourneySelection } from '../../shared/components/profile/journeys-selector/journeys-selector';
import { JourneyCreationCardDialog, JourneyDialogResult } from '../../shared/components/journey-creation-card/journey-creation-card';

import { supabase } from '../../core/supabase/supabase.client';
import { UserService } from '../../core/services/user.service';
import { AuthService } from '../../core/auth/auth.service';
import { FeedEventsService } from '../../core/services/feed-events.service';
import { loadCommentCountsByFlurr } from '../../shared/utils/comment-counts';
import { DEFAULT_AVATAR, spaceItem } from '../../shared/utils/panels';
import { sortPosts } from '../../shared/utils/feed-sort';
import { Skeleton } from '../../shared/ui/skeleton';
import { SortMenu, SortType } from '../../shared/ui/sort-menu';
import { Icon } from '../../shared/ui/icon';
import { ItemPanelInfo } from '../../shared/model/item-panel.type';
import { flairrDialog } from '../../shared/ui/dialog-config';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [ProfileHeader, CardPanel, FlurrCreationCard, Post, JourneysSelector, Skeleton, SortMenu, Icon, RouterLink],
  templateUrl: './profile.html',
  styleUrls: ['./profile.css']
})
export class Profile implements OnInit {
  private route = inject(ActivatedRoute);
  private userService = inject(UserService);
  private authService = inject(AuthService);
  private feedEvents = inject(FeedEventsService);
  private dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);

  loading = signal(true);
  error = signal('');
  notFound = signal(false);

  profile = signal<any>(null);
  allPosts = signal<any[]>([]);
  journeys = signal<any[]>([]);
  spaces = signal<ItemPanelInfo[]>([]);
  isOwnProfile = signal(false);

  sortType = signal<SortType>('Top');
  selectedJourney = signal<JourneySelection>(null);

  posts = computed(() => {
    const j = this.selectedJourney();
    const list = j ? this.allPosts().filter(p => p.journeyId === j.journey_id) : this.allPosts();
    return sortPosts(list, this.sortType());
  });

  private targetId: string | null = null;
  private loadSeq = 0;

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadProfileFromRoute());

    // New posts and journeys appear without a reload.
    this.feedEvents.flurrCreated
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.isOwnProfile() && this.loadProfileFromRoute(true));
    this.feedEvents.flurrDeleted
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(id => this.allPosts.update(list => list.filter(p => p.id !== id)));
    this.feedEvents.journeysChanged
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.isOwnProfile() && this.loadProfileFromRoute(true));
    this.feedEvents.flurrUpdated.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(u =>
      this.allPosts.update(list =>
        list.map(p =>
          p.id === u.id
            ? {
                ...p,
                content: u.content,
                journeyId: u.journeyId,
                visibility: u.visibility ?? p.visibility,
                title: this.journeys().find(j => j.journey_id === u.journeyId)?.journey_name
              }
            : p
        )
      )
    );
    this.feedEvents.profileUpdated
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(e => e.userId && e.userId === this.targetId && this.loadProfileFromRoute(true));
  }

  async loadProfileFromRoute(quiet = false) {
    const seq = ++this.loadSeq;
    this.error.set('');
    this.notFound.set(false);

    if (!quiet) {
      this.loading.set(true);
      this.profile.set(null);
      this.allPosts.set([]);
      this.journeys.set([]);
      this.spaces.set([]);
      this.selectedJourney.set(null);
    }

    try {
      const routeId = this.route.snapshot.paramMap.get('profileId');
      const { data: sessionData } = await supabase.auth.getSession();
      const me = sessionData.session?.user?.id ?? this.authService.getUserId();
      const targetId = routeId || me;

      if (!targetId) {
        this.error.set('Sign in to see profiles.');
        return;
      }
      this.targetId = targetId;
      this.isOwnProfile.set(targetId === me);

      // Everything on the page is independent: fetch it all at once.
      const [userRes, journeysRes, followersRes, followingRes, flurrsRes, ownedRes, joinedRes] = await Promise.all([
        supabase.from('users').select('*').eq('user_id', targetId).single(),
        supabase.from('journeys').select('journey_id, journey_name, date_creation').eq('user_id', targetId).order('date_creation', { ascending: false }),
        supabase
          .from('request_follow')
          .select('requester_id, requester:users!fk_request_follow_requester(user_id, full_name, avatar_img)')
          .eq('requested_id', targetId)
          .eq('status', 'accepted'),
        supabase
          .from('request_follow')
          .select('requested_id, requested:users!fk_request_follow_requested(user_id, full_name, avatar_img)')
          .eq('requester_id', targetId)
          .eq('status', 'accepted'),
        supabase.from('flurrs').select('*').eq('poster_id', targetId).eq('type', 'flurr').order('created_at', { ascending: false }),
        supabase.from('spaces').select('*').eq('space_owner', targetId),
        supabase
          .from('join_spaces')
          .select('space_id, space:space_id(space_id, space_name, space_bio, avatar_img, space_owner)')
          .eq('user_id', targetId)
      ]);

      if (seq !== this.loadSeq) return;

      const userRow = userRes.data;
      if (userRes.error || !userRow) {
        this.notFound.set(true);
        return;
      }

      const person = (row: any, key: string, idKey: string) => {
        const u = Array.isArray(row[key]) ? row[key][0] : row[key];
        return { id: u?.user_id || row[idKey], name: u?.full_name || 'Unknown', avatarUrl: u?.avatar_img || DEFAULT_AVATAR };
      };
      const followers = (followersRes.data ?? []).map((f: any) => person(f, 'requester', 'requester_id'));
      const following = (followingRes.data ?? []).map((f: any) => person(f, 'requested', 'requested_id'));

      const flurrs = (flurrsRes.data ?? []) as any[];
      const posts = await this.hydratePosts(flurrs, userRow, me, journeysRes.data ?? []);
      if (seq !== this.loadSeq) return;

      const spacesById = new Map<string, any>();
      for (const s of ownedRes.data ?? []) spacesById.set(s.space_id, { ...s, role: 'Owner' });
      for (const j of joinedRes.data ?? []) {
        const s = Array.isArray(j.space) ? j.space[0] : j.space;
        if (s && !spacesById.has(s.space_id)) spacesById.set(s.space_id, { ...s, role: 'Member' });
      }

      this.journeys.set(journeysRes.data ?? []);
      this.allPosts.set(posts);
      this.spaces.set(
        [...spacesById.values()].map(s => ({ ...spaceItem(s, ''), withSubtitle: true, subtitle: s.role }))
      );
      this.profile.set({
        user_id: userRow.user_id,
        full_name: userRow.full_name,
        username: userRow.username,
        email: userRow.email,
        bio: userRow.bio,
        avatar_img: userRow.avatar_img,
        cover_img: userRow.cover_img,
        created_at: userRow.created_at,
        followers,
        following,
        flurrs
      });

      if (this.isOwnProfile() && !this.userService.currentUser()) {
        this.userService.loadFromAuthUserId(targetId);
      }
    } catch (err: any) {
      console.error('[Profile] load error', err);
      if (seq === this.loadSeq) this.error.set('This profile didn’t load. Check your connection and try again.');
    } finally {
      if (seq === this.loadSeq) this.loading.set(false);
    }
  }

  private async hydratePosts(flurrs: any[], userRow: any, me: string | null, journeys: any[]) {
    const ids = flurrs.map(f => f.flurr_id);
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
    const journeyName = new Map<string, string>(journeys.map((j: any) => [j.journey_id, j.journey_name]));

    return flurrs.map(f => ({
      id: f.flurr_id,
      content: f.content,
      type: f.type,
      journeyId: f.journey_id,
      visibility: f.visibility,
      createdAt: new Date(f.created_at ?? f.date_publish),
      reactions: { like: likeCount.get(f.flurr_id) ?? 0 },
      commentsCount: comments.get(f.flurr_id) ?? 0,
      userHasLiked: mine.has(f.flurr_id),
      poster: { user_id: userRow.user_id },
      author: {
        id: userRow.user_id,
        name: userRow.full_name || userRow.username || 'Unknown',
        avatarUrl: userRow.avatar_img || DEFAULT_AVATAR,
        isFollowed: false
      },
      title: journeyName.get(f.journey_id)
    }));
  }

  onJourneySelected(j: JourneySelection) {
    this.selectedJourney.set(j);
  }

  openJourneyDialog() {
    this.dialog.open(JourneyCreationCardDialog, flairrDialog(460));
  }

  /** Rename or delete; the journeysChanged event reloads the page data. */
  editJourney(journey: { journey_id: string; journey_name: string }) {
    this.dialog
      .open<JourneyCreationCardDialog, unknown, JourneyDialogResult>(JourneyCreationCardDialog, flairrDialog(460, { journey }))
      .afterClosed()
      .subscribe(res => {
        if (res?.action === 'deleted' && this.selectedJourney()?.journey_id === res.journeyId) this.selectedJourney.set(null);
        if (res?.action === 'renamed' && this.selectedJourney()?.journey_id === res.journeyId) {
          this.selectedJourney.set({ journey_id: res.journeyId, journey_name: res.name });
        }
      });
  }

}
