import { Component, Input } from '@angular/core';
import { Contact } from '../../model/messaging.models';
import { TimeAgoPipe } from '../../pipes/time-ago.pipe';
import { messagePreview } from '../../utils/message-content';

/** One conversation row: avatar, name, last message, time, unread count. */
@Component({
  selector: 'app-message-component',
  standalone: true,
  imports: [TimeAgoPipe],
  templateUrl: './message-component.html',
  styleUrls: ['./message-component.css']
})
export class MessageComponent {
  @Input() contact!: Contact;

  readonly fallback = 'assets/images/default-profile-picture.png';

  get preview(): string {
    return messagePreview(this.contact.lastMessage) || 'No messages yet';
  }

  onImgError(ev: Event) {
    (ev.target as HTMLImageElement).src = this.fallback;
  }
}
