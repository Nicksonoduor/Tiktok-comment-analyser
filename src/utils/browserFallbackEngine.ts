import type {
  CommentItem,
  LyricFormat,
  LyricLanguage,
  LyricPdfTemplateId,
  LyricStyle,
  LyricsResult,
  ReportLengthPreset,
  SentimentAnalysisResult,
} from '../types';
import { getOrientationById } from '../data/reportOrientations';

type SentimentBucket = 'Positive' | 'Neutral' | 'Negative' | 'Mixed';

const POSITIVE_PATTERNS: RegExp[] = [
  /\bmoto\b/i,
  /\bimeweza\b/i,
  /\biko juu\b/i,
  /\bnoma\s+sana\b/i,
  /\bnoma\b/i,
  /\bsafi\b/i,
  /\bpoa\b/i,
  /\bfiti\b/i,
  /\bkali\b/i,
  /\bshwari\b/i,
  /\bnakubali\b/i,
  /\basante\b/i,
  /\bhongera\b/i,
  /\btamu\b/i,
  /\bnzuri\b/i,
  /\bkabisa\b/i,
  /\bimefika\b/i,
  /\blegit\b/i,
  /\boriginal\b/i,
  /\bclean\b/i,
  /\bfire\b/i,
  /\bbest\b/i,
  /\blove\b/i,
  /\bamazing\b/i,
  /\bgreat\b/i,
  /\bworth\b/i,
  /\bfast\b/i,
  /\bsolid\b/i,
  /[🔥❤️😍🙌💯👏✨👌]/u,
];

const NEGATIVE_PATTERNS: RegExp[] = [
  /\buongo\b/i,
  /\bujinga\b/i,
  /\bmnatubeba\b/i,
  /\bwash\s*wash\b/i,
  /\bscam\b/i,
  /\bfake\b/i,
  /\bcon\b/i,
  /\bwizi\b/i,
  /\bmwizi\b/i,
  /\bmbaya\b/i,
  /\bovyo\b/i,
  /\bupuzi\b/i,
  /\btakataka\b/i,
  /\bimechelewa\b/i,
  /\bchelewa\b/i,
  /\bghali\b/i,
  /\bwadosi\b/i,
  /\boverpriced\b/i,
  /\bbroken\b/i,
  /\bdamaged\b/i,
  /\brefund\b/i,
  /\bdisappointed\b/i,
  /\bpoor\b/i,
  /\brudisha\b/i,
  /\bhakuna\s+kazi\b/i,
  /\bexpensive\b/i,
  /[😡👎💔🤮🚩]/u,
];

const SARCASM_OR_TEASE_PATTERNS: RegExp[] = [
  /[😂💀😭🤣]/u,
  /\bpesa\s+ya\b/i,
  /\bhatuna\s+pesa\b/i,
  /\bpayday\b/i,
  /\bsalary\b/i,
  /\bsasa\s+mbona\b/i,
  /\bwatu\s+wa\b/i,
  /\bshukisha\b/i,
  /\bmwisho\s+wa\s+mwezi\b/i,
];

const SHENG_PATTERNS: RegExp[] = [
  /\bmsee\b/i,
  /\bbuda\b/i,
  /\bmaze\b/i,
  /\bmbogi\b/i,
  /\bform\b/i,
  /\bngori\b/i,
  /\bimeweza\b/i,
  /\bwadosi\b/i,
  /\bshukisha\b/i,
  /\bniambie\b/i,
  /\bkwani\b/i,
  /\bsasa\b/i,
  /\brada\b/i,
  /\bmanze\b/i,
  /\bjoh\b/i,
  /\bbana\b/i,
  /\bkitu\b/i,
  /\bfiti\b/i,
  /\bnoma\b/i,
  /\bmoto\b/i,
];

const KISWAHILI_PATTERNS: RegExp[] = [
  /\bbei\b/i,
  /\bngapi\b/i,
  /\bgani\b/i,
  /\bwapi\b/i,
  /\btuma\b/i,
  /\bhii\b/i,
  /\bnzuri\b/i,
  /\bsana\b/i,
  /\bkabisa\b/i,
  /\bleta\b/i,
  /\bkaribu\b/i,
  /\bharaka\b/i,
  /\basante\b/i,
  /\bkazi\b/i,
  /\bpesa\b/i,
  /\bduka\b/i,
  /\bleo\b/i,
  /\bkesho\b/i,
  /\btafadhali\b/i,
  /\bnataka\b/i,
  /\biko\b/i,
  /\bmko\b/i,
  /\bmnadeliver\b/i,
];

function countMatches(text: string, patterns: RegExp[]): number {
  let hits = 0;
  for (const rx of patterns) {
    if (rx.test(text)) hits += 1;
  }
  return hits;
}

