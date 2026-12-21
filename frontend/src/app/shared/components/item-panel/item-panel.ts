import { Component, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ItemPanelInfo } from '../../model/item-panel.type';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'app-item-panel',
  imports: [RouterLink, Icon],
  templateUrl: './item-panel.html',
  styleUrl: './item-panel.css'
})
export class ItemPanel {
  private router = inject(Router);

  info = input<ItemPanelInfo>();

  /** 'idle' → 'busy' → 'done' for one-shot actions like Follow. */
  state = signal<'idle' | 'busy' | 'done'>('idle');

  readonly fallback = 'assets/images/default-profile-picture.png';

  get isFollow(): boolean {
    return !!this.info()?.buttonText?.includes('Follow');
  }

  async onButton(ev: Event): Promise<void> {
    ev.preventDefault();
    ev.stopPropagation();
    const info = this.info();
    if (!info || this.state() !== 'idle') return;

    if (this.isFollow) {
      if (!info.buttonAction) return;
      this.state.set('busy');
      try {
        await info.buttonAction();
        this.state.set('done');
      } catch {
        this.state.set('idle');
      }
      return;
    }

    if (info.buttonAction) {
      await info.buttonAction();
    } else if (info.link) {
      this.router.navigate(Array.isArray(info.link) ? info.link : [info.link]);
    }
  }

  onImgError(ev: Event) {
    (ev.target as HTMLImageElement).src = this.fallback;
  }
}
