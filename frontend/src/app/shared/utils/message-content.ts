/**
 * Messages are plain text. Two special forms fit the existing
 * messages.content column:
 *   - a photo:        "img::<public url>"
 *   - a shared post:  "post::<flurr id>|<author>|<excerpt>|<image url?>"
 *   - a like:         "like::"
 */
export const IMAGE_PREFIX = 'img::';
export const POST_PREFIX = 'post::';
/** A quick "like" in chat. Older messages stored it as a thumbs-up emoji. */
export const LIKE_MESSAGE = 'like::';
const LEGACY_LIKE = '\u{1F44D}';

export function isLikeMessage(content: string | null | undefined): boolean {
  return content === LIKE_MESSAGE || content === LEGACY_LIKE;
}

export interface SharedPost {
  id: string;
  author: string;
  excerpt: string;
  image?: string;
}

export function isImageMessage(content: string | null | undefined): boolean {
  return !!content && content.startsWith(IMAGE_PREFIX);
}

export function imageUrl(content: string): string {
  return content.slice(IMAGE_PREFIX.length);
}

export function isPostMessage(content: string | null | undefined): boolean {
  return !!content && content.startsWith(POST_PREFIX);
}

const clean = (s: string) => s.replace(/\|/g, '¦').replace(/\s+/g, ' ').trim();

export function encodeSharedPost(p: SharedPost): string {
  const excerpt = clean(p.excerpt).slice(0, 160);
  return `${POST_PREFIX}${p.id}|${clean(p.author)}|${excerpt}|${p.image ?? ''}`;
}

export function decodeSharedPost(content: string): SharedPost {
  const [id, author = '', excerpt = '', image = ''] = content.slice(POST_PREFIX.length).split('|');
  return { id, author, excerpt, image: image || undefined };
}

/** One-line preview for the conversation list. */
export function messagePreview(content: string | null | undefined): string {
  if (!content) return '';
  if (isImageMessage(content)) return 'Sent a photo';
  if (isLikeMessage(content)) return 'Sent a like';
  if (isPostMessage(content)) return `Shared ${decodeSharedPost(content).author || 'a'}’s post`;
  return content;
}
