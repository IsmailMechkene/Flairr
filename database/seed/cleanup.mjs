#!/usr/bin/env node
// Removes everything seed.mjs added: the *@seed.example.com accounts and all
// rows that belong to them or point at their posts, comments, spaces and chats.
//
//   node database/seed/cleanup.mjs           dry run: counts what would go
//   node database/seed/cleanup.mjs --apply   deletes it
//
// Real users' own posts are never deleted. If one was posted inside a seeded
// space it is kept and simply detached from that space.

import { loadEnv, client, inList, chunks, SEED_DOMAIN } from './lib.mjs';

const APPLY = process.argv.includes('--apply');

async function main() {
  const sb = client(loadEnv());

  /** Rows matching column IN ids, chunked. */
  const pick = async (table, column, ids, select = '*') => {
    const out = [];
    for (const part of chunks(ids)) out.push(...(await sb.select(table, `select=${select}&${column}=${inList(part)}`)));
    return out;
  };
  const del = async (table, column, ids) => {
    let n = 0;
    for (const part of chunks(ids)) {
      const filter = `${column}=${inList(part)}`;
      n += APPLY ? (await sb.remove(table, filter)).length : (await sb.select(table, `select=*&${filter}`)).length;
    }
    return n;
  };
  const uniq = list => [...new Set(list.filter(Boolean))];

  // Seeded accounts: profile rows and auth users with the seed email domain.
  const profileIds = (await sb.select('users', `select=user_id&email=like.*%40${SEED_DOMAIN}`)).map(u => u.user_id);
  const authUsers = [];
  for (let page = 1; ; page++) {
    const res = await sb.auth.listUsers(page);
    const list = res.users ?? res;
    authUsers.push(...list.filter(u => u.email?.endsWith(`@${SEED_DOMAIN}`)));
    if (list.length < 200) break;
  }
  const ids = uniq([...profileIds, ...authUsers.map(u => u.id)]);
  if (!ids.length) {
    console.log('No seed data found. Nothing to do.');
    return;
  }

  const flurrIds = (await pick('flurrs', 'poster_id', ids, 'flurr_id')).map(f => f.flurr_id);
  const spaceIds = (await pick('spaces', 'space_owner', ids, 'space_id')).map(s => s.space_id);

  // Comments on seeded posts or by seeded users, plus every reply under them.
  let commentIds = uniq([
    ...(await pick('flurr_action', 'flurr_id', flurrIds, 'comment_id')).map(a => a.comment_id),
    ...(await pick('comments', 'user_id', ids, 'comment_id')).map(c => c.comment_id)
  ]);
  const levels = [commentIds];
  for (let frontier = commentIds; frontier.length; ) {
    frontier = (await pick('comments', 'suprerior_comment_id', frontier, 'comment_id')).map(c => c.comment_id).filter(id => !commentIds.includes(id));
    if (frontier.length) {
      levels.push(frontier);
      commentIds = [...commentIds, ...frontier];
    }
  }

  const convIds = uniq([
    ...(await pick('participants', 'user_id', ids, 'conversation_id')).map(p => p.conversation_id),
    ...(await pick('conversations', 'created_by', ids, 'id')).map(c => c.id)
  ]);

  // Real users' posts inside seeded spaces: keep them, detach from the space.
  const strays = (await pick('flurrs', 'space_id', spaceIds, 'flurr_id,poster_id')).filter(f => !ids.includes(f.poster_id));

  console.log(`${APPLY ? 'Deleting' : 'Would delete'} seed data for ${ids.length} accounts:`);
  const counts = {};
  const step = async (label, table, column, list) => {
    if (!list.length) return;
    counts[label] = (counts[label] ?? 0) + (await del(table, column, list));
  };

  await step('notifications', 'notifications', 'user_id', ids);
  await step('notifications', 'notifications', 'actor_id', ids);
  await step('notifications', 'notifications', 'flurr_id', flurrIds);
  await step('saved_flurrs', 'saved_flurrs', 'user_id', ids);
  await step('saved_flurrs', 'saved_flurrs', 'flurr_id', flurrIds);
  await step('flurr_action', 'flurr_action', 'user_id', ids);
  await step('flurr_action', 'flurr_action', 'flurr_id', flurrIds);
  await step('flurr_action', 'flurr_action', 'comment_id', commentIds);
  for (const [table, cols] of [['comment_actions', ['user_id', 'flurr_id', 'comment_id']], ['likes', ['user_id', 'flurr_id']]]) {
    // Legacy tables the app no longer writes; cleared so they can't block deletes.
    for (const col of cols) {
      const list = col === 'user_id' ? ids : col === 'flurr_id' ? flurrIds : commentIds;
      try { await step(table, table, col, list); } catch { /* table may not exist */ }
    }
  }
  for (const level of [...levels].reverse()) await step('comments', 'comments', 'comment_id', level);
  await step('flurr_files', 'flurr_files', 'flurr_id', flurrIds);

  if (strays.length) {
    if (APPLY) for (const part of chunks(strays.map(s => s.flurr_id))) await sb.update('flurrs', `flurr_id=${inList(part)}`, { space_id: null, type: 'flurr' });
    console.log(`  (${strays.length} real user post${strays.length === 1 ? '' : 's'} in seeded spaces ${APPLY ? 'kept and detached' : 'would be kept and detached'})`);
  }

  await step('flurrs', 'flurrs', 'flurr_id', flurrIds);
  await step('join_spaces', 'join_spaces', 'user_id', ids);
  await step('join_spaces', 'join_spaces', 'space_id', spaceIds);
  await step('spaces', 'spaces', 'space_id', spaceIds);
  await step('journeys', 'journeys', 'user_id', ids);
  await step('request_follow', 'request_follow', 'requester_id', ids);
  await step('request_follow', 'request_follow', 'requested_id', ids);
  try {
    await step('friends', 'friends', 'follower_id', ids);
    await step('friends', 'friends', 'followed_id', ids);
  } catch { /* legacy table may not exist */ }
  await step('conversation_reads', 'conversation_reads', 'conversation_id', convIds);
  await step('messages', 'messages', 'conversation_id', convIds);
  await step('participants', 'participants', 'conversation_id', convIds);
  await step('conversations', 'conversations', 'id', convIds);
  await step('users', 'users', 'user_id', ids);

  for (const [label, n] of Object.entries(counts)) if (n) console.log(`  ${label.padEnd(19)} ${n}`);
  console.log(`  ${'auth accounts'.padEnd(19)} ${authUsers.length}`);

  if (!APPLY) {
    console.log('\nDry run. Nothing was deleted. Run with --apply to delete it.');
    return;
  }
  for (const u of authUsers) await sb.auth.deleteUser(u.id);
  console.log('\nDone. All seed data removed.');
}

main().catch(err => {
  console.error(err.message);
  process.exit(1);
});
