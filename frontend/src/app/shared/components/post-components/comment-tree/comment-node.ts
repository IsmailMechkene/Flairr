/** One comment and its replies, as shown in a comment thread. */
export class CommentNode {
  id?: string;
  userId?: string;
  createdAt?: string;
  text = '';
  author?: { name: string; avatarUrl: string | null; userId?: string };
  anwsers: CommentNode[] = [];
  isOpen = false;
  showReplies = false;
  replyText?: string;
  sending = false;

  constructor(text: string, author?: { name: string; avatarUrl: string | null; userId?: string }) {
    this.text = text;
    this.author = author;
  }

  addAnwser(newComment: CommentNode) {
    if (newComment && newComment.text) {
      this.anwsers = [...this.anwsers, newComment];
    }
  }

  get replyCount(): number {
    return this.anwsers.reduce((n, a) => n + 1 + a.replyCount, 0);
  }
}
