import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';

import { ContactsList } from '../../shared/components/contacts-list/contacts-list';
import { ChatView } from '../../shared/components/chat-view/chat-view';
import { NewMessageDialogComponent } from '../../shared/components/new-message-dialog/new-message-dialog';
import { MessagingService } from '../../core/services/messaging.service';
import { Contact } from '../../shared/model/messaging.models';

@Component({
  selector: 'app-messages',
  standalone: true,
  imports: [
    CommonModule,
    ContactsList,
    ChatView,
    NewMessageDialogComponent
  ],
  templateUrl: './messages.html',
  styleUrls: ['./messages.css']
})
export class Messages implements OnInit {
  selectedThread: Contact | null = null;
  contacts: Contact[] = [];
  loading = true;
  showNewMessageDialog = false;

  constructor(
    private messaging: MessagingService,
    private router: Router
  ) { }

  async ngOnInit() {
    const user = await this.messaging.getCurrentUser();
    console.log('CURRENT USER ID =', user?.id);

    try {
      this.contacts = await this.messaging.fetchConversations();
      console.log('Loaded contacts:', this.contacts);
    } catch (err) {
      console.error('Failed to load conversations', err);
      this.contacts = [];
    } finally {
      this.loading = false;
    }

    this.checkForAutoOpenConversation();
  }

  private checkForAutoOpenConversation() {
    try {
      const navigation = this.router.getCurrentNavigation();
      const state = navigation?.extras?.state || (window.history.state as any);

      if (state?.openConversation) {
        this.autoOpenConversation(state.openConversation);
      }
    } catch (err) {
      console.error('Error checking auto-open conversation:', err);
    }
  }

  private async autoOpenConversation(contactData: any) {
    try {
      let contact = this.contacts.find(c =>
        c.id === contactData.id ||
        c.conversationId === contactData.conversationId
      );

      if (!contact) {
        contact = {
          id: contactData.id,
          name: contactData.name,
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
    } catch (err) {
      console.error('Error auto-opening conversation:', err);
    }
  }

  async openConversation(contact: Contact) {
    if (!contact) {
      console.error('No contact provided');
      return;
    }

    let conversationId = contact.conversationId;

    if (!conversationId) {
      try {
        conversationId = await this.messaging.findOrCreateConversation(contact.id);
      } catch (err) {
        console.error('Could not create conversation', err);
        return;
      }
    }

    this.selectedThread = {
      ...contact,
      conversationId,
      unreadCount: 0
    };

    await this.messaging.markConversationAsRead(conversationId);
    this.clearUnreadCount(conversationId);

    console.log('Selected thread:', this.selectedThread);
  }

  openNewMessageDialog() {
    this.showNewMessageDialog = true;
  }

  closeNewMessageDialog() {
    this.showNewMessageDialog = false;
  }

  async onUserSelected(user: any) {
    this.closeNewMessageDialog();

    try {
      const existingContact = this.contacts.find(c => c.id === user.user_id);

      if (existingContact) {
        await this.openConversation(existingContact);
        return;
      }

      const conversationId = await this.messaging.findOrCreateConversation(user.user_id);
      const newContact: Contact = {
        id: user.user_id,
        name: user.full_name,
        avatar: user.avatar_img,
        conversationId,
        lastMessage: null,
        lastAt: null,
        unreadCount: 0,
        online: false
      };

      this.contacts = [newContact, ...this.contacts];
      await this.openConversation(newContact);
    } catch (err) {
      console.error('Error creating conversation:', err);
      alert('Failed to start conversation. Please try again.');
    }
  }

  private clearUnreadCount(conversationId: string) {
    this.contacts = this.contacts.map((contact) =>
      contact.conversationId === conversationId
        ? { ...contact, unreadCount: 0 }
        : contact
    );
  }
}
