import { supabase } from '../../core/supabase/supabase.client';
import { CommentNode } from '../components/post-components/comment-tree/comment-node';
import { fetchCommentSubtrees } from './comment-counts';

const DEFAULT_AVATAR = 'assets/images/default-profile-picture.png';

const COMMENT_FIELDS = `
  comment_id,
  content,
  user_id,
  suprerior_comment_id,
  created_at,
  user:user_id (
    user_id,
    full_name,
    avatar_img,
    email
  )
`;

export function commentFromRow(c: any): CommentNode {
  const user = Array.isArray(c.user) ? c.user[0] : c.user;
  const name = user?.full_name ?? (user?.email ? user.email.split('@')[0] : 'Anonymous');
  const node = new CommentNode(c.content, {
    name,
    avatarUrl: user?.avatar_img || DEFAULT_AVATAR,
    userId: c.user_id
  });
  node.id = c.comment_id;
  node.userId = c.user_id;
  node.createdAt = c.created_at;
  return node;
}

/**
 * Loads a post's comments as a tree: root comments are linked to the post
 * through flurr_action, replies hang off their parent comment.
 * Roots come oldest first; replies too.
 */
export async function loadCommentThread(flurrId: string): Promise<{ roots: CommentNode[]; total: number }> {
  const { data: actions, error } = await supabase
    .from('flurr_action')
    .select('comment_id')
    .eq('flurr_id', flurrId)
    .not('comment_id', 'is', null);

  if (error) throw error;

  const rootIds = Array.from(new Set((actions ?? []).map((a: any) => a.comment_id).filter(Boolean))) as string[];
  if (rootIds.length === 0) return { roots: [], total: 0 };

  const rows: any[] = await fetchCommentSubtrees(supabase, rootIds, COMMENT_FIELDS);
  rows.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));

  const rootSet = new Set(rootIds);
  const nodes = new Map<string, CommentNode>();
  for (const r of rows) nodes.set(r.comment_id, commentFromRow(r));

  const roots: CommentNode[] = [];
  for (const r of rows) {
    const node = nodes.get(r.comment_id)!;
    if (rootSet.has(r.comment_id)) {
      roots.push(node);
    } else if (r.suprerior_comment_id) {
      nodes.get(r.suprerior_comment_id)?.addAnwser(node);
    }
  }

  // Count only what is reachable from this post's roots.
  let total = 0;
  const walk = (list: CommentNode[]) => {
    for (const n of list) {
      total++;
      walk(n.anwsers);
    }
  };
  walk(roots);

  return { roots, total };
}

/** Adds a root comment to a post and notifies the post's author. */
export async function addRootComment(
  flurrId: string,
  uid: string,
  content: string,
  posterId?: string | null
): Promise<CommentNode> {
  const { data: row, error } = await supabase
    .from('comments')
    .insert([{ content, user_id: uid, suprerior_comment_id: null, created_at: new Date().toISOString() }])
    .select(COMMENT_FIELDS)
    .single();

  if (error || !row) throw error ?? new Error('Comment not saved');

  const { error: linkErr } = await supabase.from('flurr_action').insert([
    { user_id: uid, flurr_id: flurrId, comment_id: row.comment_id, is_liked: false, acted_at: new Date().toISOString() }
  ]);

  if (linkErr) {
    // Don't leave an orphan comment behind.
    await supabase.from('comments').delete().eq('comment_id', row.comment_id);
    throw linkErr;
  }

  if (posterId && posterId !== uid) {
    supabase
      .from('notifications')
      .insert([{ user_id: posterId, actor_id: uid, flurr_id: flurrId, type: 'comment', content: 'commented on your post', created_at: new Date().toISOString() }])
      .then(() => {}, () => {});
  }

  return commentFromRow(row);
}

/** Replies to a comment (a reply links to its parent only, never to the post). */
export async function addReply(
  parent: CommentNode,
  uid: string,
  content: string,
  flurrId?: string | null
): Promise<CommentNode> {
  if (!parent.id) throw new Error('Cannot reply to an unsaved comment');

  const { data: row, error } = await supabase
    .from('comments')
    .insert([{ content, user_id: uid, suprerior_comment_id: parent.id, created_at: new Date().toISOString() }])
    .select(COMMENT_FIELDS)
    .single();

  if (error || !row) throw error ?? new Error('Reply not saved');

  const parentAuthor = parent.userId ?? parent.author?.userId;
  if (parentAuthor && parentAuthor !== uid) {
    supabase
      .from('notifications')
      .insert([{ user_id: parentAuthor, actor_id: uid, flurr_id: flurrId || null, type: 'reply', content: 'replied to your comment', created_at: new Date().toISOString() }])
      .then(() => {}, () => {});
  }

  return commentFromRow(row);
}
