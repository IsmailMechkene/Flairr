import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

import { Contact, DbMessageRow, DbUserRow, Message } from '../../shared/model/messaging.models';
import { SupabaseService } from './supabase.service';
import { selectIn } from '../../shared/utils/supabase-batch';
import { notify } from '../../shared/utils/notify';

@Injectable({ providedIn: 'root' })
export class MessagingService implements OnDestroy {
    private supabase: SupabaseClient;
    private channels = new Map<string, RealtimeChannel>();
    private userCache = new Map<string, DbUserRow | null>();
    /** conversation id -> the other participant, for message notifications */
    private recipientCache = new Map<string, string | null>();

    private subscribeRetryDelay = 2000;
    private channelRetryCount = new Map<string, number>();
    private maxChannelRetries = 3;
    private pendingRetries = new Set<string>();

    private contactUpdates$ = new Subject<{ conversationId: string; update: Partial<Contact> }>();

    constructor(
        private ngZone: NgZone,
        private supabaseService: SupabaseService
    ) {
        this.supabase = this.supabaseService.client;
    }

    get contactUpdates(): Observable<{ conversationId: string; update: Partial<Contact> }> {
        return this.contactUpdates$.asObservable();
    }

    async getCurrentUserId(): Promise<string> {
        // getSession() reads the local session; getUser() would call the auth server every time.
        const { data, error } = await this.supabase.auth.getSession();
        if (error) throw error;

        const user = data?.session?.user;
        if (!user) throw new Error('No authenticated user found');

        return user.id;
    }

    async getCurrentUser() {
        const { data, error } = await this.supabase.auth.getSession();
        if (error) {
            console.error('AUTH ERROR:', error);
            return null;
        }

        return data.session?.user ?? null;
    }

    private async fetchUserCached(userId: string): Promise<DbUserRow | null> {
        if (!userId) return null;
        if (this.userCache.has(userId)) return this.userCache.get(userId) ?? null;

        try {
            const { data, error } = await this.supabase
                .from('users')
                .select('user_id, full_name, avatar_img')
                .eq('user_id', userId)
                .limit(1)
                .single();

            if (error) {
                this.userCache.set(userId, null);
                return null;
            }

            this.userCache.set(userId, data);
            return data;
        } catch {
            this.userCache.set(userId, null);
            return null;
        }
    }

    async getConversationDetails(
        conversationId: string
    ): Promise<{ otherUser: DbUserRow; conversationId: string } | null> {
        try {
            const currentUserId = await this.getCurrentUserId();

            const { data: participant, error: participantErr } = await this.supabase
                .from('participants')
                .select('other_user_id')
                .eq('conversation_id', conversationId)
                .eq('user_id', currentUserId)
                .single();

            if (participantErr) throw participantErr;
            if (!participant?.other_user_id) return null;

            const { data: otherUser, error: userErr } = await this.supabase
                .from('users')
                .select('user_id, full_name, avatar_img')
                .eq('user_id', participant.other_user_id)
                .single();

            if (userErr) throw userErr;

            return { otherUser, conversationId };
        } catch (err) {
            console.error('Error getting conversation details:', err);
            return null;
        }
    }

    async markConversationAsRead(conversationId: string): Promise<void> {
        try {
            const currentUserId = await this.getCurrentUserId();

            const { data: latestMsg, error: msgErr } = await this.supabase
                .from('messages')
                .select('id, created_at')
                .eq('conversation_id', conversationId)
                .order('created_at', { ascending: false })
                .limit(1)
                .single();

            if (msgErr && msgErr.code !== 'PGRST116') {
                console.error('Error fetching latest message:', msgErr);
            }

            const { error: upsertErr } = await this.supabase
                .from('conversation_reads')
                .upsert(
                    {
                        user_id: currentUserId,
                        conversation_id: conversationId,
                        last_read_at: new Date().toISOString(),
                        last_read_message_id: latestMsg?.id || null
                    },
                    { onConflict: 'user_id,conversation_id' }
                );

            if (upsertErr) {
                console.error('Error marking conversation as read:', upsertErr);
            }
        } catch (err) {
            console.error('Error in markConversationAsRead:', err);
        }
    }

