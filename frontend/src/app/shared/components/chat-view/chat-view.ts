import {
  AfterViewChecked,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  inject
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { MessagingService } from '../../../core/services/messaging.service';
import { UserService } from '../../../core/services/user.service';
import { Contact, Message } from '../../model/messaging.models';
import { IMAGE_PREFIX, LIKE_MESSAGE, decodeSharedPost, imageUrl, isImageMessage, isLikeMessage, isPostMessage } from '../../utils/message-content';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';
import { ToastService } from '../../ui/toast';

interface Row {
  kind: 'day' | 'msg';
  key: string;
  label?: string;
  msg?: Message;
  /** First / last of a run of messages from the same sender. */
  first?: boolean;
  last?: boolean;
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

@Component({
  selector: 'app-chat-view',
  standalone: true,
  imports: [FormsModule, DatePipe, RouterLink, Icon, Skeleton],
  templateUrl: './chat-view.html',
  styleUrls: ['./chat-view.css']
})
export class ChatView implements OnChanges, AfterViewChecked, OnDestroy {
  private messaging = inject(MessagingService);
  private userService = inject(UserService);
  private toast = inject(ToastService);
  private cdr = inject(ChangeDetectorRef);

  @Input() thread: Contact | null = null;
  @Output() back = new EventEmitter<void>();
  @Output() sent = new EventEmitter<{ conversationId: string; content: string; at: string }>();

  @ViewChild('scrollContainer') scrollContainer?: ElementRef<HTMLDivElement>;
  @ViewChild('fileInput') fileInput?: ElementRef<HTMLInputElement>;
  @ViewChild('composer') composer?: ElementRef<HTMLTextAreaElement>;

  readonly fallback = 'assets/images/default-profile-picture.png';
  readonly isImage = isImageMessage;
  readonly imageUrl = imageUrl;
  readonly isPost = isPostMessage;
  readonly isLike = isLikeMessage;
  readonly sharedPost = decodeSharedPost;

  messages: Message[] = [];
  rows: Row[] = [];
  text = '';
  loading = true;
  uploading = false;
  preview: string | null = null;

  private convId?: string;
  private sub: Subscription | null = null;
  private shouldScrollToBottom = false;
  private loadSeq = 0;

  get myAvatar(): string {
    return this.userService.currentUser()?.avatarImg || this.fallback;
  }

  ngOnChanges(changes: SimpleChanges) {
    const prev = changes['thread']?.previousValue as Contact | null;
    const next = changes['thread']?.currentValue as Contact | null;
    // Same conversation re-emitted (e.g. unread reset): don't reload.
    if (changes['thread'] && prev?.conversationId !== next?.conversationId) this.loadForThread();
  }

  ngAfterViewChecked() {
    if (this.shouldScrollToBottom) {
      this.scrollToBottom();
      this.shouldScrollToBottom = false;
    }
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }

  private scrollToBottom(smooth = false) {
    const el = this.scrollContainer?.nativeElement;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }

  async loadForThread() {
    this.sub?.unsubscribe();
    this.sub = null;
    this.messages = [];
    this.rows = [];
    this.text = '';
    if (!this.thread) return;

    const seq = ++this.loadSeq;
    this.loading = true;

    try {
      this.convId = this.thread.conversationId ?? (await this.messaging.findOrCreateConversation(this.thread.id));
      const msgs = await this.messaging.fetchMessages(this.convId, 200);
      if (seq !== this.loadSeq) return;

      this.messages = msgs;
      this.rebuild();
      this.shouldScrollToBottom = true;
      this.messaging.markConversationAsRead(this.convId).catch(() => {});

      this.sub = this.messaging.observeMessages(this.convId).subscribe(m => this.handleIncomingMessage(m));
    } catch (err) {
      console.error('chat load error', err);
      this.toast.error('This conversation didn’t load.');
    } finally {
      if (seq === this.loadSeq) this.loading = false;
      setTimeout(() => this.composer?.nativeElement.focus());
    }
  }

  private handleIncomingMessage(m: Message) {
    if (this.messages.some(x => x.id === m.id)) return;
    // Our own message echoed back by realtime: the optimistic copy is already shown.
    if (m.from === 'me' && this.messages.some(x => x.id.startsWith('tmp-') && x.content === m.content)) return;

    this.messages = [...this.messages, m];
    this.rebuild();
    if (m.from === 'them' && this.convId) this.messaging.markConversationAsRead(this.convId).catch(() => {});

    const el = this.scrollContainer?.nativeElement;
    const nearBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    if (nearBottom) this.shouldScrollToBottom = true;
    this.cdr.detectChanges();
  }

  /** Day separators, and grouping of consecutive messages from one sender. */
  private rebuild() {
    const rows: Row[] = [];
    let lastDay = '';
    const msgs = this.messages;

    msgs.forEach((m, i) => {
      const d = new Date(m.created_at ?? Date.now());
      const day = d.toDateString();
      if (day !== lastDay) {
        rows.push({ kind: 'day', key: 'day-' + day, label: this.dayLabel(d) });
        lastDay = day;
      }

      const prev = msgs[i - 1];
      const next = msgs[i + 1];
      const sameAs = (o?: Message) =>
        !!o &&
        o.from === m.from &&
        new Date(o.created_at ?? 0).toDateString() === day &&
        Math.abs(new Date(o.created_at ?? 0).getTime() - d.getTime()) < 5 * 60_000;

      rows.push({ kind: 'msg', key: m.id, msg: m, first: !sameAs(prev), last: !sameAs(next) });
    });

    this.rows = rows;
  }

  private dayLabel(d: Date): string {
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric'
    });
  }

  /* ---------- sending ---------- */

  onComposerKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      this.send();
    }
  }

  send() {
    const payload = this.text.trim();
    if (!payload) return;
    this.text = '';
    this.deliver(payload);
  }

  sendLike() {
    this.deliver(LIKE_MESSAGE);
  }

  private async deliver(content: string) {
    if (!this.thread) return;

    const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const temp: Message = {
      id: tempId,
      content,
      created_at: new Date().toISOString(),
      from: 'me',
      avatar: this.myAvatar,
      authorName: 'You',
      conversation_id: this.convId,
      authorId: ''
    };

    this.messages = [...this.messages, temp];
    this.rebuild();
    this.shouldScrollToBottom = true;

    try {
      if (!this.convId) this.convId = await this.messaging.findOrCreateConversation(this.thread.id);
      const saved = await this.messaging.sendMessage(this.convId, content);
      // Realtime may already have added it; keep one copy.
      this.messages = this.messages.filter(m => m.id !== saved.id).map(m => (m.id === tempId ? saved : m));
      this.rebuild();
      this.sent.emit({ conversationId: this.convId, content, at: saved.created_at ?? temp.created_at! });
    } catch (err) {
      console.error('send error', err);
      this.messages = this.messages.filter(m => m.id !== tempId);
      this.rebuild();
      if (!isImageMessage(content) && !isLikeMessage(content)) this.text = content;
      this.toast.error('Message not sent. Try again.');
    }
  }

  /* ---------- photos ---------- */

  pickImage() {
    this.fileInput?.nativeElement.click();
  }

  async onFileChosen(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      this.toast.error('Only photos can be sent for now.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      this.toast.error('That photo is over 8 MB.');
      return;
    }

    this.uploading = true;
    this.preview = URL.createObjectURL(file);
    this.shouldScrollToBottom = true;
    try {
      const url = await this.messaging.uploadChatImage(file);
      await this.deliver(IMAGE_PREFIX + url);
    } catch (err) {
      console.error('upload error', err);
      this.toast.error('The photo couldn’t be uploaded.');
    } finally {
      if (this.preview) URL.revokeObjectURL(this.preview);
      this.preview = null;
      this.uploading = false;
    }
  }

  async unsend(m: Message) {
    if (m.id.startsWith('tmp-')) return;
    const before = this.messages;
    this.messages = this.messages.filter(x => x.id !== m.id);
    this.rebuild();
    try {
      await this.messaging.deleteMessage(m.id);
    } catch (err) {
      console.error('unsend error', err);
      this.messages = before;
      this.rebuild();
      this.toast.error('Couldn’t unsend that message.');
    }
  }

  openImage(url: string) {
    window.open(url, '_blank', 'noopener');
  }

  onImgError(ev: Event) {
    (ev.target as HTMLImageElement).src = this.fallback;
  }
}
