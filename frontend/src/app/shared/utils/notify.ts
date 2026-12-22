import { supabase } from '../../core/supabase/supabase.client';

/** Notification types the app creates. Older rows may also use 'follow'. */
export type NotificationType =
  | 'like'
  | 'comment'
  | 'reply'
  | 'message'
  | 'follow_request'
  | 'follow_accepted';

export interface NotifyInput {
  /** Who receives it. */
  to: string | null | undefined;
  /** Who caused it: must be the signed-in user (RLS checks this). */
  from: string;
  type: NotificationType;
  /** Shown after the actor's name, e.g. "commented on your post". */
  content: string;
  flurrId?: string | null;
  messageId?: string | null;
}

/**
 * Creates a notification for someone else. Fire-and-forget: the action that
 * caused it has already succeeded, so a failure here is only logged.
 */
export function notify(input: NotifyInput): void {
  if (!input.to || input.to === input.from) return;

  supabase
    .from('notifications')
    .insert([
      {
        user_id: input.to,
        actor_id: input.from,
        type: input.type,
        content: input.content,
        flurr_id: input.flurrId ?? null,
        message_id: input.messageId ?? null,
        status: 'unread',
        created_at: new Date().toISOString()
      }
    ])
    .then(
      ({ error }: { error: unknown }) => error && console.warn('notify failed', error),
      (err: unknown) => console.warn('notify failed', err)
    );
}
