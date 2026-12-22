import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { supabase } from '../../../core/supabase/supabase.client';
import { UserService } from '../../../core/services/user.service';
import { FlurrsService } from '../../../core/services/flurrs.service';
import { JourneysService, JourneyRow } from '../../../core/services/journeys.service';
import { FeedEventsService } from '../../../core/services/feed-events.service';
import { JourneyCreationCardDialog, JourneyDialogResult } from '../journey-creation-card/journey-creation-card';
import { Icon } from '../../ui/icon';
import { Select, SelectOption } from '../../ui/select';
import { ToastService } from '../../ui/toast';
import { flairrDialog } from '../../ui/dialog-config';
import { VISIBILITY_OPTIONS, Visibility, visibilityOption } from '../../utils/visibility';

export interface ComposerData {
  /** Post inside a space instead of on the profile. */
  spaceId?: string;
  spaceName?: string;
  /** Pre-select a journey. */
  journeyId?: string | null;
  /** Edit an existing post (text and journey). */
  /** journeyId undefined = not known by the caller; it's read before editing. */
  edit?: { id: string; content: string; journeyId?: string | null; type?: string; visibility?: Visibility };
}

export interface ComposerResult {
  id: string;
  content: string;
  journeyId: string | null;
  visibility: Visibility;
}

interface Attachment {
  file: File;
  url: string;
  kind: 'image' | 'video';
}

const MAX_CHARS = 2000;
const MAX_FILES = 10;
const MAX_FILE_BYTES = 50 * 1024 * 1024;

@Component({
  selector: 'app-composer-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, Icon, Select],
  templateUrl: './composer-dialog.html',
  styleUrls: ['./composer-dialog.css']
})
export class ComposerDialog implements OnInit, AfterViewInit, OnDestroy {
  private dialogRef = inject(MatDialogRef<ComposerDialog, ComposerResult>);
  private dialog = inject(MatDialog);
  private flurrs = inject(FlurrsService);
  private journeysService = inject(JourneysService);
  private feedEvents = inject(FeedEventsService);
  private toast = inject(ToastService);
  readonly data: ComposerData = inject(MAT_DIALOG_DATA, { optional: true }) ?? {};
  user = inject(UserService).currentUser;

  @ViewChild('textarea') textarea?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('fileInput') fileInput?: ElementRef<HTMLInputElement>;

  readonly maxChars = MAX_CHARS;
  readonly audienceOptions: SelectOption[] = VISIBILITY_OPTIONS.map(o => ({ value: o.value, label: o.label, icon: o.icon, hint: o.hint }));

  /** Last audience used, so a private journal stays private by default. */
  visibility: Visibility = this.data.edit?.visibility ?? ((typeof localStorage !== 'undefined' && (localStorage.getItem('flairr.visibility') as Visibility)) || 'public');
  private originalVisibility: Visibility | undefined = this.data.edit?.visibility;
  readonly fallback = 'assets/images/default-profile-picture.png';

  content = this.data.edit?.content ?? '';
  journeyId: string | null = this.data.edit?.journeyId ?? this.data.journeyId ?? null;
  /** The journey the post had when the dialog opened (edit mode). */
  private originalJourneyId: string | null = this.data.edit?.journeyId ?? null;
  private editType = this.data.edit?.type;
  loadingEdit = false;
  journeys: JourneyRow[] = [];
  journeyOptions: SelectOption[] = this.buildJourneyOptions();
  attachments: Attachment[] = [];
  dragging = false;
  submitting = false;
  progress = '';

  get isEdit(): boolean {
    return !!this.data.edit;
  }

  get inSpace(): boolean {
    return !!this.data.spaceId || this.editType === 'space';
  }

  get title(): string {
    if (this.isEdit) return 'Edit post';
    return this.inSpace ? `Post in ${this.data.spaceName || 'this space'}` : 'Create a flurr';
  }

  get remaining(): number {
    return MAX_CHARS - this.content.length;
  }

