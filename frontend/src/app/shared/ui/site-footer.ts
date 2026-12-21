import { ChangeDetectionStrategy, Component, HostListener, signal } from '@angular/core';
import { Icon } from './icon';

type Sheet = 'about' | 'privacy' | 'cookies';

const SHEETS: Record<Sheet, { title: string; icon: string; body: string[] }> = {
  about: {
    title: 'About Flairr',
    icon: 'sparkles',
    body: [
      'Flairr is a small social space for sharing what you are working on, one flurr at a time.',
      'Group your posts into journeys, follow people whose progress you care about, and join spaces built around shared interests.',
    ],
  },
  privacy: {
    title: 'Privacy',
    icon: 'shield',
    body: [
      'Your profile, posts, comments and messages are stored with Supabase and protected by row-level security: only you can change what you create.',
      'Messages are visible to the people in the conversation. Posts are visible to signed-in Flairr members.',
      'You can edit your profile or delete your posts at any time.',
    ],
  },
  cookies: {
    title: 'Cookies',
    icon: 'info',
    body: [
      'Flairr keeps your sign-in session in your browser\'s local storage so you stay logged in.',
      'We don\'t use advertising or tracking cookies.',
    ],
  },
};

@Component({
  selector: 'f-site-footer',
  standalone: true,
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <footer class="foot">
      <nav aria-label="About Flairr">
        <button type="button" (click)="open('about')">About</button>
        <span aria-hidden="true">·</span>
        <button type="button" (click)="open('privacy')">Privacy</button>
        <span aria-hidden="true">·</span>
        <button type="button" (click)="open('cookies')">Cookies</button>
      </nav>
      <p>© {{ year }} Flairr</p>
    </footer>

    @if (sheet(); as s) {
      <div class="overlay" (click)="sheet.set(null)">
        <div class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="sheets[s].title" (click)="$event.stopPropagation()">
          <div class="sheet-head">
            <span class="sheet-icon"><f-icon [name]="sheets[s].icon" [size]="22" /></span>
            <h2 class="title-dialog">{{ sheets[s].title }}</h2>
            <button type="button" class="f-btn f-btn--ghost f-btn--icon f-btn--sm" aria-label="Close" (click)="sheet.set(null)">
              <f-icon name="x" [size]="18" />
            </button>
          </div>
          @for (p of sheets[s].body; track $index) {
            <p>{{ p }}</p>
          }
          <button type="button" class="f-btn f-btn--primary f-btn--block" (click)="sheet.set(null)">Got it</button>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .foot { padding: 0 var(--sp-2); color: var(--muted); font-size: var(--text-xs); }
      nav { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
      nav button {
        border: none;
        background: none;
        padding: 2px 0;
        color: var(--muted);
        font-size: inherit;
        font-weight: 550;
      }
      nav button:hover { color: var(--leaf-strong); text-decoration: underline; text-underline-offset: 3px; }
      p { margin-top: 4px; }

      .overlay {
        position: fixed;
        inset: 0;
        z-index: 1500;
        display: grid;
        place-items: center;
        padding: var(--sp-4);
        background: rgba(31, 42, 28, 0.45);
        backdrop-filter: blur(2px);
        animation: fade 0.18s ease;
      }
      .sheet {
        display: flex;
        flex-direction: column;
        gap: var(--sp-3);
        width: min(440px, 100%);
        padding: var(--sp-6);
        border-radius: var(--radius-panel);
        background: var(--surface);
        box-shadow: var(--shadow-lg);
        color: var(--ink);
        line-height: 1.55;
        animation: f-pop-in 0.2s var(--ease);
      }
      .sheet-head { display: flex; align-items: center; gap: var(--sp-3); margin-bottom: var(--sp-1); }
      .sheet-head h2 { flex: 1; }
      .sheet-icon {
        display: grid;
        place-items: center;
        width: 42px;
        height: 42px;
        border-radius: 12px;
        background: var(--sage-soft);
        color: var(--leaf-ink);
      }
      .sheet .f-btn--block { margin-top: var(--sp-2); }
      @keyframes fade { from { opacity: 0; } }
    `
  ]
})
export class SiteFooter {
  readonly sheets = SHEETS;
  readonly year = new Date().getFullYear();
  sheet = signal<Sheet | null>(null);

  open(s: Sheet) {
    this.sheet.set(s);
  }

  @HostListener('document:keydown.escape')
  close() {
    this.sheet.set(null);
  }
}
