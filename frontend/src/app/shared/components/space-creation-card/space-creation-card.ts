import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { supabase } from '../../../core/supabase/supabase.client';
import { UserService } from '../../../core/services/user.service';
import { SpacesService } from '../../../core/services/spaces.service';
import { Icon } from '../../ui/icon';
import { ToastService } from '../../ui/toast';

const MAX_NAME = 50;
const MAX_BIO = 280;

/** Create a space: name, description, optional icon; opens it when done. */
@Component({
  selector: 'app-space-creation-card-dialog',
  standalone: true,
  templateUrl: './space-creation-card-dialog.html',
  styleUrls: ['./space-creation-card.css'],
  imports: [FormsModule, MatDialogModule, Icon]
})
export class SpaceCreationCardDialog implements AfterViewInit, OnDestroy {
  private dialogRef = inject(MatDialogRef<SpaceCreationCardDialog, string>);
  private spacesService = inject(SpacesService);
  private router = inject(Router);
  private toast = inject(ToastService);
  user = inject(UserService).currentUser;

  @ViewChild('nameInput') nameInput?: ElementRef<HTMLInputElement>;
  @ViewChild('iconInput') iconInput?: ElementRef<HTMLInputElement>;

  readonly maxName = MAX_NAME;
  readonly maxBio = MAX_BIO;

  name = '';
  bio = '';
  iconFile: File | null = null;
  iconPreview: string | null = null;
  saving = false;
  error = '';

  get initial(): string {
    return (this.name.trim()[0] || 'S').toUpperCase();
  }

  get canSave(): boolean {
    return !!this.name.trim() && this.name.length <= MAX_NAME && this.bio.length <= MAX_BIO && !this.saving;
  }

  ngAfterViewInit() {
    setTimeout(() => this.nameInput?.nativeElement.focus(), 60);
  }

  ngOnDestroy() {
    if (this.iconPreview) URL.revokeObjectURL(this.iconPreview);
  }

  pickIcon() {
    this.iconInput?.nativeElement.click();
  }

  onIconChosen(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
      this.toast.error('Pick an image under 5 MB.');
      return;
    }
    if (this.iconPreview) URL.revokeObjectURL(this.iconPreview);
    this.iconFile = file;
    this.iconPreview = URL.createObjectURL(file);
  }

  /** Space icons live in profile-images, named "<owner uid>-..." per its insert policy. */
  private async uploadIcon(file: File): Promise<string | null> {
    const { data } = await supabase.auth.getSession();
    const uid = data.session?.user?.id;
    if (!uid) return null;
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `spaces/${uid}-space-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('profile-images').upload(path, file, { upsert: false, contentType: file.type });
    if (error) throw error;
    return supabase.storage.from('profile-images').getPublicUrl(path).data.publicUrl;
  }

  async save() {
    if (!this.canSave) return;
    this.saving = true;
    this.error = '';

    try {
      const spaceId: string = await this.spacesService.insertSpace(this.name.trim(), this.bio.trim());

      if (this.iconFile) {
        try {
          const url = await this.uploadIcon(this.iconFile);
          if (url) await supabase.from('spaces').update({ avatar_img: url }).eq('space_id', spaceId);
        } catch (err) {
          console.warn('space icon upload failed', err);
          this.toast.error('The space was created, but its icon didn’t upload.');
        }
      }

      this.toast.success(`“${this.name.trim()}” is ready. Invite people to join!`);
      this.dialogRef.close(spaceId);
      this.router.navigate(['/spaces', spaceId]);
    } catch (err) {
      console.error('create space error', err);
      this.error = 'The space couldn’t be created. Try again.';
      this.saving = false;
    }
  }

  close() {
    if (!this.saving) this.dialogRef.close();
  }
}