function classifyComment(text: string, isBusiness: boolean): {
  sentiment: SentimentBucket;
  language: string;
  intent: string;
} {
  const pos = countMatches(text, POSITIVE_PATTERNS);
  const neg = countMatches(text, NEGATIVE_PATTERNS);
  const tease = countMatches(text, SARCASM_OR_TEASE_PATTERNS);

  let sentiment: SentimentBucket = 'Neutral';
  if (pos > 0 && neg > 0) {
    sentiment = 'Mixed';
  } else if (neg > pos) {
    sentiment = tease > 0 && neg === 1 ? 'Mixed' : 'Negative';
  } else if (pos > 0) {
    sentiment =
      tease > 0 && /pesa|payday|ghali|wadosi|shukisha/i.test(text) ? 'Mixed' : 'Positive';
  } else if (tease > 0) {
    sentiment = 'Mixed';
  }

  const shengHits = countMatches(text, SHENG_PATTERNS);
  const swHits = countMatches(text, KISWAHILI_PATTERNS);
  let language = 'English';
  if (shengHits > 0 && swHits > 0) {
    language = 'Sheng / Swahili Mix';
  } else if (shengHits > 0) {
    language = 'Sheng';
  } else if (swHits > 0) {
    language = 'Kiswahili';
  }

  let intent = 'Community Engagement';
  if (isBusiness) {
    if (/\b(?:bei|ngapi|how much|price|shukisha|discount|ksh|kes|offer)\b/i.test(text)) {
      intent = 'Price Inquiry';
    } else if (
      /\b(?:pochi|till|paybill|mpesa|m-pesa|tuma|order|nataka|dm|whatsapp|number)\b/i.test(
        text
      )
    ) {
      intent = 'Ready to Buy (M-Pesa)';
    } else if (
      /\b(?:deliver|delivery|nairobi|cbd|rongai|westlands|kilimani|kisumu|eldoret|nakuru|mombasa|thika|juja|pickup|rider|wapi|location|shop)\b/i.test(
        text
      )
    ) {
      intent = 'Delivery & Location';
    } else if (
      /\b(?:size|color|rangi|wholesale|dozen|bale|stock|available|bado iko)\b/i.test(text)
    ) {
      intent = 'Stock & Sizing';
    } else if (neg > 0) {
      intent = 'Objection / Skepticism';
    } else if (pos > 0) {
      intent = 'Strong Praise';
    }
  } else {
    if (/[?？]|\b(?:nini|wapi|lini|why|how|who|kwani|gani|ngapi)\b/i.test(text)) {
      intent = 'Audience Question';
    } else if (tease > 0) {
      intent = 'Humor & Kenyan Banter';
    } else if (neg > 0) {
      intent = 'Critique / Pushback';
    } else if (pos > 0) {
      intent = 'Support & Praise';
    }
  }

  return { sentiment, language, intent };
}

