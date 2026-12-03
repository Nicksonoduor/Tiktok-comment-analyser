export interface CommentItem {
  id: string;
  type: 'Comment' | 'Reply';
  user: string;
  text: string;
  replyCount: number;
  likes?: number;
}

export type ToolId = 'extractor' | 'sentiment' | 'lyrics';

export type PlanId = 'kumi_pack' | 'mtaa_pack' | 'daily_pro';

export interface PlanDefinition {
  id: PlanId;
  name: string;
  audience: string;
  priceKes: number;
  cadence: string;
  limitsSummary: string;
  highlights: string[];
  tokenCredits: number;
  validDays: number | null;
}

export interface SentimentAnalysisResult {
  overallSentiment: 'Positive' | 'Mixed' | 'Negative' | 'Neutral';
  confidenceNote: string;
  executiveSummary: string;
  sentimentCounts: {
    positive: number;
    neutral: number;
    negative: number;
    mixed: number;
  };
  languageBreakdown: Array<{
    language: string;
    sharePercent: number;
    note: string;
  }>;
  buyerIntentSignals: Array<{
    category: string;
    countEstimate: number;
    sampleQuotes: string[];
    suggestedReply: string;
  }>;
  topThemes: Array<{
    theme: string;
    sentiment: 'Positive' | 'Neutral' | 'Negative' | 'Mixed';
    mentions: number;
    insight: string;
    sampleQuotes: string[];
  }>;
  painPoints: Array<{
    issue: string;
    severity: 'High' | 'Medium' | 'Low';
    evidence: string;
  }>;
  actionablePlan: Array<{
    priority: number;
    action: string;
    impact: string;
  }>;
  annotatedComments: Array<{
    user: string;
    text: string;
    sentiment: 'Positive' | 'Neutral' | 'Negative' | 'Mixed';
    language: string;
    intent: string;
  }>;
}

export type LyricFormat = 'song_lyrics' | 'short_poem';
export type LyricStyle =
  | 'arbantone'
  | 'afrobeats'
  | 'benga'
  | 'shairi'
  | 'spoken_word';

export type LyricPdfTemplateId =
  | 'tiktok_poster'
  | 'nairobi_editorial'
  | 'swahili_shairi'
  | 'clean_studio';

export type SentimentPdfTemplateId =
  | 'tiktok_pulse'
  | 'nairobi_biashara'
  | 'minimal_ledger';

export interface LyricsResult {
  title: string;
  format: LyricFormat;
  style: string;
  tempoOrMood: string;
  hookOrRefrain: string;
  stanzas: Array<{
    label: string;
    lines: string[];
  }>;
  commentCallouts: Array<{
    user: string;
    comment: string;
    howUsed: string;
  }>;
  tiktokCaption: string;
}

export interface MpesaParsedDetails {
  code: string | null;
  inputType: 'code_only' | 'full_statement' | 'invalid';
  parsedAmount: number | null;
  recipientMatched: boolean;
  recipientText: string | null;
  warnings: string[];
  riskFlags: string[];
  checks: string[];
  isFormatValid: boolean;
}

export interface MpesaTransactionRecord {
  id: string;
  ownerUid?: string;
  ownerEmail?: string;
  code: string;
  rawInput: string;
  inputType: 'code_only' | 'full_statement';
  parsedAmount: number | null;
  recipientMatched: boolean;
  recipientText: string | null;
  planId: PlanId;
  planLabel: string;
  expectedAmount: number;
  issuedTokenCode?: string;
  status: 'verified_prototype' | 'pending_review' | 'flagged';
  createdAt: string;
  note: string;
  riskFlags?: string[];
  checks?: string[];
}

export interface AccessTokenRecord {
  code: string;
  ownerUid: string;
  claimId: string;
  planId: PlanId;
  planName: string;
  mpesaCode: string;
  creditsTotal: number;
  creditsRemaining: number;
  status: 'active' | 'pending' | 'exhausted' | 'revoked';
  expiresAtMs: number;
  lastUsedByUid: string;
}

export interface UserWorkspaceState {
  ownerUid: string;
  extractorFreeLeft: number;
  sentimentFreeLeft: number;
  lyricsFreeLeft: number;
  activeTokenCode: string;
}

export interface SavedReportRecord {
  id: string;
  ownerUid: string;
  kind: 'sentiment' | 'lyrics';
  title: string;
  sourceLabel: string;
  payload: SentimentAnalysisResult | LyricsResult;
  createdAtIso: string;
}
