#!/usr/bin/env node
// Adds fake users, journeys, posts, spaces, comments, likes, follows and chats.
//
//   node database/seed/seed.mjs           dry run: shows what it would add
//   node database/seed/seed.mjs --apply   writes it
//   node database/seed/cleanup.mjs --apply   removes all of it again
//
// Free-tier friendly: only rows of text (well under 1 MB) and 10 auth users.
// Nothing is uploaded to Storage; photos are links (see data.mjs).

import { randomUUID, randomBytes } from 'node:crypto';
import { loadEnv, client, rng, SEED_DOMAIN } from './lib.mjs';
import { USERS, SPACES, COMMENTS, REPLIES, CONVERSATIONS, COVER_IDS } from './data.mjs';

const APPLY = process.argv.includes('--apply');
const r = rng(2026);
const now = Date.now();
const DAY = 86_400_000;
const iso = t => new Date(Math.min(t, now - 60_000)).toISOString();
const between = (from, to) => from + r.next() * Math.max(0, to - from);

/* ---------- build everything in memory first ---------- */

function build() {
  const db = {
    users: [], journeys: [], spaces: [], join_spaces: [], flurrs: [], flurr_files: [],
    comments: [], flurr_action: [], request_follow: [], notifications: [], saved_flurrs: [],
    conversations: [], participants: [], messages: [], conversation_reads: []
  };
  const byKey = {};

  for (const [i, u] of USERS.entries()) {
    const id = randomUUID();
    const joined = now - (30 + r.int(0, 20)) * DAY;
    byKey[u.key] = { ...u, id, joined };
    db.users.push({
      user_id: id,
      email: `${u.key}@${SEED_DOMAIN}`,
      full_name: u.name,
      country: u.country,
      birthdate: u.birthdate,
      bio: u.bio,
      avatar_img: `https://randomuser.me/api/portraits/${u.portrait}.jpg`,
      cover_img: `https://picsum.photos/id/${COVER_IDS[i % COVER_IDS.length]}/1500/500`,
      created_at: iso(joined)
    });

    const journeyId = randomUUID();
    db.journeys.push({ journey_id: journeyId, journey_name: u.journey, user_id: id, date_creation: iso(now - 26 * DAY) });

    // Posts spread from ~25 days ago to yesterday, oldest first.
    const step = 24 / u.posts.length;
    u.posts.forEach((p, n) => {
      const t = now - (25 - n * step - r.next() * step * 0.6) * DAY;
      const flurrId = randomUUID();
      db.flurrs.push({
        flurr_id: flurrId, type: 'flurr', content: p.text, journey_id: journeyId, space_id: null,
        poster_id: id, visibility: 'public', created_at: iso(t), date_publish: iso(t), updated_at: iso(t)
      });
      if (p.image) db.flurr_files.push({ flurr_id: flurrId, link_url: p.image, type: 'image', created_at: iso(t) });
    });
  }

  for (const s of SPACES) {
    const spaceId = randomUUID();
    const owner = byKey[s.owner];
    const created = now - r.int(18, 28) * DAY;
    db.spaces.push({
      space_id: spaceId, space_name: s.name, space_bio: s.bio, avatar_img: s.avatar, cover_img: s.cover,
      space_owner: owner.id, created_at: iso(created), updated_at: iso(created)
    });
    for (const m of s.members) db.join_spaces.push({ user_id: byKey[m].id, space_id: spaceId, joined_at: iso(between(created, now - 3 * DAY)) });
    s.posts.forEach((p, n) => {
      const t = now - (9 - n * 4 - r.next() * 3) * DAY;
      db.flurrs.push({
        flurr_id: randomUUID(), type: 'space', content: p.text, journey_id: null, space_id: spaceId,
        poster_id: byKey[p.by].id, visibility: 'public', created_at: iso(t), date_publish: iso(t), updated_at: iso(t)
      });
    });
  }

  const people = Object.values(byKey);
  const nameOf = id => people.find(p => p.id === id)?.name;

  // Follows: everyone follows 3-5 others (accepted), plus two pending requests.
  const followPairs = new Set();
  for (const p of people) {
    for (const other of r.sample(people.filter(o => o.id !== p.id), r.int(3, 5))) {
      followPairs.add(`${p.id}|${other.id}`);
      const asked = between(p.joined, now - 10 * DAY);
      db.request_follow.push({ requester_id: p.id, requested_id: other.id, status: 'accepted', date_request: iso(asked), responded_at: iso(asked + r.int(1, 30) * 3_600_000) });
    }
  }
  for (const [a, b] of [['mehdi', 'sofia'], ['ines', 'omar']]) {
    if (followPairs.has(`${byKey[a].id}|${byKey[b].id}`)) continue;
    db.request_follow.push({ requester_id: byKey[a].id, requested_id: byKey[b].id, status: 'pending', date_request: iso(now - 2 * DAY), responded_at: null });
  }

  // Likes, comments and replies on every post, with the notifications the app would have sent.
  const notify = (to, from, type, content, flurrId, t) => {
    if (to === from) return;
    db.notifications.push({ user_id: to, actor_id: from, type, content, flurr_id: flurrId, created_at: iso(t), read_at: t < now - 2 * DAY ? iso(t + 3_600_000) : null });
  };

  for (const f of db.flurrs) {
    const posted = Date.parse(f.created_at);
    const others = people.filter(p => p.id !== f.poster_id);

    for (const liker of r.sample(others, r.int(1, 7))) {
      const t = between(posted, now - 3_600_000);
      db.flurr_action.push({ action_id: randomUUID(), user_id: liker.id, flurr_id: f.flurr_id, comment_id: null, is_liked: true, acted_at: iso(t) });
      notify(f.poster_id, liker.id, 'like', 'liked your post', f.flurr_id, t);
    }

    for (const commenter of r.sample(others, r.int(0, 4))) {
      const t = between(posted, now - 2 * 3_600_000);
      const commentId = randomUUID();
      db.comments.push({ comment_id: commentId, content: r.pick(COMMENTS), user_id: commenter.id, suprerior_comment_id: null, created_at: iso(t), updated_at: iso(t) });
      db.flurr_action.push({ action_id: randomUUID(), user_id: commenter.id, flurr_id: f.flurr_id, comment_id: commentId, is_liked: false, acted_at: iso(t) });
      notify(f.poster_id, commenter.id, 'comment', 'commented on your post', f.flurr_id, t);

      if (r.next() < 0.4) {
        const rt = between(t, now - 3_600_000);
        db.comments.push({ comment_id: randomUUID(), content: r.pick(REPLIES), user_id: f.poster_id, suprerior_comment_id: commentId, created_at: iso(rt), updated_at: iso(rt) });
        notify(commenter.id, f.poster_id, 'reply', 'replied to your comment', f.flurr_id, rt);
      }
    }
  }

  // A couple of saved posts each.
  for (const p of people) {
    for (const f of r.sample(db.flurrs.filter(f => f.poster_id !== p.id), r.int(1, 2))) {
      db.saved_flurrs.push({ user_id: p.id, flurr_id: f.flurr_id, created_at: iso(now - r.int(1, 8) * DAY) });
    }
  }

  // Chats.
  for (const c of CONVERSATIONS) {
    const a = byKey[c.a], b = byKey[c.b];
    const convId = randomUUID();
    let t = now - r.int(2, 6) * DAY;
    db.conversations.push({ id: convId, created_by: a.id, created_at: iso(t) });
    db.participants.push(
      { id: randomUUID(), conversation_id: convId, user_id: a.id, other_user_id: b.id, joined_at: iso(t) },
      { id: randomUUID(), conversation_id: convId, user_id: b.id, other_user_id: a.id, joined_at: iso(t) }
    );
    let last = null;
    for (const [who, text] of c.lines) {
      t += r.int(2, 40) * 60_000;
      last = { id: randomUUID(), conversation_id: convId, author_id: byKey[who].id, content: text, created_at: iso(t) };
      db.messages.push(last);
    }
    for (const u of [a, b]) db.conversation_reads.push({ user_id: u.id, conversation_id: convId, last_read_at: iso(t + 60_000), last_read_message_id: last.id });
  }

  return { db, people, nameOf };
}

