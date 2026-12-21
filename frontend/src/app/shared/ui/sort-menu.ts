import { ChangeDetectionStrategy, Component, ElementRef, HostListener, inject, input, output, signal } from '@angular/core';
import { Icon } from './icon';

export type SortType = 'Top' | 'Recent';

/** "Sort by" divider used above every feed. */
@Component({
  selector: 'f-sort-menu',
  standalone: true,
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bar">
      @if (label()) {
        <span class="label">{{ label() }}</span>
      }
      <span class="rule"></span>
      <div class="wrap">
        <button
          type="button"
          class="trigger"
          aria-haspopup="menu"
          [attr.aria-expanded]="open()"
          (click)="open.set(!open())"
        >
          <f-icon [name]="value() === 'Top' ? 'flame' : 'clock'" [size]="16" />
          {{ value() }}
          <f-icon name="chevron-down" [size]="15" [class.flip]="open()" />
        </button>
        @if (open()) {
          <div class="f-menu" role="menu">
            <button type="button" role="menuitemradio" class="f-menu__item" [class.is-active]="value() === 'Top'"
              [attr.aria-checked]="value() === 'Top'" (click)="pick('Top')">
              <f-icon name="flame" [size]="18" /> Top
              <span class="hint">Most liked and discussed</span>
            </button>
            <button type="button" role="menuitemradio" class="f-menu__item" [class.is-active]="value() === 'Recent'"
              [attr.aria-checked]="value() === 'Recent'" (click)="pick('Recent')">
              <f-icon name="clock" [size]="18" /> Recent
              <span class="hint">Newest first</span>
            </button>
          </div>
        }
      </div>
    </div>
  `,
  styles: [
    `
      :host { display: block; width: 100%; }
      .bar { display: flex; align-items: center; gap: var(--sp-3); }
      .label {
        font-stretch: var(--heading-stretch);
        font-size: 1.05rem;
        font-weight: 700;
        color: var(--forest);
        white-space: nowrap;
      }
      .rule { flex: 1; height: 1px; background: var(--line); }
      .wrap { position: relative; }
      .trigger {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 12px;
        border: 1px solid var(--line);
        border-radius: var(--radius-pill);
        background: var(--surface);
        color: var(--forest);
        font-size: 0.85rem;
        font-weight: 650;
        transition: border-color 0.18s, background-color 0.18s;
      }
      .trigger:hover { border-color: var(--sage); background: var(--field); }
      .flip { transform: rotate(180deg); }
      f-icon { transition: transform 0.18s var(--ease); }
      .f-menu { right: 0; top: calc(100% + 6px); min-width: 230px; }
      .f-menu__item { flex-wrap: wrap; row-gap: 0; }
      .hint { flex-basis: 100%; padding-left: 30px; font-size: 0.76rem; font-weight: 450; color: var(--muted); }
    `
  ]
})
export class SortMenu {
  private host = inject(ElementRef<HTMLElement>);

  value = input<SortType>('Top');
  label = input<string>('');
  changed = output<SortType>();

  open = signal(false);

  pick(v: SortType) {
    this.open.set(false);
    if (v !== this.value()) this.changed.emit(v);
  }

  @HostListener('document:click', ['$event'])
  onDoc(e: MouseEvent) {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.open.set(false);
  }

  @HostListener('document:keydown.escape')
  onEsc() {
    this.open.set(false);
  }
}
