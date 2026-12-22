import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  forwardRef,
  inject,
  input,
  model,
  output,
  signal,
  viewChild
} from '@angular/core';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition, Overlay } from '@angular/cdk/overlay';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { Icon } from './icon';

export interface SelectOption {
  value: string;
  label: string;
  /** f-icon name shown before the label. */
  icon?: string;
  /** Second line under the label. */
  hint?: string;
  /** An action row ("+ New journey…"): emits (action) and leaves the value alone. */
  action?: boolean;
}

let nextId = 0;

/**
 * Flairr's select. The list opens in the CDK overlay layer, so inside a
 * dialog it floats above everything instead of being clipped by (or
 * scrolling) the dialog body, and it flips upward when there's no room below.
 *
 * Works with [(value)] or with ngModel / reactive forms.
 */
@Component({
  selector: 'f-select',
  standalone: true,
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => Select), multi: true }],
  host: {
    '[class]': "'f-select f-select--' + variant() + (tone() === 'soft' ? ' f-select--soft' : '')"
  },
  template: `
    <button
      #trigger
      type="button"
      class="trigger"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      role="combobox"
      aria-haspopup="listbox"
      [id]="inputId() || null"
      [attr.aria-label]="label() || null"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="open() ? listId : null"
      [attr.aria-activedescendant]="open() && !searchable() ? optionId(active()) : null"
      [attr.aria-invalid]="invalid() || null"
      [class.is-invalid]="invalid()"
      [class.is-open]="open()"
      [disabled]="disabled()"
      (click)="toggle()"
      (keydown)="onTriggerKeydown($event)"
      (blur)="!open() && onTouched()"
    >
      @if (icon() || selected()?.icon) {
        <f-icon class="lead" [name]="(icon() || selected()?.icon)!" [size]="variant() === 'chip' ? 14 : 18" />
      }
      <span class="value" [class.is-placeholder]="!selected()">{{ selected()?.label ?? placeholder() }}</span>
      <f-icon class="caret" name="chevron-down" [size]="variant() === 'chip' ? 13 : 17" />
    </button>

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayMinWidth]="minWidth()"
      [cdkConnectedOverlayWidth]="panelWidth() ?? ''"
      [cdkConnectedOverlayScrollStrategy]="scrollStrategy"
      [cdkConnectedOverlayFlexibleDimensions]="true"
      [cdkConnectedOverlayViewportMargin]="8"
      cdkConnectedOverlayPanelClass="f-select-pane"
      (overlayOutsideClick)="onOutsideClick($event)"
      (detach)="close()"
    >
      <div class="panel" [class.has-search]="searchable()">
        @if (searchable()) {
          <label class="search">
            <f-icon name="search" [size]="16" />
            <input
              #searchInput
              type="text"
              autocomplete="off"
              spellcheck="false"
              [placeholder]="searchPlaceholder()"
              [value]="query()"
              [attr.aria-controls]="listId"
              [attr.aria-activedescendant]="filtered().length ? optionId(active()) : null"
              aria-label="Search options"
              (input)="onSearch($any($event.target).value)"
              (keydown)="onListKeydown($event)"
            />
          </label>
        }
        <div class="list" role="listbox" [id]="listId" [attr.aria-label]="label() || placeholder()">
          @for (o of filtered(); track o.value; let i = $index) {
            <div
              role="option"
              class="option"
              [id]="optionId(i)"
              [class.is-active]="i === active()"
              [class.is-selected]="!o.action && o.value === value()"
              [class.is-action]="o.action"
              [attr.aria-selected]="!o.action && o.value === value()"
              (mouseenter)="active.set(i)"
              (mousedown)="$event.preventDefault()"
              (click)="choose(o)"
            >
              @if (o.icon) {
                <span class="opt-icon" [class.has-hint]="!!o.hint"><f-icon [name]="o.icon" [size]="o.hint ? 16 : 15" /></span>
              }
              <span class="opt-text">
                <span class="opt-label">{{ o.label }}</span>
                @if (o.hint) { <small>{{ o.hint }}</small> }
              </span>
              @if (!o.action && o.value === value()) {
                <f-icon class="check" name="check" [size]="16" />
              }
            </div>
          } @empty {
            <p class="empty">No matches</p>
          }
        </div>
      </div>
    </ng-template>
  `,
  styles: [
    `
      :host { display: inline-flex; min-width: 0; }
      :host(.f-select--field) { display: flex; width: 100%; }

      .trigger {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        max-width: 100%;
        border: 1px solid var(--line);
        background: var(--surface);
        color: var(--ink);
        font: inherit;
        text-align: left;
        cursor: pointer;
        transition: border-color 0.18s, box-shadow 0.18s, background-color 0.18s;
      }
      .trigger:disabled { opacity: 0.55; cursor: not-allowed; }
      .trigger:focus-visible { outline: none; box-shadow: var(--focus-ring); }
      .value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .value.is-placeholder { color: var(--muted); }
      .lead { flex-shrink: 0; color: var(--forest); }
      .caret { flex-shrink: 0; color: var(--muted); transition: transform 0.18s var(--ease); }
      .trigger.is-open .caret { transform: rotate(180deg); }

      /* Form field: matches .f-control */
      :host(.f-select--field) .trigger {
        width: 100%;
        min-height: 46px;
        padding: 0 14px 0 var(--sp-4);
        border-radius: var(--radius-item);
        gap: 10px;
      }
      :host(.f-select--field) .trigger:hover { border-color: var(--sage); }
      :host(.f-select--field) .trigger.is-open,
      :host(.f-select--field) .trigger:focus-visible { border-color: var(--leaf); box-shadow: 0 0 0 3px rgba(96, 153, 102, 0.2); }
      :host(.f-select--field) .trigger.is-invalid { border-color: var(--danger); }

      /* Chip: compact pill for toolbars and composer pickers */
      :host(.f-select--chip) .trigger {
        height: 28px;
        max-width: 240px;
        padding: 0 8px 0 10px;
        border-radius: var(--radius-pill);
        color: var(--forest);
        font-size: var(--text-xs);
        font-weight: 700;
        gap: 5px;
      }
      :host(.f-select--chip) .trigger:hover { border-color: var(--sage); background: var(--field); }
      :host(.f-select--soft) .trigger { border-color: transparent; background: var(--sage-soft); color: var(--leaf-strong); }
      :host(.f-select--soft) .trigger:hover { border-color: transparent; background: color-mix(in srgb, var(--sage-soft), var(--sage) 25%); }
      :host(.f-select--soft) .lead,
      :host(.f-select--soft) .caret { color: var(--leaf-strong); }

      /* Panel (rendered in the overlay layer) */
      .panel {
        display: flex;
        flex-direction: column;
        width: 100%;
        max-height: min(320px, 60vh);
        border: 1px solid var(--line-soft);
        border-radius: var(--radius-item);
        background: var(--surface);
        box-shadow: var(--shadow-lg);
        overflow: hidden;
        animation: f-pop-in 0.14s var(--ease);
        font-family: var(--font-text);
      }
      .search {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: var(--sp-1);
        padding: 0 10px;
        height: 40px;
        border-radius: var(--radius-control);
        background: var(--field);
        color: var(--muted);
      }
      .search:focus-within { box-shadow: inset 0 0 0 2px var(--sage); color: var(--forest); }
      .search input,
      .search input:focus,
      .search input:focus-visible { flex: 1; min-width: 0; border: none; background: none; outline: none; box-shadow: none; color: var(--ink); font: inherit; font-size: 0.92rem; }
      .list { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: var(--sp-1); }
      .option {
        display: flex;
        align-items: center;
        gap: var(--sp-3);
        padding: 9px var(--sp-3);
        border-radius: var(--radius-control);
        color: var(--ink);
        font-size: 0.92rem;
        font-weight: 550;
        cursor: pointer;
        user-select: none;
      }
      .option.is-active { background: var(--field); }
      .option.is-selected { color: var(--leaf-strong); background: var(--sage-soft); }
      .option.is-action { color: var(--leaf-ink); font-weight: 700; }
      .opt-icon {
        display: grid;
        place-items: center;
        flex-shrink: 0;
        width: 26px;
        height: 26px;
        border-radius: 50%;
        background: var(--field);
        color: var(--forest);
      }
      .opt-icon.has-hint { width: 32px; height: 32px; }
      .option.is-selected .opt-icon { background: var(--accent); color: #fff; }
      .opt-text { display: flex; flex-direction: column; flex: 1; min-width: 0; line-height: 1.25; }
      .opt-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .opt-text small { color: var(--muted); font-size: var(--text-xs); font-weight: 500; }
      .check { flex-shrink: 0; color: var(--leaf-ink); }
      .empty { padding: var(--sp-3); color: var(--muted); font-size: var(--text-small); text-align: center; }
    `
  ]
})
export class Select implements ControlValueAccessor {
  private host = inject(ElementRef<HTMLElement>);

