import { MatDialogConfig } from '@angular/material/dialog';

/**
 * Standard config for Flairr dialogs: a centered card on desktop, a bottom
 * sheet on phones. Components lay themselves out with the .fd classes.
 */
export function flairrDialog<D = unknown>(width = 560, data?: D, extra: Partial<MatDialogConfig<D>> = {}): MatDialogConfig<D> {
  const narrow = typeof window !== 'undefined' && window.innerWidth <= 640;
  return {
    panelClass: 'flairr-dialog',
    width: narrow ? '100vw' : `${width}px`,
    maxWidth: narrow ? '100vw' : '94vw',
    position: narrow ? { bottom: '0' } : undefined,
    autoFocus: false,
    restoreFocus: true,
    data,
    ...extra
  };
}
