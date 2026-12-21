/**
 * Messages are plain text. A photo is sent as "img::<public url>" so it fits
 * the existing messages.content column; these helpers read that format.
 */
export const IMAGE_PREFIX = 'img::';

export function isImageMessage(content: string | null | undefined): boolean {
  return !!content && content.startsWith(IMAGE_PREFIX);
}

export function imageUrl(content: string): string {
  return content.slice(IMAGE_PREFIX.length);
}

/** One-line preview for the conversation list. */
export function messagePreview(content: string | null | undefined): string {
  if (!content) return '';
  return isImageMessage(content) ? '📷 Photo' : content;
}
