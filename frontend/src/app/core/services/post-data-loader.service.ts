import { Injectable } from '@angular/core';
import { supabase } from '../supabase/supabase.client';
import { Batcher, groupScopedKeys, selectIn } from '../../shared/utils/supabase-batch';

export interface PostMediaRow { url: string; type: string; filename: string; }
export interface PostAuthorRow { user_id: string; full_name: string | null; avatar_img: string | null; email: string | null; }
export type FollowStatus = 'accepted' | 'pending' | 'none';

/**
 * Per-post lookups for post cards, batched. A feed renders many cards at once;
 * each asks for its own media, like count, etc., and the loader turns those
 * into one query per kind of data instead of one query per card.
 *
 * Nothing is cached between batches, so a reloaded feed always gets fresh data.
 */
@Injectable({ providedIn: 'root' })
export class PostDataLoader {

  private mediaBatcher = new Batcher<PostMediaRow[]>(async flurrIds => {
    const rows = await selectIn(supabase, 'flurr_files', 'flurr_id, link_url, type', 'flurr_id', flurrIds);
    const byFlurr = new Map<string, PostMediaRow[]>();
    for (const r of rows) {
      const list = byFlurr.get(r.flurr_id) ?? [];
      list.push({ url: r.link_url, type: r.type, filename: r.link_url?.split('/').pop() || '' });
      byFlurr.set(r.flurr_id, list);
    }
    return byFlurr;
  }, []);

  private likeCountBatcher = new Batcher<number>(async flurrIds => {
    const rows = await selectIn(
      supabase, 'flurr_action', 'flurr_id', 'flurr_id', flurrIds,
      q => q.eq('is_liked', true).is('comment_id', null)
    );
    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.flurr_id, (counts.get(r.flurr_id) ?? 0) + 1);
    return counts;
  }, 0);

  // Keys are "uid|flurrId".
  private likedBatcher = new Batcher<boolean>(async keys => {
    const liked = new Map<string, boolean>();
    await Promise.all(Array.from(groupScopedKeys(keys)).map(async ([uid, flurrIds]) => {
      const rows = await selectIn(
        supabase, 'flurr_action', 'flurr_id', 'flurr_id', flurrIds,
        q => q.eq('user_id', uid).eq('is_liked', true).is('comment_id', null)
      );
      for (const r of rows) liked.set(`${uid}|${r.flurr_id}`, true);
    }));
    return liked;
  }, false);

  // Keys are "uid|posterId".
  private followBatcher = new Batcher<FollowStatus>(async keys => {
    const status = new Map<string, FollowStatus>();
    await Promise.all(Array.from(groupScopedKeys(keys)).map(async ([uid, posterIds]) => {
      const rows = await selectIn(
        supabase, 'request_follow', 'requested_id, status', 'requested_id', posterIds,
        q => q.eq('requester_id', uid)
      );
      for (const r of rows) {
        if (r.status === 'accepted' || r.status === 'pending') {
          status.set(`${uid}|${r.requested_id}`, r.status);
        }
      }
    }));
    return status;
  }, 'none');

  private authorBatcher = new Batcher<PostAuthorRow | null>(async userIds => {
    const rows = await selectIn(supabase, 'users', 'user_id, full_name, avatar_img, email', 'user_id', userIds);
    return new Map(rows.map(r => [r.user_id, r as PostAuthorRow]));
  }, null);

  media(flurrId: string): Promise<PostMediaRow[]> {
    return this.mediaBatcher.load(flurrId);
  }

  likeCount(flurrId: string): Promise<number> {
    return this.likeCountBatcher.load(flurrId);
  }

  hasLiked(uid: string, flurrId: string): Promise<boolean> {
    return this.likedBatcher.load(`${uid}|${flurrId}`);
  }

  followStatus(uid: string, posterId: string): Promise<FollowStatus> {
    return this.followBatcher.load(`${uid}|${posterId}`);
  }

  author(userId: string): Promise<PostAuthorRow | null> {
    return this.authorBatcher.load(userId);
  }
}
