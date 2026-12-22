import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { ContactsList } from '../../shared/components/contacts-list/contacts-list';
import { ChatView } from '../../shared/components/chat-view/chat-view';
import { NewMessageDialogComponent } from '../../shared/components/new-message-dialog/new-message-dialog';
import { MessagingService } from '../../core/services/messaging.service';
import { NotificationsService } from '../../core/services/notifications.service';
import { Contact } from '../../shared/model/messaging.models';
import { Icon } from '../../shared/ui/icon';
import { ToastService } from '../../shared/ui/toast';

@Component({
  selector: 'app-messages',
  standalone: true,
  imports: [ContactsList, ChatView, NewMessageDialogComponent, Icon],
  templateUrl: './messages.html',
  styleUrls: ['./messages.css']
})
export class Messages implements OnInit {
  private messaging = inject(MessagingService);
  private notifications = inject(NotificationsService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  selectedThread: Contact | null = null;
  contacts: Contact[] = [];
  loading = true;
  showNewMessageDialog = false;

  async ngOnInit() {
    // This page is kept alive between visits: a later "Message" click from a
    // profile lands here through NavigationEnd, not ngOnInit.
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd && e.urlAfterRedirects.startsWith('/messages')),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => !this.loading && this.checkForAutoOpenConversation());

    await this.loadContacts();
    this.checkForAutoOpenConversation();
  }

  async loadContacts() {
    this.loading = true;
    try {
      this.contacts = await this.messaging.fetchConversations();
    } catch (err) {
      console.error('Failed to load conversations', err);
      this.contacts = [];
      this.toast.error('Your conversations didn’t load.');
    } finally {
      this.loading = false;
    }
  }

  /**
   * Profile and Friends open a chat by navigating here with history state
   * { openConversation }.
   */
  private checkForAutoOpenConversation() {
    const state = typeof window !== 'undefined' ? (window.history.state as any) : null;
    if (!state?.openConversation) return;

    const data = state.openConversation;
    // Consume it so Back or a refresh doesn't reopen it.
    window.history.replaceState({ ...state, openConversation: undefined }, '');
    this.autoOpenConversation(data);
  }

  private async autoOpenConversation(contactData: any) {
    let contact = this.contacts.find(
      c => c.id === contactData.id || (contactData.conversationId && c.conversationId === contactData.conversationId)
    );

    if (!contact) {
      contact = {
        id: contactData.id,
        name: contactData.name ?? 'Conversation',
        avatar: contactData.avatar,
        conversationId: contactData.conversationId,
        lastMessage: null,
        lastAt: null,
        unreadCount: 0,
        online: false
      };
      this.contacts = [contact, ...this.contacts];
    }

    await this.openConversation(contact);
  }

  async openConversation(contact: Contact) {
    if (!contact) return;

    let conversationId = contact.conversationId;
    if (!conversationId) {
      try {
        conversationId = await this.messaging.findOrCreateConversation(contact.id);
      } catch (err) {
        console.error('Could not create conversation', err);
        this.toast.error('Couldn’t open the conversation.');
        return;
      }
    }

    this.selectedThread = { ...contact, conversationId, unreadCount: 0 };
    this.contacts = this.contacts.map(c => (c.conversationId === conversationId ? { ...c, unreadCount: 0 } : c));
    this.messaging.markConversationAsRead(conversationId).catch(() => {});
    this.notifications.setActiveChat(contact.id);
    this.notifications.markMessagesReadFrom(contact.id);
  }

  closeThread() {
    this.selectedThread = null;
    this.notifications.setActiveChat(null);
  }

  /** Keep the list preview in step with what was just sent in the open chat. */
  onSent(e: { conversationId: string; content: string; at: string }) {
    const idx = this.contacts.findIndex(c => c.conversationId === e.conversationId);
    if (idx === -1) return;
    const updated = { ...this.contacts[idx], lastMessage: e.content, lastAt: e.at };
    this.contacts = [updated, ...this.contacts.filter((_, i) => i !== idx)];
  }

  openNewMessageDialog() {
    this.showNewMessageDialog = true;
  }

  closeNewMessageDialog() {
    this.showNewMessageDialog = false;
  }

  async onUserSelected(user: any) {
    this.closeNewMessageDialog();

    const existing = this.contacts.find(c => c.id === user.user_id);
    if (existing) {
      await this.openConversation(existing);
      return;
    }

    try {
      const conversationId = await this.messaging.findOrCreateConversation(user.user_id);
      const contact: Contact = {
        id: user.user_id,
        name: user.full_name,
        avatar: user.avatar_img,
        conversationId,
        lastMessage: null,
        lastAt: null,
        unreadCount: 0,
        online: false
      };
      this.contacts = [contact, ...this.contacts];
      await this.openConversation(contact);
    } catch (err) {
      console.error('Error creating conversation:', err);
      this.toast.error('Couldn’t start the conversation. Try again.');
    }
  }
}