  get canSubmit(): boolean {
    const text = this.content.trim();
    if (this.submitting || this.remaining < 0) return false;
    if (this.isEdit) {
      return (
        !this.loadingEdit &&
        !!text &&
        (text !== this.data.edit!.content.trim() || this.journeyId !== this.originalJourneyId || this.visibility !== this.originalVisibility)
      );
    }
    return !!text || this.attachments.length > 0;
  }

  get dirty(): boolean {
    return !this.isEdit && (!!this.content.trim() || this.attachments.length > 0);
  }

  async ngOnInit() {
    // Unsaved work: Escape and backdrop clicks ask first (see close()).
    this.dialogRef.disableClose = true;
    this.dialogRef.backdropClick().subscribe(() => this.close());
    this.dialogRef.keydownEvents().subscribe(e => e.key === 'Escape' && this.close());

    // Editing a post whose journey the caller didn't know: read it first, so
    // saving doesn't silently take the post out of its journey.
    if (this.isEdit && (this.data.edit!.journeyId === undefined || !this.editType || !this.data.edit!.visibility)) {
      this.loadingEdit = true;
      // select * rather than naming visibility: works before the 005 migration too.
      const { data } = await supabase.from('flurrs').select('*').eq('flurr_id', this.data.edit!.id).maybeSingle();
      this.originalJourneyId = data?.journey_id ?? null;
      this.journeyId = this.originalJourneyId;
      this.editType = data?.type ?? this.editType;
      this.originalVisibility = (data?.visibility as Visibility) ?? 'public';
      this.visibility = this.originalVisibility;
      this.loadingEdit = false;
    }

    if (!this.inSpace) {
      this.journeys = await this.journeysService.getCurrentUserJourneys().catch(() => []);
      this.journeyOptions = this.buildJourneyOptions();
    }
  }

  ngAfterViewInit() {
    setTimeout(() => {
      const el = this.textarea?.nativeElement;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }, 80);
  }

  ngOnDestroy() {
    this.attachments.forEach(a => URL.revokeObjectURL(a.url));
  }

  /* ---------- journeys ---------- */

  private buildJourneyOptions(): SelectOption[] {
    return [
      { value: '', label: 'No journey' },
      ...this.journeys.map(j => ({ value: j.journey_id, label: j.journey_name })),
      { value: '__new', label: 'New journey…', icon: 'plus', action: true }
    ];
  }

  onJourneyChange(value: string | null) {
    this.journeyId = value || null;
  }

  /** "New journey…": create one on top, then select it. */
  newJourney() {
    this.dialog
      .open<JourneyCreationCardDialog, unknown, JourneyDialogResult>(JourneyCreationCardDialog, flairrDialog(460))
      .afterClosed()
      .subscribe(async res => {
        if (res?.action !== 'created') return;
        this.journeys = await this.journeysService.getCurrentUserJourneys().catch(() => this.journeys);
        this.journeyOptions = this.buildJourneyOptions();
        this.journeyId = res.journeyId;
      });
  }

  get audience() {
    return visibilityOption(this.visibility);
  }

  setVisibility(v: string | null) {
    if (v) this.visibility = v as Visibility;
  }

  /* ---------- media ---------- */

  pickFiles() {
    this.fileInput?.nativeElement.click();
  }

  onFilesChosen(ev: Event) {
    const input = ev.target as HTMLInputElement;
    this.addFiles(Array.from(input.files ?? []));
    input.value = '';
  }

  @HostListener('dragover', ['$event'])
  onDragOver(e: DragEvent) {
    if (this.isEdit) return;
    e.preventDefault();
    this.dragging = true;
  }

  @HostListener('dragleave', ['$event'])
  onDragLeave(e: DragEvent) {
    if (e.relatedTarget && (e.currentTarget as HTMLElement)?.contains(e.relatedTarget as Node)) return;
    this.dragging = false;
  }

  @HostListener('drop', ['$event'])
  onDrop(e: DragEvent) {
    if (this.isEdit) return;
    e.preventDefault();
    this.dragging = false;
    this.addFiles(Array.from(e.dataTransfer?.files ?? []));
  }

