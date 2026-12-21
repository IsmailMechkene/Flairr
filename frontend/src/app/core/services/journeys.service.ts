import { Injectable } from '@angular/core';
import { getSupabase } from '../supabase/supabase.client';

export interface JourneyRow {
  journey_id: string;
  journey_name: string;
  date_creation: string;
}

@Injectable({ providedIn: 'root' })
export class JourneysService {
  private supabase: any = getSupabase();

  /** Reads the local session; no auth round-trip. */
  private async uid(): Promise<string> {
    const { data } = await this.supabase.auth.getSession();
    const id = data.session?.user?.id;
    if (!id) throw new Error('No user logged in');
    return id;
  }

  async getCurrentUserJourneys(): Promise<JourneyRow[]> {
    const uid = await this.uid().catch(() => null);
    if (!uid) return [];

    const { data, error } = await this.supabase
      .from('journeys')
      .select('journey_id, journey_name, date_creation')
      .eq('user_id', uid)
      .order('date_creation', { ascending: false });

    if (error) throw error;
    return data ?? [];
  }

  /** Creates a journey and returns its id. */
  async insertJourney(name: string): Promise<string> {
    const uid = await this.uid();
    const { data, error } = await this.supabase
      .from('journeys')
      .insert([{ journey_name: name.trim(), user_id: uid }])
      .select('journey_id')
      .single();

    if (error) throw error;
    return data.journey_id;
  }

  async renameJourney(journeyId: string, name: string): Promise<void> {
    const uid = await this.uid();
    const { error } = await this.supabase
      .from('journeys')
      .update({ journey_name: name.trim() })
      .eq('journey_id', journeyId)
      .eq('user_id', uid);
    if (error) throw error;
  }

  /**
   * Deletes a journey. Its posts are kept: the foreign key sets their
   * journey_id to null, so they just leave the journey.
   */
  async deleteJourney(journeyId: string): Promise<void> {
    const uid = await this.uid();
    const { error } = await this.supabase.from('journeys').delete().eq('journey_id', journeyId).eq('user_id', uid);
    if (error) throw error;
  }

  /** How many posts are in a journey (shown before deleting it). */
  async countPosts(journeyId: string): Promise<number> {
    const { count } = await this.supabase
      .from('flurrs')
      .select('flurr_id', { count: 'exact', head: true })
      .eq('journey_id', journeyId);
    return count ?? 0;
  }
}
