import { CommentNode } from "../../components/post-components/comment-tree/comment-node";
import { MediaItem } from "./media-item.type";

export interface PostInfo {
  id: string;
  title?: string;
  author: {
    id: string;
    name: string;
    avatarUrl?: string;
    title?: string;
    isFollowed?: boolean;
    isBlocked?: boolean;
    followStatus?: 'none' | 'pending' | 'accepted';
  };
  content?: string;
  media?: MediaItem[];
  externalUrl?: string;
  externalTitle?: string;
  reactions?: Record<string, number>;
  commentsCount?: number;
  viewsCount?: number;
  createdAt?: string | Date;
  userHasLiked?: boolean;
  isHidden?: boolean;
  isReported?: boolean;
  comments ?: CommentNode[];
  /** Set for posts made inside a space. */
  spaceId?: string;
  spaceName?: string;
  /** public | followers | private (flurrs.visibility). Missing means public. */
  visibility?: string;
  /** I bookmarked it. */
  saved?: boolean;
}
