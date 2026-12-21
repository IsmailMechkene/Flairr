import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { supabase } from '../../../core/supabase/supabase.client';
import { MessagingService } from '../../../core/services/messaging.service';
import { encodeSharedPost, SharedPost } from '../../utils/message-content';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';
import { ToastService } from '../../ui/toast';

export interface ShareDialogData extends SharedPost {}

interface Person {
  id: string;
  name: string;
  avatar: string | null;
}

const MAX_RECIPIENTS = 10;

/** Share a post: copy its link, use the system share sheet, or send it to people in Messages. */
@Component({
  selector: 'app-share-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, Icon, Skeleton],
  templateUrl: './share-dialog.html',
  styleUrls: ['./share-dialog.css']
})
export class ShareDialog implements OnInit {
  private dialogRef = inject(MatDialogRef<ShareDialog>);
  private messaging = inject(MessagingService);
  private toast = inject(ToastService);
  readonly data: ShareDialogData = inject(MAT_DIALOG_DATA);

  readonly fallback = 'assets/images/default-profile-picture.png';
  readonly link = `${typeof window !== 'undefined' ? window.location.origin : ''}/flurr/${this.data.id}`;
  readonly canNativeShare = typeof navigator !== 'undefined' && !!(navigator as any).share;

  people: Person[] = [];
  results: Person[] = [];
  selected = new Map<string, Person>();
  query = '';
  note = '';
  loading = true;
  searching = false;
  sending = false;
  copied = false;

  private me: string | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  get shown(): Person[] {
    return this.query.trim() ? this.results : this.people;
  }

  async ngOnInit() {
    const { data } = await supabase.auth.getSession();
    this.me = data.session?.user?.id ?? null;

    // Recent conversations first, then people I follow.
    const seen = new Set<string>();
    const add = (p: Person) => {
      if (!p.id || p.id === this.me || seen.has(p.id)) return;
      seen.add(p.id);
      this.people.push(p);
    };

    try {
      const [contacts, following] = await Promise.all([
        this.messaging.fetchConversations().catch(() => []),
        this.me
          ? supabase
              .from('request_follow')
              .select('requested:users!fk_request_follow_requested(user_id, full_name, avatar_img)')
              .eq('requester_id', this.me)
              .eq('status', 'accepted')
              .limit(30)
          : Promise.resolve({ data: [] as any[] })
      ]);

      contacts.forEach(c => add({ id: c.id, name: c.name, avatar: c.avatar ?? null }));
      ((following as any).data ?? []).forEach((r: any) => {
        const u = Array.isArray(r.requested) ? r.requested[0] : r.requested;
        if (u) add({ id: u.user_id, name: u.full_name || 'Unknown', avatar: u.avatar_img });
      });
    } finally {
      this.loading = false;
    }
  }

  onSearch() {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    const q = this.query.trim().replace(/[%_,()*\\]/g, ' ').trim();
    if (!q) {
      this.results = [];
      this.searching = false;
      return;
    }
    this.searching = true;
    this.searchTimer = setTimeout(async () => {
      let req = supabase.from('users').select('user_id, full_name, avatar_img').ilike('full_name', `%${q}%`).limit(12);
      if (this.me) req = req.neq('user_id', this.me);
      const { data } = await req;
      this.results = (data ?? []).map((u: any) => ({ id: u.user_id, name: u.full_name || 'Unknown', avatar: u.avatar_img }));
      this.searching = false;
    }, 220);
  }

  toggle(p: Person) {
    if (this.selected.has(p.id)) {
      this.selected.delete(p.id);
    } else if (this.selected.size < MAX_RECIPIENTS) {
      this.selected.set(p.id, p);
    } else {
      this.toast.info(`You can send to up to ${MAX_RECIPIENTS} people at once.`);
    }
  }

  async copyLink() {
    try {
      await navigator.clipboard.writeText(this.link);
      this.copied = true;
      setTimeout(() => (this.copied = false), 2000);
    } catch {
      this.toast.error('Couldn’t copy the link.');
    }
  }

  async nativeShare() {
    try {
      await (navigator as any).share({ title: `${this.data.author} on Flairr`, text: this.data.excerpt, url: this.link });
    } catch {
      /* closed the sheet */
    }
  }

  async send() {
    if (!this.selected.size || this.sending) return;
    this.sending = true;

    const payload = encodeSharedPost(this.data);
    const note = this.note.trim();
    let sent = 0;

    for (const p of this.selected.values()) {
      try {
        const conv = await this.messaging.findOrCreateConversation(p.id);
        await this.messaging.sendMessage(conv, payload);
        if (note) await this.messaging.sendMessage(conv, note);
        sent++;
      } catch (err) {
        console.error('share send error', err);
      }
    }

    this.sending = false;
    if (sent === this.selected.size) {
      const first = [...this.selected.values()][0].name.split(' ')[0];
      this.toast.success(sent === 1 ? `Sent to ${first}.` : `Sent to ${sent} people.`);
      this.dialogRef.close(true);
    } else if (sent > 0) {
      this.toast.error(`Sent to ${sent} of ${this.selected.size}. Some didn’t go through.`);
      this.dialogRef.close(true);
    } else {
      this.toast.error('The post couldn’t be sent. Try again.');
    }
  }

  close() {
    this.dialogRef.close();
  }

  onImgError(ev: Event) {
    (ev.target as HTMLImageElement).src = this.fallback;
  }
}
