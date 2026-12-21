import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Icon } from '../../ui/icon';

export interface FriendsTab {
  key: number;
  name: string;
  icon: string;
  slug: 'requests' | 'suggestions' | 'followers' | 'following';
}

export const FRIENDS_TABS: FriendsTab[] = [
  { key: 0, name: 'Requests', icon: 'user-plus', slug: 'requests' },
  { key: 1, name: 'Suggestions', icon: 'user-search', slug: 'suggestions' },
  { key: 2, name: 'Followers', icon: 'user-check', slug: 'followers' },
  { key: 3, name: 'Following', icon: 'user-heart', slug: 'following' }
];

@Component({
  selector: 'app-friends-options',
  standalone: true,
  imports: [Icon],
  templateUrl: './friends-options.html',
  styleUrl: './friends-options.css'
})
export class FriendsOptions {
  readonly tabs = FRIENDS_TABS;

  @Input() active = 0;
  /** Item count per tab key. */
  @Input() counts: Record<number, number> = {};
  @Output() selectedOption = new EventEmitter<{ key: number; name: string }>();

  select(t: FriendsTab) {
    this.selectedOption.emit({ key: t.key, name: t.name });
  }
}
