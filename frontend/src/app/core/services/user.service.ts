// src/app/core/services/user.service.ts - FIXED VERSION
import { Injectable, signal } from '@angular/core';
import { User } from '../../shared/model/classes/user';
import { getSupabase } from '../supabase/supabase.client';

@Injectable({
  providedIn: 'root'
})
export class UserService {
  currentUser = signal<User | null>(null);

  private mapRowToUser(row: any): User {
    return {
      userID: row.user_id,
      fullName: row.full_name ?? '',
      email: row.email ?? '',
      bio: row.bio ?? '',
      avatarImg: row.avatar_img ?? '',
      coverImg: row.cover_img ?? '',

      followers: row.followers ?? [],
      following: row.following ?? [],
      journeys: row.journeys ?? [],
      flurrs: row.flurrs ?? [],

      spacesCreated: row.spaces_created ?? [],
      spacesJoined: row.spaces_joined ?? [],

      getUser: function (): User {
        throw new Error('Function not implemented.');
      },
      editProfile: function (user: User): void {
        throw new Error('Function not implemented.');
      }
    } as User;
  }

  // Loads in flight, by user id. The header and the page both load the current
  // user on startup; they share one request instead of running it twice.
  private inFlightLoads = new Map<string, Promise<{ data: any; error: any }>>();

  loadUserById(userId: string) {
    const existing = this.inFlightLoads.get(userId);
    if (existing) return existing;

    const load = this.fetchUserById(userId).finally(() => this.inFlightLoads.delete(userId));
    this.inFlightLoads.set(userId, load);
    return load;
  }

  private async fetchUserById(userId: string) {
    try {
      const supabase = getSupabase();

      // The profile row and its four counts are independent: fetch them together.
      const [
        { data: userRow, error: userErr },
        { data: followers, error: followersErr },
        { data: following, error: followingErr },
        { data: journeys, error: journeysErr },
        { data: flurrs, error: flurrsErr }
      ] = await Promise.all([
        supabase.from('users').select('*').eq('user_id', userId).single(),
        // FOLLOWERS (people who follow this user)
        supabase.from('request_follow').select('requester_id').eq('requested_id', userId).eq('status', 'accepted'),
        // FOLLOWING (people this user follows)
        supabase.from('request_follow').select('requested_id').eq('requester_id', userId).eq('status', 'accepted'),
        supabase.from('journeys').select('journey_id').eq('user_id', userId),
        // FLURRS (actual posts by this user, outside spaces)
        supabase.from('flurrs').select('flurr_id').eq('poster_id', userId).is('space_id', null)
      ]);

      if (userErr || !userRow) {
        console.error('UserService.loadUserById error', userErr);
        this.currentUser.set(null);
        return { data: null, error: userErr };
      }

      if (followersErr) console.warn('UserService - Followers error:', followersErr);
      if (followingErr) console.warn('UserService - Following error:', followingErr);
      if (journeysErr) console.warn('UserService - Journeys error:', journeysErr);
      if (flurrsErr) console.warn('UserService - Flurrs error:', flurrsErr);

      // -------------------------
      // 6) MAP TO USER OBJECT
      // -------------------------
      const user = this.mapRowToUser({
        ...userRow,
        followers: followers ?? [],
        following: following ?? [],
        journeys: journeys ?? [],
        flurrs: flurrs ?? []
      });

      console.log('UserService - Final user object:', {
        userID: user.userID,
        fullName: user.fullName,
        flurrsCount: user.flurrs.length,
        followersCount: user.followers.length,
        followingCount: user.following.length
      });

      // ⭐ IMPORTANT: Set the signal
      this.currentUser.set(user);
      
      console.log('UserService - currentUser signal updated');

      return { data: user, error: null };

    } catch (err) {
      console.error('UserService.loadUserById unexpected error:', err);
      this.currentUser.set(null);
      return { data: null, error: err as any };
    }
  }

  async loadFromAuthUserId(authUserId: string | null | undefined) {
    console.log('UserService - loadFromAuthUserId called with:', authUserId);
    
    if (!authUserId) {
      console.log('UserService - No auth user ID, clearing user');
      this.clearUser();
      return { data: null, error: null };
    }
    
    return await this.loadUserById(authUserId);
  }

  async createProfile(profile: {
    user_id: string;
    full_name?: string;
    email?: string;
    bio?: string;
    avatar_img?: string;
    cover_img?: string;
  }) {
    console.log('UserService - Creating profile:', profile);
    
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('users')
        .insert([profile])
        .select()
        .single();

      if (error) {
        console.error('UserService.createProfile error', error);
        return { data: null, error };
      }

      const user = this.mapRowToUser({
        ...data,
        followers: [],
        following: [],
        journeys: [],
        flurrs: []
      });
      
      this.currentUser.set(user);
      
      console.log('UserService - Profile created:', user);
      
      return { data: user, error: null };

    } catch (err) {
      console.error('UserService.createProfile unexpected error:', err);
      return { data: null, error: err as any };
    }
  }

  async updateProfile(userId: string, updates: {
    full_name?: string;
    bio?: string;
    avatar_img?: string;
    cover_img?: string;
  }) {
    console.log('UserService - Updating profile:', userId, updates);
    
    try {
      const supabase = getSupabase();
      const { data, error } = await supabase
        .from('users')
        .update(updates)
        .eq('user_id', userId)
        .select()
        .single();

      if (error) {
        console.error('UserService.updateProfile error', error);
        return { data: null, error };
      }

      // Reload the complete user data with all counts
      await this.loadUserById(userId);
      
      console.log('UserService - Profile updated and reloaded');

      return { data: this.currentUser(), error: null };

    } catch (err) {
      console.error('UserService.updateProfile unexpected error:', err);
      return { data: null, error: err as any };
    }
  }

  setUser(user: User) {
    console.log('UserService - setUser called:', user);
    this.currentUser.set(user);
  }

  clearUser() {
    console.log('UserService - clearUser called');
    this.currentUser.set(null);
  }
}
