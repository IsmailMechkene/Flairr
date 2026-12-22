import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';

export type ThemePref = 'light' | 'dark' | 'system';
export type Theme = 'light' | 'dark';

/** Must match the inline script in index.html, which applies the theme before first paint. */
const STORAGE_KEY = 'flairr-theme';

/**
 * Light / dark theme. The choice is kept per browser; "system" follows the
 * OS setting, live. The theme itself is a data-theme attribute on <html>
 * that styles.css switches its color tokens on.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private doc = inject(DOCUMENT);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));
  private media = this.browser ? matchMedia('(prefers-color-scheme: dark)') : null;

  readonly pref = signal<ThemePref>(this.readPref());
  readonly theme = signal<Theme>(this.resolve(this.pref()));

  constructor() {
    this.media?.addEventListener('change', () => {
      if (this.pref() === 'system') this.apply(this.resolve('system'), true);
    });
  }

  set(pref: ThemePref) {
    this.pref.set(pref);
    try {
      localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      // Private mode or storage disabled: the choice lasts for this visit.
    }
    this.apply(this.resolve(pref), true);
  }

  private apply(theme: Theme, animate: boolean) {
    this.theme.set(theme);
    if (!this.browser) return;
    const root = this.doc.documentElement;
    if (root.getAttribute('data-theme') === theme) return;

    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (animate && !reduceMotion) {
      root.classList.add('theme-switching');
      setTimeout(() => root.classList.remove('theme-switching'), 300);
    }
    root.setAttribute('data-theme', theme);
  }

  private resolve(pref: ThemePref): Theme {
    if (pref !== 'system') return pref;
    return this.media?.matches ? 'dark' : 'light';
  }

  private readPref(): ThemePref {
    if (!this.browser) return 'system';
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      return v === 'light' || v === 'dark' ? v : 'system';
    } catch {
      return 'system';
    }
  }
}
