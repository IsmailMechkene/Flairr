import { Component, EventEmitter, Input, OnChanges, Output, computed, signal } from '@angular/core';
import { Icon } from '../../../ui/icon';

interface Journey {
  journey_id: string;
  journey_name: string;
  date_creation: string;
}

export type JourneySelection = { journey_id: string; journey_name: string } | null;

@Component({
  selector: 'app-journeys-selector',
  imports: [Icon],
  templateUrl: './journeys-selector.html',
  styleUrl: './journeys-selector.css'
})
export class JourneysSelector implements OnChanges {
  @Input() journeyInput: Journey[] = [];
  @Input() isOwn = false;
  /** Selected journey id, or null for all posts. */
  @Input() selectedId: string | null = null;
  @Output() journeySelected = new EventEmitter<JourneySelection>();
  @Output() createJourney = new EventEmitter<void>();
  @Output() editJourney = new EventEmitter<Journey>();

  readonly collapsedCount = 6;

  private data = signal<Journey[]>([]);
  years = computed(() =>
    Array.from(new Set(this.data().map(j => String(new Date(j.date_creation).getFullYear())))).sort((a, b) => +b - +a)
  );
  selectedYear = signal<string | null>(null);
  expanded = signal(false);

  filtered = computed(() => {
    const y = this.selectedYear();
    return y ? this.data().filter(j => String(new Date(j.date_creation).getFullYear()) === y) : this.data();
  });

  ngOnChanges() {
    this.data.set(this.journeyInput ?? []);
    if (this.selectedYear() && !this.years().includes(this.selectedYear()!)) this.selectedYear.set(null);
  }

  pick(j: Journey | null) {
    this.journeySelected.emit(j ? { journey_id: j.journey_id, journey_name: j.journey_name } : null);
  }

  setYear(y: string | null) {
    this.selectedYear.set(y);
    this.expanded.set(false);
  }

  formatDate(d: string) {
    return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
}
