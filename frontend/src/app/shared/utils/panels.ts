import { supabase } from '../../core/supabase/supabase.client';
import { ItemPanelInfo } from '../model/item-panel.type';

/** Side-panel data shared by the feed pages (home, explore, spaces, post). */

export const DEFAULT_AVATAR = 'assets/images/default-profile-picture.png';

export function notificationIcon(type: string | null | undefined): string {
  const t = type ?? '';
  if (t.includes('like')) return 'heart';
  if (t.includes('comment') || t.includes('reply')) return 'comment';
  if (t.includes('follow')) return 'user-plus';
  if (t.includes('message')) return 'message';
  return 'bell';
}

/** Latest notifications, with the actor embedded in the same query. */
export async function loadNotificationsPanel(uid: string, limit = 3): Promise<ItemPanelInfo[]> {
  const { data } = await supabase
    .from('notifications')
    .select('notification_id, type, content, actor_id, flurr_id, created_at, actor:actor_id(full_name, avatar_img)')
    .eq('user_id', uid)
    .order('created_at', { ascending: false })
    .limit(limit);

  return (data ?? []).map((n: any) => {
    const actor = Array.isArray(n.actor) ? n.actor[0] : n.actor;
    return {
      id: n.notification_id,
      title: actor?.full_name ?? 'Someone',
      imageUrl: actor?.avatar_img || DEFAULT_AVATAR,
      withSubtitle: true,
      subtitle: n.content,
      subtitleOnSameLevel: true,
      withIcon: true,
      iconName: notificationIcon(n.type),
      withButton: false,
      link: n.flurr_id ? ['/flurr', n.flurr_id] : n.actor_id ? ['/profile', n.actor_id] : '/notifications'
    };
  });
}

/** Spaces I haven't joined and don't own. */
export async function loadSpaceSuggestions(uid: string, limit = 3): Promise<ItemPanelInfo[]> {
  const { data: joined } = await supabase.from('join_spaces').select('space_id').eq('user_id', uid);
  const joinedIds = (joined ?? []).map((j: any) => j.space_id);

  let query = supabase
    .from('spaces')
    .select('space_id, space_name, space_bio, avatar_img, space_owner')
    .neq('space_owner', uid)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (joinedIds.length) query = query.not('space_id', 'in', `(${joinedIds.join(',')})`);

  const { data: spaces } = await query;
  return (spaces ?? []).map((s: any) => spaceItem(s, 'Visit'));
}

export function spaceItem(s: any, buttonText = 'Visit'): ItemPanelInfo {
  return {
    id: s.space_id,
    title: s.space_name,
    imageUrl: s.avatar_img || DEFAULT_AVATAR,
    withSubtitle: !!s.space_bio,
    subtitle: s.space_bio ?? '',
    withIcon: false,
    withButton: !!buttonText,
    buttonText,
    link: ['/spaces', s.space_id],
    square: true
  };
}
