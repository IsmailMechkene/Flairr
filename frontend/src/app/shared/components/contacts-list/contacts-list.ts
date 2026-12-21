import { ChangeDetectorRef, Component, EventEmitter, Input, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { MessageComponent } from '../message-component/message-component';
import { MessagingService } from '../../../core/services/messaging.service';
import { Contact } from '../../model/messaging.models';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';

@Component({
  selector: 'app-contacts-list',
  standalone: true,
  imports: [FormsModule, MessageComponent, Icon, Skeleton],
  templateUrl: './contacts-list.html',
  styleUrls: ['./contacts-list.css']
})
export class ContactsList implements OnInit, OnDestroy {
  private messagingService = inject(MessagingService);
  private cdr = inject(ChangeDetectorRef);

  @Input() contacts: Contact[] | null = null;
  @Input() loading = false;
  /** Conversation id of the open chat. */
  @Input() selectedId: string | null = null;
  @Output() openThread = new EventEmitter<Contact>();
  @Output() newMessage = new EventEmitter<void>();

  selectedFilter: 'All' | 'Unread' = 'All';
  query = '';

  private sub: Subscription | null = null;

  ngOnInit(): void {
    // Live previews: new messages move a conversation to the top.
    this.sub = this.messagingService.contactUpdates.subscribe(({ conversationId, update }) =>
      this.handleContactUpdate(conversationId, update)
    );
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  private async handleContactUpdate(conversationId: string, update: Partial<Contact>) {
    if (!this.contacts) return;
    const idx = this.contacts.findIndex(c => c.conversationId === conversationId);

    if (idx === -1) {
      this.contacts = await this.messagingService.fetchConversations();
      this.cdr.markForCheck();
      return;
    }

    const old = this.contacts[idx];
    const next: Contact = {
      ...old,
      lastMessage: update.lastMessage !== undefined ? update.lastMessage : old.lastMessage,
      lastAt: update.lastAt !== undefined ? update.lastAt : old.lastAt,
      unreadCount:
        conversationId === this.selectedId
          ? 0
          : await this.messagingService.getUnreadCount(conversationId).catch(() => old.unreadCount ?? 0)
    };

    this.contacts = [next, ...this.contacts.filter((_, i) => i !== idx)];
    this.cdr.markForCheck();
  }

  get unreadTotal(): number {
    return (this.contacts ?? []).filter(c => (c.unreadCount || 0) > 0).length;
  }

  get filteredContacts(): Contact[] {
    let list = this.contacts ?? [];
    if (this.selectedFilter === 'Unread') list = list.filter(c => (c.unreadCount || 0) > 0);

    const q = this.query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        c => (c.name || '').toLowerCase().includes(q) || (c.lastMessage || '').toLowerCase().includes(q)
      );
    }

    return list.slice().sort((a, b) => {
      const ta = a.lastAt ? new Date(a.lastAt).getTime() : 0;
      const tb = b.lastAt ? new Date(b.lastAt).getTime() : 0;
      return tb - ta;
    });
  }

  selectContact(c: Contact) {
    this.openThread.emit(c);
  }

  trackById(c: Contact) {
    return c.conversationId ?? c.id;
  }

  focusNext() {
    this.step(1);
  }

  focusPrev() {
    this.step(-1);
  }

  private step(dir: 1 | -1) {
    const list = this.filteredContacts;
    if (!list.length) return;
    const idx = list.findIndex(c => c.conversationId === this.selectedId);
    const next = list[Math.max(0, Math.min(list.length - 1, idx + dir))];
    if (next) this.selectContact(next);
  }
}
