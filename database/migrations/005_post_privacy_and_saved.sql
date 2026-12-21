-- =============================================================================
-- 005_post_privacy_and_saved.sql: who can see a post, and saved posts
-- =============================================================================
-- Schema only. The rules that use it live in 002_rls.sql (the full, canonical
-- policy set), so after this file, RE-RUN 002_rls.sql.
--
--   1. flurrs.visibility: 'public' | 'followers' | 'private'
--        public    - every signed-in user
--        followers - the author and people with an accepted follow
--        private   - the author only
--      Existing posts become 'public' (what everyone could see until now).
--      Space posts are always public: the space decides who reads them.
--
--   2. saved_flurrs: a user's bookmarked posts.
--
-- Safe to re-run.
-- =============================================================================

BEGIN;

ALTER TABLE public.flurrs
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'flurrs_visibility_check') THEN
    ALTER TABLE public.flurrs
      ADD CONSTRAINT flurrs_visibility_check
      CHECK (visibility IN ('public', 'followers', 'private'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'flurrs_space_posts_public') THEN
    ALTER TABLE public.flurrs
      ADD CONSTRAINT flurrs_space_posts_public
      CHECK (space_id IS NULL OR visibility = 'public');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.saved_flurrs (
  user_id    uuid NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  flurr_id   uuid NOT NULL REFERENCES public.flurrs(flurr_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, flurr_id)
);

-- "My saved posts, newest first" is covered by this; the primary key covers
-- "did I save this post".
CREATE INDEX IF NOT EXISTS idx_saved_flurrs_user_created ON public.saved_flurrs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_saved_flurrs_flurr        ON public.saved_flurrs (flurr_id);

-- Locked until 002_rls.sql adds its policies (RLS with no policies = no rows).
ALTER TABLE public.saved_flurrs ENABLE ROW LEVEL SECURITY;

-- Supabase exposes new tables to the API roles; RLS (002) decides the rows.
GRANT SELECT, INSERT, DELETE ON public.saved_flurrs TO authenticated;

COMMIT;
