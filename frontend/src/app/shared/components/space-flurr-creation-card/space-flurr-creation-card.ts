import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { UserService } from '../../../core/services/user.service';
import { ComposerDialog, ComposerData } from '../composer-dialog/composer-dialog';
import { flairrDialog } from '../../ui/dialog-config';
import { Icon } from '../../ui/icon';

/** "Share something with this space" box at the top of a space page. */
@Component({
  selector: 'app-space-flurr-creation-card',
  standalone: true,
  templateUrl: './space-flurr-creation-card.html',
  styleUrls: ['./space-flurr-creation-card.css'],
  imports: [MatDialogModule, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpaceFlurrCreationCard {
  private dialog = inject(MatDialog);
  user = inject(UserService).currentUser;

  @Input() currentSpaceID!: string;
  @Input() spaceName = '';

  openSpaceFlurrCreationDialog(): void {
    this.dialog.open(ComposerDialog, flairrDialog<ComposerData>(600, { spaceId: this.currentSpaceID, spaceName: this.spaceName }));
  }
}
