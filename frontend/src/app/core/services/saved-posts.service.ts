import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { supabase } from '../supabase/supabase.client';
import { Batcher, groupScopedKeys, selectIn } from '../../shared/utils/supabase-batch';

/**
 * Saved posts (bookmarks), stored in saved_flurrs
 * (database/migrations/005_post_privacy_and_saved.sql).
 *
 * Lookups are batched like the other per-post data, so a feed of 20 cards
 * asks "which of these did I save?" once.
 */
@Injectable({ providedIn: 'root' })
export class SavedPostsService {
  /** Emits when a post is saved or unsaved anywhere, so every card and the Saved page stay in step. */
  readonly changed = new Subject<{ flurrId: string; saved: boolean }>();

  /** False until the saved_flurrs table exists (before the migration runs). */
  readonly available = signal(true);

  // Keys are "uid|flurrId".
  private savedBatcher = new Batcher<boolean>(async keys => {
    const saved = new Map<string, boolean>();
    try {
      await Promise.all(
        Array.from(groupScopedKeys(keys)).map(async ([uid, flurrIds]) => {
          const rows = await selectIn(supabase, 'saved_flurrs', 'flurr_id', 'flurr_id', flurrIds, q => q.eq('user_id', uid));
          for (const r of rows) saved.set(`${uid}|${r.flurr_id}`, true);
        })
      );
    } catch (err) {
      this.noteMissingTable(err);
    }
    return saved;
  }, false);

  isSaved(uid: string, flurrId: string): Promise<boolean> {
    return this.savedBatcher.load(`${uid}|${flurrId}`);
  }

  async save(uid: string, flurrId: string): Promise<void> {
    const { error } = await supabase.from('saved_flurrs').upsert(
      { user_id: uid, flurr_id: flurrId },
      { onConflict: 'user_id,flurr_id', ignoreDuplicates: true }
    );
    if (error) {
      this.noteMissingTable(error);
      throw error;
    }
    this.changed.next({ flurrId, saved: true });
  }

  async unsave(uid: string, flurrId: string): Promise<void> {
    const { error } = await supabase.from('saved_flurrs').delete().eq('user_id', uid).eq('flurr_id', flurrId);
    if (error) throw error;
    this.changed.next({ flurrId, saved: false });
  }

  /**
   * My saved posts, most recently saved first, with the post and its author.
   * Posts that became hidden from me (made private, or I unfollowed) are left
   * out by RLS on flurrs.
   */
  async list(uid: string): Promise<{ savedAt: string; flurr: any }[]> {
    const { data, error } = await supabase
      .from('saved_flurrs')
      .select('created_at, flurr:flurr_id(*, poster:poster_id(user_id, full_name, avatar_img, email), space:space_id(space_id, space_name))')
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      this.noteMissingTable(error);
      throw error;
    }

    return (data ?? [])
      .map((r: any) => ({ savedAt: r.created_at, flurr: Array.isArray(r.flurr) ? r.flurr[0] : r.flurr }))
      .filter((r: { savedAt: string; flurr: any }) => !!r.flurr);
  }

  /** PostgREST reports a missing table as 42P01 / PGRST205. */
  private noteMissingTable(err: any) {
    const code = err?.code ?? '';
    if (code === '42P01' || code === 'PGRST205' || /saved_flurrs/.test(err?.message ?? '') && /exist|schema cache/i.test(err?.message ?? '')) {
      this.available.set(false);
    }
  }
}
