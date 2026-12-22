# Database

Flairr has no custom server. The Angular app talks to Supabase directly, and
Row Level Security (RLS) policies decide what each user may read and write.

## Migrations

Run these in order in the Supabase SQL editor:

1. `migrations/init.sql`: tables
2. `migrations/002_rls.sql`: RLS policies, the signup trigger, and storage
   bucket rules. It can be re-run safely. It drops every existing policy on
   Flairr's tables first, so the file is the full set of rules.
3. `migrations/003_drop_friends.sql`: drops the legacy `friends` table.
   Follows live only in `request_follow` (`status = 'accepted'`).
4. `migrations/004_indexes.sql`: indexes on the columns feeds, comments,
   likes, messages and notifications filter by. Safe to run at any time.
5. `migrations/005_post_privacy_and_saved.sql`: post visibility
   (`public` / `followers` / `private`) and the `saved_flurrs` table.
   **Then re-run `002_rls.sql`**, which holds the rules for both.
6. `migrations/006_notifications_realtime.sql`: streams new notifications to
   the app (bell badge and side popup). Safe to run at any time.
7. `migrations/007_notification_fixes.sql`: lets notifications exist without a
   post (messages, follows) and drops dashboard-made notification triggers that
   duplicated the app's notifications and broke replies to replies.

For a brand-new database, `init.sql` already includes what 005 adds; running
005 afterwards is harmless.

## Demo data

`seed/` fills the database with fake people, posts, spaces, comments, likes,
follows and chats. Everything is text; photos are links, so nothing is
uploaded to Storage. The scripts read `SUPABASE_URL` and
`SUPABASE_SERVICE_KEY` from `backend/.env` (never commit that file).

```sh
node database/seed/seed.mjs              # dry run: shows what it would add
node database/seed/seed.mjs --apply      # adds it (prints a shared password)
node database/seed/cleanup.mjs --apply   # removes every seeded row and account
```

Seeded accounts use `@seed.example.com` emails; cleanup finds them by that.

## Testing the RLS policies locally

`migrations/tests/` runs the migrations against a plain local PostgreSQL. A
small stub stands in for Supabase's `auth` and `storage` schemas. The suite
then checks normal app actions and attacks as three different users.

```sh
createdb flairr_test
psql -d flairr_test -f migrations/tests/supabase_stub.sql
psql -d flairr_test -f migrations/init.sql
psql -d flairr_test -f migrations/002_rls.sql
psql -d flairr_test -f migrations/003_drop_friends.sql
psql -d flairr_test -f migrations/005_post_privacy_and_saved.sql
psql -d flairr_test -f migrations/tests/rls_tests.sql   # prints PASS/FAIL per check
dropdb flairr_test
```

Run the tests from this folder, against a throwaway database.
