export interface Notification {
    id: string;  // notification_id from DB
    name: string;  // actor's name
    profileUrl?: string;  // actor's avatar
    action: string;  // content from DB, e.g. "commented on your post"
    date: string;  // created_at from DB
    status: 'unread' | 'read';  // 'read' once notifications.read_at is set
    flurrId?: string;  // flurr_id from DB for navigation
    actorId?: string;  // actor_id from DB
    type: string;  // like, comment, reply, message, follow_request, follow_accepted
}
