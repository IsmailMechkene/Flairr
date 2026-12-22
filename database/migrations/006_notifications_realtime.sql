-- =============================================================================
-- 006: live notifications
-- =============================================================================
-- The app listens for new rows in `notifications` to update the bell badge and
-- show the side popup. Supabase only streams tables that are in the
-- `supabase_realtime` publication, so add it there. Safe to run more than once.
-- RLS still applies: each user only receives their own notifications.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'notifications'
     )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END
$$;

-- Unread count for the badge.
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id)
  WHERE status = 'unread';
