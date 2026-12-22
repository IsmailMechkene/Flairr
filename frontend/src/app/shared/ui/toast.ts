import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { Icon } from './icon';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
  action?: { label: string; run: () => void };
}

/** App-wide, non-blocking feedback. Replaces alert() for routine messages. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  readonly toasts = signal<ToastItem[]>([]);

  show(text: string, kind: ToastKind = 'info', action?: ToastItem['action'], ms = 3800) {
    const id = this.nextId++;
    this.toasts.update(list => [...list.slice(-2), { id, kind, text, action }]);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => this.dismiss(id), ms);
    }
    return id;
  }

  success(text: string, action?: ToastItem['action']) { return this.show(text, 'success', action); }
  error(text: string) { return this.show(text, 'error', undefined, 5200); }
  info(text: string, action?: ToastItem['action']) { return this.show(text, 'info', action); }

  dismiss(id: number) {
    this.toasts.update(list => list.filter(t => t.id !== id));
  }
}

@Component({
  selector: 'f-toast-host',
  standalone: true,
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="host" role="status" aria-live="polite">
      @for (t of toast.toasts(); track t.id) {
        <div class="toast" [class]="'toast toast--' + t.kind">
          <span class="dot">
            <f-icon [name]="t.kind === 'error' ? 'alert' : t.kind === 'success' ? 'check' : 'info'" [size]="16" [stroke]="2.2" />
          </span>
          <span class="text">{{ t.text }}</span>
          @if (t.action) {
            <button type="button" class="act" (click)="t.action.run(); toast.dismiss(t.id)">{{ t.action.label }}</button>
          }
          <button type="button" class="close" aria-label="Dismiss" (click)="toast.dismiss(t.id)">
            <f-icon name="x" [size]="16" />
          </button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .host {
        position: fixed;
        left: 50%;
        bottom: calc(var(--tabbar-height) + 20px + env(safe-area-inset-bottom));
        transform: translateX(-50%);
        z-index: 2000;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        width: min(440px, calc(100vw - 24px));
        pointer-events: none;
      }
      .toast {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        padding: 10px 10px 10px 12px;
        border-radius: var(--radius-item);
        background: var(--toast-bg);
        color: #f4f7ea;
        box-shadow: var(--shadow-lg);
        font-size: 0.92rem;
        pointer-events: auto;
        animation: toast-in 0.24s var(--ease);
      }
      .dot {
        display: grid;
        place-items: center;
        width: 26px;
        height: 26px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.12);
        flex-shrink: 0;
      }
      .toast--success .dot { background: var(--accent); color: #fff; }
      .toast--error .dot { background: var(--danger-fill); color: #fff; }
      .text { flex: 1; line-height: 1.35; }
      .act {
        border: none;
        background: none;
        color: var(--sage);
        font-weight: 700;
        padding: 6px 8px;
        border-radius: 8px;
      }
      .act:hover { background: rgba(255, 255, 255, 0.08); }
      .close {
        display: grid;
        place-items: center;
        width: 28px;
        height: 28px;
        border: none;
        border-radius: 8px;
        background: none;
        color: rgba(244, 247, 234, 0.7);
      }
      .close:hover { background: rgba(255, 255, 255, 0.08); color: #fff; }
      @keyframes toast-in {
        from { opacity: 0; transform: translateY(10px) scale(0.98); }
        to { opacity: 1; transform: none; }
      }
    `
  ]
})
export class ToastHost {
  toast = inject(ToastService);
}