    async getUnreadCount(conversationId: string): Promise<number> {
        try {
            const currentUserId = await this.getCurrentUserId();

            const { data: readData, error: readErr } = await this.supabase
                .from('conversation_reads')
                .select('last_read_at')
                .eq('user_id', currentUserId)
                .eq('conversation_id', conversationId)
                .single();

            if (readErr && readErr.code !== 'PGRST116') {
                console.error('Error fetching read status:', readErr);
                return 0;
            }

            const lastReadAt = readData?.last_read_at;

            if (!lastReadAt) {
                const { count, error: countErr } = await this.supabase
                    .from('messages')
                    .select('*', { count: 'exact', head: true })
                    .eq('conversation_id', conversationId)
                    .neq('author_id', currentUserId);

                if (countErr) {
                    console.error('Error counting unread messages:', countErr);
                    return 0;
                }

                return count || 0;
            }

            const { count, error: countErr } = await this.supabase
                .from('messages')
                .select('*', { count: 'exact', head: true })
                .eq('conversation_id', conversationId)
                .neq('author_id', currentUserId)
                .gt('created_at', lastReadAt);

            if (countErr) {
                console.error('Error counting unread messages:', countErr);
                return 0;
            }

            return count || 0;
        } catch (err) {
            console.error('Error in getUnreadCount:', err);
            return 0;
        }
    }

    /** Messages from the other person newer than lastReadAt (all of them if never read). */
    private async countUnread(conversationId: string, currentUserId: string, lastReadAt: string | null): Promise<number> {
        let query = this.supabase
            .from('messages')
            .select('id', { count: 'exact', head: true })
            .eq('conversation_id', conversationId)
            .neq('author_id', currentUserId);

        if (lastReadAt) {
            query = query.gt('created_at', lastReadAt);
        }

        const { count, error } = await query;
        if (error) {
            console.error('Error counting unread messages:', error);
            return 0;
        }
        return count || 0;
    }

    async fetchConversations(): Promise<Contact[]> {
        const currentUserId = await this.getCurrentUserId();

        const { data: parts, error: partsErr } = await this.supabase
            .from('participants')
            .select('conversation_id')
            .eq('user_id', currentUserId);

        if (partsErr) throw partsErr;
        if (!parts || parts.length === 0) return [];

        const convIds = Array.from(new Set(parts.map((p: any) => p.conversation_id as string)));

        // Batched lookups shared by every conversation: who the other person is,
        // their profile, and where I stopped reading.
        const [allParticipants, readRows] = await Promise.all([
            selectIn(this.supabase, 'participants', 'conversation_id, user_id', 'conversation_id', convIds),
            selectIn(this.supabase, 'conversation_reads', 'conversation_id, last_read_at', 'conversation_id', convIds,
                q => q.eq('user_id', currentUserId))
        ]);

        const otherUserByConv = new Map<string, string>();
        for (const p of allParticipants) {
            if (p.user_id !== currentUserId) otherUserByConv.set(p.conversation_id, p.user_id);
        }

        const lastReadByConv = new Map<string, string | null>(
            readRows.map((r: any) => [r.conversation_id, r.last_read_at])
        );

        const otherIds = Array.from(new Set(otherUserByConv.values()));
        const userRows = await selectIn(this.supabase, 'users', 'user_id, full_name, avatar_img', 'user_id', otherIds);
        const usersById = new Map<string, DbUserRow>();
        for (const row of userRows) {
            usersById.set(row.user_id, row);
            this.userCache.set(row.user_id, row);
        }

        const contacts: Contact[] = await Promise.all(
            convIds.map(async (convId: string) => {
                const otherUserId = otherUserByConv.get(convId) ?? currentUserId;
                const otherUser: DbUserRow = usersById.get(otherUserId) ?? {
                    user_id: otherUserId,
                    full_name: null,
                    avatar_img: null
                };

                // The latest message and the unread count still need one query
                // each per conversation; they run in parallel.
                const [{ data: lastMsgRows, error: lastErr }, unreadCount] = await Promise.all([
                    this.supabase
                        .from('messages')
                        .select('id, content, created_at, author_id')
                        .eq('conversation_id', convId)
                        .order('created_at', { ascending: false })
                        .limit(1),
                    this.countUnread(convId, currentUserId, lastReadByConv.get(convId) ?? null)
                ]);

                if (lastErr) throw lastErr;

                const lastMsg = lastMsgRows && lastMsgRows.length ? lastMsgRows[0] : null;

                return {
                    id: otherUser.user_id,
                    name: otherUser.full_name ?? otherUser.user_id,
                    avatar: otherUser.avatar_img ?? null,
                    lastMessage: lastMsg?.content ?? null,
                    unreadCount,
                    lastAt: lastMsg?.created_at ?? null,
                    online: false,
                    conversationId: convId
                };
            })
        );

        contacts.sort((a, b) => {
            const ta = a.lastAt ? new Date(a.lastAt).getTime() : 0;
            const tb = b.lastAt ? new Date(b.lastAt).getTime() : 0;
            return tb - ta;
        });

        return contacts;
    }

