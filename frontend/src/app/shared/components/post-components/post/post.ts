import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnInit,
  Output,
  inject
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { GalleriaModule } from 'primeng/galleria';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ComposerDialog, ComposerData, ComposerResult } from '../../composer-dialog/composer-dialog';
import { ShareDialog, ShareDialogData } from '../../share-dialog/share-dialog';
import { flairrDialog } from '../../../ui/dialog-config';
import { SavedPostsService } from '../../../../core/services/saved-posts.service';
import { Visibility, visibilityOption } from '../../../utils/visibility';

import { CommentPopUp, CommentDialogResult } from '../comment-pop-up/comment-pop-up';
import { CommentTree } from '../comment-tree/comment-tree';
import { PostInfo } from '../../../model/post/post-info.type';
import { MediaItem } from '../../../model/post/media-item.type';
import { supabase } from '../../../../core/supabase/supabase.client';
import { UserService } from '../../../../core/services/user.service';
import { FriendsService } from '../../../../core/services/friends.service';
import { PostDataLoader } from '../../../../core/services/post-data-loader.service';
import { FeedEventsService } from '../../../../core/services/feed-events.service';
import { TimeAgoPipe } from '../../../pipes/time-ago.pipe';
import { addRootComment, loadCommentThread } from '../../../utils/comment-thread';
import { Icon } from '../../../ui/icon';
import { ToastService } from '../../../ui/toast';

