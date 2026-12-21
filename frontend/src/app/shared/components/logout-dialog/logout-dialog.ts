import { Component, inject } from '@angular/core';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { UserService } from '../../../core/services/user.service';
import { Icon } from '../../ui/icon';

/** Confirms logging out. Closes with true to log out. */
@Component({
  selector: 'app-logout-dialog',
  imports: [MatDialogModule, Icon],
  templateUrl: './logout-dialog.html',
  styleUrl: './logout-dialog.css'
})
export class LogoutDialog {
  private dialogRef = inject(MatDialogRef<LogoutDialog, boolean>);
  user = inject(UserService).currentUser;
  leaving = false;

  readonly fallback = 'assets/images/default-profile-picture.png';

  get firstName(): string {
    return (this.user()?.fullName || '').split(' ')[0];
  }

  confirm() {
    this.leaving = true;
    this.dialogRef.close(true);
  }

  stay() {
    this.dialogRef.close(false);
  }
}
