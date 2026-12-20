-- =============================================================================
-- 004_indexes.sql: indexes for the queries the app actually runs
-- =============================================================================
-- PostgreSQL indexes primary keys automatically, but not foreign keys. Every
-- feed, comment, like, follow, message and notification lookup filters on a
-- foreign-key column, so without these each one scans the whole table.
--
-- Safe to run at any time and to re-run. No app changes depend on it.
-- On a large live table, run each statement on its own with CONCURRENTLY
-- (not allowed inside a transaction) to avoid blocking writes.
-- =============================================================================

-- Feeds: posts by author / by space, newest first
CREATE INDEX IF NOT EXISTS idx_flurrs_poster_created  ON public.flurrs (poster_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_flurrs_space_created   ON public.flurrs (space_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_flurrs_created         ON public.flurrs (created_at DESC);

-- Likes and comment links per post; "did I like it" per user
CREATE INDEX IF NOT EXISTS idx_flurr_action_flurr     ON public.flurr_action (flurr_id);
CREATE INDEX IF NOT EXISTS idx_flurr_action_user_flurr ON public.flurr_action (user_id, flurr_id);
CREATE INDEX IF NOT EXISTS idx_flurr_action_comment   ON public.flurr_action (comment_id);

-- Comment trees (replies by parent)
CREATE INDEX IF NOT EXISTS idx_comments_parent        ON public.comments (suprerior_comment_id);

-- Follows: requester side is covered by the primary key (requester_id, requested_id)
CREATE INDEX IF NOT EXISTS idx_request_follow_requested ON public.request_follow (requested_id, status);

-- Spaces membership by space; spaces by owner
CREATE INDEX IF NOT EXISTS idx_join_spaces_space      ON public.join_spaces (space_id);
CREATE INDEX IF NOT EXISTS idx_spaces_owner           ON public.spaces (space_owner);
CREATE INDEX IF NOT EXISTS idx_journeys_user          ON public.journeys (user_id);

-- Messaging: my conversations; thread history and last message; unread counts
CREATE INDEX IF NOT EXISTS idx_participants_user      ON public.participants (user_id);
CREATE INDEX IF NOT EXISTS idx_messages_conv_created  ON public.messages (conversation_id, created_at DESC);

-- Notifications inbox, newest first
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications (user_id, created_at DESC);