/* ---------- write ---------- */

async function main() {
  const env = loadEnv();
  const sb = client(env);

  const existing = await sb.select('users', `select=user_id&email=like.*%40${SEED_DOMAIN}&limit=1`);
  if (existing.length) {
    console.error(`Seed users already exist (*@${SEED_DOMAIN}). Run cleanup.mjs --apply first.`);
    process.exit(1);
  }

  const { db } = build();

  console.log(`\n${APPLY ? 'Writing' : 'Would add'}:`);
  for (const [table, rows] of Object.entries(db)) if (rows.length) console.log(`  ${table.padEnd(19)} ${rows.length}`);
  const bytes = JSON.stringify(db).length;
  console.log(`  ≈ ${(bytes / 1024).toFixed(0)} KB of text, 0 bytes of storage\n`);

  if (!APPLY) {
    console.log('Dry run. Nothing was written. Run with --apply to add it.');
    return;
  }

  const password = `Flairr-${randomBytes(6).toString('base64url')}!`;

  try {
    // Auth accounts first: public.users may reference auth.users. The signup
    // trigger (002_rls.sql) creates the profile row; the upsert fills the rest.
    for (const u of db.users) {
      const created = await sb.auth.createUser({
        email: u.email,
        password,
        email_confirm: true,
        user_metadata: { full_name: u.full_name, country: u.country, birthdate: u.birthdate, seed: true }
      });
      const oldId = u.user_id;
      u.user_id = created.id ?? created.user?.id;
      // Re-point everything built with the placeholder id.
      for (const rows of Object.values(db)) {
        for (const row of rows) for (const k of Object.keys(row)) if (row[k] === oldId) row[k] = u.user_id;
      }
    }
    await sb.upsert('users', db.users, 'user_id');

    const order = ['journeys', 'spaces', 'join_spaces', 'flurrs', 'flurr_files', 'comments', 'flurr_action',
      'request_follow', 'notifications', 'saved_flurrs', 'conversations', 'participants', 'messages', 'conversation_reads'];
    for (const table of order) {
      if (table === 'comments') {
        // Same order as the app: top-level comments, their links to the post,
        // then replies.
        await sb.insert('comments', db.comments.filter(c => !c.suprerior_comment_id));
        await sb.insert('flurr_action', db.flurr_action.filter(a => a.comment_id));
        await sb.insert('comments', db.comments.filter(c => c.suprerior_comment_id));
      } else if (table === 'flurr_action') {
        await sb.insert('flurr_action', db.flurr_action.filter(a => !a.comment_id));
      } else {
        await sb.insert(table, db[table]);
      }
      console.log(`  ✓ ${table}`);
    }
  } catch (err) {
    console.error(`\nFailed: ${err.message}`);
    console.error('Run `node database/seed/cleanup.mjs --apply` to remove whatever was added.');
    process.exit(1);
  }

  console.log(`\nDone. Sign in as any of them with password: ${password}`);
  console.log(db.users.map(u => `  ${u.email}  (${u.full_name})`).join('\n'));
}

main().catch(err => {
  console.error(err.message);
  process.exit(1);
});
