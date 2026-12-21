import { Component, input } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ItemPanelInfo } from '../../model/item-panel.type';
import { ItemPanel } from '../item-panel/item-panel';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'app-card-panel',
  imports: [ItemPanel, RouterModule, Icon],
  templateUrl: './card-panel.html',
  styleUrl: './card-panel.css'
})
export class CardPanel {
  title = input('Title');
  link = input('');
  noItemsMessage = input('Nothing here yet.');
  /** f-icon name shown in the empty state. */
  emptyIcon = input('sparkles');
  items = input<Array<ItemPanelInfo>>([]);
}
