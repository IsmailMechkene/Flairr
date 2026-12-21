import { SortType } from '../ui/sort-menu';

function createdAt(p: any): number {
  return new Date(p.createdAt ?? p.created_at ?? p.date_publish ?? 0).getTime();
}

/** Engagement (likes, comments) weighed against age, for "Top". */
export function postScore(p: any, now = Date.now()): number {
  const ageHours = Math.max(1, (now - createdAt(p)) / 3_600_000);
  const likes = p.reactions?.['like'] ?? p.likes_count ?? 0;
  const comments = p.commentsCount ?? p.comments_count ?? 0;
  return likes * 3 + comments * 4 - ageHours * 0.5;
}

/** Returns a new, sorted array (so change detection sees it). */
export function sortPosts<T>(posts: T[], type: SortType): T[] {
  const list = posts.slice();
  if (type === 'Recent') {
    list.sort((a, b) => createdAt(b) - createdAt(a));
  } else {
    const now = Date.now();
    list.sort((a, b) => postScore(b, now) - postScore(a, now));
  }
  return list;
}