  /** Paste an image straight into the text box. */
  onPaste(e: ClipboardEvent) {
    if (this.isEdit) return;
    const files = Array.from(e.clipboardData?.files ?? []);
    if (files.length) {
      e.preventDefault();
      this.addFiles(files);
    }
  }

  private addFiles(files: File[]) {
    let skipped = 0;
    for (const file of files) {
      const kind = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : null;
      if (!kind || file.size > MAX_FILE_BYTES || this.attachments.length >= MAX_FILES) {
        skipped++;
        continue;
      }
      this.attachments = [...this.attachments, { file, kind, url: URL.createObjectURL(file) }];
    }
    if (skipped) this.toast.error(`Skipped ${skipped} file${skipped > 1 ? 's' : ''}: photos and videos only, up to 50 MB, ${MAX_FILES} per post.`);
  }

  removeAttachment(i: number) {
    URL.revokeObjectURL(this.attachments[i].url);
    this.attachments = this.attachments.filter((_, idx) => idx !== i);
  }

  /* ---------- text helpers ---------- */

  onKeydown(e: KeyboardEvent) {
    // Ctrl/Cmd + Enter posts.
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      this.submit();
    }
  }

  insertHashtag() {
    const el = this.textarea?.nativeElement;
    const pos = el?.selectionStart ?? this.content.length;
    const before = this.content.slice(0, pos);
    const insert = (before && !/\s$/.test(before) ? ' ' : '') + '#';
    this.content = before + insert + this.content.slice(pos);
    setTimeout(() => {
      el?.focus();
      el?.setSelectionRange(pos + insert.length, pos + insert.length);
    });
  }

  /* ---------- submit ---------- */

  async submit() {
    if (!this.canSubmit) return;
    this.submitting = true;
    const content = this.content.trim();

    try {
      if (this.isEdit) {
        const { data } = await supabase.auth.getSession();
        const changes: Record<string, unknown> = {
          content,
          journey_id: this.inSpace ? null : this.journeyId,
          updated_at: new Date().toISOString()
        };
        if (!this.inSpace && this.visibility !== this.originalVisibility) changes['visibility'] = this.visibility;
        const { error } = await supabase
          .from('flurrs')
          .update(changes)
          .eq('flurr_id', this.data.edit!.id)
          .eq('poster_id', data.session?.user?.id ?? '');
        if (error) throw error;

        const result = { id: this.data.edit!.id, content, journeyId: this.journeyId, visibility: this.visibility };
        this.feedEvents.flurrUpdated.next(result);
        this.toast.success('Post updated.');
        this.dialogRef.close(result);
        return;
      }

      this.progress = 'Posting…';
      const flurr = this.inSpace
        ? await this.flurrs.insertFlurr('space', content, undefined, this.data.spaceId)
        : await this.flurrs.insertFlurr('flurr', content, this.journeyId ?? undefined, undefined, this.visibility);
      if (!flurr) throw new Error('Not signed in');

      for (let i = 0; i < this.attachments.length; i++) {
        this.progress = `Uploading ${i + 1} of ${this.attachments.length}…`;
        const uploaded = await this.flurrs.uploadFlurrFile(flurr.flurr_id, this.attachments[i].file);
        await this.flurrs.insertFlurrFileRecord(flurr.flurr_id, uploaded.url, uploaded.type);
      }

      this.feedEvents.flurrCreated.next(this.inSpace ? { type: 'space', spaceId: this.data.spaceId } : { type: 'flurr' });
      this.toast.success(this.inSpace ? 'Posted to the space.' : 'Your flurr is live.');
      if (!this.inSpace) localStorage.setItem('flairr.visibility', this.visibility);
      this.dialogRef.close({ id: flurr.flurr_id, content, journeyId: this.journeyId, visibility: this.inSpace ? 'public' : this.visibility });
    } catch (err) {
      console.error('composer submit error', err);
      this.toast.error(this.isEdit ? 'Your changes weren’t saved. Try again.' : 'Your post couldn’t be shared. Try again.');
      this.submitting = false;
      this.progress = '';
    }
  }

  close() {
    if (this.submitting) return;
    if (this.dirty && !confirm('Discard this post?')) return;
    this.dialogRef.close();
  }
}
