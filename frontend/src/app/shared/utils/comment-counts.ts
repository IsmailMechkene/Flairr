// Comments form trees: a post links to its root comments through flurr_action,
// and replies point at their parent through comments.suprerior_comment_id.
// These helpers load only the trees that matter, one query per reply depth,
// instead of downloading every comment in the database.

import { selectIn } from './supabase-batch';

/** Safety stop for malformed (cyclic) data. */
const MAX_DEPTH = 50;

/**
 * Returns the given root comments plus all their replies, at any depth.
 * `columns` must include comment_id and suprerior_comment_id.
 */
export async function fetchCommentSubtrees(
  supabase: any,
  rootIds: string[],
  columns: string
): Promise<any[]> {
  const seen = new Set<string>();
  const all: any[] = [];

  let level = await selectIn(supabase, 'comments', columns, 'comment_id', Array.from(new Set(rootIds)));

  for (let depth = 0; level.length > 0 && depth < MAX_DEPTH; depth++) {
    const fresh = level.filter(c => c.comment_id && !seen.has(c.comment_id));
    if (fresh.length === 0) break;

    for (const c of fresh) seen.add(c.comment_id);
    all.push(...fresh);

    level = await selectIn(
      supabase,
      'comments',
      columns,
      'suprerior_comment_id',
      fresh.map(c => c.comment_id)
    );
  }

  return all;
}

/** Total comments (roots + replies) per post. */
export async function loadCommentCountsByFlurr(
  supabase: any,
  flurrIds: string[]
): Promise<Map<string, number>> {
  const uniqueFlurrIds = Array.from(new Set(flurrIds.filter(Boolean)));
  const counts = new Map<string, number>();

  if (uniqueFlurrIds.length === 0) {
    return counts;
  }

  let rootLinks: any[];
  try {
    rootLinks = await selectIn(
      supabase, 'flurr_action', 'flurr_id, comment_id', 'flurr_id', uniqueFlurrIds,
      q => q.not('comment_id', 'is', null)
    );
  } catch (error) {
    console.warn('loadCommentCountsByFlurr root links error', error);
    return counts;
  }

  const rootIdsByFlurr = new Map<string, Set<string>>();
  const allRootIds = new Set<string>();

  for (const link of rootLinks) {
    if (!link.flurr_id || !link.comment_id) continue;

    if (!rootIdsByFlurr.has(link.flurr_id)) {
      rootIdsByFlurr.set(link.flurr_id, new Set<string>());
    }
    rootIdsByFlurr.get(link.flurr_id)!.add(link.comment_id);
    allRootIds.add(link.comment_id);
  }

  if (allRootIds.size === 0) {
    return counts;
  }

  let comments: any[];
  try {
    comments = await fetchCommentSubtrees(
      supabase,
      Array.from(allRootIds),
      'comment_id, suprerior_comment_id'
    );
  } catch (error) {
    console.warn('loadCommentCountsByFlurr comments error', error);
    for (const [flurrId, rootIds] of rootIdsByFlurr.entries()) {
      counts.set(flurrId, rootIds.size);
    }
    return counts;
  }

  const existing = new Set<string>();
  const childrenByParent = new Map<string, string[]>();

  for (const comment of comments) {
    existing.add(comment.comment_id);
    if (comment.suprerior_comment_id) {
      const children = childrenByParent.get(comment.suprerior_comment_id) ?? [];
      children.push(comment.comment_id);
      childrenByParent.set(comment.suprerior_comment_id, children);
    }
  }

  for (const [flurrId, rootIds] of rootIdsByFlurr.entries()) {
    const seen = new Set<string>();
    const stack = Array.from(rootIds);

    while (stack.length > 0) {
      const commentId = stack.pop()!;
      if (seen.has(commentId) || !existing.has(commentId)) continue;

      seen.add(commentId);
      for (const childId of childrenByParent.get(commentId) ?? []) {
        stack.push(childId);
      }
    }

    counts.set(flurrId, seen.size);
  }

  return counts;
}
