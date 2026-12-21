import { Component, ElementRef, EventEmitter, HostListener, OnInit, Output, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { supabase } from '../../../core/supabase/supabase.client';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';

interface UserSearchResult {
  user_id: string;
  full_name: string;
  avatar_img: string | null;
  email?: string;
}

@Component({
  selector: 'app-new-message-dialog',
  standalone: true,
  imports: [FormsModule, Icon, Skeleton],
  templateUrl: './new-message-dialog.html',
  styleUrls: ['./new-message-dialog.css']
})
export class NewMessageDialogComponent implements OnInit {
  @Output() userSelected = new EventEmitter<UserSearchResult>();
  @Output() closed = new EventEmitter<void>();
  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;

  readonly fallback = 'assets/images/default-profile-picture.png';

  searchQuery = '';
  searchResults: UserSearchResult[] = [];
  following: UserSearchResult[] = [];
  loading = false;
  loadingFollowing = true;

  private searchTimeout: ReturnType<typeof setTimeout> | null = null;
  private searchSeq = 0;
  private me: string | null = null;

  async ngOnInit() {
    setTimeout(() => this.searchInput?.nativeElement.focus(), 80);

    const { data } = await supabase.auth.getSession();
    this.me = data.session?.user?.id ?? null;
    if (!this.me) {
      this.loadingFollowing = false;
      return;
    }

    // People I follow, so a chat is one tap away without typing.
    const { data: rows } = await supabase
      .from('request_follow')
      .select('requested:users!fk_request_follow_requested(user_id, full_name, avatar_img, email)')
      .eq('requester_id', this.me)
      .eq('status', 'accepted')
      .limit(30);

    this.following = (rows ?? [])
      .map((r: any) => (Array.isArray(r.requested) ? r.requested[0] : r.requested))
      .filter(Boolean);
    this.loadingFollowing = false;
  }

  onSearchInput() {
    if (this.searchTimeout) clearTimeout(this.searchTimeout);
    if (!this.searchQuery.trim()) {
      this.searchResults = [];
      this.loading = false;
      return;
    }
    this.loading = true;
    this.searchTimeout = setTimeout(() => this.searchUsers(), 250);
  }

  async searchUsers() {
    // PostgREST filter syntax: commas, parentheses and wildcards would break the or() clause.
    const query = this.searchQuery.trim().replace(/[%_,()*\\]/g, ' ').trim();
    if (!query) {
      this.loading = false;
      return;
    }

    const seq = ++this.searchSeq;
    try {
      let q = supabase
        .from('users')
        .select('user_id, full_name, avatar_img, email')
        .or(`full_name.ilike.%${query}%,email.ilike.%${query}%`)
        .limit(10);
      if (this.me) q = q.neq('user_id', this.me);

      const { data, error } = await q;
      if (error) throw error;
      if (seq === this.searchSeq) this.searchResults = data || [];
    } catch (err) {
      console.error('Error searching users:', err);
      if (seq === this.searchSeq) this.searchResults = [];
    } finally {
      if (seq === this.searchSeq) this.loading = false;
    }
  }

  selectUser(user: UserSearchResult) {
    this.userSelected.emit(user);
  }

  @HostListener('document:keydown.escape')
  close() {
    this.closed.emit();
  }

  onOverlayClick(event: MouseEvent) {
    if (event.target === event.currentTarget) this.close();
  }

  onImgError(ev: Event) {
    (ev.target as HTMLImageElement).src = this.fallback;
  }
}
