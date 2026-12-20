-- =============================================================================
-- 003_drop_friends.sql: remove the legacy `friends` follow table
-- =============================================================================
-- Follows live in request_follow (status = 'accepted'). `friends` was only a
-- write-only mirror kept in sync by the frontend and was never read. The
-- frontend no longer writes to it.
--
-- No CASCADE: if a view, function or trigger in the live database still
-- depends on `friends`, this fails and tells you what it is, so you can look
-- at it before anything is dropped.
-- =============================================================================

DROP TABLE IF EXISTS public.friends;