@Component({
  selector: 'app-post',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    MatDialogModule,
    CommentTree,
    GalleriaModule,
    TimeAgoPipe,
    DatePipe,
    Icon
  ],
  templateUrl: './post.html',
  styleUrls: ['./post.css']
})
export class Post implements OnInit {
  private host = inject(ElementRef<HTMLElement>);
  private dialog = inject(MatDialog);
  private userService = inject(UserService);
  private friendsService = inject(FriendsService);
  private loader = inject(PostDataLoader);
  private feedEvents = inject(FeedEventsService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  private savedPosts = inject(SavedPostsService);

  responsiveOptions = [
    { breakpoint: '1024px', numVisible: 5 },
    { breakpoint: '768px', numVisible: 3 },
    { breakpoint: '560px', numVisible: 1 }
  ];

  @Input() post: PostInfo | null = null;
  /** 1 hides the follow control (own profile, detail page). */
  @Input() show: number = 0;
  @Input() currentUser: { name: string; avatarUrl: string | null } | null = null;
  /** Detail page: show the whole comment thread inline instead of a preview. */
  @Input() expandComments = false;
  @Output() postChanged = new EventEmitter<void>();
  @Output() deleted = new EventEmitter<string>();

  readonly defaultAvatar = 'assets/images/default-profile-picture.png';

  threadLoading = false;
  showMenu = false;
  confirmDelete = false;
  isDeleted = false;
  likeBurst = false;
  newComment = '';
  sendingComment = false;
  followBusy = false;
  saveBusy = false;

  /* ---------- derived ---------- */

  get flurrId(): string {
    return (this.post as any)?.id ?? (this.post as any)?.flurr_id;
  }

  get posterId(): string | null {
    const p = this.post as any;
    return p?.poster?.user_id ?? p?.poster_id ?? p?.author?.id ?? null;
  }

  get myId(): string | null {
    return this.userService.currentUser()?.userID ?? null;
  }

  get isOwn(): boolean {
    return !!this.myId && this.myId === this.posterId;
  }

  get myAvatar(): string {
    return this.userService.currentUser()?.avatarImg || this.currentUser?.avatarUrl || this.defaultAvatar;
  }

  get followStatus(): 'none' | 'pending' | 'accepted' {
    const a = this.post?.author;
    return a?.followStatus ?? (a?.isFollowed ? 'accepted' : 'none');
  }

  get audience() {
    return visibilityOption(this.post?.visibility ?? (this.post as any)?.visibility);
  }

  get mediaCount(): number {
    return this.post?.media?.length ?? 0;
  }

  get shownComments() {
    if (this.expandComments) return this.post?.comments ?? [];
    return this.latestComment;
  }

  get latestComment() {
    const list = this.post?.comments;
    return list && list.length ? [list[list.length - 1]] : [];
  }

  /* ---------- lifecycle ---------- */

  async ngOnInit(): Promise<void> {
    this.normalizeAuthorFromPayload();

    // The same post can be on several cached pages: keep every copy in step.
    this.feedEvents.flurrDeleted
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(id => id === this.flurrId && (this.isDeleted = true));
    this.feedEvents.flurrUpdated.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(u => {
      if (u.id !== this.flurrId || !this.post) return;
      this.post.content = u.content;
      if (u.visibility) this.post.visibility = u.visibility;
    });
    this.savedPosts.changed.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(c => {
      if (c.flurrId === this.flurrId && this.post) this.post.saved = c.saved;
    });

    const tasks: Promise<void>[] = [this.ensureAuthorLoaded(), this.loadPostMedia()];
    if (this.show === 0) tasks.push(this.refreshFollowState());
    if ((this.post as any)?.userHasLiked === undefined) tasks.push(this.refreshLikeState());
    if (this.post?.reactions?.['like'] === undefined) tasks.push(this.loadLikeCount());
    if (this.post && this.post.saved === undefined) tasks.push(this.refreshSavedState());
    if (this.expandComments) tasks.push(this.loadThread());

    await Promise.all(tasks);
    this.cdr.markForCheck();
  }

  /* ---------- loading helpers ---------- */

  private async getCurrentUid(): Promise<string | null> {
    if (this.myId) return this.myId;
    try {
      const { data } = await supabase.auth.getSession();
      return data.session?.user?.id ?? null;
    } catch {
      return null;
    }
  }

  private async loadPostMedia(): Promise<void> {
    if (!this.post || (this.post.media && this.post.media.length > 0)) return;
    try {
      const files = await this.loader.media(this.flurrId);
      if (files.length > 0) this.post.media = files as MediaItem[];
    } catch (err) {
      console.error('media load error', err);
    }
  }

  private normalizeAuthorFromPayload(): void {
    if (!this.post) return;
    const p = this.post as any;

    const a = p.author;
    if (a && (a.name || a.full_name || a.user_id)) {
      if (!a.name && a.full_name) a.name = a.full_name;
      if (!a.avatarUrl && a.avatar_img) a.avatarUrl = a.avatar_img;
      if (!a.id && a.user_id) a.id = a.user_id;
      return;
    }

    const poster = p.poster;
    if (poster && (poster.user_id || poster.full_name)) {
      p.author = {
        id: poster.user_id ?? poster.id,
        name: poster.full_name ?? (poster.email ? poster.email.split('@')[0] : 'Unknown'),
        avatarUrl: poster.avatar_img || poster.avatarUrl || this.defaultAvatar,
        isFollowed: poster.isFollowed ?? false
      };
      return;
    }

    p.author = { id: p.poster_id ?? p.posterId ?? null, name: 'Unknown', avatarUrl: this.defaultAvatar, isFollowed: false };
  }

  private async ensureAuthorLoaded(): Promise<void> {
    const author = this.post?.author;
    if (!this.post || (author?.name && author.name !== 'Unknown')) return;
    const posterId = this.posterId;
    if (!posterId) return;

    try {
      const data = await this.loader.author(posterId);
      if (!data) return;
      this.post.author = {
        ...this.post.author,
        id: data.user_id,
        name: data.full_name ?? (data.email ? data.email.split('@')[0] : 'Unknown'),
        avatarUrl: data.avatar_img || this.defaultAvatar
      };
    } catch (err) {
      console.error('author load error', err);
    }
  }

  private async refreshFollowState(): Promise<void> {
    const posterId = this.posterId;
    const uid = await this.getCurrentUid();
    if (!this.post || !posterId || !uid || posterId === uid) return;

    try {
      const status = await this.loader.followStatus(uid, posterId);
      this.post.author = { ...this.post.author, followStatus: status, isFollowed: status === 'accepted' };
    } catch (err) {
      console.error('follow state error', err);
    }
  }

  private async refreshLikeState(): Promise<void> {
    const uid = await this.getCurrentUid();
    if (!this.post || !uid) return;
    try {
      this.post.userHasLiked = await this.loader.hasLiked(uid, this.flurrId);
    } catch (err) {
      console.error('like state error', err);
    }
  }

  private async loadLikeCount(): Promise<void> {
    if (!this.post) return;
    try {
      const count = await this.loader.likeCount(this.flurrId);
      this.post.reactions = { ...(this.post.reactions || {}), like: count };
    } catch (err) {
      console.error('like count error', err);
    }
  }

  private async loadThread(): Promise<void> {
    if (!this.post) return;
    this.threadLoading = true;
    try {
      const { roots, total } = await loadCommentThread(this.flurrId);
      this.post.comments = roots;
      this.post.commentsCount = total;
    } catch (err) {
      console.error('thread load error', err);
    } finally {
      this.threadLoading = false;
    }
  }

  private async refreshSavedState(): Promise<void> {
    const uid = await this.getCurrentUid();
    if (!this.post || !uid) return;
    this.post.saved = await this.savedPosts.isSaved(uid, this.flurrId);
  }

  /* ---------- saved ---------- */

  async toggleSave() {
    if (!this.post || this.saveBusy) return;
    this.showMenu = false;
    const uid = await this.getCurrentUid();
    if (!uid) return;

    const wasSaved = !!this.post.saved;
    this.post.saved = !wasSaved;
    this.saveBusy = true;
    try {
      if (wasSaved) {
        await this.savedPosts.unsave(uid, this.flurrId);
        this.toast.info('Removed from Saved.', { label: 'Undo', run: () => this.toggleSave() });
      } else {
        await this.savedPosts.save(uid, this.flurrId);
        this.toast.success('Saved. Find it in your Saved posts.', { label: 'View', run: () => this.router.navigate(['/saved']) });
      }
    } catch (err) {
      console.error('save error', err);
      this.post.saved = wasSaved;
      this.toast.error(this.savedPosts.available() ? 'That didn’t work. Try again.' : 'Saving isn’t set up yet: the database migration hasn’t run.');
    } finally {
      this.saveBusy = false;
    }
  }

  /* ---------- likes ---------- */

  async onReact(type: string) {
    if (!this.post || type !== 'like') return;

    const uid = await this.getCurrentUid();
    if (!uid) {
      this.toast.error('Sign in to like posts.');
      return;
    }

    const flurrId = this.flurrId;
    this.post.reactions = this.post.reactions || {};
    const before = this.post.reactions['like'] ?? 0;
    const wasLiked = !!this.post.userHasLiked;

    // Optimistic: update now, roll back if the write fails.
    this.post.userHasLiked = !wasLiked;
    this.post.reactions['like'] = Math.max(0, before + (wasLiked ? -1 : 1));
    if (!wasLiked) {
      this.likeBurst = false;
      requestAnimationFrame(() => (this.likeBurst = true));
    }

    const rollback = () => {
      this.post!.userHasLiked = wasLiked;
      this.post!.reactions!['like'] = before;
      this.toast.error('That didn’t go through. Try again.');
    };

    try {
      if (wasLiked) {
        const { error } = await supabase
          .from('flurr_action')
          .delete()
          .eq('user_id', uid)
          .eq('flurr_id', flurrId)
          .eq('is_liked', true)
          .is('comment_id', null);
        if (error) rollback();
      } else {
        const { error } = await supabase
          .from('flurr_action')
          .insert([{ user_id: uid, flurr_id: flurrId, is_liked: true, comment_id: null, acted_at: new Date().toISOString() }]);
        if (error) {
          rollback();
        } else if (this.posterId && this.posterId !== uid) {
          supabase
            .from('notifications')
            .insert([{ user_id: this.posterId, actor_id: uid, flurr_id: flurrId, type: 'like', content: 'liked your post', created_at: new Date().toISOString() }])
            .then(() => {}, () => {});
        }
      }
    } catch (err) {
      console.error('like error', err);
      rollback();
    }
  }

  /* ---------- follow ---------- */

  async onFollow() {
    const posterId = this.posterId;
    const uid = await this.getCurrentUid();
    if (!this.post || !uid || !posterId || this.followBusy) return;

    const prev = this.followStatus;
    this.followBusy = true;
    this.post.author = { ...this.post.author, followStatus: 'pending', isFollowed: false };

    try {
      await this.friendsService.sendFollowRequest(posterId, uid);
      this.toast.success(`Follow request sent to ${this.post.author.name}.`);
    } catch (err) {
      console.warn('follow error', err);
      this.post.author = { ...this.post.author, followStatus: prev, isFollowed: prev === 'accepted' };
      this.toast.error('Couldn’t send the follow request.');
    } finally {
      this.followBusy = false;
    }
  }

  async onUnfollow() {
    const posterId = this.posterId;
    const uid = await this.getCurrentUid();
    if (!this.post || !uid || !posterId || this.followBusy) return;

    const prev = this.followStatus;
    const name = this.post.author?.name ?? 'this user';
    this.followBusy = true;
    this.post.author = { ...this.post.author, followStatus: 'none', isFollowed: false };

    try {
      await this.friendsService.unfollow(posterId, uid);
      this.toast.info(prev === 'pending' ? 'Follow request cancelled.' : `You unfollowed ${name}.`);
      this.postChanged.emit();
    } catch (err) {
      console.warn('unfollow error', err);
      this.post.author = { ...this.post.author, followStatus: prev, isFollowed: prev === 'accepted' };
      this.toast.error('Couldn’t update the follow.');
    } finally {
      this.followBusy = false;
    }
  }

  /* ---------- comments ---------- */

  onCommentButton() {
    if (this.expandComments) {
      (this.host.nativeElement as HTMLElement).querySelector<HTMLInputElement>('.composer-field input')?.focus();
    } else {
      this.openCommentPopUp();
    }
  }

  openCommentPopUp() {
    const narrow = typeof window !== 'undefined' && window.innerWidth <= 640;
    const ref = this.dialog.open<CommentPopUp, any, CommentDialogResult>(CommentPopUp, {
      data: {
        flurrId: this.flurrId,
        posterId: this.posterId,
        authorName: this.post?.author?.name,
        currentUser: this.currentUser ?? { name: this.userService.currentUser()?.fullName ?? '', avatarUrl: this.myAvatar }
      },
      panelClass: 'flairr-comments-dialog',
      maxWidth: '100vw',
      disableClose: true,
      autoFocus: false,
      position: narrow ? { bottom: '0' } : undefined
    });

    ref.afterClosed().subscribe(result => {
      if (!result || !this.post) return;
      this.post.comments = [...result.comments];
      this.post.commentsCount = result.total;
      this.cdr.markForCheck();
    });
  }

  async submitComment() {
    const content = this.newComment.trim();
    if (!content || !this.post || this.sendingComment) return;

    const uid = await this.getCurrentUid();
    if (!uid) {
      this.toast.error('Sign in to comment.');
      return;
    }

    this.sendingComment = true;
    try {
      const node = await addRootComment(this.flurrId, uid, content, this.posterId);
      this.post.comments = [...(this.post.comments ?? []), node];
      this.post.commentsCount = (this.post.commentsCount ?? 0) + 1;
      this.newComment = '';
    } catch (err) {
      console.error('comment error', err);
      this.toast.error('Your comment couldn’t be posted. Try again.');
    } finally {
      this.sendingComment = false;
    }
  }

  onCommentAdded(count: number = 1): void {
    if (!this.post || !count) return;
    this.post.commentsCount = Math.max(0, (this.post.commentsCount ?? 0) + count);

  }

  onCommentRemoved(node: any) {
    if (this.post) this.post.comments = (this.post.comments ?? []).filter(c => c !== node);
  }

  /* ---------- menu actions ---------- */

  toggleMenu(event?: MouseEvent) {
    event?.stopPropagation();
    this.showMenu = !this.showMenu;
    this.confirmDelete = false;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (this.showMenu && !this.host.nativeElement.contains(event.target as Node)) {
      this.showMenu = false;
      this.confirmDelete = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    this.showMenu = false;
    this.confirmDelete = false;
  }

  private get postUrl(): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/flurr/${this.flurrId}`;
  }

  async copyLink() {
    this.showMenu = false;
    try {
      await navigator.clipboard.writeText(this.postUrl);
      this.toast.success('Link copied.');
    } catch {
      this.toast.error('Couldn’t copy the link.');
    }
  }

  /** Copy link, system share sheet, or send to people in Messages. */
  share() {
    if (!this.post) return;
    this.showMenu = false;
    const image = this.post.media?.find(m => m.type === 'image')?.url;
    this.dialog.open(
      ShareDialog,
      flairrDialog<ShareDialogData>(480, {
        id: this.flurrId,
        author: this.post.author?.name ?? 'Someone',
        excerpt: this.post.content ?? '',
        image
      })
    );
  }

  editPost() {
    if (!this.post || !this.isOwn) return;
    this.showMenu = false;
    const p = this.post as any;
    this.dialog
      .open<ComposerDialog, ComposerData, ComposerResult>(
        ComposerDialog,
        flairrDialog<ComposerData>(600, {
          edit: { id: this.flurrId, content: p.content ?? '', journeyId: p.journeyId ?? p.journey_id, type: p.type, visibility: p.visibility as Visibility | undefined }
        })
      )
      .afterClosed()
      .subscribe(res => {
        if (res && this.post) {
          this.post.content = res.content;
          this.post.visibility = res.visibility;
        }
      });
  }

  hidePost() {
    if (!this.post) return;
    this.post.isHidden = true;
    this.showMenu = false;
    this.toast.info('Post hidden.', { label: 'Undo', run: () => this.restorePost() });
  }

  restorePost() {
    if (this.post) this.post.isHidden = false;
  }

  blockUser() {
    if (!this.post) return;
    const name = this.post.author?.name ?? 'this user';
    this.post.author.isBlocked = true;
    this.post.isHidden = true;
    this.showMenu = false;
    this.toast.info(`You won’t see this post from ${name}.`, {
      label: 'Undo',
      run: () => {
        this.post!.author.isBlocked = false;
        this.restorePost();
      }
    });
  }

  reportPost() {
    if (!this.post) return;
    this.post.isReported = true;
    this.showMenu = false;
    this.toast.success('Thanks for reporting. We’ll take a look.');
  }

  async deletePost() {
    if (!this.isOwn) return;
    this.showMenu = false;
    this.confirmDelete = false;

    const { error } = await supabase.from('flurrs').delete().eq('flurr_id', this.flurrId).eq('poster_id', this.myId!);
    if (error) {
      console.error('delete error', error);
      this.toast.error('Couldn’t delete the post.');
      return;
    }

    this.isDeleted = true;
    this.toast.success('Post deleted.');
    this.deleted.emit(this.flurrId);
    this.feedEvents.flurrDeleted.next(this.flurrId);
  }

  /* ---------- text ---------- */

  formatHashtags(text?: string): string {
    if (!text) return '';
    const escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    return escaped.replace(/(^|\s)#([\p{L}\p{N}_-]+)/gu, '$1<span class="hashtag">#$2</span>');
  }

  /** Hashtags open Explore filtered by that tag, as an in-app navigation. */
  onTextClick(ev: Event) {
    const el = (ev.target as HTMLElement).closest('.hashtag') as HTMLElement | null;
    const tag = el?.textContent?.replace(/^#/, '').trim();
    if (!tag) return;
    ev.preventDefault();
    this.router.navigate(['/explore'], { queryParams: { tag } });
  }

  onImgError(ev: Event) {
    (ev.target as HTMLImageElement).src = this.defaultAvatar;
  }
}
