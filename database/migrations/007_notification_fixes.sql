-- =============================================================================
-- 007: notifications without a post, and one source of notifications
-- =============================================================================
-- 1. notifications.flurr_id was NOT NULL on the live database, so every
--    notification that isn't about a post (messages, follow requests,
--    accepted follows) failed to insert.
--
-- 2. Four notification triggers had been added in the dashboard. The app
--    already creates every notification itself (shared/utils/notify.ts), and
--    the triggers misbehaved:
--    - notify_reply_trigger found the post through the parent comment. For a
--      reply to a reply it found none, inserted a NULL flurr_id, and the
--      NOT NULL made the reply itself fail to save. Replies to top-level
--      comments got two notifications (trigger + app).
--    - notify_comment_trigger and trigger_flurr_commented (the same function
--      twice) ran before the comment was linked to its post, so they never
--      found it and never notified.
--    - trigger_flurr_liked watched the legacy `likes` table, which the app no
--      longer writes.
--
-- Safe to run more than once.

ALTER TABLE public.notifications ALTER COLUMN flurr_id DROP NOT NULL;

DROP TRIGGER IF EXISTS notify_reply_trigger ON public.comments;
DROP TRIGGER IF EXISTS notify_comment_trigger ON public.comments;
DROP TRIGGER IF EXISTS trigger_flurr_commented ON public.comments;
DO $$
BEGIN
  IF to_regclass('public.likes') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trigger_flurr_liked ON public.likes;
  END IF;
END
$$;

DROP FUNCTION IF EXISTS public.notify_comment_reply();
DROP FUNCTION IF EXISTS public.notify_flurr_commented();
DROP FUNCTION IF EXISTS public.notify_flurr_liked();
