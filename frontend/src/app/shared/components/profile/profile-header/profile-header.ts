import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router, RouterLink } from '@angular/router';
import { EditProfilePopup } from '../edit-profile-popup/edit-profile-popup';
import { UserService } from '../../../../core/services/user.service';
import { MessagingService } from '../../../../core/services/messaging.service';
import { FriendsService } from '../../../../core/services/friends.service';
import { PostDataLoader, FollowStatus } from '../../../../core/services/post-data-loader.service';
import { supabase } from '../../../../core/supabase/supabase.client';
import { Icon } from '../../../ui/icon';
import { Skeleton } from '../../../ui/skeleton';
import { ToastService } from '../../../ui/toast';

/**
 * Cover, avatar, name and actions for both people and spaces.
 * A person has `user_id`; a space has `space_id`.
 */
@Component({
  selector: 'app-profile-header',
  standalone: true,
  imports: [RouterLink, Icon, Skeleton],
  templateUrl: './profile-header.html',
  styleUrls: ['./profile-header.css']
})
export class ProfileHeader implements OnChanges {
  private dialog = inject(MatDialog);
  private userService = inject(UserService);
  private messagingService = inject(MessagingService);
  private friendsService = inject(FriendsService);
  private loader = inject(PostDataLoader);
  private router = inject(Router);
  private toast = inject(ToastService);

  @Input() profile: any | null = null;
  /** Posts shown below, so the Flurrs stat matches without another query. */
  @Input() flurrsCount: number | null = null;
  @Output() membershipChanged = new EventEmitter<boolean>();
  @Output() followChanged = new EventEmitter<FollowStatus>();

  readonly defaultAvatar = 'assets/images/default-profile-picture.png';
  readonly defaultCover = 'assets/images/default-banner.svg';

  isLoadingMessage = false;
  isJoining = false;
  isMember = false;
  followStatus: FollowStatus = 'none';
  followBusy = false;

  async ngOnChanges(changes: SimpleChanges) {
    if (!changes['profile'] || !this.profile) return;

    if (this.isUserProfile && !this.isOwnProfile) await this.loadFollowStatus();
    if (this.isSpaceProfile) await this.checkIfMember();
  }

  /* ---------- derived ---------- */

  get isUserProfile(): boolean {
    return !!this.profile?.user_id;
  }

  get isSpaceProfile(): boolean {
    return !!this.profile?.space_id;
  }

  get isOwnProfile(): boolean {
    const p = this.profile;
    const me = this.userService.currentUser();
    if (!p || !me) return false;
    if (p.user_id) return p.user_id === me.userID;
    if (p.space_id) return (p.space_owner ?? p.owner_id ?? null) === me.userID;
    return false;
  }

  get name(): string {
    return this.profile?.full_name || this.profile?.fullName || 'Unnamed';
  }

  get handle(): string {
    const p = this.profile;
    return p?.username || (p?.email || '').split('@')[0] || '';
  }

  get followersCount(): number {
    if (this.isOwnProfile) return this.userService.currentUser()?.followers?.length ?? this.profile?.followers?.length ?? 0;
    return this.profile?.followers?.length ?? 0;
  }

  get followingCount(): number {
    if (this.isOwnProfile) return this.userService.currentUser()?.following?.length ?? this.profile?.following?.length ?? 0;
    return this.profile?.following?.length ?? 0;
  }

  get flurrs(): number {
    return this.flurrsCount ?? this.profile?.flurrs?.length ?? 0;
  }

  get joined(): string {
    const d = this.profile?.created_at;
    if (!d) return '';
    return new Date(d).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }

  /** A few follower faces next to the count, for a bit of life. */
  get followerFaces(): any[] {
    return (this.profile?.followers ?? []).slice(0, 3);
  }

  format(count: number | null | undefined): string {
    const c = count ?? 0;
    if (c >= 1_000_000) return (c / 1_000_000).toFixed(1) + 'M';
    if (c >= 1_000) return (c / 1_000).toFixed(1) + 'K';
    return String(c);
  }

  /* ---------- people ---------- */

  private async loadFollowStatus() {
    const me = this.userService.currentUser()?.userID ?? (await supabase.auth.getSession()).data.session?.user?.id;
    if (!me || !this.profile?.user_id) return;
    try {
      this.followStatus = await this.loader.followStatus(me, this.profile.user_id);
    } catch {
      this.followStatus = 'none';
    }
  }