function dedupeStrings(items: string[], max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

export interface LocalSentimentOptions {
  videoContext?: string;
  orientationId?: string;
  customOrientation?: string;
  lengthPreset?: ReportLengthPreset;
  userVibe?: string;
}

export function runLocalKenyanSentiment(
  comments: CommentItem[],
  contextOrOptions?: string | LocalSentimentOptions
): SentimentAnalysisResult {
  const opts: LocalSentimentOptions =
    typeof contextOrOptions === 'string'
      ? { videoContext: contextOrOptions }
      : contextOrOptions ?? {};

  const orientationId = opts.orientationId || 'general_overview';
  const orientation = getOrientationById(orientationId);
  const customOrientation = opts.customOrientation?.trim() || '';
  const orientationLabel =
    orientationId === 'custom' && customOrientation
      ? customOrientation
      : customOrientation
      ? `${orientation.label} (${customOrientation})`
      : orientation.label;
  const isBusiness = orientation.category === 'business';
  const lengthPreset: ReportLengthPreset = opts.lengthPreset || 'medium';
  const userVibe = opts.userVibe?.trim() || '';

  const counts = { positive: 0, neutral: 0, negative: 0, mixed: 0 };
  const langBuckets: Record<string, number> = {
    Sheng: 0,
    Kiswahili: 0,
    English: 0,
    'Sheng / Swahili Mix': 0,
  };

  const priceQuotes: string[] = [];
  const deliveryQuotes: string[] = [];
  const paymentQuotes: string[] = [];
  const stockQuotes: string[] = [];
  const questionQuotes: string[] = [];
  const positiveQuotes: string[] = [];
  const negativeQuotes: string[] = [];
  const mixedQuotes: string[] = [];
  const neutralQuotes: string[] = [];

  const annotatedPool = comments.map((c) => {
    const text = String(c.text || '').trim();
    const cls = classifyComment(text, isBusiness);
    if (cls.sentiment === 'Positive') {
      counts.positive += 1;
      positiveQuotes.push(text);
    } else if (cls.sentiment === 'Negative') {
      counts.negative += 1;
      negativeQuotes.push(text);
    } else if (cls.sentiment === 'Mixed') {
      counts.mixed += 1;
      mixedQuotes.push(text);
    } else {
      counts.neutral += 1;
      neutralQuotes.push(text);
    }

    langBuckets[cls.language] = (langBuckets[cls.language] || 0) + 1;

    if (cls.intent === 'Price Inquiry') priceQuotes.push(text);
    if (cls.intent === 'Delivery & Location') deliveryQuotes.push(text);
    if (cls.intent === 'Ready to Buy (M-Pesa)') paymentQuotes.push(text);
    if (cls.intent === 'Stock & Sizing') stockQuotes.push(text);
    if (cls.intent === 'Audience Question') questionQuotes.push(text);

    return {
      user: String(c.user || 'user'),
      text,
      sentiment: cls.sentiment,
      language: cls.language,
      intent: cls.intent,
      score:
        Number(c.likes || 0) * 2 +
        Number(c.replyCount || 0) * 4 +
        (cls.intent !== 'Community Engagement' ? 5 : 0),
    };
  });

  const total = Math.max(1, comments.length);
  let overallSentiment: SentimentAnalysisResult['overallSentiment'] = 'Mixed';
  if (counts.positive >= counts.negative * 2 && counts.positive >= counts.mixed) {
    overallSentiment = 'Positive';
  } else if (counts.negative > counts.positive && counts.negative >= counts.mixed) {
    overallSentiment = 'Negative';
  } else if (
    counts.neutral > counts.positive + counts.mixed &&
    counts.neutral > counts.negative
  ) {
    overallSentiment = 'Neutral';
  }

  const rawLangs = Object.entries(langBuckets)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);

  let percentBudget = 100;
  const languageBreakdown = rawLangs.map(([language, n], idx) => {
    const sharePercent =
      idx === rawLangs.length - 1
        ? Math.max(1, percentBudget)
        : Math.max(1, Math.round((n / total) * 100));
    percentBudget -= sharePercent;
    const note =
      language === 'Sheng'
        ? 'Nairobi slang, expressive punchlines, and lively banter.'
        : language === 'Kiswahili'
        ? 'Direct Swahili reactions, questions, and feedback.'
        : language === 'Sheng / Swahili Mix'
        ? 'Natural Kenyan code-switching between Swahili and Sheng.'
        : 'English viewer reactions, commentary, and follow-up points.';
    return { language, sharePercent, note };
  });

  const maxItems = lengthPreset === 'short' ? 2 : lengthPreset === 'long' ? 5 : 3;
  const maxAnnotated = lengthPreset === 'short' ? 4 : lengthPreset === 'long' ? 12 : 8;

  const buyerIntentSignals: SentimentAnalysisResult['buyerIntentSignals'] = [];
  if (isBusiness) {
    if (priceQuotes.length > 0) {
      buyerIntentSignals.push({
        category: 'Pricing & Discount Inquiries',
        countEstimate: priceQuotes.length,
        sampleQuotes: dedupeStrings(priceQuotes, 3),
        suggestedReply:
          'Pin a comment with exact KES pricing and any bundle/CBD pickup deal so buyers stop waiting in DMs.',
      });
    }
    if (deliveryQuotes.length > 0) {
      buyerIntentSignals.push({
        category: 'County Delivery & Pickup Location',
        countEstimate: deliveryQuotes.length,
        sampleQuotes: dedupeStrings(deliveryQuotes, 3),
        suggestedReply:
          'Share CBD landmark + same-day Nairobi rider rates and next-day parcel dispatch upcountry.',
      });
    }
    if (paymentQuotes.length > 0) {
      buyerIntentSignals.push({
        category: 'M-Pesa / Order Readiness',
        countEstimate: paymentQuotes.length,
        sampleQuotes: dedupeStrings(paymentQuotes, 3),
        suggestedReply:
          'Reply immediately with your verified Pochi / Till instructions and order confirmation line.',
      });
    }
    if (stockQuotes.length > 0) {
      buyerIntentSignals.push({
        category: 'Sizing, Color & Wholesale Stock',
        countEstimate: stockQuotes.length,
        sampleQuotes: dedupeStrings(stockQuotes, 3),
        suggestedReply:
          'Post a quick reply video showing available sizes, colors, and wholesale options.',
      });
    }
  } else {
    if (positiveQuotes.length > 0) {
      buyerIntentSignals.push({
        category: `${orientationLabel}: High-Energy Support`,
        countEstimate: positiveQuotes.length,
        sampleQuotes: dedupeStrings(positiveQuotes, 3),
        suggestedReply:
          'Spotlight top supportive viewers in a pinned comment or Part-2 follow-up post.',
      });
    }
    if (questionQuotes.length > 0) {
      buyerIntentSignals.push({
        category: 'Recurring Viewer Questions',
        countEstimate: questionQuotes.length,
        sampleQuotes: dedupeStrings(questionQuotes, 3),
        suggestedReply:
          'Address the top recurring question directly via a short reply clip or pinned explanation.',
      });
    }
    if (mixedQuotes.length > 0) {
      buyerIntentSignals.push({
        category: 'Kenyan Humor, Memes & Banter',
        countEstimate: mixedQuotes.length,
        sampleQuotes: dedupeStrings(mixedQuotes, 3),
        suggestedReply:
          'Quote the funniest comment directly to spark organic stitches and replies.',
      });
    }
    if (negativeQuotes.length > 0) {
      buyerIntentSignals.push({
        category: 'Debate, Skepticism & Pushback',
        countEstimate: negativeQuotes.length,
        sampleQuotes: dedupeStrings(negativeQuotes, 3),
        suggestedReply:
          'Acknowledge fair points calmly with clear context or evidence in a follow-up.',
      });
    }
    if (buyerIntentSignals.length === 0 && neutralQuotes.length > 0) {
      buyerIntentSignals.push({
        category: 'General Audience Observations',
        countEstimate: neutralQuotes.length,
        sampleQuotes: dedupeStrings(neutralQuotes, 3),
        suggestedReply: 'Invite viewers to share deeper opinions via a focused follow-up prompt.',
      });
    }
  }

  const topThemes: SentimentAnalysisResult['topThemes'] = [];
  if (positiveQuotes.length > 0) {
    topThemes.push({
      theme: isBusiness ? 'Product Hype & Quality Validation' : 'Strong Approval & Resonance',
      sentiment: 'Positive',
      mentions: positiveQuotes.length,
      insight: 'Viewers express clear enthusiasm using Kenyan praise expressions and positive cues.',
      sampleQuotes: dedupeStrings(positiveQuotes, 2),
    });
  }
  if (isBusiness && priceQuotes.length + deliveryQuotes.length > 0) {
    topThemes.push({
      theme: 'Purchase Logistics & Pricing Clarity',
      sentiment: 'Mixed',
      mentions: priceQuotes.length + deliveryQuotes.length,
      insight: 'Active demand exists, with commenters checking KES pricing and county delivery coverage.',
      sampleQuotes: dedupeStrings([...priceQuotes, ...deliveryQuotes], 2),
    });
  } else if (questionQuotes.length > 0) {
    topThemes.push({
      theme: 'Curiosity & Open Questions',
      sentiment: 'Neutral',
      mentions: questionQuotes.length,
      insight: 'Multiple commenters are asking clarifying questions related to the core topic.',
      sampleQuotes: dedupeStrings(questionQuotes, 2),
    });
  }
  if (mixedQuotes.length > 0) {
    topThemes.push({
      theme: isBusiness ? 'Payday Humor & Kenyan Banter' : 'Playful Sarcasm & Community Wit',
      sentiment: 'Mixed',
      mentions: mixedQuotes.length,
      insight: 'Kenyan humor and teasing generate strong replay and reply engagement without hostility.',
      sampleQuotes: dedupeStrings(mixedQuotes, 2),
    });
  }
  if (negativeQuotes.length > 0) {
    topThemes.push({
      theme: isBusiness ? 'Trust, Price & Fulfilment Friction' : 'Criticism & Competing Views',
      sentiment: 'Negative',
      mentions: negativeQuotes.length,
      insight: 'Skeptical comments or disagreements highlight topics that benefit from a clear response.',
      sampleQuotes: dedupeStrings(negativeQuotes, 2),
    });
  }

  const painPoints: SentimentAnalysisResult['painPoints'] = [];
  if (negativeQuotes.length > 0) {
    painPoints.push({
      issue: isBusiness
        ? 'Trust skepticism or pricing pushback in thread'
        : 'Audience skepticism or disagreement on key points',
      severity: negativeQuotes.length >= Math.ceil(total * 0.2) ? 'High' : 'Medium',
      evidence:
        dedupeStrings(negativeQuotes, 1)[0] || 'Critical feedback present in thread.',
    });
  }
  if (isBusiness && priceQuotes.length >= 2) {
    painPoints.push({
      issue: 'Repeated "Bei ngapi?" questions show price is missing or buried',
      severity: 'Medium',
      evidence: dedupeStrings(priceQuotes, 1)[0] || 'Multiple price questions.',
    });
  } else if (questionQuotes.length >= 2) {
    painPoints.push({
      issue: 'Recurring viewer questions show key context can be clarified upfront',
      severity: 'Medium',
      evidence: dedupeStrings(questionQuotes, 1)[0] || 'Multiple unanswered questions.',
    });
  }
  if (isBusiness && deliveryQuotes.length >= 2) {
    painPoints.push({
      issue: 'Upcountry & Nairobi delivery clarity requested',
      severity: 'Low',
      evidence: dedupeStrings(deliveryQuotes, 1)[0] || 'Multiple location requests.',
    });
  }

  const actionablePlan: SentimentAnalysisResult['actionablePlan'] = isBusiness
    ? [
        {
          priority: 1,
          action:
            priceQuotes.length > 0
              ? 'Pin top comment with exact KES price, pickup location, and order contact'
              : 'Pin a clear call-to-action comment to capture warm viewers early',
          impact: 'Converts curious scrollers into direct WhatsApp/M-Pesa buyers.',
        },
        {
          priority: 2,
          action:
            deliveryQuotes.length > 0
              ? 'Film a 20-second reply showing parcel dispatch to Nairobi estates & upcountry'
              : 'Reply to the top 5 liked comments within the first hour to boost reach',
          impact: 'Builds social proof and reassures first-time online buyers.',
        },
        {
          priority: 3,
          action:
            negativeQuotes.length > 0
              ? 'Address authenticity/price objections transparently with close-up proof'
              : 'Turn the funniest Sheng comment into your next hook or stitch video',
          impact: 'Reduces skepticism and extends thread reach organically.',
        },
      ]
    : [
        {
          priority: 1,
          action:
            questionQuotes.length > 0
              ? `Answer the top recurring question from this ${orientationLabel} thread in a pinned comment`
              : `Highlight a standout supporter comment to anchor your ${orientationLabel} discussion`,
          impact: 'Keeps audience engagement focused and turns curiosity into deeper conversation.',
        },
        {
          priority: 2,
          action:
            mixedQuotes.length > 0
              ? 'Turn the sharpest joke or banter comment into a quick Part-2 video reply'
              : 'Reply personally to top contributors to reward loyal community voices',
          impact: 'Sustains momentum and invites repeat replies.',
        },
        {
          priority: 3,
          action:
            negativeQuotes.length > 0
              ? 'Address the main counterpoint with calm context or supporting facts'
              : 'Follow up with a focused poll or Part-2 breakdown tailored to your audience vibe',
          impact: 'Strengthens credibility and keeps future posts grounded in audience reality.',
        },
      ];

  const annotatedComments = [...annotatedPool]
    .sort((a, b) => b.score - a.score)
    .slice(0, maxAnnotated)
    .map(({ user, text, sentiment, language, intent }) => ({
      user,
      text,
      sentiment,
      language,
      intent,
    }));

  const contextLabel = opts.videoContext?.trim() || 'your Kenyan comment thread';
  const vibeSuffix = userVibe ? ` Focus vibe: "${userVibe}".` : '';
  const summaryBody =
    lengthPreset === 'short'
      ? `${orientationLabel} (${lengthPreset}): ${comments.length} comments on ${contextLabel} lean ${overallSentiment} (${counts.positive} positive, ${counts.mixed} mixed/banter, ${counts.negative} negative).${vibeSuffix}`
      : lengthPreset === 'long'
      ? `In-depth ${orientationLabel} analysis of ${comments.length} comments for ${contextLabel}. Overall audience mood is ${overallSentiment}, comprising ${counts.positive} positive reactions, ${counts.mixed} mixed/Sheng banter comments, ${counts.negative} critical remarks, and ${counts.neutral} neutral notes. ${
          questionQuotes.length > 0
            ? `${questionQuotes.length} direct questions surfaced for follow-up. `
            : ''
        }${
          isBusiness
            ? `${priceQuotes.length + deliveryQuotes.length + paymentQuotes.length} commercial signals were identified across pricing, delivery, and M-Pesa intent.`
            : 'Kenyan code-switching across Sheng, Kiswahili, and English shapes how viewers joke, praise, and debate the topic.'
        }${vibeSuffix}`
      : `${orientationLabel} summary of ${comments.length} comments for ${contextLabel}. Overall tone is ${overallSentiment} (${counts.positive} positive, ${counts.mixed} mixed/Sheng banter, ${counts.negative} negative, ${counts.neutral} neutral), with ${
          isBusiness
            ? `${priceQuotes.length + deliveryQuotes.length + paymentQuotes.length} direct commercial signals`
            : `${questionQuotes.length} viewer questions and ${mixedQuotes.length} banter/debate cues`
        } detected.${vibeSuffix}`;

  return {
    analysisEngine: 'local_fallback',
    orientationId,
    orientationLabel,
    lengthPreset,
    userVibe,
    sectionLabels: orientation.sectionLabels,
    overallSentiment,
    confidenceNote:
      'Generated locally using Kenyan Sheng, Kiswahili, and orientation-aware rules (zero credits deducted).',
    executiveSummary: summaryBody,
    sentimentCounts: counts,
    languageBreakdown,
    buyerIntentSignals: buyerIntentSignals.slice(0, maxItems),
    topThemes: topThemes.slice(0, maxItems),
    painPoints: painPoints.slice(0, lengthPreset === 'short' ? 2 : maxItems),
    actionablePlan: actionablePlan.slice(0, lengthPreset === 'short' ? 2 : maxItems),
    annotatedComments,
  };
}

