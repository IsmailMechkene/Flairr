import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  computed,
  forwardRef,
  inject,
  input,
  model,
  signal,
  viewChild
} from '@angular/core';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition, Overlay } from '@angular/cdk/overlay';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { Icon } from './icon';

type View = 'days' | 'months' | 'years';

interface Ymd {
  y: number;
  m: number; // 0-11
  d: number;
}

interface DayCell {
  iso: string;
  day: number;
  disabled: boolean;
  today: boolean;
}

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

const pad = (n: number) => String(n).padStart(2, '0');
const toIso = (p: Ymd) => `${p.y}-${pad(p.m + 1)}-${pad(p.d)}`;
const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

function parseIso(v: string | null | undefined): Ymd | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? '');
  if (!m) return null;
  return { y: +m[1], m: +m[2] - 1, d: +m[3] };
}

/** Adds days/months/years in local time and clamps the day to the month's length. */
function shift(p: Ymd, days = 0, months = 0): Ymd {
  if (months) {
    const total = p.y * 12 + p.m + months;
    const y = Math.floor(total / 12);
    const m = ((total % 12) + 12) % 12;
    return { y, m, d: Math.min(p.d, daysIn(y, m)) };
  }
  const dt = new Date(p.y, p.m, p.d + days);
  return { y: dt.getFullYear(), m: dt.getMonth(), d: dt.getDate() };
}

let nextId = 0;

/**
 * Flairr's date field. Value is an ISO date string (YYYY-MM-DD), same as a
 * native date input, so it drops into existing forms. The calendar opens in
 * the overlay layer; startView="years" suits birthdates (year, month, day).
 */
