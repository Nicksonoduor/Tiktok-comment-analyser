import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  CommentItem,
  LyricFormat,
  LyricStyle,
  MpesaParsedDetails,
  MpesaTransactionRecord,
  PlanId,
} from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const POCHI_NUMBER = '0116343338';
const POCHI_RECIPIENT = 'NICKSON OKWARO';

const PLAN_PRICES: Record<
  PlanId,
  { label: string; priceKes: number; tokenCredits: number; validDays: number | null }
> = {
  kumi_pack: {
    label: '10 Bob Starter (5 Token Credits)',
    priceKes: 10,
    tokenCredits: 5,
    validDays: null,
  },
  mtaa_pack: {
    label: '25 Bob Biashara (15 Token Credits)',
    priceKes: 25,
    tokenCredits: 15,
    validDays: null,
  },
  daily_pro: {
    label: '50 Bob Day Pass (50 Credits / 24h)',
    priceKes: 50,
    tokenCredits: 50,
    validDays: 1,
  },
};

function generateAccessTokenCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = () =>
    Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
  return `MP-${seg()}-${seg()}`;
}

const DATA_DIR = path.resolve(__dirname, '.data');
const LEDGER_FILE = path.join(DATA_DIR, 'mpesa-ledger.json');

interface PersistedLedgerState {
  strictCashVerification: boolean;
  records: MpesaTransactionRecord[];
}

let strictCashVerification = false;
const mpesaLedger: MpesaTransactionRecord[] = [];
const usedCodes = new Set<string>();

function loadLedgerFromDisk(): void {
  try {
    if (!fs.existsSync(LEDGER_FILE)) return;
    const raw = fs.readFileSync(LEDGER_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedLedgerState>;
    strictCashVerification = Boolean(parsed.strictCashVerification);
    if (Array.isArray(parsed.records)) {
      mpesaLedger.splice(0, mpesaLedger.length, ...parsed.records);
      usedCodes.clear();
      for (const rec of mpesaLedger) {
        if (rec.code) usedCodes.add(rec.code);
      }
    }
  } catch {
    // Fallback gracefully to clean in-memory ledger
  }
}

function saveLedgerToDisk(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const payload: PersistedLedgerState = {
      strictCashVerification,
      records: mpesaLedger.slice(0, 500),
    };
    fs.writeFileSync(LEDGER_FILE, JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

loadLedgerFromDisk();

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is missing. Please configure it in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientCapacityError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('timeout') ||
    msg.includes('econnreset')
  );
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (isTransientCapacityError(err)) {
    return {
      status: 503,
      message:
        'The AI service is temporarily busy due to high demand. Your free trial run was not deducted—please try again in a few seconds.',
    };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted')) {
    return {
      status: 429,
      message:
        'Rate limit reached for the current API key. Wait a minute before retrying, or attach a billing-enabled key in Settings > Secrets for higher limits.',
    };
  }
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message:
        'The attached API key could not be authorized. Please check your key in Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: 'AI processing failed unexpectedly. Please try again.',
  };
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isRateLimitError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('429') || msg.includes('resource_exhausted');
}

function shouldTryNextAttempt(err: unknown): boolean {
  return isTransientCapacityError(err) || isRateLimitError(err);
}

async function generateWithResilience(params: {
  contents: string;
  systemInstruction: string;
  responseSchema: Record<string, unknown>;
}): Promise<string> {
  const ai = getGeminiClient();
  const attempts: Array<{ model: string; timeoutMs: number }> = [
    { model: 'gemini-4-hydrogen', timeoutMs: 18000 },
    { model: 'gemini-3.1-flash-lite', timeoutMs: 18000 },
    { model: 'gemini-3.1-flash-lite', timeoutMs: 18000 },
  ];
  let lastError: unknown;

  for (let i = 0; i < attempts.length; i++) {
    const { model, timeoutMs } = attempts[i];
    try {
      const config: Record<string, unknown> = {
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema,
      };
      if (model === 'gemini-4-hydrogen') {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: params.contents,
          config,
        }),
        timeoutMs,
        model
      );
      if (response.text) {
        return response.text;
      }
      throw new Error('Empty response from AI model.');
    } catch (err) {
      lastError = err;
      if (!shouldTryNextAttempt(err)) {
        throw err;
      }
      if (i < attempts.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 450));
      }
    }
  }

  throw lastError;
}