    async findOrCreateConversation(otherUserId: string): Promise<string> {
        try {
            const currentUserId = await this.getCurrentUserId();

            if (!currentUserId) {
                throw new Error('No authenticated user');
            }

            if (currentUserId === otherUserId) {
                throw new Error('Cannot create conversation with yourself');
            }

            const { data: rows, error: participantsError } = await this.supabase
                .from('participants')
                .select('conversation_id, user_id')
                .in('user_id', [currentUserId, otherUserId]);

            if (participantsError) {
                throw participantsError;
            }

            const convMap = new Map<string, Set<string>>();
            (rows ?? []).forEach((row: any) => {
                const users = convMap.get(row.conversation_id) ?? new Set<string>();
                users.add(row.user_id);
                convMap.set(row.conversation_id, users);
            });

            for (const [convId, userSet] of convMap.entries()) {
                if (!userSet.has(currentUserId) || !userSet.has(otherUserId)) {
                    continue;
                }

                const { data: fullParticipants, error: fullParticipantsError } = await this.supabase
                    .from('participants')
                    .select('user_id')
                    .eq('conversation_id', convId);

                if (fullParticipantsError) {
                    throw fullParticipantsError;
                }

                const participantIds = new Set(
                    (fullParticipants ?? []).map((participant: any) => participant.user_id)
                );

                if (
                    participantIds.size === 2 &&
                    participantIds.has(currentUserId) &&
                    participantIds.has(otherUserId)
                ) {
                    return convId;
                }
            }

            const { data: conversation, error: conversationError } = await this.supabase
                .from('conversations')
                .insert({ created_at: new Date().toISOString() })
                .select('id')
                .single();

            if (conversationError) {
                throw conversationError;
            }

            if (!conversation?.id) {
                throw new Error('No conversation ID returned from insert');
            }

            const conversationId = conversation.id;
            const participants = [
                {
                    conversation_id: conversationId,
                    user_id: currentUserId,
                    other_user_id: otherUserId,
                    joined_at: new Date().toISOString()
                },
                {
                    conversation_id: conversationId,
                    user_id: otherUserId,
                    other_user_id: currentUserId,
                    joined_at: new Date().toISOString()
                }
            ];

            const { error: insertError } = await this.supabase
                .from('participants')
                .insert(participants);

            if (insertError) {
                await this.supabase
                    .from('conversations')
                    .delete()
                    .eq('id', conversationId);

                throw insertError;
            }

            return conversationId;
        } catch (error) {
            console.error('Failed to find or create conversation:', error);
            throw error;
        }
    }

    async fetchMessages(convId: string, limit = 100): Promise<Message[]> {
        const { data: rows, error } = await this.supabase
            .from('messages')
            .select('id, conversation_id, author_id, content, created_at')
            .eq('conversation_id', convId)
            .order('created_at', { ascending: false })
            .limit(limit);

        if (error) throw error;

        // Newest `limit` messages, shown oldest first.
        const msgRows: DbMessageRow[] = (rows ?? []).slice().reverse();
        const authorIds = Array.from(new Set(msgRows.map((m) => m.author_id)));
        await Promise.all(authorIds.map((id) => this.fetchUserCached(id)));

        const usersById: Record<string, DbUserRow> = {};
        if (authorIds.length) {
            const { data: users, error: usersErr } = await this.supabase
                .from('users')
                .select('user_id, full_name, avatar_img')
                .in('user_id', authorIds);

            if (usersErr) throw usersErr;

            for (const user of users ?? []) {
                usersById[user.user_id] = user;
            }
        }

        const currentUserId = await this.getCurrentUserId();
        return msgRows.map((row) => ({
            id: row.id,
            conversation_id: row.conversation_id,
            authorId: row.author_id,
            authorName: usersById[row.author_id]?.full_name ?? undefined,
            content: row.content,
            created_at: row.created_at ?? new Date().toISOString(),
            from: currentUserId ? (row.author_id === currentUserId ? 'me' : 'them') : undefined,
            avatar: usersById[row.author_id]?.avatar_img ?? undefined
        }));
    }