function cleanSnippet(text: string, maxLen = 58): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trim()}…`;
}

const TOPIC_STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'you', 'your', 'are', 'was', 'have',
  'from', 'they', 'what', 'just', 'like', 'about', 'all', 'when', 'very', 'more',
  'here', 'there', 'will', 'would', 'been', 'good', 'nice', 'great', 'love', 'video',
  'comment', 'comments', 'please', 'thanks', 'kwa', 'hii', 'sana', 'lakini', 'watu',
  'kama', 'nini', 'hiyo', 'yako', 'yetu', 'mtu', 'tu', 'na', 'ya', 'wa', 'ni', 'za',
  'kwamba', 'bado', 'hapa', 'pale', 'mimi', 'wewe', 'sisi', 'wao', 'hata', 'bila',
  'manze', 'bro', 'bana', 'maze', 'sasa', 'huyo', 'hawa', 'ile', 'zile', 'yote',
]);

function extractTopicKeywords(comments: CommentItem[], topicContext: string): string[] {
  const counts = new Map<string, number>();
  const addTokens = (text: string, weight: number) => {
    const words = text
      .toLowerCase()
      .replace(/[^a-z0-9\s'-]/gi, ' ')
      .split(/\s+/);
    for (const raw of words) {
      const w = raw.replace(/^['-]+|['-]+$/g, '');
      if (w.length < 4 || TOPIC_STOPWORDS.has(w) || /^\d+$/.test(w)) continue;
      counts.set(w, (counts.get(w) || 0) + weight);
    }
  };

  if (topicContext) {
    addTokens(topicContext, 4);
  }
  for (const c of comments) {
    addTokens(c.text || '', 1 + Math.min(3, Number(c.likes || 0) * 0.1));
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([word]) => word);
}

export interface LocalLyricsOptions {
  mood?: string;
  userVibe?: string;
  lengthPreset?: ReportLengthPreset;
  templateId?: LyricPdfTemplateId;
  outputLanguage?: LyricLanguage;
  customLanguage?: string;
  topicContext?: string;
}

export function runLocalKenyanLyrics(
  comments: CommentItem[],
  format: LyricFormat,
  style: LyricStyle,
  moodOrOptions?: string | LocalLyricsOptions
): LyricsResult {
  const opts: LocalLyricsOptions =
    typeof moodOrOptions === 'string' ? { userVibe: moodOrOptions } : moodOrOptions ?? {};

  const lengthPreset: ReportLengthPreset = opts.lengthPreset || 'medium';
  const userVibe = (opts.userVibe ?? opts.mood ?? '').trim();
  const templateId: LyricPdfTemplateId = opts.templateId || 'tiktok_poster';
  const outputLanguage: LyricLanguage = opts.outputLanguage || 'english';
  const customLanguage = (opts.customLanguage || '').trim();
  const topicContext = (opts.topicContext || '').trim();

  let pos = 0;
  let neg = 0;
  let questions = 0;
  let banter = 0;
  for (const c of comments) {
    const cls = classifyComment(c.text || '', false);
    if (cls.sentiment === 'Positive') pos += 1;
    else if (cls.sentiment === 'Negative') neg += 1;
    else if (cls.sentiment === 'Mixed') banter += 1;
    if (cls.intent === 'Audience Question' || /[?？]/.test(c.text || '')) questions += 1;
  }

  const ranked = [...comments]
    .filter((c) => c.text && c.text.trim().length > 2)
    .sort(
      (a, b) =>
        Number(b.likes || 0) * 2 +
        Number(b.replyCount || 0) * 4 -
        (Number(a.likes || 0) * 2 + Number(a.replyCount || 0) * 4)
    );

  const picks = ranked.slice(0, 6);
  const keywords = extractTopicKeywords(comments, topicContext);
  const topicPhrase = topicContext
    ? cleanSnippet(topicContext, 44)
    : keywords.length >= 2
    ? `${keywords[0]} & ${keywords[1]}`
    : keywords[0] || 'this moment';

  const dominantMood =
    neg > pos
      ? 'tension'
      : questions > Math.max(2, comments.length * 0.25)
      ? 'curiosity'
      : pos >= neg * 2
      ? 'celebration'
      : 'debate';

  const styleLabels: Record<LyricStyle, { label: string; tempo: string }> = {
    arbantone: { label: 'Arbantone / Gengetone', tempo: '104 BPM · Bounce Flow' },
    afrobeats: { label: 'Afrobeats / Afro-Pop', tempo: '100 BPM · Melodic Groove' },
    benga: { label: 'Benga / Acoustic', tempo: '112 BPM · Storyteller Cut' },
    shairi: { label: 'Kiswahili Shairi', tempo: 'Balanced Meter · Vina' },
    spoken_word: { label: 'Spoken Word / Slam', tempo: 'Measured Stage Cadence' },
  };

  const chosen = styleLabels[style];
  const resolvedLanguageLabel =
    outputLanguage === 'custom'
      ? customLanguage || 'English'
      : outputLanguage === 'kiswahili'
      ? 'Kiswahili'
      : outputLanguage === 'sheng'
      ? 'Sheng (Nairobi Street)'
      : outputLanguage === 'bilingual_sw_en'
      ? 'English & Kiswahili Blend'
      : outputLanguage === 'trilingual_kenyan'
      ? 'Kenyan Blend (English, Kiswahili & Sheng)'
      : 'English';

  const moodTag = userVibe ? ` · ${userVibe.slice(0, 48)}` : '';
  const isPoem = format === 'short_poem';

  let title = '';
  let themeSummary = '';
  let hookOrRefrain = '';
  let stanzas: LyricsResult['stanzas'] = [];

  if (outputLanguage === 'kiswahili') {
    title = isPoem ? `Mwangwi wa ${topicPhrase}` : `Wimbo wa ${topicPhrase}`;
    themeSummary = `Kazi hii inafupisha hisia za watazamaji ${comments.length} kuhusu ${topicPhrase}—ikionyesha ${
      dominantMood === 'celebration'
        ? 'shangwe na kukubalika kwa hali ya juu'
        : dominantMood === 'tension'
        ? 'ukweli mchungu na mijadala mikali'
        : dominantMood === 'curiosity'
        ? 'maswali mazito na hamu ya kupata majibu'
        : 'mchanganyiko wa vicheko, hoja na maoni hai'
    }.`;
    hookOrRefrain =
      dominantMood === 'tension'
        ? `Sauti zinapanda juu kuhusu ${topicPhrase}, ukweli unahitaji mwanga,\nHata dhoruba ikivuma usiku, mioyo bado inajipanga.`
        : `Kutoka mwanzo mpaka mwisho, hadithi ya ${topicPhrase} inavuma,\nKila moyo ulioguswa leo umeamua kusimama na kusema.`;
    stanzas = [
      {
        label: isPoem ? 'Ubeti wa Kwanza' : 'Verse 1',
        lines: [
          `Mwanga uliwaka mezani tukitazama ${topicPhrase} kwa karibu,`,
          `Kila mtu akaleta neno, hisia zikajaa kama wimbi la dhahabu,`,
          `${
            dominantMood === 'celebration'
              ? 'Tabasamu likatanda kote kama mvua ya baraka baada ya kiangazi,'
              : 'Maswali yakagongana hewani yakitafuta jibu lenye uhakika wazi,'
          }`,
          `Uzi ukawa kioo cha mtaa, sauti zikaimba bila woga wala majazi.`,
        ],
      },
      {
        label: isPoem ? 'Kibwagizo' : 'Chorus',
        lines: hookOrRefrain.split('\n').concat([
          `Siyo kelele za bure tu, ni hisia halisi zinazotembea,`,
          `Hadithi ya ${topicPhrase} inaishi ndani ya kila wimbo tunaouimba leo.`,
        ]),
      },
      {
        label: isPoem ? 'Ubeti wa Pili' : 'Verse 2',
        lines: [
          `${
            questions > 0
              ? 'Wengine waliuliza kesho itakuwaje na njia gani tutafuata,'
              : 'Wengine walicheka kwa ucheshi wakisuka mistari ya faraja,'
          }`,
          `${
            banter > 0 || neg > 0
              ? 'Hoja kali zilipigwa pasi na heshima ikibaki kuwa daraja,'
              : 'Shukrani na pongezi zikashona nguo mpya ya matumaini na tija,'
          }`,
          `Kila mstari ukabeba ujumbe uliotoka chini ya kifua cha jamii,`,
          `Tukageuza mazungumzo ya mtandao kuwa sanaa yenye hadhi na thamani.`,
        ],
      },
      {
        label: isPoem ? 'Hitimisho' : 'Bridge & Outro',
        lines: [
          `Hatua kwa hatua, sauti nyingi zimeungana kuwa mdundo mmoja,`,
          `Ukweli wa ${topicPhrase} umesimama imara kama mnara wa hoja,`,
          `Na mwangwi huu ukibaki hewani hata baada ya taa kuzimika,`,
          `Ujue hadithi yetu ilisikika wazi na mioyoni ikafika.`,
        ],
      },
    ];
  } else if (outputLanguage === 'sheng') {
    title = isPoem ? `Rada ya ${topicPhrase}` : `Story ya ${topicPhrase} (Mtaa Flow)`;
    themeSummary = `Hii track inashika story mzima ya watu ${comments.length} waliofunguka kuhusu ${topicPhrase}—kutoka vibe na maswali hadi ukweli wa mtaa.`;
    hookOrRefrain = `Rada iko seti kuhusu ${topicPhrase}, mtaa mzima uko macho leo,\nTumegeuza maongezi kuwa mdundo, sauti zetu ndiyo mwanga wa kesho.`;
    stanzas = [
      {
        label: isPoem ? 'Stanza 1' : 'Verse 1',
        lines: [
          `Tulipoingia uwanjani stori ya ${topicPhrase} ilishika moto mapema,`,
          `Kila kona watu walifungua roho wakimwaga ukweli bila kuhema,`,
          `${
            dominantMood === 'celebration'
              ? 'Vibe ilipanda juu sana mpaka kila mtu akaitikia kwa shangwe,'
              : 'Maswali mazito yalitiririka yakitaka majibu safi yasiyo na chenga,'
          }`,
          `Na mitaa ikasoma ishara mapema kuwa hii kitu si ya kupita tu.`,
        ],
      },
      {
        label: isPoem ? 'Refrain' : 'Chorus',
        lines: hookOrRefrain.split('\n').concat([
          `Hakuna kuficha ukweli wakati mbogi imeshaamua kusimama,`,
          `Kutoka screen hadi mdundo, hii story ya ${topicPhrase} inavuma.`,
        ]),
      },
      {
        label: isPoem ? 'Stanza 2' : 'Verse 2',
        lines: [
          `Kuna wale walileta vicheko wakitufanya tupumue katikati ya mbio,`,
          `Na wale waliopiga hesabu kali wakichambua kila hatua kwa kioo,`,
          `Siyo kelele tu za mpito, ni sauti za maisha yetu halisi ya kila siku,`,
          `Zimefungwa kwenye mstari mmoja mzito unaopiga moja kwa moja kifuani.`,
        ],
      },
      {
        label: isPoem ? 'Outro' : 'Bridge & Outro',
        lines: [
          `Weka beat ikimbie taratibu wakati tunafunga huu ukurasa,`,
          `Maana ujumbe wa ${topicPhrase} umeshika mizizi hautafutika sasa,`,
          `Kutoka Nairobi mpaka mbali, mdundo huu ni wetu sote.`,
        ],
      },
    ];
  } else if (
    outputLanguage === 'bilingual_sw_en' ||
    outputLanguage === 'trilingual_kenyan'
  ) {
    title = isPoem ? `Echoes of ${topicPhrase}` : `${topicPhrase} (Mtaa Anthem)`;
    themeSummary = `A rhythmic East African fusion capturing ${comments.length} reactions around ${topicPhrase}, balancing ${
      dominantMood === 'celebration' ? 'celebration and warmth' : 'honest debate, humor, and curiosity'
    }.`;
    hookOrRefrain = `Sauti zinasema ukweli kuhusu ${topicPhrase}, hear the rhythm rise tonight,\nFrom every corner of the city, tunaimba pamoja until the morning light.`;
    stanzas = [
      {
        label: isPoem ? 'Stanza 1' : 'Verse 1',
        lines: [
          `The moment ${topicPhrase} hit the screen, the whole city leaned inside,`,
          `Watu walimwaga hisia zao wazi, hakuna kitu cha kuficha au ku-hide,`,
          `${
            dominantMood === 'celebration'
              ? 'Cheers rolled across the timeline like warm rain after a long dry season,'
              : 'Sharp questions sparked a real debate, every side bringing heart and reason,'
          }`,
          `Na mitaa ikageuza mazungumzo hayo kuwa wimbo wenye uzito na ladha.`,
        ],
      },
      {
        label: isPoem ? 'Refrain' : 'Chorus',
        lines: hookOrRefrain.split('\n').concat([
          `Siyo maneno ya kupita tu, every heartbeat leaves a trace,`,
          `Hii story ya ${topicPhrase} imetuweka pamoja in one rhythmic space.`,
        ]),
      },
      {
        label: isPoem ? 'Stanza 2' : 'Verse 2',
        lines: [
          `Between the laughter and the late-night thoughts, a deeper picture came alive,`,
          `Wengine wakitafuta majibu ya kesho, wengine wakishangilia the vibe,`,
          `Step by step we turned the noise into melody, honest and crystal clear,`,
          `Maana sauti ya watu ndiyo beat halisi tunayosikia.`,
        ],
      },
      {
        label: isPoem ? 'Closing Stanza' : 'Bridge & Outro',
        lines: [
          `Hold the chorus steady as the guitars and drums fade low,`,
          `Ukweli wa ${topicPhrase} umeandikwa wazi kwa kila mmoja ajue,`,
          `One voice becomes a hundred when the truth begins to flow.`,
        ],
      },
    ];
  } else {
    // Clean fluent English (and default fallback with note if custom non-local language was requested offline)
    title = isPoem ? `The Pulse of ${topicPhrase}` : `Anthem for ${topicPhrase}`;
    themeSummary = `${
      outputLanguage === 'custom' && customLanguage
        ? `[Offline local draft in English — reconnect Cloud AI for fluent ${customLanguage}] `
        : ''
    }Synthesizes ${comments.length} audience voices around ${topicPhrase}, capturing ${
      dominantMood === 'celebration'
        ? 'shared excitement and genuine appreciation'
        : dominantMood === 'tension'
        ? 'passionate pushback and honest critique'
        : dominantMood === 'curiosity'
        ? 'urgent questions and anticipation for what comes next'
        : 'a lively mix of humor, praise, and real debate'
    }.`;
    hookOrRefrain =
      dominantMood === 'tension'
        ? `Every voice is rising over ${topicPhrase}, searching for the truth inside the sound,\nEven when the opinions collide, we’re still standing on the same common ground.`
        : `All eyes turned toward ${topicPhrase}, feeling the spark run through the crowd,\nEvery single reaction became a melody we’re singing out loud.`;
    stanzas = [
      {
        label: isPoem ? 'Stanza 1' : 'Verse 1',
        lines: [
          `The second ${topicPhrase} stepped into the light, the room caught fire fast,`,
          `Hundreds of voices leaned right in, refusing to let the moment pass,`,
          `${
            dominantMood === 'celebration'
              ? 'Warm applause rolled through like thunder after months of quiet skies,'
              : 'Questions flew like sparks at midnight, testing truth before our eyes,'
          }`,
          `Every reaction carried weight, no hollow words or cheap disguise.`,
        ],
      },
      {
        label: isPoem ? 'Refrain' : 'Chorus',
        lines: hookOrRefrain.split('\n').concat([
          `More than passing noise on a glowing screen tonight,`,
          `The story of ${topicPhrase} is burning steady and bright.`,
        ]),
      },
      {
        label: isPoem ? 'Stanza 2' : 'Verse 2',
        lines: [
          `${
            questions > 0
              ? 'Some leaned closer asking where the next chapter is gonna lead,'
              : 'Some brought laughter to the table, turning heavy air to gold,'
          }`,
          `${
            neg > 0 || banter > 0
              ? 'While others pushed back honestly, keeping every promise bold,'
              : 'And gratitude wove through the beat like a story waiting to be told,'
          }`,
          `Out of scattered thoughts and late-night hopes, a single rhythm grew,`,
          `Turning what the crowd was feeling into something real and new.`,
        ],
      },
      {
        label: isPoem ? 'Closing Stanza' : 'Bridge & Outro',
        lines: [
          `Let the bassline carry everything we left unsaid before,`,
          `From the first spark of ${topicPhrase} to the echoes at the door,`,
          `When a hundred different voices share one pulse and take the floor,`,
          `The song writes itself and leaves us reaching for more.`,
        ],
      },
    ];
  }

  const slicedStanzas =
    lengthPreset === 'short'
      ? stanzas.slice(0, 2)
      : lengthPreset === 'medium'
      ? stanzas.slice(0, 3)
      : stanzas;

  const commentCallouts = picks
    .slice(0, lengthPreset === 'short' ? 2 : lengthPreset === 'long' ? 5 : 4)
    .map((c, idx) => ({
      user: c.user || `user_${idx + 1}`,
      comment: cleanSnippet(c.text, 90),
      howUsed:
        idx === 0
          ? `Shaped the central theme around ${topicPhrase}`
          : idx === 1
          ? 'Informed the emotional tension & hook energy'
          : 'Contributed to Verse 2 narrative perspective',
    }));

  return {
    analysisEngine: 'local_fallback',
    lengthPreset,
    outputLanguage: resolvedLanguageLabel,
    themeSummary,
    userVibe,
    templateId,
    title,
    format,
    style: chosen.label,
    tempoOrMood: `${chosen.tempo}${moodTag}`,
    hookOrRefrain,
    stanzas: slicedStanzas,
    commentCallouts,
    tiktokCaption: `${title} — inspired by ${comments.length} comments (${resolvedLanguageLabel}) #MaoniPulse`,
  };
}


