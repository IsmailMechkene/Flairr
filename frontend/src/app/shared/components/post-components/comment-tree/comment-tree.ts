import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { supabase } from '../../../../core/supabase/supabase.client';
import { UserService } from '../../../../core/services/user.service';
import { TimeAgoPipe } from '../../../pipes/time-ago.pipe';
import { Icon } from '../../../ui/icon';
import { ToastService } from '../../../ui/toast';
import { addReply } from '../../../utils/comment-thread';
import { CommentNode } from './comment-node';

export { CommentNode };

@Component({
  selector: 'comment-tree',
  standalone: true,
  imports: [FormsModule, RouterLink, TimeAgoPipe, Icon],
  templateUrl: './comment-tree.html',
  styleUrls: ['./comment-tree.css']
})
export class CommentTree {
  private userService = inject(UserService);
  private toast = inject(ToastService);

  @Input() comments: CommentNode[] = [];
  @Input() currentUser?: { name: string; avatarUrl: string | null } | null;
  @Input() flurrId?: string;
  @Input() depth = 0;
  /** Newest first (the card preview) instead of oldest first (the full thread). */
  @Input() newestFirst = false;
  @Output() commentAdded = new EventEmitter<number>();
  /** A comment at this level was deleted. */
  @Output() commentRemoved = new EventEmitter<CommentNode>();

  readonly fallback = 'assets/images/default-profile-picture.png';

  get ordered(): CommentNode[] {
    return this.newestFirst ? this.comments.slice().reverse() : this.comments;
  }

  get myAvatar(): string {
    return this.userService.currentUser()?.avatarImg || this.currentUser?.avatarUrl || this.fallback;
  }

  toggleReply(c: CommentNode) {
    c.isOpen = !c.isOpen;
  }

  async sendReply(c: CommentNode) {
    const draft = (c.replyText || '').trim();
    if (!draft || c.sending) return;

    const uid =
      this.userService.currentUser()?.userID ??
      (await supabase.auth.getSession()).data.session?.user?.id;
    if (!uid) {
      this.toast.error('Sign in to reply.');
      return;
    }

    c.sending = true;
    try {
      const reply = await addReply(c, uid, draft, this.flurrId);
      c.addAnwser(reply);
      c.replyText = '';
      c.isOpen = false;
      c.showReplies = true;
      this.commentAdded.emit(1);
    } catch (err) {
      console.error('reply error', err);
      this.toast.error('Your reply couldn’t be posted. Try again.');
    } finally {
      c.sending = false;
    }
  }

  isMine(c: CommentNode): boolean {
    const me = this.userService.currentUser()?.userID;
    return !!me && !!c.userId && c.userId === me;
  }

  /** Deletes my comment; its replies go with it (ON DELETE CASCADE). */
  async deleteComment(c: CommentNode) {
    if (!c.id || !this.isMine(c)) return;
    if (!confirm(c.anwsers.length ? 'Delete this comment and its replies?' : 'Delete this comment?')) return;

    const { error } = await supabase.from('comments').delete().eq('comment_id', c.id).eq('user_id', c.userId!);
    if (error) {
      this.toast.error('Couldn’t delete the comment.');
      return;
    }

    const idx = this.comments.indexOf(c);
    if (idx !== -1) this.comments.splice(idx, 1);
    this.commentRemoved.emit(c);
    this.commentAdded.emit(-(1 + c.replyCount));
    this.toast.info('Comment deleted.');
  }

  onChildAdded(n: number) {
    this.commentAdded.emit(n);
  }

  onImgError(ev: Event) {
    (ev.target as HTMLImageElement).src = this.fallback;
  }
}
