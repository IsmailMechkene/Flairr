export async function loadCommentCountsByFlurr(
  supabase: any,
  flurrIds: string[]
): Promise<Map<string, number>> {
  const uniqueFlurrIds = Array.from(new Set(flurrIds.filter(Boolean)));
  const counts = new Map<string, number>();

  if (uniqueFlurrIds.length === 0) {
    return counts;
  }

  const { data: rootLinks, error: rootLinksError } = await supabase
    .from('flurr_action')
    .select('flurr_id, comment_id')
    .in('flurr_id', uniqueFlurrIds)
    .not('comment_id', 'is', null);

  if (rootLinksError) {
    console.warn('loadCommentCountsByFlurr root links error', rootLinksError);
    return counts;
  }

  const rootIdsByFlurr = new Map<string, Set<string>>();
  const allRootIds = new Set<string>();

  for (const link of rootLinks ?? []) {
    if (!link.flurr_id || !link.comment_id) {
      continue;
    }

    if (!rootIdsByFlurr.has(link.flurr_id)) {
      rootIdsByFlurr.set(link.flurr_id, new Set<string>());
    }

    rootIdsByFlurr.get(link.flurr_id)!.add(link.comment_id);
    allRootIds.add(link.comment_id);
  }

  if (allRootIds.size === 0) {
    return counts;
  }

  const { data: comments, error: commentsError } = await supabase
    .from('comments')
    .select('comment_id, suprerior_comment_id');

  if (commentsError) {
    console.warn('loadCommentCountsByFlurr comments error', commentsError);
    for (const [flurrId, rootIds] of rootIdsByFlurr.entries()) {
      counts.set(flurrId, rootIds.size);
    }
    return counts;
  }

  const commentsById = new Set<string>();
  const childrenByParent = new Map<string, string[]>();

  for (const comment of comments ?? []) {
    if (!comment.comment_id) {
      continue;
    }

    commentsById.add(comment.comment_id);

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

      if (seen.has(commentId) || !commentsById.has(commentId)) {
        continue;
      }

      seen.add(commentId);

      for (const childId of childrenByParent.get(commentId) ?? []) {
        stack.push(childId);
      }
    }

    counts.set(flurrId, seen.size);
  }

  return counts;
}
