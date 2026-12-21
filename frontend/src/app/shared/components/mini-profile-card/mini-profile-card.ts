import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UserService } from '../../../core/services/user.service';
import { Skeleton } from '../../ui/skeleton';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'app-mini-profile-card',
  standalone: true,
  imports: [RouterLink, Skeleton, Icon],
  templateUrl: './mini-profile-card.html',
  styleUrls: ['./mini-profile-card.css']
})
export class MiniProfileCard {
  userService = inject(UserService);
  user = this.userService.currentUser;

  handle = computed(() => {
    const email = this.user()?.email ?? '';
    return email ? email.split('@')[0] : '';
  });

  flurrs = computed(() => this.format(this.user()?.flurrs?.length));
  followers = computed(() => this.format(this.user()?.followers?.length));
  following = computed(() => this.format(this.user()?.following?.length));

  private format(count: number | undefined | null): string {
    const c = count ?? 0;
    if (c >= 1_000_000) return (c / 1_000_000).toFixed(1) + 'M';
    if (c >= 1_000) return (c / 1_000).toFixed(1) + 'K';
    return String(c);
  }
}
