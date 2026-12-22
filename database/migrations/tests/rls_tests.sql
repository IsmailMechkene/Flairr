-- Attack/feature scenarios against 002_rls.sql. Each check prints PASS/FAIL.
\set QUIET on
\pset tuples_only on
\pset format unaligned

CREATE TABLE IF NOT EXISTS test_results (n serial, label text, got text, expected text, ok boolean);

-- Run q as a user (uid NULL = anon). q must return one text value.
-- Any error comes back as 'ERR'.
CREATE OR REPLACE FUNCTION t(label text, uid uuid, q text, expected text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
    IF uid IS NULL THEN EXECUTE 'SET LOCAL ROLE anon'; ELSE EXECUTE 'SET LOCAL ROLE authenticated'; END IF;
    EXECUTE q INTO r;
    EXECUTE 'RESET ROLE';
  EXCEPTION WHEN others THEN
    r := 'ERR';
    RAISE NOTICE '% -> %', label, SQLERRM;
  END;
  EXECUTE 'RESET ROLE';
  INSERT INTO test_results(label, got, expected, ok) VALUES (label, r, expected, r IS NOT DISTINCT FROM expected);
END $$;

-- Fixed IDs
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set C '''cccccccc-0000-0000-0000-000000000003'''

-- 1. Signup trigger
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  (:A, 'a@x.io', '{"full_name":"Alice","country":"MA","birthdate":"2000-01-02"}'),
  (:B, 'b@x.io', '{"full_name":"Bob","country":"FR","birthdate":"not-a-date"}'),
  (:C, 'c@x.io', '{"full_name":"Carol"}');

SELECT t('trigger: profile created with country+birthdate', :A,
  $q$select country||'|'||birthdate::text from users where user_id='aaaaaaaa-0000-0000-0000-000000000001'$q$, 'MA|2000-01-02');
SELECT t('trigger: bad birthdate does not block signup', :B,
  $q$select full_name||'|'||coalesce(birthdate::text,'null') from users where user_id='bbbbbbbb-0000-0000-0000-000000000002'$q$, 'Bob|null');

-- 2. Profiles
SELECT t('users: authed can read all profiles', :A, 'select count(*)::text from users', '3');
SELECT t('users: anon reads nothing', NULL, 'select count(*)::text from users', '0');
SELECT t('users: cannot edit someone else', :A,
  $q$with x as (update users set bio='pwned' where user_id='bbbbbbbb-0000-0000-0000-000000000002' returning 1) select count(*)::text from x$q$, '0');
SELECT t('users: can edit self', :A,
  $q$with x as (update users set bio='hi' where user_id='aaaaaaaa-0000-0000-0000-000000000001' returning 1) select count(*)::text from x$q$, '1');
SELECT t('users: cannot insert profile for another id', :A,
  $q$insert into users(user_id,email) values (gen_random_uuid(),'z@x.io') returning 'ok'$q$, 'ERR');
SELECT t('users: cannot delete anyone', :A,
  $q$with x as (delete from users where user_id='aaaaaaaa-0000-0000-0000-000000000001' returning 1) select count(*)::text from x$q$, '0');

-- 3. Posts
INSERT INTO flurrs(flurr_id, type, content, poster_id) VALUES ('f0000000-0000-0000-0000-00000000000a', 'flurr', 'A post', :A);
SELECT t('flurrs: cannot post as someone else', :B,
  $q$insert into flurrs(type,content,poster_id) values ('flurr','x','aaaaaaaa-0000-0000-0000-000000000001') returning 'ok'$q$, 'ERR');
SELECT t('flurrs: can post as self (insert+select)', :B,
  $q$insert into flurrs(type,content,poster_id) values ('flurr','x','bbbbbbbb-0000-0000-0000-000000000002') returning 'ok'$q$, 'ok');
SELECT t('flurrs: cannot delete others post', :B,
  $q$with x as (delete from flurrs where flurr_id='f0000000-0000-0000-0000-00000000000a' returning 1) select count(*)::text from x$q$, '0');
SELECT t('flurrs: cannot hijack others post via update', :B,
  $q$with x as (update flurrs set content='hacked' where flurr_id='f0000000-0000-0000-0000-00000000000a' returning 1) select count(*)::text from x$q$, '0');
SELECT t('flurr_files: cannot attach to others post', :B,
  $q$insert into flurr_files(flurr_id,link_url) values ('f0000000-0000-0000-0000-00000000000a','evil') returning 'ok'$q$, 'ERR');
SELECT t('flurr_files: owner can attach', :A,
  $q$insert into flurr_files(flurr_id,link_url) values ('f0000000-0000-0000-0000-00000000000a','pic') returning 'ok'$q$, 'ok');

-- 4. Comments + likes
SELECT t('comments: can comment as self', :B,
  $q$insert into comments(comment_id,content,user_id) values ('c0000000-0000-0000-0000-00000000000b','nice','bbbbbbbb-0000-0000-0000-000000000002') returning 'ok'$q$, 'ok');
SELECT t('comments: cannot comment as someone else', :B,
  $q$insert into comments(content,user_id) values ('x','aaaaaaaa-0000-0000-0000-000000000001') returning 'ok'$q$, 'ERR');
SELECT t('comments: cannot delete others comment', :A,
  $q$with x as (delete from comments where comment_id='c0000000-0000-0000-0000-00000000000b' returning 1) select count(*)::text from x$q$, '0');
SELECT t('flurr_action: link comment to post as self', :B,
  $q$insert into flurr_action(user_id,flurr_id,comment_id,is_liked) values ('bbbbbbbb-0000-0000-0000-000000000002','f0000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-00000000000b',false) returning 'ok'$q$, 'ok');
SELECT t('flurr_action: like as self', :B,
  $q$insert into flurr_action(user_id,flurr_id,is_liked) values ('bbbbbbbb-0000-0000-0000-000000000002','f0000000-0000-0000-0000-00000000000a',true) returning 'ok'$q$, 'ok');
SELECT t('flurr_action: everyone sees like counts', :C,
  $q$select count(*)::text from flurr_action where is_liked$q$, '1');
SELECT t('flurr_action: cannot remove others like', :A,
  $q$with x as (delete from flurr_action where user_id='bbbbbbbb-0000-0000-0000-000000000002' returning 1) select count(*)::text from x$q$, '0');

-- 5. Follow requests
SELECT t('request_follow: send request (upsert)', :A,
  $q$insert into request_follow(requester_id,requested_id,status) values ('aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002','pending')
     on conflict (requester_id,requested_id) do update set status='pending', responded_at=null returning 'ok'$q$, 'ok');
SELECT t('request_follow: re-send same request (upsert conflict path)', :A,
  $q$insert into request_follow(requester_id,requested_id,status) values ('aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002','pending')
     on conflict (requester_id,requested_id) do update set status='pending', responded_at=null returning 'ok'$q$, 'ok');
SELECT t('request_follow: cannot self-accept on insert', :C,
  $q$insert into request_follow(requester_id,requested_id,status) values ('cccccccc-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000001','accepted') returning 'ok'$q$, 'ERR');
SELECT t('request_follow: requester cannot accept own request', :A,
  $q$update request_follow set status='accepted' where requester_id='aaaaaaaa-0000-0000-0000-000000000001' returning 'ok'$q$, 'ERR');
SELECT t('request_follow: cannot forge request from someone else', :C,
  $q$insert into request_follow(requester_id,requested_id,status) values ('bbbbbbbb-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','pending') returning 'ok'$q$, 'ERR');
SELECT t('request_follow: outsider cannot see pending request', :C,
  'select count(*)::text from request_follow', '0');
SELECT t('request_follow: target accepts', :B,
  $q$with x as (update request_follow set status='accepted', responded_at=now() where requester_id='aaaaaaaa-0000-0000-0000-000000000001' and requested_id='bbbbbbbb-0000-0000-0000-000000000002' returning 1) select count(*)::text from x$q$, '1');
SELECT t('request_follow: accepted follow is public', :C,
  'select count(*)::text from request_follow', '1');
SELECT t('request_follow: outsider cannot delete a follow', :C,
  $q$with x as (delete from request_follow returning 1) select count(*)::text from x$q$, '0');
-- FriendsService.unfollow: the requester deletes the row whatever its status.
SELECT t('request_follow: C sends request to A', :C,
  $q$insert into request_follow(requester_id,requested_id,status) values ('cccccccc-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000001','pending') returning 'ok'$q$, 'ok');
SELECT t('request_follow: requester cancels pending request (unfollow)', :C,
  $q$with x as (delete from request_follow where requester_id='cccccccc-0000-0000-0000-000000000003' and requested_id='aaaaaaaa-0000-0000-0000-000000000001' returning 1) select count(*)::text from x$q$, '1');
-- FriendsService.removeFollower: the followed user deletes the accepted row.
SELECT t('request_follow: followed user removes follower', :B,
  $q$with x as (delete from request_follow where requester_id='aaaaaaaa-0000-0000-0000-000000000001' and requested_id='bbbbbbbb-0000-0000-0000-000000000002' and status='accepted' returning 1) select count(*)::text from x$q$, '1');
SELECT t('friends: legacy table is gone', :A,
  $q$select to_regclass('public.friends')::text$q$, NULL);

-- 6. Messaging (mirrors MessagingService.findOrCreateConversation)
SELECT t('conversations: create + read back id', :A,
  $q$insert into conversations(id, created_at) values ('d0000000-0000-0000-0000-0000000000ab', now()) returning id::text$q$, 'd0000000-0000-0000-0000-0000000000ab');
SELECT t('participants: creator adds self + other', :A,
  $q$with x as (insert into participants(conversation_id,user_id,other_user_id) values
     ('d0000000-0000-0000-0000-0000000000ab','aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002'),
     ('d0000000-0000-0000-0000-0000000000ab','bbbbbbbb-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001') returning 1) select count(*)::text from x$q$, '2');
SELECT t('participants: outsider cannot join a conversation', :C,
  $q$insert into participants(conversation_id,user_id,other_user_id) values ('d0000000-0000-0000-0000-0000000000ab','cccccccc-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000001') returning 'ok'$q$, 'ERR');
SELECT t('messages: member A sends', :A,
  $q$insert into messages(conversation_id,author_id,content) values ('d0000000-0000-0000-0000-0000000000ab','aaaaaaaa-0000-0000-0000-000000000001','hey') returning 'ok'$q$, 'ok');
SELECT t('messages: member B replies', :B,
  $q$insert into messages(conversation_id,author_id,content) values ('d0000000-0000-0000-0000-0000000000ab','bbbbbbbb-0000-0000-0000-000000000002','yo') returning 'ok'$q$, 'ok');
SELECT t('messages: member B reads thread', :B,
  'select count(*)::text from messages', '2');
SELECT t('messages: outsider reads nothing', :C,
  'select count(*)::text from messages', '0');
SELECT t('messages: outsider cannot post into thread', :C,
  $q$insert into messages(conversation_id,author_id,content) values ('d0000000-0000-0000-0000-0000000000ab','cccccccc-0000-0000-0000-000000000003','spam') returning 'ok'$q$, 'ERR');
SELECT t('messages: cannot impersonate another member', :B,
  $q$insert into messages(conversation_id,author_id,content) values ('d0000000-0000-0000-0000-0000000000ab','aaaaaaaa-0000-0000-0000-000000000001','fake') returning 'ok'$q$, 'ERR');
SELECT t('participants: B sees both rows (find-existing path)', :B,
  $q$select count(*)::text from participants where user_id in ('aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002')$q$, '2');
SELECT t('participants: outsider sees nothing', :C,
  'select count(*)::text from participants', '0');
SELECT t('conversations: outsider cannot see it', :C,
  'select count(*)::text from conversations', '0');
SELECT t('participants: cannot put two strangers in a chat', :C,
  $q$with c as (insert into conversations(created_at) values (now()) returning id)
     insert into participants(conversation_id,user_id,other_user_id) select id,'aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002' from c returning 'ok'$q$, 'ERR');
SELECT t('conversation_reads: member marks read (upsert)', :B,
  $q$insert into conversation_reads(user_id,conversation_id) values ('bbbbbbbb-0000-0000-0000-000000000002','d0000000-0000-0000-0000-0000000000ab')
     on conflict (user_id,conversation_id) do update set last_read_at=now() returning 'ok'$q$, 'ok');
SELECT t('conversation_reads: outsider cannot', :C,
  $q$insert into conversation_reads(user_id,conversation_id) values ('cccccccc-0000-0000-0000-000000000003','d0000000-0000-0000-0000-0000000000ab') returning 'ok'$q$, 'ERR');

-- 7. Notifications
SELECT t('notifications: notify someone as self', :A,
  $q$insert into notifications(user_id,actor_id,type,content) values ('bbbbbbbb-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','like','liked your post') returning 'ok'$q$, 'ok');
SELECT t('notifications: cannot spoof actor', :C,
  $q$insert into notifications(user_id,actor_id,type,content) values ('bbbbbbbb-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','like','spoof') returning 'ok'$q$, 'ERR');
SELECT t('notifications: sender cannot read recipients inbox', :A,
  'select count(*)::text from notifications', '0');
SELECT t('notifications: recipient reads own', :B,
  'select count(*)::text from notifications', '1');
SELECT t('notifications: recipient marks read', :B,
  $q$with x as (update notifications set read_at=now() returning 1) select count(*)::text from x$q$, '1');

-- 8. Spaces
SELECT t('spaces: create as owner', :A,
  $q$insert into spaces(space_id,space_name,space_owner) values ('e0000000-0000-0000-0000-00000000000a','Club','aaaaaaaa-0000-0000-0000-000000000001') returning 'ok'$q$, 'ok');
SELECT t('spaces: non-owner cannot edit', :B,
  $q$with x as (update spaces set space_name='mine' returning 1) select count(*)::text from x$q$, '0');
SELECT t('join_spaces: join as self', :B,
  $q$insert into join_spaces(user_id,space_id) values ('bbbbbbbb-0000-0000-0000-000000000002','e0000000-0000-0000-0000-00000000000a') returning 'ok'$q$, 'ok');
SELECT t('join_spaces: cannot enroll someone else', :B,
  $q$insert into join_spaces(user_id,space_id) values ('cccccccc-0000-0000-0000-000000000003','e0000000-0000-0000-0000-00000000000a') returning 'ok'$q$, 'ERR');

-- 9. Storage
SELECT t('storage: upload into own post folder', :A,
  $q$insert into storage.objects(bucket_id,name) values ('flurr-files','f0000000-0000-0000-0000-00000000000a/x.png') returning 'ok'$q$, 'ok');
SELECT t('storage: cannot upload into others post folder', :B,
  $q$insert into storage.objects(bucket_id,name) values ('flurr-files','f0000000-0000-0000-0000-00000000000a/evil.png') returning 'ok'$q$, 'ERR');
SELECT t('storage: own avatar upload', :A,
  $q$insert into storage.objects(bucket_id,name) values ('profile-images','avatars/aaaaaaaa-0000-0000-0000-000000000001-avatar-1.png') returning 'ok'$q$, 'ok');
SELECT t('storage: cannot overwrite/plant others avatar', :B,
  $q$insert into storage.objects(bucket_id,name) values ('profile-images','avatars/aaaaaaaa-0000-0000-0000-000000000001-avatar-2.png') returning 'ok'$q$, 'ERR');

-- 10. Post privacy (005) and saved posts
-- Setup as the test runner (bypasses RLS): A posts for followers and privately;
-- B follows A, C does not.
INSERT INTO flurrs(flurr_id, type, content, poster_id, visibility) VALUES
  ('f0000000-0000-0000-0000-0000000000f0', 'flurr', 'Followers only', 'aaaaaaaa-0000-0000-0000-000000000001', 'followers'),
  ('f0000000-0000-0000-0000-0000000000f1', 'flurr', 'Just me',        'aaaaaaaa-0000-0000-0000-000000000001', 'private');
INSERT INTO flurr_files(flurr_id, link_url) VALUES ('f0000000-0000-0000-0000-0000000000f0', 'followers-pic');
INSERT INTO request_follow(requester_id, requested_id, status) VALUES
  ('bbbbbbbb-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'accepted');

SELECT t('privacy: existing posts default to public', :C,
  $q$select visibility from flurrs where flurr_id='f0000000-0000-0000-0000-00000000000a'$q$, 'public');
SELECT t('privacy: follower sees followers-only post', :B,
  $q$select count(*)::text from flurrs where flurr_id='f0000000-0000-0000-0000-0000000000f0'$q$, '1');
SELECT t('privacy: non-follower cannot see followers-only post', :C,
  $q$select count(*)::text from flurrs where flurr_id='f0000000-0000-0000-0000-0000000000f0'$q$, '0');
SELECT t('privacy: follower cannot see private post', :B,
  $q$select count(*)::text from flurrs where flurr_id='f0000000-0000-0000-0000-0000000000f1'$q$, '0');
SELECT t('privacy: author sees own private post', :A,
  $q$select count(*)::text from flurrs where flurr_id='f0000000-0000-0000-0000-0000000000f1'$q$, '1');
SELECT t('privacy: media hidden with the post', :C,
  $q$select count(*)::text from flurr_files where flurr_id='f0000000-0000-0000-0000-0000000000f0'$q$, '0');
SELECT t('privacy: media visible to follower', :B,
  $q$select count(*)::text from flurr_files where flurr_id='f0000000-0000-0000-0000-0000000000f0'$q$, '1');
SELECT t('privacy: cannot like a post you cannot see', :C,
  $q$insert into flurr_action(user_id,flurr_id,is_liked) values ('cccccccc-0000-0000-0000-000000000003','f0000000-0000-0000-0000-0000000000f0',true) returning 'ok'$q$, 'ERR');
SELECT t('privacy: follower can like followers-only post', :B,
  $q$insert into flurr_action(user_id,flurr_id,is_liked) values ('bbbbbbbb-0000-0000-0000-000000000002','f0000000-0000-0000-0000-0000000000f0',true) returning 'ok'$q$, 'ok');
SELECT t('privacy: likes on hidden post are hidden', :C,
  $q$select count(*)::text from flurr_action where flurr_id='f0000000-0000-0000-0000-0000000000f0'$q$, '0');
SELECT t('privacy: author can make a post private', :A,
  $q$with x as (update flurrs set visibility='private' where flurr_id='f0000000-0000-0000-0000-0000000000f0' returning 1) select count(*)::text from x$q$, '1');
SELECT t('privacy: follower loses access once private', :B,
  $q$select count(*)::text from flurrs where flurr_id='f0000000-0000-0000-0000-0000000000f0'$q$, '0');
SELECT t('privacy: unknown visibility rejected', :A,
  $q$insert into flurrs(type,content,poster_id,visibility) values ('flurr','x','aaaaaaaa-0000-0000-0000-000000000001','secret') returning 'ok'$q$, 'ERR');
SELECT t('privacy: space posts cannot be private', :A,
  $q$insert into flurrs(type,content,poster_id,space_id,visibility) values ('space','x','aaaaaaaa-0000-0000-0000-000000000001','e0000000-0000-0000-0000-00000000000a','private') returning 'ok'$q$, 'ERR');

SELECT t('saved: save a visible post', :B,
  $q$insert into saved_flurrs(user_id,flurr_id) values ('bbbbbbbb-0000-0000-0000-000000000002','f0000000-0000-0000-0000-00000000000a') returning 'ok'$q$, 'ok');
SELECT t('saved: cannot save a post you cannot see', :B,
  $q$insert into saved_flurrs(user_id,flurr_id) values ('bbbbbbbb-0000-0000-0000-000000000002','f0000000-0000-0000-0000-0000000000f1') returning 'ok'$q$, 'ERR');
SELECT t('saved: cannot save for someone else', :C,
  $q$insert into saved_flurrs(user_id,flurr_id) values ('bbbbbbbb-0000-0000-0000-000000000002','f0000000-0000-0000-0000-00000000000a') returning 'ok'$q$, 'ERR');
SELECT t('saved: owner sees own saves', :B, 'select count(*)::text from saved_flurrs', '1');
SELECT t('saved: others cannot see them', :C, 'select count(*)::text from saved_flurrs', '0');
SELECT t('saved: others cannot remove them', :A,
  $q$with x as (delete from saved_flurrs returning 1) select count(*)::text from x$q$, '0');
SELECT t('saved: owner unsaves', :B,
  $q$with x as (delete from saved_flurrs returning 1) select count(*)::text from x$q$, '1');

-- 11. Legacy table locked
-- Some databases never had this table; then there is nothing to reach.
SELECT t('texte_msg: no access at all (or table absent)', :A,
  $q$select case when to_regclass('public.texte_msg') is null then '0'
     else (xpath('/row/count/text()', query_to_xml('select count(*) from public.texte_msg', false, true, '')))[1]::text end$q$, '0');

\pset tuples_only off
\pset format aligned
SELECT n, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, label, got, expected FROM test_results ORDER BY n;
SELECT count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed FROM test_results;
