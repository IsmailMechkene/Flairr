/** Who can see a post (flurrs.visibility, see 005_post_privacy_and_saved.sql). */
export type Visibility = 'public' | 'followers' | 'private';

export interface VisibilityOption {
  value: Visibility;
  label: string;
  /** Shown next to a post's time. */
  short: string;
  hint: string;
  icon: string;
}

export const VISIBILITY_OPTIONS: VisibilityOption[] = [
  { value: 'public', label: 'Public', short: 'Public', hint: 'Anyone on Flairr', icon: 'globe' },
  { value: 'followers', label: 'Followers', short: 'Followers', hint: 'Only people who follow you', icon: 'users' },
  { value: 'private', label: 'Only me', short: 'Only you', hint: 'Just you, like a private note', icon: 'lock' }
];

export function visibilityOption(v: string | null | undefined): VisibilityOption {
  return VISIBILITY_OPTIONS.find(o => o.value === v) ?? VISIBILITY_OPTIONS[0];
}
