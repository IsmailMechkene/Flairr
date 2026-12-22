import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, TemplateRef, ViewChild, inject } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Icon } from '../../../shared/ui/icon';
import { flairrDialog } from '../../../shared/ui/dialog-config';

/**
 * Confirm step for destructive friend actions. Driven by [open], but shown
 * through MatDialog like every other popup, so it always covers the whole
 * window (a fixed overlay inside the page could be boxed in by the page).
 */
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [Icon],
  templateUrl: './confirm-dialog.html',
  styleUrl: './confirm-dialog.css'
})
export class ConfirmDialog implements OnChanges, OnDestroy {
  private dialog = inject(MatDialog);

  @Input() open = false;
  @Input() title = 'Confirm action';
  @Input() message = 'Are you sure?';
  @Input() confirmLabel = 'Confirm';
  @Input() busy = false;

  @Output() confirm = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();

  @ViewChild('content', { static: true }) content!: TemplateRef<unknown>;

  private ref: MatDialogRef<unknown> | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open']) {
      if (this.open && !this.ref) this.show();
      if (!this.open && this.ref) this.hide();
    }
    if (changes['busy'] && this.ref) this.ref.disableClose = this.busy;
  }

  ngOnDestroy(): void {
    this.hide();
  }

  private show() {
    this.ref = this.dialog.open(this.content, flairrDialog(400, undefined, { role: 'alertdialog', ariaLabel: this.title }));
    const ref = this.ref;
    // Escape or a backdrop click: the parent decides whether to close.
    ref.backdropClick().subscribe(() => !this.busy && this.cancel.emit());
    ref.keydownEvents().subscribe(e => {
      if (e.key === 'Escape' && !this.busy) this.cancel.emit();
    });
    ref.disableClose = true;
  }

  private hide() {
    const ref = this.ref;
    this.ref = null;
    ref?.close();
  }
}
