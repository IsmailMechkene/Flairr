import { Pipe, PipeTransform } from '@angular/core';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Compact relative time for feeds: "now", "5m", "2h", "3d", then a date
 * ("Dec 3", or "Dec 3, 2025" for another year). Pair it with a title or
 * <time datetime> carrying the full date.
 *
 * Pure: re-evaluated when the input changes, not on a timer.
 */
@Pipe({ name: 'timeAgo', standalone: true })
export class TimeAgoPipe implements PipeTransform {
  transform(value: Date | string | number | null | undefined, now: number = Date.now()): string {
    if (value === null || value === undefined || value === '') return '';

    const date = value instanceof Date ? value : new Date(value);
    const time = date.getTime();
    if (Number.isNaN(time)) return '';

    const seconds = Math.max(0, Math.round((now - time) / 1000));
    if (seconds < 60) return 'now';

    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h`;

    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d`;

    const sameYear = date.getFullYear() === new Date(now).getFullYear();
    const label = `${MONTHS[date.getMonth()]} ${date.getDate()}`;
    return sameYear ? label : `${label}, ${date.getFullYear()}`;
  }
}