  async toggleFollow() {
    const me = this.userService.currentUser()?.userID;
    const them = this.profile?.user_id;
    if (!me || !them || this.followBusy) return;

    const prev = this.followStatus;
    this.followBusy = true;
    try {
      if (prev === 'none') {
        this.followStatus = 'pending';
        await this.friendsService.sendFollowRequest(them, me);
        this.toast.success(`Follow request sent to ${this.name}.`);
      } else {
        this.followStatus = 'none';
        await this.friendsService.unfollow(them, me);
        this.toast.info(prev === 'pending' ? 'Follow request cancelled.' : `You unfollowed ${this.name}.`);
      }
      this.followChanged.emit(this.followStatus);
    } catch (err) {
      console.error('follow error', err);
      this.followStatus = prev;
      this.toast.error('Couldn’t update the follow.');
    } finally {
      this.followBusy = false;
    }
  }

  async openMessageDialog() {
    const p = this.profile;
    const otherUserId = p?.user_id;
    if (!otherUserId || this.isOwnProfile) return;

    this.isLoadingMessage = true;
    try {
      const conversationId = await this.messagingService.findOrCreateConversation(otherUserId);
      if (!conversationId) throw new Error('No conversation');
      await this.router.navigate(['/messages'], {
        state: {
          openConversation: {
            id: otherUserId,
            name: this.name,
            avatar: p.avatar_img ?? p.avatarImg ?? null,
            conversationId
          }
        }
      });
    } catch (error) {
      console.error('open conversation error', error);
      this.toast.error('Couldn’t open the conversation. Try again.');
    } finally {
      this.isLoadingMessage = false;
    }
  }

  async copyProfileLink() {
    const path = this.isSpaceProfile ? `/spaces/${this.profile.space_id}` : `/profile/${this.profile.user_id}`;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      this.toast.success('Link copied.');
    } catch {
      this.toast.error('Couldn’t copy the link.');
    }
  }

  /* ---------- spaces ---------- */

  async checkIfMember() {
    const me = this.userService.currentUser();
    if (!me || !this.profile?.space_id) return;

    const { data, error } = await supabase
      .from('join_spaces')
      .select('user_id')
      .eq('user_id', me.userID)
      .eq('space_id', this.profile.space_id)
      .maybeSingle();

    this.isMember = !error && !!data;
  }

  async joinSpace() {
    const me = this.userService.currentUser();
    if (!me || !this.profile?.space_id) return;

    this.isJoining = true;
    const { error } = await supabase.from('join_spaces').insert({ user_id: me.userID, space_id: this.profile.space_id });
    this.isJoining = false;

    if (error) {
      this.toast.error('Couldn’t join the space.');
      return;
    }
    this.isMember = true;
    this.toast.success(`Welcome to ${this.name}!`);
    this.membershipChanged.emit(true);
  }

  async leaveSpace() {
    const me = this.userService.currentUser();
    if (!me || !this.profile?.space_id) return;

    this.isJoining = true;
    const { error } = await supabase
      .from('join_spaces')
      .delete()
      .eq('user_id', me.userID)
      .eq('space_id', this.profile.space_id);
    this.isJoining = false;

    if (error) {
      this.toast.error('Couldn’t leave the space.');
      return;
    }
    this.isMember = false;
    this.toast.info(`You left ${this.name}.`);
    this.membershipChanged.emit(false);
  }

  /* ---------- edit ---------- */

  openEditProfileDialog() {
    const p = this.profile;
    if (!p) return;

    this.dialog.open(EditProfilePopup, {
      width: '100vw',
      maxWidth: '700px',
      maxHeight: '90vh',
      panelClass: 'edit-profile-dialog',
      data: {
        fullName: p.full_name ?? p.fullName ?? '',
        bio: p.bio ?? '',
        avatarUrl: p.avatar_img ?? p.avatarImg ?? '',
        bannerUrl: p.cover_img ?? p.coverImg ?? '',
        email: p.email ?? '',
        user_id: p.user_id ?? null,
        space_id: p.space_id ?? null,
        space_owner: p.space_owner ?? p.owner_id ?? null
      }
    });
  }
}
