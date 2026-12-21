import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { ComposerDialog } from '../composer-dialog/composer-dialog';
import { flairrDialog } from '../../ui/dialog-config';
import { JourneyCreationCardDialog } from '../journey-creation-card/journey-creation-card';
import { UserService } from '../../../core/services/user.service';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'app-flurr-creation-card',
  standalone: true,
  templateUrl: './flurr-creation-card.html',
  styleUrls: ['./flurr-creation-card.css'],
  imports: [MatDialogModule, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FlurrCreationCard {
  readonly dialog = inject(MatDialog);
  user = inject(UserService).currentUser;
  firstName = computed(() => (this.user()?.fullName || '').split(' ')[0]);

  openFlurrCreationDialog(): void {
    this.dialog.open(ComposerDialog, flairrDialog(600));
  }

  openJourneyDialog(): void {
    this.dialog.open(JourneyCreationCardDialog, flairrDialog(460));
  }
}
