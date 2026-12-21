import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ItemPanelInfo } from '../../model/item-panel.type';
import { ItemPanel } from '../item-panel/item-panel';
import { SpaceCreationCardDialog } from '../space-creation-card/space-creation-card';
import { Icon } from '../../ui/icon';
import { Skeleton } from '../../ui/skeleton';
import { flairrDialog } from '../../ui/dialog-config';

export type SpacesTab = 'feed' | 'discover' | 'mySpaces';

export const SPACES_TABS: { key: SpacesTab; name: string; icon: string }[] = [
  { key: 'feed', name: 'Your feed', icon: 'feed' },
  { key: 'discover', name: 'Discover', icon: 'compass' },
  { key: 'mySpaces', name: 'My spaces', icon: 'crown' }
];

@Component({
  selector: 'app-spaces-card',
  standalone: true,
  imports: [FormsModule, ItemPanel, Icon, Skeleton],
  templateUrl: './spaces-card.html',
  styleUrls: ['./spaces-card.css']
})
export class SpacesCard {
  private readonly dialog = inject(MatDialog);

  readonly tabs = SPACES_TABS;
  readonly collapsedCount = 5;

  @Input() title = 'Joined spaces';
  @Input() noItemsMessage = 'You haven’t joined any spaces yet.';
  @Input() items: ItemPanelInfo[] = [];
  @Input() active: SpacesTab = 'feed';
  @Input() loading = false;

  @Output() tabChanged = new EventEmitter<SpacesTab>();

  query = '';
  expanded = false;

  get filtered(): ItemPanelInfo[] {
    const q = this.query.trim().toLowerCase();
    return q ? this.items.filter(i => i.title?.toLowerCase().includes(q)) : this.items;
  }

  get visible(): ItemPanelInfo[] {
    return this.expanded || this.query.trim() ? this.filtered : this.filtered.slice(0, this.collapsedCount);
  }

  select(tab: SpacesTab) {
    this.tabChanged.emit(tab);
  }

  openSpaceCreationDialog(): void {
    this.dialog.open(SpaceCreationCardDialog, flairrDialog(500));
  }
}
