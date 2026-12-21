import { AfterViewInit, Component, ElementRef, Inject, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { CommentTree } from '../comment-tree/comment-tree';
import { CommentNode } from '../comment-tree/comment-node';
import { supabase } from '../../../../core/supabase/supabase.client';
import { UserService } from '../../../../core/services/user.service';
import { addRootComment, loadCommentThread } from '../../../utils/comment-thread';
import { Icon } from '../../../ui/icon';
import { Skeleton } from '../../../ui/skeleton';
import { ToastService } from '../../../ui/toast';

export interface CommentDialogData {
  flurrId: string;
  posterId?: string | null;
  authorName?: string;
  currentUser?: { name: string; avatarUrl: string | null } | null;
}

export interface CommentDialogResult {
  comments: CommentNode[];
  total: number;
}

@Component({
  selector: 'comment-pop-up',
  standalone: true,
  imports: [FormsModule, MatDialogModule, CommentTree, Icon, Skeleton],
  templateUrl: './comment-pop-up.html',
  styleUrls: ['./comment-pop-up.css']
})
export class CommentPopUp implements OnInit, AfterViewInit {
  private userService = inject(UserService);
  private toast = inject(ToastService);

  @ViewChild('list') list?: ElementRef<HTMLElement>;
  @ViewChild('composer') composer?: ElementRef<HTMLTextAreaElement>;

  comments: CommentNode[] = [];
  total = 0;
  loading = true;
  failed = false;
  sending = false;
  text = '';

  readonly fallback = 'assets/images/default-profile-picture.png';

  constructor(
    private dialogRef: MatDialogRef<CommentPopUp, CommentDialogResult>,
    @Inject(MAT_DIALOG_DATA) public data: CommentDialogData
  ) {
    // Opened with disableClose, so backdrop and Escape come through here and
    // still report the latest thread back to the post card.
    dialogRef.backdropClick().subscribe(() => this.close());
    dialogRef.keydownEvents().subscribe(e => {
      if (e.key === 'Escape') this.close();
    });
  }

  get myAvatar(): string {
    return this.userService.currentUser()?.avatarImg || this.data.currentUser?.avatarUrl || this.fallback;
  }

  async ngOnInit() {
    await this.load();
  }

  ngAfterViewInit() {
    setTimeout(() => this.composer?.nativeElement.focus(), 120);
  }

  async load() {
    this.loading = true;
    this.failed = false;
    try {
      const { roots, total } = await loadCommentThread(this.data.flurrId);
      this.comments = roots;
      this.total = total;
    } catch (err) {
      console.error('load comments error', err);
      this.failed = true;
    } finally {
      this.loading = false;
    }
  }

  onKeydown(e: KeyboardEvent) {
    // Enter sends, Shift+Enter adds a new line.
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      this.send();
    }
  }

  async send() {
    const content = this.text.trim();
    if (!content || this.sending) return;

    const uid =
      this.userService.currentUser()?.userID ??
      (await supabase.auth.getSession()).data.session?.user?.id;
    if (!uid) {
      this.toast.error('Sign in to comment.');
      return;
    }

    this.sending = true;
    try {
      const node = await addRootComment(this.data.flurrId, uid, content, this.data.posterId);
      this.comments = [...this.comments, node];
      this.total++;
      this.text = '';
      setTimeout(() => {
        const el = this.list?.nativeElement;
        if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      });
    } catch (err) {
      console.error('add comment error', err);
      this.toast.error('Your comment couldn’t be posted. Try again.');
    } finally {
      this.sending = false;
    }
  }

  onReplyAdded(n: number) {
    this.total += n;
  }

  close() {
    this.dialogRef.close({ comments: this.comments, total: this.total });
  }
}
