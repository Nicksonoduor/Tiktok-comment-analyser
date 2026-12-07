import type { CommentItem } from '../types';

export type CommentFractionPreset = 'all' | '75' | '50' | '25' | 'custom';

export function selectCommentFraction(
  comments: CommentItem[],
  preset: CommentFractionPreset,
  customCount?: number
): CommentItem[] {
  if (comments.length === 0 || preset === 'all') {
    return comments;
  }

  let targetCount = comments.length;
  if (preset === '75') {
    targetCount = Math.max(1, Math.round(comments.length * 0.75));
  } else if (preset === '50') {
    targetCount = Math.max(1, Math.round(comments.length * 0.5));
  } else if (preset === '25') {
    targetCount = Math.max(1, Math.round(comments.length * 0.25));
  } else if (preset === 'custom') {
    const parsed = Math.floor(Number(customCount) || comments.length);
    targetCount = Math.min(comments.length, Math.max(1, parsed));
  }

  if (targetCount >= comments.length) {
    return comments;
  }

  // Rank by engagement (likes + replies + substance) while preserving original relative order
  const ranked = comments.map((comment, idx) => ({
    comment,
    idx,
    score:
      Number(comment.likes || 0) * 2 +
      Number(comment.replyCount || 0) * 5 +
      (comment.text?.length || 0) * 0.05,
  }));

  return ranked
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .slice(0, targetCount)
    .sort((a, b) => a.idx - b.idx)
    .map((entry) => entry.comment);
}

export const MAX_REPLIES_PER_HEAD = 10;

export interface ThreadedCommentGroup {
  head: CommentItem;
  replies: CommentItem[];
  totalDirectRepliesCaptured: number;
}

/**
 * Groups head comments (`type === 'Comment'`) with their direct replies (`type === 'Reply'`),
 * capping displayed/returned direct replies at maxRepliesPerHead (default 10).
 * Also attaches sequential orphan replies from CSV imports to the preceding head comment.
 */
export function groupThreadedComments(
  comments: CommentItem[],
  maxRepliesPerHead = MAX_REPLIES_PER_HEAD
): ThreadedCommentGroup[] {
  const groups: ThreadedCommentGroup[] = [];
  const byId = new Map<string, ThreadedCommentGroup>();
  let lastHeadGroup: ThreadedCommentGroup | null = null;

  for (const item of comments) {
    if (item.type !== 'Reply') {
      const group: ThreadedCommentGroup = {
        head: item,
        replies: [],
        totalDirectRepliesCaptured: 0,
      };
      groups.push(group);
      byId.set(item.id, group);
      lastHeadGroup = group;
      continue;
    }

    const parentGroup =
      (item.parentId ? byId.get(item.parentId) : undefined) || lastHeadGroup;
    if (parentGroup) {
      parentGroup.totalDirectRepliesCaptured += 1;
      if (parentGroup.replies.length < maxRepliesPerHead) {
        parentGroup.replies.push({
          ...item,
          parentId: item.parentId || parentGroup.head.id,
          parentUser: item.parentUser || parentGroup.head.user,
        });
      }
    } else {
      // Standalone reply without a parent head comment in dataset
      const standalone: ThreadedCommentGroup = {
        head: item,
        replies: [],
        totalDirectRepliesCaptured: 0,
      };
      groups.push(standalone);
      byId.set(item.id, standalone);
    }
  }

  return groups;
}

export const MAX_AI_COMMENTS = 80;
export const MAX_AI_WORDS_PER_ITEM = 30;
export const MAX_AI_REPLIES_PER_HEAD = 5;

export function stripEmojisFromText(text: string): string {
  return String(text || '')
    .replace(/[0-9#*]\uFE0F?\u20E3/gu, '')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0E\uFE0F\u200D\u20E3]/gu, '')
    .replace(/[\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countWords(text: string): number {
  const cleaned = String(text || '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export interface PreparedAiCommentsResult {
  comments: CommentItem[];
  inputCount: number;
  outputCount: number;
  threadsKept: number;
  removedThreadsByWordLimit: number;
  removedEmptyItems: number;
  trimmedRepliesCount: number;
  cappedByMaxComments: number;
}

/**
 * Cleans and compacts comments before sending to AI models (Sentiment, Song Lyrics, Poem):
 * 1. Strips emojis from all comment and reply text.
 * 2. Removes any comment or reply exceeding 30 words ALONG WITH its entire thread.
 * 3. Caps direct replies per head comment to 5.
 * 4. Caps total items sent to AI at 80.
 */
export function prepareCommentsForAi(
  comments: CommentItem[],
  options?: {
    maxComments?: number;
    maxWordsPerItem?: number;
    maxRepliesPerHead?: number;
  }
): PreparedAiCommentsResult {
  const maxComments = options?.maxComments ?? MAX_AI_COMMENTS;
  const maxWordsPerItem = options?.maxWordsPerItem ?? MAX_AI_WORDS_PER_ITEM;
  const maxRepliesPerHead = options?.maxRepliesPerHead ?? MAX_AI_REPLIES_PER_HEAD;

  const grouped = groupThreadedComments(comments, Number.MAX_SAFE_INTEGER);
  const flattened: CommentItem[] = [];

  let threadsKept = 0;
  let removedThreadsByWordLimit = 0;
  let removedEmptyItems = 0;
  let trimmedRepliesCount = 0;

  for (const group of grouped) {
    const cleanHeadText = stripEmojisFromText(group.head.text);
    const headWordCount = countWords(cleanHeadText);

    if (headWordCount === 0) {
      removedEmptyItems += 1 + group.replies.length;
      continue;
    }

    const cleanedReplies = group.replies.map((reply) => ({
      reply,
      cleanText: stripEmojisFromText(reply.text),
    }));

    const hasOverLimitInThread =
      headWordCount > maxWordsPerItem ||
      cleanedReplies.some((entry) => countWords(entry.cleanText) > maxWordsPerItem);

    if (hasOverLimitInThread) {
      removedThreadsByWordLimit += 1;
      continue;
    }

    const nonEmptyReplies: CommentItem[] = [];
    for (const entry of cleanedReplies) {
      if (countWords(entry.cleanText) === 0) {
        removedEmptyItems += 1;
        continue;
      }
      nonEmptyReplies.push({
        ...entry.reply,
        text: entry.cleanText,
      });
    }

    if (nonEmptyReplies.length > maxRepliesPerHead) {
      trimmedRepliesCount += nonEmptyReplies.length - maxRepliesPerHead;
    }
    const cappedReplies = nonEmptyReplies.slice(0, maxRepliesPerHead);

    threadsKept += 1;
    flattened.push({
      ...group.head,
      text: cleanHeadText,
      replyCount: cappedReplies.length,
    });
    for (const r of cappedReplies) {
      flattened.push(r);
    }
  }

  const cappedComments = flattened.slice(0, maxComments);
  const cappedByMaxComments = Math.max(0, flattened.length - cappedComments.length);

  return {
    comments: cappedComments,
    inputCount: comments.length,
    outputCount: cappedComments.length,
    threadsKept,
    removedThreadsByWordLimit,
    removedEmptyItems,
    trimmedRepliesCount,
    cappedByMaxComments,
  };
}