    /**
     * Uploads a photo for a chat and returns its public URL. Stored in the
     * profile-images bucket under chat/, named "<uid>-..." as its insert policy
     * requires.
     */
    async uploadChatImage(file: File): Promise<string> {
        const uid = await this.getCurrentUserId();
        const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const path = `chat/${uid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

        const { error } = await this.supabase.storage
            .from('profile-images')
            .upload(path, file, { cacheControl: '31536000', upsert: false, contentType: file.type });
        if (error) throw error;

        const { data } = this.supabase.storage.from('profile-images').getPublicUrl(path);
        return data.publicUrl;
    }

    /** Unsend one of my messages (RLS only allows deleting your own). */
    async deleteMessage(messageId: string): Promise<void> {
        const uid = await this.getCurrentUserId();
        const { error } = await this.supabase.from('messages').delete().eq('id', messageId).eq('author_id', uid);
        if (error) throw error;
    }

    async sendMessage(conversationId: string, content: string): Promise<Message> {
        const currentUserId = await this.getCurrentUserId();
        const { data, error } = await this.supabase
            .from('messages')
            .insert({
                conversation_id: conversationId,
                author_id: currentUserId,
                content
            })
            .select('*')
            .limit(1)
            .single();

        if (error) throw error;

        this.notifyRecipient(conversationId, currentUserId, data.id);

        const userRow = await this.fetchUserCached(currentUserId);
        return {
            id: data.id,
            conversation_id: data.conversation_id,
            authorId: data.author_id,
            authorName: userRow?.full_name ?? undefined,
            content: data.content,
            created_at: data.created_at,
            from: 'me',
            avatar: userRow?.avatar_img ?? undefined
        };
    }

    private async notifyRecipient(conversationId: string, me: string, messageId: string) {
        let to = this.recipientCache.get(conversationId);
        if (to === undefined) {
            const { data } = await this.supabase
                .from('participants')
                .select('user_id, other_user_id')
                .eq('conversation_id', conversationId);
            const rows = (data ?? []) as { user_id: string; other_user_id: string | null }[];
            to =
                rows.find(r => r.user_id !== me)?.user_id ??
                rows.find(r => r.user_id === me)?.other_user_id ??
                null;
            this.recipientCache.set(conversationId, to);
        }
        notify({ to, from: me, type: 'message', content: 'sent you a message', messageId });
    }

    private async handleDatabaseChange(
        payload: any,
        convId: string,
        currentUserId: string | null,
        onMessage: (m: Message) => void
    ) {
        try {
            const { eventType, new: newRecord, old: oldRecord } = payload;
            const record = newRecord || oldRecord;

            if (!record) {
                return;
            }

            if (String(record.conversation_id) !== String(convId)) {
                return;
            }

            if (eventType !== 'INSERT' && eventType !== 'UPDATE') {
                return;
            }

            const author = await this.fetchUserCached(record.author_id);
            const currentUser = currentUserId || (await this.getCurrentUserId().catch(() => null));

            const mapped: Message = {
                id: record.id,
                conversation_id: record.conversation_id,
                authorId: record.author_id,
                authorName: author?.full_name ?? undefined,
                content: record.content,
                created_at: record.created_at ?? undefined,
                from: currentUser ? (record.author_id === currentUser ? 'me' : 'them') : undefined,
                avatar: author?.avatar_img ?? undefined
            };

            this.ngZone.run(() => {
                try {
                    onMessage(mapped);
                    this.contactUpdates$.next({
                        conversationId: convId,
                        update: {
                            lastMessage: mapped.content,
                            lastAt: mapped.created_at
                        }
                    });
                } catch (err) {
                    console.error('[Realtime] onMessage callback error', err);
                }
            });
        } catch (err) {
            console.error('[Realtime] handler error', err);
        }
    }

    private ensureSubscribed(
        channel: RealtimeChannel,
        key: string,
        convId: string,
        onMessage: (m: Message) => void
    ) {
        channel.subscribe((status, err) => {
            if (status === 'SUBSCRIBED') {
                this.channelRetryCount.delete(key);
                this.pendingRetries.delete(key);
                return;
            }

            if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                console.error(`[Realtime] Channel ${key} failed with status: ${status}`, err);

                if (this.pendingRetries.has(key)) {
                    return;
                }

                const retryCount = this.channelRetryCount.get(key) ?? 0;
                if (retryCount >= this.maxChannelRetries) {
                    this.cleanupChannel(key, channel);
                    return;
                }

                this.pendingRetries.add(key);
                this.channelRetryCount.set(key, retryCount + 1);

                setTimeout(async () => {
                    try {
                        this.cleanupChannel(key, channel);
                        await this.subscribeToMessages(convId, onMessage);
                    } catch (retryErr) {
                        console.error('[Realtime] Resubscribe failed', retryErr);
                        this.pendingRetries.delete(key);
                    }
                }, this.subscribeRetryDelay);
            }
        });
    }

    private cleanupChannel(key: string, channel: RealtimeChannel) {
        try {
            this.supabase.removeChannel(channel);
        } catch (err) {
            console.warn('[cleanupChannel] error', err);
        }

        this.channels.delete(key);
    }

    async subscribeToMessages(convId: string, onMessage: (msg: Message) => void): Promise<RealtimeChannel> {
        if (!convId) throw new Error('subscribeToMessages: convId required');

        const key = `conversation:${convId}:messages`;
        if (this.channels.has(key)) {
            return this.channels.get(key)!;
        }

        let currentUserId: string | null = null;
        try {
            currentUserId = await this.getCurrentUserId();
        } catch {
            throw new Error('subscribeToMessages: user not authenticated');
        }

        const channel = this.supabase
            .channel(key)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'messages',
                    filter: `conversation_id=eq.${convId}`
                },
                async (payload) => {
                    await this.handleDatabaseChange(payload, convId, currentUserId, onMessage);
                }
            );

        this.channels.set(key, channel);
        this.ensureSubscribed(channel, key, convId, onMessage);

        return channel;
    }

    observeMessages(convId: string): Observable<Message> {
        return new Observable<Message>((subscriber) => {
            let chan: RealtimeChannel | null = null;

            (async () => {
                try {
                    chan = await this.subscribeToMessages(convId, (msg) => {
                        try {
                            subscriber.next(msg);
                        } catch (err) {
                            console.error('[observeMessages] subscriber error', err);
                        }
                    });
                } catch (err) {
                    subscriber.error(err);
                }
            })();

            return () => {
                if (chan) this.unsubscribeChannel(chan);
            };
        });
    }

    unsubscribeChannel(channel: RealtimeChannel | null | undefined) {
        if (!channel) return;

        try {
            this.supabase.removeChannel(channel);
        } catch (err) {
            console.warn('[unsubscribeChannel] error', err);
            try {
                // @ts-ignore
                if (typeof channel.unsubscribe === 'function') channel.unsubscribe();
            } catch {}
        }

        try {
            // @ts-ignore
            const topic = channel.topic ?? channel.name ?? null;
            if (topic) {
                for (const [key, value] of this.channels.entries()) {
                    if (value === channel || key.includes(topic)) {
                        this.channels.delete(key);
                        this.pendingRetries.delete(key);
                        this.channelRetryCount.delete(key);
                    }
                }
            } else {
                for (const [key, value] of this.channels.entries()) {
                    if (value === channel) {
                        this.channels.delete(key);
                        this.pendingRetries.delete(key);
                        this.channelRetryCount.delete(key);
                    }
                }
            }
        } catch (err) {
            console.warn('[unsubscribeChannel] cleanup error', err);
        }
    }

    ngOnDestroy(): void {
        for (const channel of Array.from(this.channels.values())) {
            try {
                this.supabase.removeChannel(channel);
            } catch {}
        }

        this.channels.clear();
        this.pendingRetries.clear();
        this.channelRetryCount.clear();
        this.contactUpdates$.complete();
    }
}
