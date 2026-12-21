import { AfterViewInit, Component, ElementRef, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { JourneysService } from '../../../core/services/journeys.service';
import { FeedEventsService } from '../../../core/services/feed-events.service';
import { Icon } from '../../ui/icon';
import { ToastService } from '../../ui/toast';

export interface JourneyDialogData {
  /** Present when editing an existing journey. */
  journey?: { journey_id: string; journey_name: string };
}

export type JourneyDialogResult =
  | { action: 'created'; journeyId: string; name: string }
  | { action: 'renamed'; journeyId: string; name: string }
  | { action: 'deleted'; journeyId: string };

const SUGGESTIONS = ['Learning Angular', '100 days of code', 'Marathon training', 'My first app', 'Photography'];
const MAX_NAME = 60;

/** Create a journey, or rename / delete an existing one. */
@Component({
  selector: 'app-journey-creation-card-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, Icon],
  templateUrl: './journey-creation-card-dialog.html',
  styleUrls: ['./journey-creation-card.css']
})
export class JourneyCreationCardDialog implements AfterViewInit {
  private journeysService = inject(JourneysService);
  private feedEvents = inject(FeedEventsService);
  private toast = inject(ToastService);
  readonly dialogRef = inject(MatDialogRef<JourneyCreationCardDialog, JourneyDialogResult>);
  readonly data: JourneyDialogData = inject(MAT_DIALOG_DATA, { optional: true }) ?? {};

  @ViewChild('nameInput') nameInput?: ElementRef<HTMLInputElement>;

  readonly suggestions = SUGGESTIONS;
  readonly maxName = MAX_NAME;

  name = this.data.journey?.journey_name ?? '';
  saving = false;
  error = '';

  confirmingDelete = false;
  deleting = false;
  postCount: number | null = null;

  get isEdit(): boolean {
    return !!this.data.journey;
  }

  get canSave(): boolean {
    const n = this.name.trim();
    return n.length > 0 && n.length <= MAX_NAME && n !== (this.data.journey?.journey_name ?? '') && !this.saving;
  }

  ngAfterViewInit() {
    setTimeout(() => this.nameInput?.nativeElement.focus(), 60);
  }

  async save() {
    if (!this.canSave) return;
    this.saving = true;
    this.error = '';
    const name = this.name.trim();

    try {
      if (this.isEdit) {
        await this.journeysService.renameJourney(this.data.journey!.journey_id, name);
        this.toast.success('Journey renamed.');
        this.done({ action: 'renamed', journeyId: this.data.journey!.journey_id, name });
      } else {
        const journeyId = await this.journeysService.insertJourney(name);
        this.toast.success(`Journey “${name}” started.`);
        this.done({ action: 'created', journeyId, name });
      }
    } catch (err) {
      console.error('journey save error', err);
      this.error = 'That didn’t save. Check your connection and try again.';
      this.saving = false;
    }
  }

  async askDelete() {
    this.confirmingDelete = true;
    if (this.postCount === null && this.data.journey) {
      this.postCount = await this.journeysService.countPosts(this.data.journey.journey_id).catch(() => 0);
    }
  }

  async confirmDelete() {
    if (!this.data.journey) return;
    this.deleting = true;
    try {
      await this.journeysService.deleteJourney(this.data.journey.journey_id);
      this.toast.info('Journey deleted. Its posts are still on your profile.');
      this.done({ action: 'deleted', journeyId: this.data.journey.journey_id });
    } catch (err) {
      console.error('journey delete error', err);
      this.error = 'The journey couldn’t be deleted.';
      this.deleting = false;
      this.confirmingDelete = false;
    }
  }

  private done(result: JourneyDialogResult) {
    this.feedEvents.journeysChanged.next();
    this.dialogRef.close(result);
  }

  close() {
    this.dialogRef.close();
  }
}
