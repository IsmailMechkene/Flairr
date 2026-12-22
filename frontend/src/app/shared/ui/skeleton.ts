import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type SkeletonVariant =
  | 'post'
  | 'panel'
  | 'profile-card'
  | 'profile-header'
  | 'row'
  | 'person-card'
  | 'notification'
  | 'contact'
  | 'chat';

/**
 * Placeholder shaped like the content it stands in for. Pages render these
 * in place while their data loads, so the header and layout stay put and a
 * page change never blanks the screen.
 */
@Component({
  selector: 'f-skeleton',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[class]': '"sk sk--" + variant()' },
  template: `
    @for (i of items(); track i) {
      @switch (variant()) {
        @case ('post') {
          <div class="sk-post f-card">
            <div class="sk-head">
              <div class="f-skel sk-circle" style="width:46px;height:46px"></div>
              <div class="sk-lines">
                <div class="f-skel sk-line" style="width:38%"></div>
                <div class="f-skel sk-line sk-line--sm" style="width:20%"></div>
              </div>
            </div>
            <div class="f-skel sk-line" style="width:92%"></div>
            <div class="f-skel sk-line" style="width:76%"></div>
            @if (i % 2 === 0) {
              <div class="f-skel sk-media"></div>
            }
            <div class="sk-actions">
              <div class="f-skel sk-pill"></div>
              <div class="f-skel sk-pill"></div>
            </div>
          </div>
        }
        @case ('panel') {
          <div class="sk-panel f-card">
            <div class="f-skel sk-line sk-line--lg" style="width:45%"></div>
            @for (r of [0, 1, 2]; track r) {
              <div class="sk-row">
                <div class="f-skel sk-circle" style="width:44px;height:44px"></div>
                <div class="sk-lines">
                  <div class="f-skel sk-line" style="width:70%"></div>
                  <div class="f-skel sk-line sk-line--sm" style="width:45%"></div>
                </div>
              </div>
            }
          </div>
        }
        @case ('profile-card') {
          <div class="sk-profile-card f-card">
            <div class="f-skel sk-banner"></div>
            <div class="f-skel sk-circle sk-avatar-over" style="width:76px;height:76px"></div>
            <div class="f-skel sk-line sk-center" style="width:50%"></div>
            <div class="f-skel sk-line sk-line--sm sk-center" style="width:30%"></div>
            <div class="f-skel sk-stats"></div>
          </div>
        }
        @case ('profile-header') {
          <div class="sk-profile-header f-card">
            <div class="f-skel sk-cover"></div>
            <div class="sk-ph-body">
              <div class="f-skel sk-circle sk-ph-avatar"></div>
              <div class="sk-lines">
                <div class="f-skel sk-line sk-line--lg" style="width:40%"></div>
                <div class="f-skel sk-line sk-line--sm" style="width:22%"></div>
                <div class="f-skel sk-line" style="width:60%"></div>
              </div>
            </div>
          </div>
        }
        @case ('person-card') {
          <div class="sk-person f-card">
            <div class="f-skel sk-person-banner"></div>
            <div class="f-skel sk-circle sk-avatar-over" style="width:72px;height:72px"></div>
            <div class="f-skel sk-line sk-center" style="width:55%"></div>
            <div class="sk-actions sk-actions--fill">
              <div class="f-skel sk-pill"></div>
              <div class="f-skel sk-pill"></div>
            </div>
          </div>
        }
        @case ('notification') {
          <div class="sk-row sk-row--notif">
            <div class="f-skel sk-circle" style="width:48px;height:48px"></div>
            <div class="sk-lines">
              <div class="f-skel sk-line" style="width:72%"></div>
              <div class="f-skel sk-line sk-line--sm" style="width:18%"></div>
            </div>
          </div>
        }
        @case ('contact') {
          <div class="sk-row sk-row--contact">
            <div class="f-skel sk-circle" style="width:48px;height:48px"></div>
            <div class="sk-lines">
              <div class="f-skel sk-line" style="width:50%"></div>
              <div class="f-skel sk-line sk-line--sm" style="width:75%"></div>
            </div>
          </div>
        }
        @case ('chat') {
          <div class="sk-chat">
            <div class="f-skel sk-bubble" style="width:46%"></div>
            <div class="f-skel sk-bubble sk-bubble--me" style="width:34%"></div>
            <div class="f-skel sk-bubble" style="width:58%"></div>
            <div class="f-skel sk-bubble sk-bubble--me" style="width:28%"></div>
          </div>
        }
        @default {
          <div class="sk-row">
            <div class="f-skel sk-circle" style="width:40px;height:40px"></div>
            <div class="sk-lines">
              <div class="f-skel sk-line" style="width:60%"></div>
              <div class="f-skel sk-line sk-line--sm" style="width:35%"></div>
            </div>
          </div>
        }
      }
    }
  `,
  styles: [
    `
      :host { display: flex; flex-direction: column; gap: var(--sp-5); width: 100%; }
      :host(.sk--notification), :host(.sk--contact), :host(.sk--row) { gap: 0; }
      :host(.sk--person-card) {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
        gap: var(--sp-4);
      }

      .sk-circle { border-radius: 50%; flex-shrink: 0; }
      .sk-line { height: 12px; border-radius: 6px; }
      .sk-line--sm { height: 10px; }
      .sk-line--lg { height: 18px; }
      .sk-center { margin: 0 auto; }
      .sk-lines { display: flex; flex-direction: column; gap: 8px; flex: 1; min-width: 0; }
      .sk-pill { width: 72px; height: 32px; border-radius: var(--radius-pill); }

      .sk-post { display: flex; flex-direction: column; gap: 12px; padding: var(--sp-5); }
      .sk-head { display: flex; align-items: center; gap: 12px; margin-bottom: 4px; }
      .sk-media { height: 220px; border-radius: var(--radius-item); margin-top: 4px; }
      .sk-actions { display: flex; gap: 8px; margin-top: 4px; }
      .sk-actions--fill .sk-pill { flex: 1; }

      .sk-panel { display: flex; flex-direction: column; gap: 16px; padding: var(--sp-5); }
      .sk-row { display: flex; align-items: center; gap: 12px; }
      .sk-row--notif, .sk-row--contact { padding: 12px var(--sp-4); }

      .sk-profile-card { display: flex; flex-direction: column; gap: 10px; padding: var(--sp-4); position: relative; }
      .sk-banner { height: 92px; border-radius: var(--radius-item); }
      .sk-avatar-over { margin: -44px auto 4px; border: 4px solid var(--surface); }
      .sk-stats { height: 58px; border-radius: var(--radius-item); margin-top: 6px; }

      .sk-profile-header { overflow: hidden; }
      .sk-cover { height: 220px; border-radius: 0; }
      .sk-ph-body { display: flex; align-items: flex-end; gap: 20px; padding: 0 var(--sp-6) var(--sp-6); }
      .sk-ph-avatar { width: 128px; height: 128px; margin-top: -56px; border: 5px solid var(--surface); }

      .sk-person { display: flex; flex-direction: column; gap: 10px; padding: var(--sp-3) var(--sp-3) var(--sp-4); }
      .sk-person-banner { height: 84px; border-radius: var(--radius-item); }

      .sk-chat { display: flex; flex-direction: column; gap: 14px; padding: var(--sp-5); }
      .sk-bubble { height: 38px; border-radius: 18px; }
      .sk-bubble--me { align-self: flex-end; }

      @media (max-width: 768px) {
        .sk-cover { height: 140px; }
        .sk-ph-body { flex-direction: column; align-items: flex-start; gap: 12px; padding: 0 var(--sp-4) var(--sp-4); }
        .sk-ph-avatar { width: 96px; height: 96px; margin-top: -48px; }
        :host(.sk--person-card) { grid-template-columns: 1fr 1fr; gap: var(--sp-3); }
      }
    `
  ]
})
export class Skeleton {
  variant = input<SkeletonVariant>('row');
  count = input<number>(1);

  items = computed(() => Array.from({ length: Math.max(1, this.count()) }, (_, i) => i));
}
