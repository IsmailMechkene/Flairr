import { Component, EventEmitter, Output, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FriendsProfile } from '../../model/friends-profile.type';
import { Icon } from '../../ui/icon';

/** One person on the Friends page. `variab` is the tab: 0 requests, 1 suggestions, 2 followers, 3 following. */
@Component({
  selector: 'app-friend-request',
  standalone: true,
  imports: [RouterLink, Icon],
  templateUrl: './friend-request.html',
  styleUrl: './friend-request.css'
})
export class FriendRequest {
  info = input.required<FriendsProfile>();
  variab = input.required<number>();
  /** An action for this person is in flight. */
  busy = input(false);
  /** Set once a follow request was sent from Suggestions. */
  requested = input(false);

  @Output() message = new EventEmitter<void>();
  @Output() accept = new EventEmitter<void>();
  @Output() follow = new EventEmitter<void>();
  @Output() reject = new EventEmitter<void>();
  @Output() remove = new EventEmitter<void>();

  onImageError(event: Event) {
    (event.target as HTMLImageElement).src = 'assets/images/default-profile-picture.png';
  }

  onBannerError(event: Event) {
    (event.target as HTMLImageElement).src = 'assets/images/default-banner.svg';
  }
}