@Component({
  selector: 'f-date-picker',
  standalone: true,
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DatePicker), multi: true }],
  template: `
    <button
      #trigger
      type="button"
      class="trigger"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      aria-haspopup="dialog"
      [id]="inputId() || null"
      [attr.aria-label]="label() ? label() + (display() ? ', ' + display() : '') : null"
      [attr.aria-expanded]="open()"
      [attr.aria-invalid]="invalid() || null"
      [class.is-invalid]="invalid()"
      [class.is-open]="open()"
      [disabled]="disabled()"
      (click)="toggle()"
      (keydown)="onTriggerKeydown($event)"
      (blur)="!open() && onTouched()"
    >
      <span class="value" [class.is-placeholder]="!display()">{{ display() || placeholder() }}</span>
      <f-icon class="cal" name="calendar" [size]="18" />
    </button>

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayScrollStrategy]="scrollStrategy"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="8"
      cdkConnectedOverlayPanelClass="f-date-pane"
      (overlayOutsideClick)="onOutsideClick($event)"
      (detach)="close()"
    >
      <div class="panel" #panel role="dialog" [attr.aria-label]="label() || 'Choose a date'" (keydown)="onPanelKeydown($event)">
        <header class="head">
          @if (view() === 'days') {
            <button type="button" class="nav" aria-label="Previous month" [disabled]="!canGo(-1)" (click)="moveMonth(-1)">
              <f-icon name="chevron-left" [size]="18" />
            </button>
          }
          @if (view() === 'years') {
            <span class="title is-static">{{ title() }}</span>
          } @else {
            <button type="button" class="title" [attr.aria-label]="titleLabel()" (click)="onTitleClick()">
              {{ title() }}
              <f-icon name="chevron-down" [size]="15" />
            </button>
          }
          @if (view() === 'days') {
            <button type="button" class="nav" aria-label="Next month" [disabled]="!canGo(1)" (click)="moveMonth(1)">
              <f-icon name="chevron-right" [size]="18" />
            </button>
          }
        </header>

        @switch (view()) {
          @case ('days') {
            <div class="weekdays" aria-hidden="true">
              @for (w of weekdays; track w) { <span>{{ w }}</span> }
            </div>
            <div class="days" role="grid" [attr.aria-label]="title()">
              @for (c of dayCells(); track $index) {
                @if (c) {
                  <button
                    type="button"
                    role="gridcell"
                    class="cell day"
                    [class.is-selected]="c.iso === value()"
                    [class.is-today]="c.today"
                    [class.is-cursor]="c.iso === cursorIso()"
                    [attr.aria-selected]="c.iso === value()"
                    [attr.aria-label]="ariaDay(c.iso)"
                    [tabindex]="c.iso === cursorIso() ? 0 : -1"
                    [disabled]="c.disabled"
                    (click)="pickDay(c.iso)"
                  >{{ c.day }}</button>
                } @else {
                  <span class="cell"></span>
                }
              }
            </div>
          }
          @case ('months') {
            <div class="grid months">
              @for (name of monthsShort; track $index; let m = $index) {
                <button
                  type="button"
                  class="cell"
                  [class.is-selected]="isSelectedMonth(m)"
                  [class.is-cursor]="m === cursor().m"
                  [tabindex]="m === cursor().m ? 0 : -1"
                  [disabled]="monthDisabled(m)"
                  [attr.aria-label]="monthsLong[m] + ' ' + cursor().y"
                  (click)="pickMonth(m)"
                >{{ name }}</button>
              }
            </div>
          }
          @case ('years') {
            <div class="grid years" #yearsGrid>
              @for (y of years(); track y) {
                <button
                  type="button"
                  class="cell"
                  [class.is-selected]="isSelectedYear(y)"
                  [class.is-cursor]="y === cursor().y"
                  [tabindex]="y === cursor().y ? 0 : -1"
                  (click)="pickYear(y)"
                >{{ y }}</button>
              }
            </div>
          }
        }
      </div>
    </ng-template>
  `,
  styles: [
    `
      :host { display: flex; width: 100%; min-width: 0; }

      .trigger {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        min-height: 46px;
        padding: 0 14px 0 var(--sp-4);
        border: 1px solid var(--line);
        border-radius: var(--radius-item);
        background: var(--surface);
        color: var(--ink);
        font: inherit;
        text-align: left;
        cursor: pointer;
        transition: border-color 0.18s, box-shadow 0.18s;
      }
      .trigger:hover { border-color: var(--sage); }
      .trigger.is-open,
      .trigger:focus-visible { outline: none; border-color: var(--leaf); box-shadow: 0 0 0 3px rgba(96, 153, 102, 0.2); }
      .trigger.is-invalid { border-color: var(--danger); }
      .trigger:disabled { opacity: 0.55; cursor: not-allowed; }
      .value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .value.is-placeholder { color: var(--muted); }
      .cal { flex-shrink: 0; color: var(--muted); }
      .trigger.is-open .cal { color: var(--leaf-ink); }

      .panel {
        width: 300px;
        max-width: calc(100vw - 16px);
        padding: var(--sp-3);
        border: 1px solid var(--line-soft);
        border-radius: var(--radius-panel);
        background: var(--surface);
        box-shadow: var(--shadow-lg);
        color: var(--ink);
        font-family: var(--font-text);
        animation: f-pop-in 0.14s var(--ease);
      }

      .head {
        display: flex;
        align-items: center;
        gap: var(--sp-1);
        margin-bottom: var(--sp-2);
      }
      .title {
        flex: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        height: 36px;
        border: none;
        border-radius: var(--radius-control);
        background: none;
        color: var(--forest);
        font: inherit;
        font-weight: 750;
        cursor: pointer;
      }
      button.title:hover { background: var(--field); }
      .title.is-static { cursor: default; }
      .nav {
        display: grid;
        place-items: center;
        width: 36px;
        height: 36px;
        border: none;
        border-radius: var(--radius-control);
        background: none;
        color: var(--forest);
        cursor: pointer;
      }
      .nav:hover:not(:disabled) { background: var(--field); }
      .nav:disabled { opacity: 0.3; cursor: default; }
      .title:focus-visible,
      .nav:focus-visible,
      .cell:focus-visible { outline: none; box-shadow: var(--focus-ring); }

      .weekdays,
      .days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; }
      .weekdays span {
        display: grid;
        place-items: center;
        height: 28px;
        color: var(--muted);
        font-size: var(--text-xs);
        font-weight: 700;
      }

      .cell {
        display: grid;
        place-items: center;
        height: 38px;
        border: none;
        border-radius: var(--radius-control);
        background: none;
        color: var(--ink);
        font: inherit;
        font-size: 0.92rem;
        font-weight: 550;
        cursor: pointer;
      }
      span.cell { cursor: default; }
      button.cell:hover:not(:disabled) { background: var(--field); }
      .cell.is-today { box-shadow: inset 0 0 0 1px var(--sage); }
      .cell.is-selected,
      .cell.is-selected:hover { background: var(--accent) !important; color: #fff; font-weight: 700; }
      .cell:disabled { color: color-mix(in srgb, var(--muted) 45%, var(--surface)); cursor: not-allowed; }

      .grid { display: grid; gap: 4px; }
      .months { grid-template-columns: repeat(3, 1fr); }
      .months .cell { height: 48px; }
      .years {
        grid-template-columns: repeat(4, 1fr);
        max-height: 264px;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding-right: 2px;
      }
      .years .cell { height: 40px; }
    `
  ]
})
export class DatePicker implements ControlValueAccessor {
  private host = inject(ElementRef<HTMLElement>);
  private cdr = inject(ChangeDetectorRef);

