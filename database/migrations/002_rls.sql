-- =============================================================================
-- 002_rls.sql: Row Level Security for every public table + storage buckets
-- =============================================================================
-- The frontend talks to Supabase directly with the anon key, so these policies
-- are the only thing stopping one user from reading or editing another's data.
--
-- Run in the Supabase SQL editor (or psql as the postgres role) after init.sql.
-- Safe to re-run: it drops every existing policy on the listed tables first,
-- so the policies below become the complete, canonical set.
--
-- Model: logged-in users can read public social data (profiles, posts the
-- author allows them to see, comments, likes, spaces, accepted follows). Private data (messages,
-- notifications, pending follow requests, read markers) is visible only to
-- the people involved. Every write is limited to rows the user owns.
-- Logged-out visitors (role anon) get nothing.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. Drop all existing policies on our tables so nothing permissive survives
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT policyname, tablename
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'users', 'journeys', 'spaces', 'join_spaces', 'flurrs', 'flurr_files',
        'comments', 'flurr_action', 'likes', 'comment_actions', 'request_follow',
        'conversations', 'participants', 'messages', 'texte_msg',
        'conversation_reads', 'notifications', 'saved_flurrs'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 1. Enable RLS everywhere
-- -----------------------------------------------------------------------------
ALTER TABLE public.users              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journeys           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spaces             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.join_spaces        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flurrs             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flurr_files        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flurr_action       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.request_follow     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_flurrs       ENABLE ROW LEVEL SECURITY;  -- 005_post_privacy_and_saved.sql
ALTER TABLE public.notifications      ENABLE ROW LEVEL SECURITY;

-- Legacy tables the app doesn't use. Some databases never had them, so lock
-- them only if they exist (texte_msg gets no policies at all = no access).
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['likes', 'comment_actions', 'texte_msg'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    END IF;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Helpers
-- -----------------------------------------------------------------------------

-- Membership check used by the messaging policies. SECURITY DEFINER so that the
-- participants policy can call it without recursing into itself.
CREATE OR REPLACE FUNCTION public.is_conversation_member(conv_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.participants
    WHERE conversation_id = conv_id AND user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_conversation_member(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.is_conversation_member(uuid) TO authenticated;

-- The creator of a conversation must be able to read it back (insert ... select)
-- and add participants before they are a participant themselves.
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid()
  REFERENCES public.users(user_id) ON DELETE SET NULL;

-- Create the profile row server-side on signup. With email confirmation on,
-- the browser has no session at signup time, so it cannot insert it itself.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_birthdate date;
BEGIN
  BEGIN
    v_birthdate := NULLIF(NEW.raw_user_meta_data->>'birthdate', '')::date;
  EXCEPTION WHEN others THEN
    v_birthdate := NULL;  -- never block signup over a malformed date
  END;

  INSERT INTO public.users (user_id, email, full_name, country, birthdate)
  VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data->>'full_name',
    NULLIF(NEW.raw_user_meta_data->>'country', ''),
    v_birthdate
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_flairr ON auth.users;
CREATE TRIGGER on_auth_user_created_flairr
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 3. Profiles
-- -----------------------------------------------------------------------------
CREATE POLICY users_select ON public.users
  FOR SELECT TO authenticated USING (true);

CREATE POLICY users_insert_self ON public.users
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY users_update_self ON public.users
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 4. Journeys, spaces, membership
-- -----------------------------------------------------------------------------
CREATE POLICY journeys_select ON public.journeys
  FOR SELECT TO authenticated USING (true);
CREATE POLICY journeys_write_own ON public.journeys
  FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY spaces_select ON public.spaces
  FOR SELECT TO authenticated USING (true);
CREATE POLICY spaces_insert_own ON public.spaces
  FOR INSERT TO authenticated WITH CHECK (space_owner = auth.uid());
CREATE POLICY spaces_update_own ON public.spaces
  FOR UPDATE TO authenticated
  USING (space_owner = auth.uid()) WITH CHECK (space_owner = auth.uid());
CREATE POLICY spaces_delete_own ON public.spaces
  FOR DELETE TO authenticated USING (space_owner = auth.uid());

CREATE POLICY join_spaces_select ON public.join_spaces
  FOR SELECT TO authenticated USING (true);
CREATE POLICY join_spaces_insert_self ON public.join_spaces
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY join_spaces_delete_self ON public.join_spaces
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 5. Posts (flurrs), media, comments, likes
-- -----------------------------------------------------------------------------
-- Who sees a post depends on flurrs.visibility (005_post_privacy_and_saved.sql):
--   public: everyone signed in; followers: the author's accepted followers;
--   private: the author only. The author always sees their own posts
--   (flurrs_write_own below also grants SELECT on them).
CREATE POLICY flurrs_select ON public.flurrs
  FOR SELECT TO authenticated
  USING (
    visibility = 'public'
    OR poster_id = auth.uid()
    OR (visibility = 'followers'
        AND EXISTS (SELECT 1 FROM public.request_follow rf
                    WHERE rf.requester_id = auth.uid()
                      AND rf.requested_id = flurrs.poster_id
                      AND rf.status = 'accepted'))
  );
CREATE POLICY flurrs_write_own ON public.flurrs
  FOR ALL TO authenticated
  USING (poster_id = auth.uid()) WITH CHECK (poster_id = auth.uid());

-- Media, likes and comment links are visible exactly when their post is: the
-- subquery on flurrs is itself filtered by flurrs_select.
CREATE POLICY flurr_files_select ON public.flurr_files
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.flurrs f WHERE f.flurr_id = flurr_files.flurr_id));
CREATE POLICY flurr_files_write_own ON public.flurr_files
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.flurrs f
                 WHERE f.flurr_id = flurr_files.flurr_id AND f.poster_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.flurrs f
                      WHERE f.flurr_id = flurr_files.flurr_id AND f.poster_id = auth.uid()));

