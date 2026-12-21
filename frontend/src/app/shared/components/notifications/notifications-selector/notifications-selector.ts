import { Component, input, output } from '@angular/core';

export type NotificationFilter = 'all' | 'unread' | 'read';

@Component({
  selector: 'app-notifications-selector',
  imports: [],
  templateUrl: './notifications-selector.html',
  styleUrl: './notifications-selector.css'
})
export class NotificationsSelector {
  mode = input<NotificationFilter>('all');
  counts = input<Record<NotificationFilter, number>>({ all: 0, unread: 0, read: 0 });
  modeSignal = output<NotificationFilter>();

  readonly options: { key: NotificationFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'unread', label: 'Unread' },
    { key: 'read', label: 'Read' }
  ];

  changeMode(mode: NotificationFilter) {
    if (this.mode() !== mode) this.modeSignal.emit(mode);
  }
}