  value = model<string | null>(null);
  /** Earliest pickable date, YYYY-MM-DD. */
  min = input<string>('1900-01-01');
  /** Latest pickable date, YYYY-MM-DD. Defaults to no limit (100 years ahead). */
  max = input<string | null>(null);
  placeholder = input('Select a date');
  label = input<string | null>(null);
  inputId = input<string | null>(null);
  invalid = input(false);
  /** Where an empty picker opens. 'years' suits birthdates. */
  startView = input<View>('days');
  /** Year shown first when there's no value yet. */
  startYear = input<number | null>(null);

  private trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private panel = viewChild<ElementRef<HTMLElement>>('panel');

  readonly id = nextId++;
  readonly weekdays = WEEKDAYS;
  readonly monthsShort = MONTHS_SHORT;
  readonly monthsLong = MONTHS_LONG;
  readonly scrollStrategy = inject(Overlay).scrollStrategies.reposition();
  readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -6 }
  ];

  open = signal(false);
  view = signal<View>('days');
  /** The keyboard position; also decides which month/year is on screen. */
  cursor = signal<Ymd>(this.todayYmd());
  disabled = signal(false);

  private maxIso = computed(() => this.max() ?? `${new Date().getFullYear() + 100}-12-31`);
  private minYmd = computed(() => parseIso(this.min())!);
  private maxYmd = computed(() => parseIso(this.maxIso())!);

  cursorIso = computed(() => toIso(this.cursor()));

  display = computed(() => {
    const p = parseIso(this.value());
    return p ? `${p.d} ${MONTHS_LONG[p.m]} ${p.y}` : '';
  });

  title = computed(() => {
    const c = this.cursor();
    if (this.view() === 'days') return `${MONTHS_LONG[c.m]} ${c.y}`;
    if (this.view() === 'months') return String(c.y);
    return 'Pick a year';
  });

  titleLabel = computed(() =>
    this.view() === 'days' ? `${this.title()}, choose month and year` : this.view() === 'months' ? `${this.title()}, choose year` : 'Years'
  );

  years = computed(() => {
    const out: number[] = [];
    for (let y = this.maxYmd().y; y >= this.minYmd().y; y--) out.push(y);
    return out;
  });

  dayCells = computed<(DayCell | null)[]>(() => {
    const { y, m } = this.cursor();
    const first = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first
    const today = toIso(this.todayYmd());
    const cells: (DayCell | null)[] = Array(first).fill(null);
    for (let d = 1; d <= daysIn(y, m); d++) {
      const iso = toIso({ y, m, d });
      cells.push({ iso, day: d, today: iso === today, disabled: iso < this.min() || iso > this.maxIso() });
    }
    while (cells.length % 7) cells.push(null);
    return cells;
  });

  private onChange: (v: string | null) => void = () => {};
  onTouched: () => void = () => {};

  /* ---------- open / close ---------- */

  toggle() {
    this.open() ? this.close() : this.openPanel();
  }

  openPanel() {
    if (this.disabled() || this.open()) return;
    const v = parseIso(this.value());
    if (v) {
      this.cursor.set(v);
      this.view.set('days');
    } else {
      const start = this.startYear();
      const base = this.clamp(start ? { y: start, m: 0, d: 1 } : this.todayYmd());
      this.cursor.set(base);
      this.view.set(this.startView());
    }
    this.open.set(true);
    this.focusCursor();
  }

  close(refocus = false) {
    if (!this.open()) return;
    this.open.set(false);
    // Touched once the panel closes, not when focus moves into it,
    // so the field doesn't turn red while you're still picking.
    this.onTouched();
    if (refocus) this.trigger().nativeElement.focus();
  }

  onOutsideClick(ev: MouseEvent) {
    if (this.host.nativeElement.contains(ev.target as Node)) return;
    this.close();
  }

  onTriggerKeydown(ev: KeyboardEvent) {
    if (!this.open() && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
      ev.preventDefault();
      this.openPanel();
    }
  }

  /* ---------- views ---------- */

  onTitleClick() {
    this.view.set(this.view() === 'days' ? 'months' : 'years');
    this.focusCursor();
  }

  pickYear(y: number) {
    this.cursor.set(this.clamp({ ...this.cursor(), y, d: Math.min(this.cursor().d, daysIn(y, this.cursor().m)) }));
    this.view.set('months');
    this.focusCursor();
  }

  pickMonth(m: number) {
    const c = this.cursor();
    this.cursor.set(this.clamp({ y: c.y, m, d: Math.min(c.d, daysIn(c.y, m)) }));
    this.view.set('days');
    this.focusCursor();
  }

  pickDay(iso: string) {
    this.value.set(iso);
    this.onChange(iso);
    this.close(true);
  }

  moveMonth(delta: number) {
    if (!this.canGo(delta)) return;
    this.cursor.set(this.clamp(shift(this.cursor(), 0, delta)));
  }

  canGo(delta: number): boolean {
    const c = this.cursor();
    const target = c.y * 12 + c.m + delta;
    const lo = this.minYmd().y * 12 + this.minYmd().m;
    const hi = this.maxYmd().y * 12 + this.maxYmd().m;
    return target >= lo && target <= hi;
  }

  isSelectedYear(y: number) {
    return parseIso(this.value())?.y === y;
  }

  isSelectedMonth(m: number) {
    const v = parseIso(this.value());
    return !!v && v.y === this.cursor().y && v.m === m;
  }

  monthDisabled(m: number) {
    const y = this.cursor().y;
    const firstIso = toIso({ y, m, d: 1 });
    const lastIso = toIso({ y, m, d: daysIn(y, m) });
    return lastIso < this.min() || firstIso > this.maxIso();
  }

  ariaDay(iso: string) {
    const p = parseIso(iso)!;
    const weekday = new Date(p.y, p.m, p.d).toLocaleDateString('en-GB', { weekday: 'long' });
    return `${weekday} ${p.d} ${MONTHS_LONG[p.m]} ${p.y}`;
  }

  /* ---------- keyboard ---------- */

  onPanelKeydown(ev: KeyboardEvent) {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      this.close(true);
      return;
    }
    const target = ev.target as HTMLElement;
    if (!target.classList.contains('cell')) return; // header buttons keep normal keys

    const view = this.view();
    const c = this.cursor();
    let next: Ymd | null = null;

    // Pick what the cursor is on, not whichever button happens to hold focus.
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      if (view === 'days') {
        const iso = toIso(c);
        if (iso >= this.min() && iso <= this.maxIso()) this.pickDay(iso);
      } else if (view === 'months') {
        if (!this.monthDisabled(c.m)) this.pickMonth(c.m);
      } else {
        this.pickYear(c.y);
      }
      return;
    }

    if (view === 'days') {
      const keys: Record<string, () => Ymd> = {
        ArrowLeft: () => shift(c, -1),
        ArrowRight: () => shift(c, 1),
        ArrowUp: () => shift(c, -7),
        ArrowDown: () => shift(c, 7),
        Home: () => shift(c, -((new Date(c.y, c.m, c.d).getDay() + 6) % 7)),
        End: () => shift(c, 6 - ((new Date(c.y, c.m, c.d).getDay() + 6) % 7)),
        PageUp: () => shift(c, 0, ev.shiftKey ? -12 : -1),
        PageDown: () => shift(c, 0, ev.shiftKey ? 12 : 1)
      };
      if (keys[ev.key]) next = keys[ev.key]();
    } else if (view === 'months') {
      const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };
      if (step[ev.key] !== undefined) {
        const m = Math.min(11, Math.max(0, c.m + step[ev.key]));
        next = { y: c.y, m, d: Math.min(c.d, daysIn(c.y, m)) };
      }
    } else {
      // Years run newest first, four to a row.
      const step: Record<string, number> = { ArrowLeft: 1, ArrowRight: -1, ArrowUp: 4, ArrowDown: -4 };
      if (step[ev.key] !== undefined) next = { ...c, y: c.y + step[ev.key] };
    }

    if (next) {
      ev.preventDefault();
      this.cursor.set(this.clamp(next));
      this.focusCursor();
    }
  }

  /* ---------- helpers ---------- */

  private clamp(p: Ymd): Ymd {
    const iso = toIso(p);
    if (iso < this.min()) return { ...this.minYmd() };
    if (iso > this.maxIso()) return { ...this.maxYmd() };
    return p;
  }

  private todayYmd(): Ymd {
    const t = new Date();
    return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() };
  }

  /**
   * Moves focus to the cursor cell. Renders first, synchronously, so a key
   * pressed right after a view switch lands in the new view, not on <body>.
   */
  private focusCursor() {
    const focus = () => {
      const panel = this.panel()?.nativeElement;
      const el = panel?.querySelector<HTMLElement>('.cell.is-cursor:not(:disabled)') ?? panel?.querySelector<HTMLElement>('.title');
      if (!el) return false;
      el.focus({ preventScroll: true });
      // Only the year grid scrolls; keep the chosen year in its middle.
      if (this.view() === 'years') el.scrollIntoView({ block: 'center' });
      return true;
    };
    this.cdr.detectChanges();
    if (!focus()) setTimeout(focus);
  }

  /* ControlValueAccessor */
  writeValue(v: string | null): void {
    this.value.set(v || null);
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