CREATE POLICY comments_select ON public.comments
  FOR SELECT TO authenticated USING (true);
CREATE POLICY comments_write_own ON public.comments
  FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- flurr_action holds both likes and the comment -> flurr link rows.
CREATE POLICY flurr_action_select ON public.flurr_action
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.flurrs f WHERE f.flurr_id = flurr_action.flurr_id));
-- Like or comment only on posts you can see.
CREATE POLICY flurr_action_write_own ON public.flurr_action
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid()
              AND EXISTS (SELECT 1 FROM public.flurrs f WHERE f.flurr_id = flurr_action.flurr_id));

-- Saved posts (005): private to their owner; only posts you can see.
CREATE POLICY saved_flurrs_select_own ON public.saved_flurrs
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY saved_flurrs_insert_own ON public.saved_flurrs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid()
              AND EXISTS (SELECT 1 FROM public.flurrs f WHERE f.flurr_id = saved_flurrs.flurr_id));
CREATE POLICY saved_flurrs_delete_own ON public.saved_flurrs
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- likes / comment_actions are not used by the frontend yet; same rules.
-- Only if those legacy tables exist in this database.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['likes', 'comment_actions'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)', t || '_select', t);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated
                        USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())', t || '_write_own', t);
    END IF;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 6. Follows
-- -----------------------------------------------------------------------------
-- Accepted follows are public (follower counts on profiles); pending/rejected
-- requests are visible only to the two people involved.
CREATE POLICY request_follow_select ON public.request_follow
  FOR SELECT TO authenticated
  USING (status = 'accepted'
         OR requester_id = auth.uid()
         OR requested_id = auth.uid());

-- Only the requester creates a request, and only as 'pending'.
CREATE POLICY request_follow_insert ON public.request_follow
  FOR INSERT TO authenticated
  WITH CHECK (requester_id = auth.uid() AND status = 'pending');

-- The requested user accepts/rejects; the requester may only re-send (pending).
-- Covers the upsert(..., onConflict) the frontend uses to re-request.
CREATE POLICY request_follow_update ON public.request_follow
  FOR UPDATE TO authenticated
  USING (requester_id = auth.uid() OR requested_id = auth.uid())
  WITH CHECK (requested_id = auth.uid()
              OR (requester_id = auth.uid() AND status = 'pending'));

-- Either side can withdraw / remove.
CREATE POLICY request_follow_delete ON public.request_follow
  FOR DELETE TO authenticated
  USING (requester_id = auth.uid() OR requested_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 7. Messaging
-- -----------------------------------------------------------------------------
CREATE POLICY conversations_select ON public.conversations
  FOR SELECT TO authenticated
  USING (created_by = auth.uid() OR public.is_conversation_member(id));
CREATE POLICY conversations_insert ON public.conversations
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY conversations_delete ON public.conversations
  FOR DELETE TO authenticated USING (created_by = auth.uid());

CREATE POLICY participants_select ON public.participants
  FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id));

-- The creator adds both rows (self + the other person), and every row must
-- involve the creator, so nobody can drop two strangers into a chat.
CREATE POLICY participants_insert ON public.participants
  FOR INSERT TO authenticated
  WITH CHECK (
    (user_id = auth.uid() OR other_user_id = auth.uid())
    AND EXISTS (SELECT 1 FROM public.conversations c
                WHERE c.id = participants.conversation_id
                  AND c.created_by = auth.uid())
  );

CREATE POLICY messages_select ON public.messages
  FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id));
CREATE POLICY messages_insert ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid() AND public.is_conversation_member(conversation_id));
CREATE POLICY messages_delete_own ON public.messages
  FOR DELETE TO authenticated USING (author_id = auth.uid());

CREATE POLICY conversation_reads_own ON public.conversation_reads
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND public.is_conversation_member(conversation_id));

-- -----------------------------------------------------------------------------
-- 8. Notifications
-- -----------------------------------------------------------------------------
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- You can notify someone else, but only as yourself.
CREATE POLICY notifications_insert_as_actor ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (actor_id = auth.uid());

CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY notifications_delete_own ON public.notifications
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 9. Storage buckets (public read via public URL; writes restricted)
-- -----------------------------------------------------------------------------
-- flurr-files: path is "<flurr_id>/<file>", upload only into your own post.
DROP POLICY IF EXISTS flairr_flurr_files_insert ON storage.objects;
CREATE POLICY flairr_flurr_files_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'flurr-files'
    AND EXISTS (SELECT 1 FROM public.flurrs f
                WHERE f.flurr_id::text = (storage.foldername(name))[1]
                  AND f.poster_id = auth.uid())
  );

DROP POLICY IF EXISTS flairr_flurr_files_delete ON storage.objects;
CREATE POLICY flairr_flurr_files_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'flurr-files'
    AND EXISTS (SELECT 1 FROM public.flurrs f
                WHERE f.flurr_id::text = (storage.foldername(name))[1]
                  AND f.poster_id = auth.uid())
  );

-- profile-images: path is "<avatars|banners>/<uid>-<type>-<ts>.<ext>".
DROP POLICY IF EXISTS flairr_profile_images_insert ON storage.objects;
CREATE POLICY flairr_profile_images_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'profile-images'
    AND storage.filename(name) LIKE auth.uid()::text || '-%'
  );

DROP POLICY IF EXISTS flairr_profile_images_delete ON storage.objects;
CREATE POLICY flairr_profile_images_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'profile-images'
    AND storage.filename(name) LIKE auth.uid()::text || '-%'
  );

COMMIT;
