
-- Users
CREATE TABLE IF NOT EXISTS users (
  user_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text,
  email text UNIQUE,
  hashed_password text,
  country text,
  birthdate date,
  bio text,
  avatar_img text,
  cover_img text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Journeys
CREATE TABLE IF NOT EXISTS journeys (
  journey_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journey_name text NOT NULL,
  date_creation timestamptz DEFAULT now(),
  user_id uuid NOT NULL,
  CONSTRAINT fk_journeys_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- Spaces
CREATE TABLE IF NOT EXISTS spaces (
  space_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_name text NOT NULL,
  space_bio text,
  avatar_img text,
  cover_img text,
  space_owner uuid,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT fk_spaces_owner FOREIGN KEY (space_owner) REFERENCES users(user_id) ON DELETE SET NULL
);

-- Join-spaces (join table between users and spaces)
CREATE TABLE IF NOT EXISTS join_spaces (
  user_id uuid NOT NULL,
  space_id uuid NOT NULL,
  joined_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, space_id),
  CONSTRAINT fk_join_spaces_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_join_spaces_space FOREIGN KEY (space_id) REFERENCES spaces(space_id) ON DELETE CASCADE
);

-- Flurrs
CREATE TABLE IF NOT EXISTS flurrs (
  flurr_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text,
  content text,
  date_publish timestamptz DEFAULT now(),
  journey_id uuid,
  space_id uuid,
  poster_id uuid,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  -- who can see it: public | followers | private (rules in 002_rls.sql)
  visibility text NOT NULL DEFAULT 'public',
  CONSTRAINT flurrs_visibility_check CHECK (visibility IN ('public', 'followers', 'private')),
  CONSTRAINT flurrs_space_posts_public CHECK (space_id IS NULL OR visibility = 'public'),
  CONSTRAINT fk_flurrs_journey FOREIGN KEY (journey_id) REFERENCES journeys(journey_id) ON DELETE SET NULL,
  CONSTRAINT fk_flurrs_space FOREIGN KEY (space_id) REFERENCES spaces(space_id) ON DELETE SET NULL,
  CONSTRAINT fk_flurrs_poster FOREIGN KEY (poster_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- Flurr-files
-- link_id kept as text (could be storage path or url)
CREATE TABLE IF NOT EXISTS flurr_files (
  flurr_id uuid NOT NULL,
  link_url text NOT NULL,
  type text,
  created_at timestamptz DEFAULT now(),

  -- Composite primary key
  PRIMARY KEY (flurr_id, link_url),

  -- Foreign key
  CONSTRAINT fk_flurr_files_flurr
    FOREIGN KEY (flurr_id) REFERENCES flurrs(flurr_id) ON DELETE CASCADE
);

-- Comments
CREATE TABLE IF NOT EXISTS comments (
  comment_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content text NOT NULL,
  suprerior_comment_id uuid, -- parent comment (nullable)
  user_id uuid,              -- author of the comment (nullable if you want)
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT fk_comments_parent FOREIGN KEY (suprerior_comment_id) REFERENCES comments(comment_id) ON DELETE CASCADE,
  CONSTRAINT fk_comments_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS flurr_action (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  flurr_id uuid,
  comment_id uuid, -- could reference comments.comment_id (nullable)
  is_liked boolean DEFAULT false,
  acted_at timestamptz DEFAULT now(),
  CONSTRAINT fk_flurr_action_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_flurr_action_flurr FOREIGN KEY (flurr_id) REFERENCES flurrs(flurr_id) ON DELETE CASCADE,
  CONSTRAINT fk_flurr_action_comment FOREIGN KEY (comment_id) REFERENCES comments(comment_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS likes (
  user_id uuid NOT NULL,
  flurr_id uuid NOT NULL,
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, flurr_id),
  CONSTRAINT fk_likes_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_likes_flurr FOREIGN KEY (flurr_id) REFERENCES flurrs(flurr_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS comment_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,            -- actor who performed the action
  flurr_id uuid,                    -- optional link to the flurr
  comment_id uuid,                  -- optional link to the comment
  action_type text NOT NULL,        -- e.g. 'report', 'pin', 'flag', 'bookmark'
  action_meta jsonb,                -- extra data for the action
  created_at timestamptz DEFAULT now(),

  CONSTRAINT fk_comment_actions_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_comment_actions_flurr FOREIGN KEY (flurr_id) REFERENCES flurrs(flurr_id) ON DELETE CASCADE,
  CONSTRAINT fk_comment_actions_comment FOREIGN KEY (comment_id) REFERENCES comments(comment_id) ON DELETE CASCADE
);

-- Request-follow: the single source of truth for follows.
-- status 'accepted' = A follows B; 'pending' = waiting on B; 'rejected' = declined.
CREATE TABLE IF NOT EXISTS request_follow (
  id uuid UNIQUE DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL,
  requested_id uuid NOT NULL,
  status text, -- e.g. 'pending','accepted','rejected'
  date_request timestamptz DEFAULT now(),
  responded_at timestamptz,

  -- Composite primary key
  PRIMARY KEY (requester_id, requested_id),

  -- Foreign keys
  CONSTRAINT fk_request_follow_requester
    FOREIGN KEY (requester_id) REFERENCES users(user_id) ON DELETE CASCADE,

  CONSTRAINT fk_request_follow_requested
    FOREIGN KEY (requested_id) REFERENCES users(user_id) ON DELETE CASCADE
);


-- Messages (main message table)
CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL,
  user_id uuid NOT NULL,
  other_user_id uuid,
  joined_at timestamptz DEFAULT now(),
  CONSTRAINT fk_participants_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_participants_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_participants_other_user FOREIGN KEY (other_user_id) REFERENCES users(user_id) ON DELETE SET NULL,
  CONSTRAINT uq_participants_conversation_user UNIQUE (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid UNIQUE DEFAULT gen_random_uuid(),
  conversation_id uuid,
  author_id uuid,
  content text,
  created_at timestamptz DEFAULT now(),
  date_msg timestamptz DEFAULT now(),
  status text,  -- e.g. 'sent','delivered','read'
  CONSTRAINT fk_messages_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_messages_author FOREIGN KEY (author_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- Texte-msg (mapping between sender/receiver and message)
CREATE TABLE IF NOT EXISTS texte_msg (
  sender_id uuid NOT NULL,
  receiver_id uuid NOT NULL,
  msg_id uuid NOT NULL,
  sent_at timestamptz DEFAULT now(),
  PRIMARY KEY (sender_id, receiver_id, msg_id),
  CONSTRAINT fk_texte_msg_sender FOREIGN KEY (sender_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_texte_msg_receiver FOREIGN KEY (receiver_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_texte_msg_message FOREIGN KEY (msg_id) REFERENCES messages(message_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS conversation_reads (
  user_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  last_read_at timestamptz DEFAULT now(),
  last_read_message_id uuid,
  PRIMARY KEY (user_id, conversation_id),
  CONSTRAINT fk_conversation_reads_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_conversation_reads_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_conversation_reads_message FOREIGN KEY (last_read_message_id) REFERENCES messages(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  notification_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  
  user_id uuid NOT NULL,          -- who receives the notification
  actor_id uuid,                  -- who triggered it (nullable)
  
  type text NOT NULL,             -- e.g., 'like', 'comment', 'follow', 'request_accepted', 'message'
  content text,                   -- short text like "John liked your flurr"
  
  flurr_id uuid,                  -- optional (for like/comment)
  comment_id uuid,                -- optional (linked comment)
  request_id uuid,                -- optional (follow request)
  message_id uuid,                -- optional (message notif)
  
  status text DEFAULT 'unread',   -- 'unread' or 'read'
  
  created_at timestamptz DEFAULT now(),

  -- Foreign keys
  CONSTRAINT fk_notifications_user
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,

  CONSTRAINT fk_notifications_actor
    FOREIGN KEY (actor_id) REFERENCES users(user_id) ON DELETE SET NULL,

  CONSTRAINT fk_notifications_flurr
    FOREIGN KEY (flurr_id) REFERENCES flurrs(flurr_id) ON DELETE SET NULL,

  CONSTRAINT fk_notifications_comment
    FOREIGN KEY (comment_id) REFERENCES comments(comment_id) ON DELETE SET NULL,

  CONSTRAINT fk_notifications_request
    FOREIGN KEY (request_id) REFERENCES request_follow(id) ON DELETE SET NULL,

  CONSTRAINT fk_notifications_message
    FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE SET NULL
);

-- Saved posts (bookmarks)
CREATE TABLE IF NOT EXISTS saved_flurrs (
  user_id    uuid NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  flurr_id   uuid NOT NULL REFERENCES flurrs(flurr_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, flurr_id)
);