  options = input<SelectOption[]>([]);
  value = model<string | null>(null);
  placeholder = input('Select…');
  /** Accessible name when there's no <label for>. */
  label = input<string | null>(null);
  /** id for the trigger, so <label for="..."> points at it. */
  inputId = input<string | null>(null);
  variant = input<'field' | 'chip'>('field');
  tone = input<'plain' | 'soft'>('plain');
  /** Leading icon; otherwise the selected option's icon is shown. */
  icon = input<string | null>(null);
  /** Adds a filter box at the top: for long lists like countries. */
  searchable = input(false);
  searchPlaceholder = input('Search…');
  /** Fixed panel width in px; by default the panel is at least as wide as the trigger. */
  panelWidth = input<number | null>(null);
  invalid = input(false);

  /** An action option was picked. */
  action = output<string>();

  private trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly listId = `f-select-list-${nextId++}`;
  readonly scrollStrategy = inject(Overlay).scrollStrategies.reposition();
  readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -6 }
  ];

  open = signal(false);
  active = signal(0);
  query = signal('');
  disabled = signal(false);
  minWidth = signal(0);

  selected = computed(() => this.options().find(o => !o.action && o.value === this.value()) ?? null);
  filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const all = this.options();
    return q ? all.filter(o => !o.action && o.label.toLowerCase().includes(q)) : all;
  });

  private typeahead = '';
  private typeaheadTimer: ReturnType<typeof setTimeout> | null = null;

  private onChange: (v: string | null) => void = () => {};
  onTouched: () => void = () => {};

  optionId(i: number) {
    return `${this.listId}-opt-${i}`;
  }

  toggle() {
    this.open() ? this.close() : this.openPanel();
  }

  openPanel() {
    if (this.disabled() || this.open()) return;
    this.minWidth.set(this.trigger().nativeElement.getBoundingClientRect().width);
    this.query.set('');
    const i = this.filtered().findIndex(o => !o.action && o.value === this.value());
    this.active.set(Math.max(0, i));
    this.open.set(true);
    setTimeout(() => {
      this.searchInput()?.nativeElement.focus();
      this.scrollActiveIntoView();
    });
  }

  close(refocus = false) {
    if (!this.open()) return;
    this.open.set(false);
    // Touched once the panel closes, not when focus moves into its search box.
    this.onTouched();
    if (refocus) this.trigger().nativeElement.focus();
  }

  choose(o: SelectOption) {
    if (o.action) {
      this.close(true);
      this.action.emit(o.value);
      return;
    }
    this.value.set(o.value);
    this.onChange(o.value);
    this.close(true);
  }

  onOutsideClick(ev: MouseEvent) {
    // A click on the trigger toggles it; don't close here first.
    if (this.host.nativeElement.contains(ev.target as Node)) return;
    this.close();
  }

  onSearch(q: string) {
    this.query.set(q);
    this.active.set(0);
  }

  onTriggerKeydown(ev: KeyboardEvent) {
    if (!this.open()) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(ev.key)) {
        ev.preventDefault();
        this.openPanel();
      }
      return;
    }
    this.onListKeydown(ev);
  }

  onListKeydown(ev: KeyboardEvent) {
    const list = this.filtered();
    const last = list.length - 1;
    switch (ev.key) {
      case 'ArrowDown':
        ev.preventDefault();
        this.active.set(Math.min(last, this.active() + 1));
        break;
      case 'ArrowUp':
        ev.preventDefault();
        this.active.set(Math.max(0, this.active() - 1));
        break;
      case 'Home':
        ev.preventDefault();
        this.active.set(0);
        break;
      case 'End':
        ev.preventDefault();
        this.active.set(Math.max(0, last));
        break;
      case 'Enter':
        ev.preventDefault();
        if (list[this.active()]) this.choose(list[this.active()]);
        return;
      case ' ':
        if (this.searchable()) return;
        ev.preventDefault();
        if (list[this.active()]) this.choose(list[this.active()]);
        return;
      case 'Escape':
        ev.preventDefault();
        ev.stopPropagation();
        this.close(true);
        return;
      case 'Tab':
        this.close();
        return;
      default:
        if (!this.searchable() && ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) this.typeAhead(ev.key);
        return;
    }
    this.scrollActiveIntoView();
  }

  private typeAhead(char: string) {
    this.typeahead += char.toLowerCase();
    if (this.typeaheadTimer) clearTimeout(this.typeaheadTimer);
    this.typeaheadTimer = setTimeout(() => (this.typeahead = ''), 600);
    const i = this.filtered().findIndex(o => o.label.toLowerCase().startsWith(this.typeahead));
    if (i >= 0) {
      this.active.set(i);
      this.scrollActiveIntoView();
    }
  }

  private scrollActiveIntoView() {
    setTimeout(() => document.getElementById(this.optionId(this.active()))?.scrollIntoView({ block: 'nearest' }));
  }

  /* ControlValueAccessor */
  writeValue(v: string | null): void {
    this.value.set(v ?? null);
  }
  registerOnChange(fn: (v: string | null) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }
}
