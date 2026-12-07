export type PlatformSource = 'tiktok' | 'youtube' | 'import' | 'sample';

export interface CommentItem {
  id: string;
  type: 'Comment' | 'Reply';
  user: string;
  text: string;
  replyCount: number;
  likes?: number;
  platform?: PlatformSource;
  parentId?: string;
  parentUser?: string;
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

export type AnalysisEngineSource =
  | 'cloud_groq'
  | 'cloud_openrouter'
  | 'cloud_cerebras'
  | 'cloud_gemini'
  | 'local_fallback';

export type ReportLengthPreset = 'short' | 'medium' | 'long';

export interface SentimentSectionLabels {
  signalsTitle: string;
  signalsSubtitle: string;
  themesTitle: string;
  challengesTitle: string;
  planTitle: string;
  planSubtitle: string;
  actionColumnLabel: string;
}

export interface SentimentAnalysisResult {
  analysisEngine?: AnalysisEngineSource;
  orientationId?: string;
  orientationLabel?: string;
  lengthPreset?: ReportLengthPreset;
  userVibe?: string;
  sectionLabels?: SentimentSectionLabels;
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

export type LyricLanguage =
  | 'english'
  | 'kiswahili'
  | 'sheng'
  | 'bilingual_sw_en'
  | 'trilingual_kenyan'
  | 'custom';

export type LyricPdfTemplateId =
  | 'tiktok_poster'
  | 'nairobi_editorial'
  | 'swahili_shairi'
  | 'clean_studio'
  | 'vinyl_liner'
  | 'matatu_zine'
  | 'acoustic_parchment'
  | 'spotlight_broadsheet';

export type SentimentPdfTemplateId =
  | 'tiktok_pulse'
  | 'nairobi_biashara'
  | 'minimal_ledger'
  | 'broadsheet_editorial'
  | 'research_monograph'
  | 'creator_cyan'
  | 'civic_dispatch'
  | 'warm_magazine';

export interface LyricsResult {
  analysisEngine?: AnalysisEngineSource;
  lengthPreset?: ReportLengthPreset;
  outputLanguage?: string;
  themeSummary?: string;
  userVibe?: string;
  templateId?: LyricPdfTemplateId;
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

export type AiProviderId = 'groq' | 'cerebras' | 'openrouter' | 'gemini';
export type YouTubeLayerId = 'data_api' | 'web_innertube' | 'mweb_innertube';

export interface RuntimeAppConfig {
  aiProviderOrder: AiProviderId[];
  groqPreferredModels: string[];
  cerebrasPreferredModels: string[];
  openrouterPreferredModels: string[];
  geminiPreferredModels: string[];
  youtubePathKeywords: string[];
  youtubeTrackingParams: string[];
  tiktokPathKeywords: string[];
  tiktokCommentAid: string;
  youtubeLayerOrder: YouTubeLayerId[];
  autoHealDiscovery: boolean;
  configVersion: number;
}

export interface ModelHealthEntry {
  provider: AiProviderId;
  model: string;
  failures: number;
  successes: number;
  lastError: string | null;
  cooldownUntilMs: number | null;
  cooldownReason: string | null;
}

export interface ExtractorStrategyEntry {
  key: string;
  platform: 'youtube' | 'tiktok';
  successes: number;
  failures: number;
  lastSuccessAtMs: number | null;
  lastError: string | null;
}

export interface RuntimeHealthSnapshot {
  runtimeConfig: RuntimeAppConfig;
  lastFirestoreSyncAtMs: number | null;
  discoveredModels: Record<AiProviderId, string[]>;
  modelHealth: ModelHealthEntry[];
  extractorStats: ExtractorStrategyEntry[];
}