// Strict SSRF-safe TikTok URL validation
function validateTikTokUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format. Paste a full TikTok link or numeric Video ID.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP/HTTPS TikTok links are supported.');
  }
  const host = parsed.hostname.toLowerCase();
  const isAllowedHost =
    host === 'tiktok.com' ||
    host.endsWith('.tiktok.com');
  if (!isAllowedHost) {
    throw new Error(
      'Only official tiktok.com links (including vm.tiktok.com and vt.tiktok.com) are allowed.'
    );
  }
  return parsed;
}

async function resolveTikTokVideoId(urlOrId: string): Promise<string | null> {
  const trimmed = urlOrId.trim();
  if (/^\d{8,25}$/.test(trimmed)) {
    return trimmed;
  }

  const parsedUrl = validateTikTokUrl(trimmed);
  const directMatch = parsedUrl.pathname.match(/\/video\/(\d+)/);
  if (directMatch) {
    return directMatch[1];
  }

  const host = parsedUrl.hostname.toLowerCase();
  if (
    host === 'vm.tiktok.com' ||
    host === 'vt.tiktok.com' ||
    parsedUrl.pathname.includes('/t/')
  ) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const resp = await fetch(parsedUrl.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
      });
      const finalUrl = resp.url;
      validateTikTokUrl(finalUrl);
      const redirectedMatch = finalUrl.match(/\/video\/(\d+)/);
      if (redirectedMatch) {
        return redirectedMatch[1];
      }
      const html = await resp.text();
      const htmlMatch = html.match(/"id":"(\d{15,22})"/);
      if (htmlMatch) {
        return htmlMatch[1];
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

function isSuspiciousDummyCode(code: string): boolean {
  if (/^(.)\1{4,}/.test(code)) return true;
  if (/(012345|123456|ABCDEF|AAAAAA|BBBBBB|000000)/i.test(code)) return true;
  const uniqueChars = new Set(code.split('')).size;
  return uniqueChars < 4;
}

function parseMpesaInput(rawInput: string, expectedPlanPrice?: number): MpesaParsedDetails {
  const cleaned = rawInput.trim();
  if (!cleaned) {
    return {
      code: null,
      inputType: 'invalid',
      parsedAmount: null,
      recipientMatched: false,
      recipientText: null,
      warnings: ['Paste your M-Pesa confirmation code or full M-Pesa SMS message.'],
      riskFlags: [],
      checks: [],
      isFormatValid: false,
    };
  }

  const warnings: string[] = [];
  const riskFlags: string[] = [];
  const checks: string[] = [];
  const upper = cleaned.toUpperCase();

  // Case 1: Single standalone M-Pesa code (e.g. UBK74X9M2P)
  if (/^[A-Z0-9]{10}$/.test(upper) && /[A-Z]/.test(upper) && /[0-9]/.test(upper)) {
    const dummy = isSuspiciousDummyCode(upper);
    if (dummy) {
      riskFlags.push('Low-entropy / test-like code sequence');
      warnings.push('That looks like a placeholder sequence rather than a genuine Safaricom M-Pesa code.');
    } else {
      checks.push('10-char Safaricom code structure');
    }
    if (usedCodes.has(upper)) {
      riskFlags.push('Duplicate code already submitted');
      warnings.push(`Code ${upper} was already submitted.`);
    } else {
      checks.push('Not previously redeemed');
    }

    return {
      code: upper,
      inputType: 'code_only',
      parsedAmount: null,
      recipientMatched: false,
      recipientText: `${POCHI_RECIPIENT} (${POCHI_NUMBER})`,
      warnings: [
        ...warnings,
        'Code-only submissions require owner confirmation against Pochi phone 0116343338 before unlocking.',
      ],
      riskFlags: [...riskFlags, 'Unverified code-only entry (no SMS amount/recipient proof)'],
      checks,
      isFormatValid: !dummy && !usedCodes.has(upper),
    };
  }

  // Case 2: Full M-Pesa Send / Pochi SMS statement
  const codeMatch = upper.match(/\b([A-Z]{2,4}[A-Z0-9]{6,8})\b/);
  const code = codeMatch && codeMatch[1].length === 10 ? codeMatch[1] : null;

  if (!code) {
    warnings.push(
      'Could not detect a valid 10-character M-Pesa transaction code (for example UBK74X9M2P).'
    );
  } else if (isSuspiciousDummyCode(code)) {
    riskFlags.push('Low-entropy / dummy transaction code');
    warnings.push(`Transaction code ${code} looks like a synthetic placeholder.`);
  } else {
    checks.push('Valid 10-char code');
  }

  if (code && usedCodes.has(code)) {
    riskFlags.push('Duplicate code already redeemed');
    warnings.push(`Code ${code} has already been used.`);
  } else if (code) {
    checks.push('Unique code');
  }

  // Direction & status anti-scam checks
  const isIncomingReceipt = /\b(?:you have received|received\s+ksh|received\s+kes)\b/i.test(cleaned);
  const isFailedOrReversed = /\b(?:failed|reversed|cancelled|insufficient\s+funds|unable\s+to\s+complete)\b/i.test(cleaned);
  const hasConfirmedWord = /\bconfirmed\b/i.test(cleaned);
  const hasSentOrPaid = /\b(?:sent\s+to|paid\s+to)\b/i.test(cleaned);

  if (isIncomingReceipt) {
    riskFlags.push('Incoming "received" SMS instead of outgoing payment');
    warnings.push('This SMS shows money received rather than money sent to Pochi.');
  } else if (isFailedOrReversed) {
    riskFlags.push('Failed or reversed transaction wording');
    warnings.push('Transaction wording indicates it failed or was reversed.');
  } else if (hasConfirmedWord && hasSentOrPaid) {
    checks.push('Outgoing Confirmed SMS');
  } else {
    riskFlags.push('Missing standard "Confirmed... sent/paid to" wording');
    warnings.push('SMS is missing standard Safaricom "Confirmed ... sent/paid to" wording.');
  }

  const amountMatch = cleaned.match(/(?:Ksh|KES)\.?\s*([\d,]+(?:\.\d{1,2})?)/i);
  const parsedAmount = amountMatch
    ? Number(amountMatch[1].replace(/,/g, ''))
    : null;

  if (parsedAmount === null || Number.isNaN(parsedAmount)) {
    warnings.push('Could not detect the KES/Ksh amount in the SMS message.');
  } else if (expectedPlanPrice && parsedAmount < expectedPlanPrice) {
    riskFlags.push(`Underpayment: Ksh ${parsedAmount} < Ksh ${expectedPlanPrice}`);
    warnings.push(
      `Detected Ksh ${parsedAmount.toLocaleString()} which is below the plan price of Ksh ${expectedPlanPrice.toLocaleString()}.`
    );
  } else {
    checks.push(`Amount >= Ksh ${expectedPlanPrice ?? parsedAmount}`);
  }

  const hasName = /NICKSON\s+OKWARO/i.test(cleaned);
  const normalizedDigits = cleaned.replace(/[\s-]/g, '');
  const hasPhone =
    normalizedDigits.includes('0116343338') ||
    normalizedDigits.includes('254116343338') ||
    normalizedDigits.includes('116343338');

  const sentToMatch = cleaned.match(
    /(?:sent\s+to|paid\s+to)\s+([A-Z0-9\s.+]{3,45}?)(?:\s+on\s+|\s+at\s+|\.|$)/i
  );
  const recipientText = sentToMatch ? sentToMatch[1].trim() : null;
  const recipientMatched = hasName || hasPhone;

  if (!recipientMatched && recipientText) {
    riskFlags.push(`Wrong recipient: ${recipientText}`);
    warnings.push(
      `SMS recipient "${recipientText}" does not match ${POCHI_RECIPIENT} (${POCHI_NUMBER}).`
    );
  } else if (!recipientMatched) {
    riskFlags.push('Missing Pochi recipient/number');
    warnings.push(
      `Could not confirm ${POCHI_RECIPIENT} or ${POCHI_NUMBER} in the SMS text.`
    );
  } else {
    checks.push('Recipient matched (0116343338)');
  }

  // Freshness check for "on D/M/YY"
  const dateMatch = cleaned.match(/\bon\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/i);
  if (dateMatch) {
    const day = Number(dateMatch[1]);
    const month = Number(dateMatch[2]) - 1;
    const yearRaw = Number(dateMatch[3]);
    const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw;
    const smsDate = new Date(year, month, day);
    const diffDays = Math.abs(Date.now() - smsDate.getTime()) / (1000 * 60 * 60 * 24);
    if (!Number.isNaN(diffDays) && diffDays > 14) {
      riskFlags.push(`Stale SMS date (${dateMatch[1]}/${dateMatch[2]}/${dateMatch[3]})`);
    } else {
      checks.push('Recent transaction date');
    }
  }

  const amountSufficient =
    parsedAmount !== null &&
    (!expectedPlanPrice || parsedAmount >= expectedPlanPrice);

  const isFormatValid = Boolean(
    code &&
      !isSuspiciousDummyCode(code) &&
      !usedCodes.has(code) &&
      !isIncomingReceipt &&
      !isFailedOrReversed &&
      hasConfirmedWord &&
      hasSentOrPaid &&
      amountSufficient &&
      recipientMatched
  );

  return {
    code,
    inputType: 'full_statement',
    parsedAmount,
    recipientMatched,
    recipientText:
      recipientText || (recipientMatched ? `${POCHI_RECIPIENT} ${POCHI_NUMBER}` : null),
    warnings,
    riskFlags,
    checks,
    isFormatValid,
  };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // 1. Scrape TikTok Comments
  app.post('/api/tiktok/scrape', async (req, res) => {
    try {
      const urlOrId = String(req.body?.urlOrId ?? '').trim();
      const maxComments = Math.min(Math.max(Number(req.body?.maxComments ?? 150), 30), 300);

      if (!urlOrId) {
        return res.status(400).json({ error: 'Please enter a TikTok video URL or numeric Video ID.' });
      }

      const videoId = await resolveTikTokVideoId(urlOrId);
      if (!videoId) {
        return res.status(400).json({
          error:
            'Could not find a valid TikTok Video ID from that link. Paste the full video link (containing /video/...) or the numeric ID.',
        });
      }

      const comments: CommentItem[] = [];
      let cursor = 0;
      let hasMore = 1;
      let batches = 0;
      const maxBatches = Math.ceil(maxComments / 30);

      while (hasMore && batches < maxBatches) {
        const endpoint = `https://www.tiktok.com/api/comment/list/?aid=1988&aweme_id=${encodeURIComponent(
          videoId
        )}&count=30&cursor=${cursor}`;

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        let resp: Response;
        try {
          resp = await fetch(endpoint, {
            signal: controller.signal,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Android 10; Mobile; rv:109.0)',
              Accept: 'application/json, text/plain, */*',
              Referer: 'https://www.tiktok.com/',
            },
          });
        } finally {
          clearTimeout(timer);
        }

        if (!resp.ok) {
          return res.status(502).json({
            code: 'TIKTOK_BLOCKED',
            videoId,
            error: `TikTok returned HTTP ${resp.status} to the cloud server. Use "Import CSV / Paste" or "Load Kenyan Sample" to analyze comments immediately without waiting on TikTok's IP filter.`,
          });
        }

        const rawText = await resp.text();
        let data: {
          comments?: Array<{
            cid?: string;
            text?: string;
            reply_comment_total?: number;
            digg_count?: number;
            user?: { unique_id?: string; nickname?: string };
          }>;
          has_more?: number;
          cursor?: number;
        };

        try {
          data = JSON.parse(rawText);
        } catch {
          return res.status(502).json({
            code: 'TIKTOK_BLOCKED',
            videoId,
            error:
              'TikTok returned a verification challenge instead of JSON to this cloud IP. You can upload your CSV exported from your phone scraper or paste comments directly.',
          });
        }

        const batch = Array.isArray(data.comments) ? data.comments : [];
        if (batch.length === 0) {
          break;
        }

        for (const c of batch) {
          if (!c.text) continue;
          comments.push({
            id: c.cid || `${videoId}_${comments.length + 1}`,
            type: 'Comment',
            user: c.user?.unique_id || c.user?.nickname || 'tiktok_user',
            text: c.text.replace(/\s+/g, ' ').trim(),
            replyCount: Number(c.reply_comment_total ?? 0),
            likes: Number(c.digg_count ?? 0),
          });
        }

        hasMore = Number(data.has_more ?? 0);
        cursor = Number(data.cursor ?? 0);
        batches += 1;

        if (hasMore && batches < maxBatches) {
          await new Promise((r) => setTimeout(r, 450));
        }
      }

      if (comments.length === 0) {
        return res.status(404).json({
          code: 'NO_COMMENTS',
          videoId,
          error:
            'No public comments were returned for this Video ID (TikTok may be rate-limiting cloud requests or comments are disabled). Try uploading a CSV or pasting comments directly.',
        });
      }

      return res.json({
        videoId,
        count: comments.length,
        comments,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to extract TikTok comments.';
      return res.status(400).json({ error: message });
    }
  });

  // 2. Kenyan-Aware Sentiment & Actionable Intelligence (Gemini)
  app.post('/api/analyze/sentiment', async (req, res) => {
    try {
      const comments = Array.isArray(req.body?.comments)
        ? (req.body.comments as CommentItem[])
        : [];
      const videoContext = String(req.body?.videoContext ?? '').trim();

      if (comments.length === 0) {
        return res.status(400).json({ error: 'Provide at least 1 comment to analyze.' });
      }

      const trimmedSample = comments.slice(0, 180).map((c, idx) => ({
        i: idx + 1,
        user: String(c.user || 'user').slice(0, 40),
        text: String(c.text || '').slice(0, 320),
        replies: Number(c.replyCount || 0),
      }));

      const text = await generateWithResilience({
        contents: JSON.stringify({
          videoContext: videoContext || 'Kenyan TikTok video comment section',
          totalInputComments: comments.length,
          comments: trimmedSample,
        }),
        systemInstruction: `You are a senior Kenyan consumer insights & social intelligence analyst.
Analyze TikTok comments accurately across English, Kiswahili, and Kenyan Sheng (including code-switching, Nairobi slang, emojis like 🔥😭💀😂, and Kenyan sarcasm).
Examples of Kenyan nuances to judge accurately:
- "Hii kitu ni moto / imeweza / iko juu / noma sana / safi kabisa" = Strongly Positive.
- "Acha uongo / mnatubeba ujinga / hii ni wash wash / bei ya wadosi" = Negative / Skeptical.
- "Bei gani? / Mko wapi? / Mnadeliver Eldoret? / Tuma till" = High Commercial / Buyer Intent (do NOT dismiss as neutral noise!).
- Sarcastic praise or playful teasing ("Sasa mbona unatuonyesha vitu hatuna pesa ya kununua 😂") = Mixed or Positive-engagement depending on context.

Return strictly accurate counts summing reasonably to the analyzed comment sample, concrete evidence quotes taken verbatim from the input comments, up to 5 topThemes, up to 5 buyerIntentSignals, up to 5 actionablePlan steps, and 12-15 representative annotatedComments covering all sentiments and languages.`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overallSentiment: {
              type: Type.STRING,
              enum: ['Positive', 'Mixed', 'Negative', 'Neutral'],
            },
            confidenceNote: { type: Type.STRING },
            executiveSummary: { type: Type.STRING },
            sentimentCounts: {
              type: Type.OBJECT,
              properties: {
                positive: { type: Type.INTEGER },
                neutral: { type: Type.INTEGER },
                negative: { type: Type.INTEGER },
                mixed: { type: Type.INTEGER },
              },
              required: ['positive', 'neutral', 'negative', 'mixed'],
            },
            languageBreakdown: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  language: { type: Type.STRING },
                  sharePercent: { type: Type.INTEGER },
                  note: { type: Type.STRING },
                },
                required: ['language', 'sharePercent', 'note'],
              },
            },
            buyerIntentSignals: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING },
                  countEstimate: { type: Type.INTEGER },
                  sampleQuotes: { type: Type.ARRAY, items: { type: Type.STRING } },
                  suggestedReply: { type: Type.STRING },
                },
                required: ['category', 'countEstimate', 'sampleQuotes', 'suggestedReply'],
              },
            },
            topThemes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  theme: { type: Type.STRING },
                  sentiment: {
                    type: Type.STRING,
                    enum: ['Positive', 'Neutral', 'Negative', 'Mixed'],
                  },
                  mentions: { type: Type.INTEGER },
                  insight: { type: Type.STRING },
                  sampleQuotes: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['theme', 'sentiment', 'mentions', 'insight', 'sampleQuotes'],
              },
            },
            painPoints: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  issue: { type: Type.STRING },
                  severity: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
                  evidence: { type: Type.STRING },
                },
                required: ['issue', 'severity', 'evidence'],
              },
            },
            actionablePlan: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  priority: { type: Type.INTEGER },
                  action: { type: Type.STRING },
                  impact: { type: Type.STRING },
                },
                required: ['priority', 'action', 'impact'],
              },
            },
            annotatedComments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  user: { type: Type.STRING },
                  text: { type: Type.STRING },
                  sentiment: {
                    type: Type.STRING,
                    enum: ['Positive', 'Neutral', 'Negative', 'Mixed'],
                  },
                  language: { type: Type.STRING },
                  intent: { type: Type.STRING },
                },
                required: ['user', 'text', 'sentiment', 'language', 'intent'],
              },
            },
          },
          required: [
            'overallSentiment',
            'confidenceNote',
            'executiveSummary',
            'sentimentCounts',
            'languageBreakdown',
            'buyerIntentSignals',
            'topThemes',
            'painPoints',
            'actionablePlan',
            'annotatedComments',
          ],
        },
      });

      const cleanedJson = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      const raw = JSON.parse(cleanedJson) as Record<string, unknown>;
      const rawCounts = (raw.sentimentCounts && typeof raw.sentimentCounts === 'object'
        ? raw.sentimentCounts
        : {}) as Record<string, unknown>;

      const normalized = {
        overallSentiment: ['Positive', 'Mixed', 'Negative', 'Neutral'].includes(
          String(raw.overallSentiment)
        )
          ? raw.overallSentiment
          : 'Mixed',
        confidenceNote: String(
          raw.confidenceNote || 'Analyzed across English, Kiswahili, and Kenyan Sheng.'
        ),
        executiveSummary: String(
          raw.executiveSummary || 'Analysis completed for the provided comment thread.'
        ),
        sentimentCounts: {
          positive: Number(rawCounts.positive ?? 0) || 0,
          neutral: Number(rawCounts.neutral ?? 0) || 0,
          negative: Number(rawCounts.negative ?? 0) || 0,
          mixed: Number(rawCounts.mixed ?? 0) || 0,
        },
        languageBreakdown: Array.isArray(raw.languageBreakdown) ? raw.languageBreakdown : [],
        buyerIntentSignals: Array.isArray(raw.buyerIntentSignals) ? raw.buyerIntentSignals : [],
        topThemes: Array.isArray(raw.topThemes) ? raw.topThemes : [],
        painPoints: Array.isArray(raw.painPoints) ? raw.painPoints : [],
        actionablePlan: Array.isArray(raw.actionablePlan) ? raw.actionablePlan : [],
        annotatedComments: Array.isArray(raw.annotatedComments) ? raw.annotatedComments : [],
      };
      return res.json(normalized);
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Creative Lyrics & Poetry Studio (Gemini)
  app.post('/api/analyze/lyrics', async (req, res) => {
    try {
      const comments = Array.isArray(req.body?.comments)
        ? (req.body.comments as CommentItem[])
        : [];
      const format: LyricFormat =
        req.body?.format === 'short_poem' ? 'short_poem' : 'song_lyrics';
      const style: LyricStyle = (
        ['arbantone', 'afrobeats', 'benga', 'shairi', 'spoken_word'].includes(
          String(req.body?.style)
        )
          ? req.body.style
          : 'arbantone'
      ) as LyricStyle;
      const mood = String(req.body?.mood ?? '').trim();

      if (comments.length === 0) {
        return res.status(400).json({ error: 'Provide at least 1 comment to inspire the piece.' });
      }

      const sample = comments.slice(0, 120).map((c) => ({
        user: String(c.user || 'user').slice(0, 40),
        text: String(c.text || '').slice(0, 260),
      }));

      const stylePrompts: Record<LyricStyle, string> = {
        arbantone: 'Nairobi Arbantone / Gengetone bounce: catchy Sheng punchlines, energetic street cadence, replayable chorus.',
        afrobeats: 'East African Afrobeats / Afro-Pop: melodic, smooth English + Swahili blend, infectious hook.',
        benga: 'Kenyan Benga / Acoustic Storytelling: warm narrative rhythm, witty Kenyan observations, sing-along refrain.',
        shairi: 'Traditional Kiswahili Shairi: poetic Swahili meter and end-rhymes (vina na mizani) reflecting the comment mood.',
        spoken_word: 'Nairobi Spoken Word / Slam Poetry: sharp imagery, punchy cadence, cultural wit and emotional truth.',
      };

      const text = await generateWithResilience({
        contents: JSON.stringify({
          format,
          styleDescription: stylePrompts[style],
          extraMood: mood || 'Authentic Kenyan TikTok energy',
          comments: sample,
        }),
        systemInstruction: `You are an acclaimed Kenyan songwriter and poet turning real TikTok comment sections into engaging, viral-worthy ${
          format === 'song_lyrics' ? 'song lyrics' : 'short poem'
        }.
Weave actual phrases, slang, jokes, price questions, and emotional reactions from the provided comments directly into the verses and hook so the audience recognizes themselves!
Keep it tasteful, witty, rhythmic, and genuinely Kenyan (natural blend of English, Swahili, and Sheng where fitting for the selected style).`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            format: { type: Type.STRING, enum: ['song_lyrics', 'short_poem'] },
            style: { type: Type.STRING },
            tempoOrMood: { type: Type.STRING },
            hookOrRefrain: { type: Type.STRING },
            stanzas: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  lines: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['label', 'lines'],
              },
            },
            commentCallouts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  user: { type: Type.STRING },
                  comment: { type: Type.STRING },
                  howUsed: { type: Type.STRING },
                },
                required: ['user', 'comment', 'howUsed'],
              },
            },
            tiktokCaption: { type: Type.STRING },
          },
          required: [
            'title',
            'format',
            'style',
            'tempoOrMood',
            'hookOrRefrain',
            'stanzas',
            'commentCallouts',
            'tiktokCaption',
          ],
        },
      });

      const cleanedJson = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      const raw = JSON.parse(cleanedJson) as Record<string, unknown>;
      const normalized = {
        title: String(raw.title || 'Maoni Freestyle'),
        format: raw.format === 'short_poem' ? 'short_poem' : format,
        style: String(raw.style || style),
        tempoOrMood: String(raw.tempoOrMood || 'Kenyan TikTok Vibe'),
        hookOrRefrain: String(raw.hookOrRefrain || ''),
        stanzas: Array.isArray(raw.stanzas) ? raw.stanzas : [],
        commentCallouts: Array.isArray(raw.commentCallouts) ? raw.commentCallouts : [],
        tiktokCaption: String(raw.tiktokCaption || ''),
      };
      return res.json(normalized);
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. M-Pesa Pochi La Biashara Parser & Prototype Verification
  app.post('/api/mpesa/parse-preview', (req, res) => {
    const rawInput = String(req.body?.input ?? '');
    const planId = String(req.body?.planId ?? '') as PlanId;
    const expected = PLAN_PRICES[planId]?.priceKes;
    const parsed = parseMpesaInput(rawInput, expected);
    return res.json(parsed);
  });

  app.post('/api/mpesa/verify', (req, res) => {
    const rawInput = String(req.body?.input ?? '').trim();
    const planId = String(req.body?.planId ?? '') as PlanId;
    const plan = PLAN_PRICES[planId];

    if (!plan) {
      return res.status(400).json({ error: 'Select a valid Kenyan pricing plan.' });
    }

    const parsed = parseMpesaInput(rawInput, plan.priceKes);

    if (!parsed.code) {
      return res.status(400).json({
        error:
          parsed.warnings[0] ||
          'Please paste a valid 10-character M-Pesa transaction code or your full M-Pesa confirmation SMS.',
        parsed,
      });
    }

    if (usedCodes.has(parsed.code)) {
      return res.status(409).json({
        error: `Transaction code ${parsed.code} has already been submitted. Duplicate codes are blocked to prevent reuse.`,
        parsed,
      });
    }

    if (!parsed.isFormatValid) {
      return res.status(400).json({
        error:
          parsed.warnings.join(' ') ||
          `Please confirm the SMS shows Ksh ${plan.priceKes} sent to ${POCHI_RECIPIENT} (${POCHI_NUMBER}).`,
        parsed,
      });
    }

    usedCodes.add(parsed.code);

    const canAutoUnlock =
      !strictCashVerification &&
      parsed.inputType === 'full_statement' &&
      parsed.isFormatValid &&
      parsed.riskFlags.length === 0;

    const issuedTokenCode = generateAccessTokenCode();
    const expiresAtMs = plan.validDays
      ? Date.now() + plan.validDays * 24 * 60 * 60 * 1000
      : 0;

    const record: MpesaTransactionRecord = {
      id: `mpesa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      code: parsed.code,
      rawInput,
      inputType: parsed.inputType === 'code_only' ? 'code_only' : 'full_statement',
      parsedAmount: parsed.parsedAmount,
      recipientMatched: parsed.recipientMatched,
      recipientText: parsed.recipientText,
      planId,
      planLabel: plan.label,
      expectedAmount: plan.priceKes,
      issuedTokenCode,
      status: canAutoUnlock ? 'verified_prototype' : 'pending_review',
      createdAt: new Date().toISOString(),
      note: canAutoUnlock
        ? `Full SMS passed automated checks against ${POCHI_RECIPIENT} (${POCHI_NUMBER}). Token ${issuedTokenCode} issued.`
        : `Held in Pending Check — confirm cash received on 0116343338 in M-Pesa Ledger to activate token ${issuedTokenCode}`,
      riskFlags: parsed.riskFlags,
      checks: parsed.checks,
    };

    mpesaLedger.unshift(record);
    saveLedgerToDisk();

    return res.json({
      success: true,
      unlocked: canAutoUnlock,
      strictCashVerification,
      issuedTokenCode,
      creditsTotal: plan.tokenCredits,
      expiresAtMs,
      record,
      parsed,
    });
  });

  app.get('/api/mpesa/status/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const record = mpesaLedger.find((r) => r.code === code);
    if (!record) {
      return res.status(404).json({ error: 'Transaction code not found in ledger.' });
    }
    return res.json({
      record,
      unlocked: record.status === 'verified_prototype',
    });
  });

  app.get('/api/mpesa/ledger', (_req, res) => {
    return res.json({
      pochiNumber: POCHI_NUMBER,
      pochiRecipient: POCHI_RECIPIENT,
      strictCashVerification,
      records: mpesaLedger,
    });
  });

  app.post('/api/mpesa/mode', (req, res) => {
    strictCashVerification = Boolean(req.body?.strictCashVerification);
    saveLedgerToDisk();
    return res.json({ strictCashVerification });
  });

  app.patch('/api/mpesa/ledger/:id', (req, res) => {
    const { id } = req.params;
    const nextStatus = req.body?.status;
    if (!['verified_prototype', 'pending_review', 'flagged'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid status value.' });
    }
    const target = mpesaLedger.find((r) => r.id === id);
    if (!target) {
      return res.status(404).json({ error: 'Ledger record not found.' });
    }
    target.status = nextStatus;
    if (nextStatus === 'flagged') {
      target.note = 'Flagged as suspicious / cash not received; code remains blocked.';
    } else if (nextStatus === 'verified_prototype') {
      target.note = `Cash confirmed on ${POCHI_NUMBER} (${POCHI_RECIPIENT})`;
    }
    saveLedgerToDisk();
    return res.json({ record: target });
  });

  // Kenyan SEO Discovery Files
  app.get('/robots.txt', (req, res) => {
    const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nSitemap: ${baseUrl.replace(/\/$/, '')}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const lastmod = new Date().toISOString().split('T')[0];
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`);
  });

  // Vite dev middleware or static prod serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Maoni Pulse server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
