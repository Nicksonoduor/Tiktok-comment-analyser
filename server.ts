import express, { type NextFunction, type Request, type Response as ExpressResponse } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AiProviderId,
  AnalysisEngineSource,
  CommentItem,
  ExtractorStrategyEntry,
  LyricFormat,
  LyricLanguage,
  LyricPdfTemplateId,
  LyricStyle,
  ModelHealthEntry,
  MpesaParsedDetails,
  MpesaTransactionRecord,
  PlanId,
  ReportLengthPreset,
  RuntimeAppConfig,
  RuntimeHealthSnapshot,
  SentimentSectionLabels,
  YouTubeLayerId,
} from './src/types.ts';
import {
  getDefaultSectionLabels,
  getOrientationById,
} from './src/data/reportOrientations.ts';
import {
  MAX_AI_COMMENTS,
  MAX_AI_REPLIES_PER_HEAD,
  MAX_AI_WORDS_PER_ITEM,
  prepareCommentsForAi,
} from './src/utils/commentSlice.ts';

function loadEnvFiles(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '.env.local'),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath, override: false });
    }
  }
}

loadEnvFiles();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const POCHI_NUMBER = '0116343338';
const POCHI_RECIPIENT = 'NICKSON';
const ADMIN_EMAIL = 'noduor122@gmail.com';

const { projectId: FIREBASE_PROJECT_ID, firestoreDatabaseId: FIREBASE_DATABASE_ID } = (() => {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
    return {
      projectId: parsed.projectId || 'nomadic-team-hg33w',
      firestoreDatabaseId:
        parsed.firestoreDatabaseId || 'ai-studio-maonipulse-cb073e7f-45cc-47f2-8cc1-caaf783256ad',
    };
  } catch {
    return {
      projectId: 'nomadic-team-hg33w',
      firestoreDatabaseId: 'ai-studio-maonipulse-cb073e7f-45cc-47f2-8cc1-caaf783256ad',
    };
  }
})();

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface AuthenticatedRequest extends Request {
  authUser?: VerifiedFirebaseUser;
  authBearerToken?: string;
}

async function requireVerifiedUser(
  req: AuthenticatedRequest,
  res: ExpressResponse,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      res.status(401).json({ error: 'Please sign in with Google to use this tool.' });
      return;
    }
    const bearer = match[1].trim();
    req.authUser = await verifyFirebaseIdToken(bearer);
    req.authBearerToken = bearer;
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Authentication required.',
    });
  }
}

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Could not fetch Google Firebase verification certificates.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = Date.now() + Math.max(300, maxAgeSec) * 1000;
  return cachedCerts;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const jsonStr = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(jsonStr) as T;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authentication token.');
  }
  const [headerSeg, payloadSeg, sigSeg] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerSeg);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadSeg);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Token issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Missing user subject.');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Session expired. Please sign in again.');
  }
  if (payload.iat && payload.iat > nowSec + 120) {
    throw new Error('Token issued-at timestamp invalid.');
  }
  if (!payload.email_verified) {
    throw new Error('Verified email required.');
  }

  const certs = await getFirebasePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    certsExpiresAt = 0;
    const refreshed = await getFirebasePublicCerts();
    if (!refreshed[header.kid]) {
      throw new Error('Unknown signing key.');
    }
    const sigBuf = Buffer.from(sigSeg.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const valid = crypto
      .createVerify('RSA-SHA256')
      .update(`${headerSeg}.${payloadSeg}`)
      .verify(refreshed[header.kid], sigBuf);
    if (!valid) throw new Error('Invalid token signature.');
  } else {
    const sigBuf = Buffer.from(sigSeg.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const valid = crypto
      .createVerify('RSA-SHA256')
      .update(`${headerSeg}.${payloadSeg}`)
      .verify(cert, sigBuf);
    if (!valid) throw new Error('Invalid token signature.');
  }

  return {
    uid: payload.sub,
    email: String(payload.email || '').toLowerCase(),
    emailVerified: Boolean(payload.email_verified),
  };
}

// (auth handled above with bearer token capture)

function requireAdminUser(
  req: AuthenticatedRequest,
  res: ExpressResponse,
  next: NextFunction
): void {
  void requireVerifiedUser(req, res, () => {
    if (!req.authUser || !req.authUser.emailVerified || req.authUser.email !== ADMIN_EMAIL) {
      res.status(403).json({ error: 'Admin permission required.' });
      return;
    }
    next();
  });
}

function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: AuthenticatedRequest, res: ExpressResponse, next: NextFunction): void => {
    if (req.authUser?.emailVerified && req.authUser.email === ADMIN_EMAIL) {
      next();
      return;
    }
    const actor = req.authUser?.uid || req.ip || 'anon';
    const key = `${options.keyPrefix}:${actor}`;
    const now = Date.now();
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      if (buckets.size > 2000) {
        for (const [k, v] of buckets.entries()) {
          if (v.resetAt <= now) buckets.delete(k);
        }
      }
      next();
      return;
    }
    if (existing.count >= options.maxRequests) {
      const waitSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.status(429).json({
        error: `Rate limit reached for safety. Please wait ${waitSec}s before trying again.`,
      });
      return;
    }
    existing.count += 1;
    next();
  };
}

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

let strictCashVerification = true;
const mpesaLedger: MpesaTransactionRecord[] = [];
const usedCodes = new Set<string>();

function loadLedgerFromDisk(): void {
  try {
    if (!fs.existsSync(LEDGER_FILE)) return;
    const raw = fs.readFileSync(LEDGER_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedLedgerState>;
    strictCashVerification =
      typeof parsed.strictCashVerification === 'boolean'
        ? parsed.strictCashVerification
        : true;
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

const RUNTIME_CONFIG_FILE = path.join(DATA_DIR, 'runtime-config.json');

const ALLOWED_AI_PROVIDERS: AiProviderId[] = ['groq', 'cerebras', 'openrouter', 'gemini'];
const ALLOWED_YT_LAYERS: YouTubeLayerId[] = ['data_api', 'web_innertube', 'mweb_innertube'];
const RETIRED_GEMINI_MODEL_RE =
  /^(?:gemini-1(?:\.\d+)?|gemini-2\.0|gemini-2\.5-flash|gemini-3-flash-preview|gemini-pro$)/i;

function isRetiredGeminiModel(id: string): boolean {
  return RETIRED_GEMINI_MODEL_RE.test(id.trim());
}

const DEFAULT_RUNTIME_CONFIG: RuntimeAppConfig = {
  aiProviderOrder: ['groq', 'cerebras', 'openrouter', 'gemini'],
  groqPreferredModels: [
    'llama-3.3-70b-versatile',
    'meta-llama/llama-4-scout-17b-16e-instruct',
    'meta-llama/llama-4-maverick-17b-16e-instruct',
    'openai/gpt-oss-120b',
    'qwen/qwen3-32b',
    'llama-3.1-8b-instant',
    'openai/gpt-oss-20b',
    'gemma2-9b-it',
  ],
  cerebrasPreferredModels: [
    'llama-3.3-70b',
    'qwen-3-32b',
    'llama3.1-8b',
    'gpt-oss-120b',
  ],
  openrouterPreferredModels: [
    'openrouter/free',
    'meta-llama/llama-3.3-70b-instruct:free',
    'google/gemma-3-27b-it:free',
    'qwen/qwen3-32b:free',
  ],
  geminiPreferredModels: [
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
  ],
  youtubePathKeywords: ['shorts', 'live', 'embed', 'v', 'e'],
  youtubeTrackingParams: [
    'si',
    'pp',
    'feature',
    'ab_channel',
    'fbclid',
    'gclid',
    'igsh',
    'igshid',
    'ref',
    'mc_cid',
    'mc_eid',
  ],
  tiktokPathKeywords: ['video', 'photo', 'v'],
  tiktokCommentAid: '1988',
  youtubeLayerOrder: ['data_api', 'web_innertube', 'mweb_innertube'],
  autoHealDiscovery: true,
  configVersion: 1,
};

function sanitizeStringArray(
  input: unknown,
  pattern: RegExp,
  maxItems: number,
  fallback: string[],
  lowercase = false
): string[] {
  if (!Array.isArray(input)) return [...fallback];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    const cleaned = lowercase ? String(raw ?? '').trim().toLowerCase() : String(raw ?? '').trim();
    if (!cleaned || !pattern.test(cleaned) || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out.length > 0 ? out : [...fallback];
}

function sanitizeRuntimeConfig(raw: unknown): RuntimeAppConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<RuntimeAppConfig>;

  const providerList = Array.isArray(src.aiProviderOrder)
    ? Array.from(
        new Set(
          src.aiProviderOrder.filter((p): p is AiProviderId =>
            ALLOWED_AI_PROVIDERS.includes(p as AiProviderId)
          )
        )
      )
    : [];
  const aiProviderOrder: AiProviderId[] =
    providerList.length > 0 ? providerList : [...DEFAULT_RUNTIME_CONFIG.aiProviderOrder];

  const layerList = Array.isArray(src.youtubeLayerOrder)
    ? Array.from(
        new Set(
          src.youtubeLayerOrder.filter((l): l is YouTubeLayerId =>
            ALLOWED_YT_LAYERS.includes(l as YouTubeLayerId)
          )
        )
      )
    : [];
  const youtubeLayerOrder: YouTubeLayerId[] =
    layerList.length > 0 ? layerList : [...DEFAULT_RUNTIME_CONFIG.youtubeLayerOrder];

  const aidCandidate = String(src.tiktokCommentAid ?? '').trim();
  const tiktokCommentAid = /^[0-9]{1,16}$/.test(aidCandidate)
    ? aidCandidate
    : DEFAULT_RUNTIME_CONFIG.tiktokCommentAid;

  const modelPattern = /^[a-zA-Z0-9._:/-]{2,80}$/;
  const keywordPattern = /^[a-zA-Z0-9_-]{1,24}$/;
  const paramPattern = /^[a-z0-9_.-]{1,32}$/;

  const versionNum = Number(src.configVersion);
  const configVersion =
    Number.isInteger(versionNum) && versionNum >= 1 && versionNum <= 1_000_000
      ? versionNum
      : DEFAULT_RUNTIME_CONFIG.configVersion;

  return {
    aiProviderOrder,
    groqPreferredModels: sanitizeStringArray(
      src.groqPreferredModels,
      modelPattern,
      12,
      DEFAULT_RUNTIME_CONFIG.groqPreferredModels
    ),
    cerebrasPreferredModels: sanitizeStringArray(
      src.cerebrasPreferredModels,
      modelPattern,
      12,
      DEFAULT_RUNTIME_CONFIG.cerebrasPreferredModels
    ),
    openrouterPreferredModels: sanitizeStringArray(
      src.openrouterPreferredModels,
      modelPattern,
      12,
      DEFAULT_RUNTIME_CONFIG.openrouterPreferredModels
    ),
    geminiPreferredModels: sanitizeStringArray(
      Array.isArray(src.geminiPreferredModels)
        ? src.geminiPreferredModels.filter((m) => !isRetiredGeminiModel(String(m ?? '').trim()))
        : src.geminiPreferredModels,
      modelPattern,
      12,
      DEFAULT_RUNTIME_CONFIG.geminiPreferredModels
    ),
    youtubePathKeywords: sanitizeStringArray(
      src.youtubePathKeywords,
      keywordPattern,
      12,
      DEFAULT_RUNTIME_CONFIG.youtubePathKeywords,
      true
    ),
    youtubeTrackingParams: sanitizeStringArray(
      src.youtubeTrackingParams,
      paramPattern,
      30,
      DEFAULT_RUNTIME_CONFIG.youtubeTrackingParams,
      true
    ),
    tiktokPathKeywords: sanitizeStringArray(
      src.tiktokPathKeywords,
      keywordPattern,
      12,
      DEFAULT_RUNTIME_CONFIG.tiktokPathKeywords,
      true
    ),
    tiktokCommentAid,
    youtubeLayerOrder,
    autoHealDiscovery:
      typeof src.autoHealDiscovery === 'boolean'
        ? src.autoHealDiscovery
        : DEFAULT_RUNTIME_CONFIG.autoHealDiscovery,
    configVersion,
  };
}

let activeRuntimeConfig: RuntimeAppConfig = sanitizeRuntimeConfig(DEFAULT_RUNTIME_CONFIG);
let lastFirestoreSyncAtMs: number | null = null;
const RUNTIME_SYNC_INTERVAL_MS = 60 * 1000;

function loadRuntimeConfigFromDisk(): void {
  try {
    if (!fs.existsSync(RUNTIME_CONFIG_FILE)) return;
    const raw = fs.readFileSync(RUNTIME_CONFIG_FILE, 'utf8');
    activeRuntimeConfig = sanitizeRuntimeConfig(JSON.parse(raw));
  } catch {
    activeRuntimeConfig = sanitizeRuntimeConfig(DEFAULT_RUNTIME_CONFIG);
  }
}

function saveRuntimeConfigToDisk(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(
      RUNTIME_CONFIG_FILE,
      JSON.stringify(activeRuntimeConfig, null, 2),
      'utf8'
    );
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

loadRuntimeConfigFromDisk();

function decodeFirestoreRestValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return undefined;
  const obj = val as Record<string, unknown>;
  if ('stringValue' in obj) return String(obj.stringValue ?? '');
  if ('booleanValue' in obj) return Boolean(obj.booleanValue);
  if ('integerValue' in obj) return Number(obj.integerValue);
  if ('doubleValue' in obj) return Number(obj.doubleValue);
  if ('arrayValue' in obj) {
    const arr = (obj.arrayValue as { values?: unknown[] } | undefined)?.values;
    return Array.isArray(arr) ? arr.map((item) => decodeFirestoreRestValue(item)) : [];
  }
  if ('mapValue' in obj) {
    const fields = (obj.mapValue as { fields?: Record<string, unknown> } | undefined)?.fields;
    if (!fields) return {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return undefined;
}

async function syncRuntimeConfigFromFirestore(
  userBearerToken?: string,
  force = false
): Promise<boolean> {
  if (!userBearerToken) return false;
  const now = Date.now();
  if (!force && lastFirestoreSyncAtMs && now - lastFirestoreSyncAtMs < RUNTIME_SYNC_INTERVAL_MS) {
    return false;
  }

  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents/appConfig/runtime`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const resp = await fetch(docUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${userBearerToken}`,
        Accept: 'application/json',
      },
    });
    if (!resp.ok) {
      return false;
    }
    const payload = (await resp.json()) as { fields?: Record<string, unknown> };
    if (!payload.fields) {
      lastFirestoreSyncAtMs = Date.now();
      return false;
    }
    const plain: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(payload.fields)) {
      plain[k] = decodeFirestoreRestValue(v);
    }
    const nextConfig = sanitizeRuntimeConfig(plain);
    const changed = JSON.stringify(nextConfig) !== JSON.stringify(activeRuntimeConfig);
    activeRuntimeConfig = nextConfig;
    lastFirestoreSyncAtMs = Date.now();
    if (changed) {
      discoveredModelsCache.clear();
      saveRuntimeConfigToDisk();
      console.log(`[RuntimeConfig] Synced v${activeRuntimeConfig.configVersion} from Firestore`);
    }
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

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

const AI_CACHE_TTL_MS = 30 * 60 * 1000;
const aiResponseCache = new Map<string, { value: unknown; expiresAt: number }>();

function getCachedAiResponse<T>(key: string): T | null {
  const hit = aiResponseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    aiResponseCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setCachedAiResponse(key: string, value: unknown): void {
  if (aiResponseCache.size >= 150) {
    const now = Date.now();
    for (const [k, v] of aiResponseCache.entries()) {
      if (v.expiresAt <= now) aiResponseCache.delete(k);
    }
    if (aiResponseCache.size >= 150) {
      const oldestKey = aiResponseCache.keys().next().value;
      if (oldestKey) aiResponseCache.delete(oldestKey);
    }
  }
  aiResponseCache.set(key, { value, expiresAt: Date.now() + AI_CACHE_TTL_MS });
}

function buildCacheKey(prefix: string, payload: unknown): string {
  const digest = crypto
    .createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex')
    .slice(0, 24);
  return `${prefix}:${digest}`;
}


function chunkCommentsByBudget(
  comments: CommentItem[],
  maxCommentsPerChunk: number,
  maxCharsPerChunk: number,
  maxTextLen = 200
): Array<{ comments: CommentItem[]; lines: string[]; chars: number }> {
  const batches: Array<{ comments: CommentItem[]; lines: string[]; chars: number }> = [];
  let currentComments: CommentItem[] = [];
  let currentLines: string[] = [];
  let currentChars = 0;

  for (let i = 0; i < comments.length; i++) {
    const item = comments[i];
    const [line] = formatCompactCommentLines([item], i, maxTextLen);
    const lineLen = line.length + 1;

    if (
      currentComments.length > 0 &&
      (currentComments.length >= maxCommentsPerChunk || currentChars + lineLen > maxCharsPerChunk)
    ) {
      batches.push({
        comments: currentComments,
        lines: currentLines,
        chars: currentChars,
      });
      currentComments = [];
      currentLines = [];
      currentChars = 0;
    }

    currentComments.push(item);
    currentLines.push(line);
    currentChars += lineLen;
  }

  if (currentComments.length > 0) {
    batches.push({
      comments: currentComments,
      lines: currentLines,
      chars: currentChars,
    });
  }

  return batches;
}

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from(
    { length: Math.min(concurrency, Math.max(1, items.length)) },
    async () => {
      while (cursor < items.length) {
        const idx = cursor++;
        results[idx] = await worker(items[idx], idx);
      }
    }
  );
  await Promise.all(runners);
  return results;
}

function formatCompactCommentLines(
  comments: CommentItem[],
  startOffset = 0,
  maxTextLen = 240
): string[] {
  return comments.map((c, idx) => {
    const plat =
      c.platform === 'youtube'
        ? 'YT'
        : c.platform === 'tiktok'
        ? 'TT'
        : c.platform === 'sample'
        ? 'KE'
        : 'IN';
    const user = String(c.user || 'user').replace(/\s+/g, '').slice(0, 24);
    const likes = Number(c.likes || 0);
    const replies = Number(c.replyCount || 0);
    const metaParts: string[] = [];
    if (likes > 0) metaParts.push(`${likes}l`);
    if (replies > 0) metaParts.push(`${replies}r`);
    const meta = metaParts.length > 0 ? ` (${metaParts.join(',')})` : '';
    const text = String(c.text || '').replace(/\s+/g, ' ').trim().slice(0, maxTextLen);
    return `#${startOffset + idx + 1} [${plat} @${user}${meta}]: ${text}`;
  });
}

function normalizeBatchCounts(
  rawCounts: { positive?: unknown; neutral?: unknown; negative?: unknown; mixed?: unknown },
  batchLength: number
): { positive: number; neutral: number; negative: number; mixed: number } {
  const pos = Math.max(0, Math.round(Number(rawCounts.positive ?? 0) || 0));
  const neu = Math.max(0, Math.round(Number(rawCounts.neutral ?? 0) || 0));
  const neg = Math.max(0, Math.round(Number(rawCounts.negative ?? 0) || 0));
  const mix = Math.max(0, Math.round(Number(rawCounts.mixed ?? 0) || 0));
  const sum = pos + neu + neg + mix;
  if (sum === 0) {
    return { positive: 0, neutral: batchLength, negative: 0, mixed: 0 };
  }
  if (sum === batchLength) {
    return { positive: pos, neutral: neu, negative: neg, mixed: mix };
  }
  const scale = batchLength / sum;
  const scaled = {
    positive: Math.round(pos * scale),
    neutral: Math.round(neu * scale),
    negative: Math.round(neg * scale),
    mixed: Math.round(mix * scale),
  };
  const diff =
    batchLength - (scaled.positive + scaled.neutral + scaled.negative + scaled.mixed);
  scaled.neutral = Math.max(0, scaled.neutral + diff);
  return scaled;
}

function isTimeoutError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('timeout') || msg.includes('timed out') || msg.includes('aborted');
}

function isTransientCapacityError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed')
  );
}

function isRateLimitError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate_limit_exceeded') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('tokens per minute') ||
    msg.includes('requests per minute') ||
    msg.includes(' 413:') ||
    msg.includes('request too large')
  );
}

function isAuthOrKeyError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('api_key_invalid') ||
    msg.includes('invalid api key') ||
    msg.includes('permission_denied') ||
    msg.includes('401') ||
    msg.includes('403') ||
    msg.includes('gemini_api_key is missing') ||
    msg.includes('no ai api key configured')
  );
}

function isModelAccessOrNotFoundError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes(' 404:') ||
    msg.includes('does not exist') ||
    msg.includes('do not have access') ||
    msg.includes('not_found')
  );
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);

  if (isAuthOrKeyError(err)) {
    return {
      status: 403,
      message:
        'AI API key missing or unauthorized. Configure GROQ_API_KEY, OPENROUTER_API_KEY, CEREBRAS_API_KEY, or GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (isModelAccessOrNotFoundError(err) && !raw.includes('All configured AI providers')) {
    return {
      status: 502,
      message:
        'Configured AI model ID was unavailable on that account. Try linking OpenRouter or Cerebras in Settings > Secrets, or retry.',
    };
  }
  if (isTimeoutError(err)) {
    return {
      status: 504,
      message:
        'The AI models took too long to finish this thread (timeout). Try fewer comments (75% or 50%), use Local Kenyan Engine, or link OpenRouter/Cerebras—your credit was not deducted.',
    };
  }
  if (isRateLimitError(err)) {
    return {
      status: 429,
      message:
        'Free-tier AI token/request limit reached for this minute on a long comment thread. Wait ~30–45 seconds, select 75% or 50% in Comments to Analyze, or use the instant Local Kenyan Engine—your credit was not deducted.',
    };
  }
  if (isTransientCapacityError(err)) {
    return {
      status: 503,
      message:
        'AI service returned temporary 503 high-demand load. Your credit was not deducted—please retry in a few seconds.',
    };
  }
  return {
    status: 502,
    message: `AI processing error: ${raw.slice(0, 220)}`,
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

function shouldTryNextAttempt(err: unknown): boolean {
  return !isAuthOrKeyError(err);
}

function extractJsonFromModelText(rawText: string): Record<string, unknown> {
  const withoutThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const unfenced = withoutThink
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(unfenced) as Record<string, unknown>;
  } catch {
    const firstBrace = unfenced.indexOf('{');
    const lastBrace = unfenced.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      const sliced = unfenced.slice(firstBrace, lastBrace + 1);
      return JSON.parse(sliced) as Record<string, unknown>;
    }
    throw new Error('Model returned non-JSON text.');
  }
}

const MODEL_CACHE_TTL_MS = 10 * 60 * 1000;
const discoveredModelsCache = new Map<
  string,
  { models: string[]; expiresAt: number }
>();

const discoveredModelsByProvider: Record<AiProviderId, string[]> = {
  groq: [],
  cerebras: [],
  openrouter: [],
  gemini: [],
};

const modelHealthMap = new Map<string, ModelHealthEntry>();

function getModelHealthKey(provider: AiProviderId, model: string): string {
  return `${provider}:${model}`;
}

function getOrCreateModelHealth(provider: AiProviderId, model: string): ModelHealthEntry {
  const key = getModelHealthKey(provider, model);
  let entry = modelHealthMap.get(key);
  if (!entry) {
    entry = {
      provider,
      model,
      failures: 0,
      successes: 0,
      lastError: null,
      cooldownUntilMs: null,
      cooldownReason: null,
    };
    modelHealthMap.set(key, entry);
  }
  return entry;
}

function recordModelSuccess(provider: AiProviderId, model: string): void {
  const entry = getOrCreateModelHealth(provider, model);
  entry.successes += 1;
  entry.cooldownUntilMs = null;
  entry.cooldownReason = null;
  entry.lastError = null;
}

function recordModelFailure(provider: AiProviderId, model: string, err: unknown): void {
  const entry = getOrCreateModelHealth(provider, model);
  entry.failures += 1;
  const msg = err instanceof Error ? err.message : String(err);
  entry.lastError = msg.slice(0, 180);

  if (isAuthOrKeyError(err)) {
    return;
  }
  const now = Date.now();
  if (isModelAccessOrNotFoundError(err)) {
    entry.cooldownUntilMs = now + 30 * 60 * 1000;
    entry.cooldownReason = '404 / inaccessible';
  } else if (isRateLimitError(err)) {
    entry.cooldownUntilMs = now + 45 * 1000;
    entry.cooldownReason = '429 rate limit';
  } else if (isTimeoutError(err) || isTransientCapacityError(err)) {
    entry.cooldownUntilMs = now + 2 * 60 * 1000;
    entry.cooldownReason = 'timeout / 503';
  } else {
    entry.cooldownUntilMs = now + 90 * 1000;
    entry.cooldownReason = 'transient error';
  }
}

function isModelInCooldown(provider: AiProviderId, model: string): boolean {
  const entry = modelHealthMap.get(getModelHealthKey(provider, model));
  if (!entry?.cooldownUntilMs) return false;
  if (Date.now() >= entry.cooldownUntilMs) {
    entry.cooldownUntilMs = null;
    entry.cooldownReason = null;
    return false;
  }
  return true;
}

function filterHealthyModels(provider: AiProviderId, candidates: string[]): string[] {
  const unique = [...new Set(candidates.filter(Boolean))];
  if (!activeRuntimeConfig.autoHealDiscovery || unique.length <= 1) {
    return unique;
  }
  const healthy = unique.filter((m) => !isModelInCooldown(provider, m));
  if (healthy.length > 0) {
    return healthy;
  }
  // All candidates are in cooldown — sort by earliest expiry so the provider can still recover
  return [...unique].sort((a, b) => {
    const expA = modelHealthMap.get(getModelHealthKey(provider, a))?.cooldownUntilMs ?? 0;
    const expB = modelHealthMap.get(getModelHealthKey(provider, b))?.cooldownUntilMs ?? 0;
    return expA - expB;
  });
}

function isNonChatModelId(id: string): boolean {
  const lower = id.toLowerCase();
  return (
    lower.includes('whisper') ||
    lower.includes('tts') ||
    lower.includes('orpheus') ||
    lower.includes('guard') ||
    lower.includes('safeguard') ||
    lower.includes('embed') ||
    lower.includes('moderation') ||
    lower.includes('audio') ||
    lower.includes('vision-preview') ||
    lower.includes('imagen') ||
    lower.includes('veo-') ||
    lower.includes('lyria') ||
    lower.includes('aqa') ||
    lower.includes('robotics') ||
    lower.includes('computer-use') ||
    lower.includes('allam') ||
    lower.includes('compound-') ||
    lower.includes('playai') ||
    lower.includes('nano-banana') ||
    lower.includes('genie-') ||
    lower.includes('omni-') ||
    lower.includes('transcribe') ||
    lower.includes('decision') ||
    lower.includes('-live')
  );
}

async function discoverProviderChatModels(params: {
  providerId: AiProviderId;
  providerLabel: string;
  modelsUrl: string;
  apiKey: string;
  preferredOrder: string[];
  fallbackModels: string[];
}): Promise<string[]> {
  if (!activeRuntimeConfig.autoHealDiscovery) {
    const staticOrder = filterHealthyModels(params.providerId, [
      ...params.preferredOrder,
      ...params.fallbackModels,
    ]).slice(0, 4);
    discoveredModelsByProvider[params.providerId] = staticOrder;
    return staticOrder;
  }

  const keyHash = crypto
    .createHash('sha256')
    .update(`${params.modelsUrl}:${params.apiKey}:v${activeRuntimeConfig.configVersion}`)
    .digest('hex')
    .slice(0, 16);
  const cached = discoveredModelsCache.get(keyHash);
  if (cached && cached.expiresAt > Date.now() && cached.models.length > 0) {
    const filtered = filterHealthyModels(params.providerId, cached.models);
    discoveredModelsByProvider[params.providerId] = cached.models;
    return filtered.slice(0, 4);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const resp = await fetch(params.modelsUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        Accept: 'application/json',
      },
    });
    if (!resp.ok) {
      const fb = filterHealthyModels(params.providerId, params.fallbackModels);
      discoveredModelsByProvider[params.providerId] = fb;
      return fb;
    }
    const payload = (await resp.json()) as {
      data?: Array<{ id?: string; active?: boolean }>;
    };
    const ids = (Array.isArray(payload.data) ? payload.data : [])
      .filter((m) => m?.id && m.active !== false && !isNonChatModelId(m.id))
      .map((m) => String(m.id));

    if (ids.length === 0) {
      const fb = filterHealthyModels(params.providerId, params.fallbackModels);
      discoveredModelsByProvider[params.providerId] = fb;
      return fb;
    }

    const rank = (id: string) => {
      const idx = params.preferredOrder.indexOf(id);
      return idx === -1 ? params.preferredOrder.length + 1 : idx;
    };
    const sorted = [...new Set(ids)].sort((a, b) => rank(a) - rank(b)).slice(0, 8);
    discoveredModelsCache.set(keyHash, {
      models: sorted,
      expiresAt: Date.now() + MODEL_CACHE_TTL_MS,
    });
    discoveredModelsByProvider[params.providerId] = sorted;
    console.log(
      `[${params.providerLabel} models discovered] active=${ids.length} top=${sorted.slice(0, 4).join(', ')}`
    );
    return filterHealthyModels(params.providerId, sorted).slice(0, 4);
  } catch {
    const fb = filterHealthyModels(params.providerId, params.fallbackModels);
    discoveredModelsByProvider[params.providerId] = fb;
    return fb;
  } finally {
    clearTimeout(timer);
  }
}

async function discoverOpenRouterFreeModels(
  apiKey: string,
  preferredOrder: string[]
): Promise<string[]> {
  const fallbackList = [...new Set(['openrouter/free', ...preferredOrder])];
  if (!activeRuntimeConfig.autoHealDiscovery) {
    discoveredModelsByProvider.openrouter = fallbackList;
    return filterHealthyModels('openrouter', fallbackList).slice(0, 4);
  }

  const keyHash = crypto
    .createHash('sha256')
    .update(`openrouter:models:v${activeRuntimeConfig.configVersion}`)
    .digest('hex')
    .slice(0, 16);
  const cached = discoveredModelsCache.get(keyHash);
  if (cached && cached.expiresAt > Date.now() && cached.models.length > 0) {
    discoveredModelsByProvider.openrouter = cached.models;
    return filterHealthyModels('openrouter', cached.models).slice(0, 4);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const resp = await fetch('https://openrouter.ai/api/v1/models', {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
    });
    if (!resp.ok) {
      discoveredModelsByProvider.openrouter = fallbackList;
      return filterHealthyModels('openrouter', fallbackList).slice(0, 4);
    }
    const payload = (await resp.json()) as {
      data?: Array<{
        id?: string;
        pricing?: { prompt?: string; completion?: string };
        architecture?: { modality?: string };
      }>;
    };
    const freeIds = (Array.isArray(payload.data) ? payload.data : [])
      .filter((m) => {
        if (!m?.id || isNonChatModelId(m.id)) return false;
        const modality = String(m.architecture?.modality || '');
        if (modality && !modality.includes('->text')) return false;
        return (
          m.id === 'openrouter/free' ||
          m.id.endsWith(':free') ||
          (m.pricing?.prompt === '0' && m.pricing?.completion === '0')
        );
      })
      .map((m) => String(m.id));

    const combined = [...new Set(['openrouter/free', ...freeIds, ...preferredOrder])];
    const rank = (id: string) => {
      const idx = preferredOrder.indexOf(id);
      if (idx !== -1) return idx;
      const lower = id.toLowerCase();
      if (lower.includes('llama') || lower.includes('qwen') || lower.includes('gemma')) {
        return preferredOrder.length + 1;
      }
      return preferredOrder.length + 2;
    };
    const sorted = combined.sort((a, b) => rank(a) - rank(b)).slice(0, 8);
    discoveredModelsCache.set(keyHash, {
      models: sorted,
      expiresAt: Date.now() + MODEL_CACHE_TTL_MS,
    });
    discoveredModelsByProvider.openrouter = sorted;
    console.log(
      `[OpenRouter models discovered] free=${freeIds.length} top=${sorted.slice(0, 4).join(', ')}`
    );
    return filterHealthyModels('openrouter', sorted).slice(0, 4);
  } catch {
    discoveredModelsByProvider.openrouter = fallbackList;
    return filterHealthyModels('openrouter', fallbackList).slice(0, 4);
  } finally {
    clearTimeout(timer);
  }
}

async function discoverGeminiModels(
  ai: GoogleGenAI,
  preferredOrder: string[]
): Promise<string[]> {
  const activeDefaults = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
  const cleanPreferred = [
    ...new Set([
      ...preferredOrder.filter((m) => m && !isRetiredGeminiModel(m) && !isNonChatModelId(m)),
      ...activeDefaults,
    ]),
  ];

  if (!activeRuntimeConfig.autoHealDiscovery) {
    discoveredModelsByProvider.gemini = cleanPreferred;
    return filterHealthyModels('gemini', cleanPreferred).slice(0, 5);
  }

  const keyHash = crypto
    .createHash('sha256')
    .update(`gemini:models:v${activeRuntimeConfig.configVersion}`)
    .digest('hex')
    .slice(0, 16);
  const cached = discoveredModelsCache.get(keyHash);
  if (cached && cached.expiresAt > Date.now() && cached.models.length > 0) {
    const validCached = cached.models.filter((m) => !isRetiredGeminiModel(m));
    if (validCached.length > 0) {
      discoveredModelsByProvider.gemini = validCached;
      return filterHealthyModels('gemini', validCached).slice(0, 5);
    }
  }

  try {
    const pager = await withTimeout(
      ai.models.list({ config: { pageSize: 50 } }),
      3500,
      'Gemini models.list'
    );
    const ids: string[] = [];
    for await (const modelObj of pager) {
      const rawName = String(modelObj?.name || '').replace(/^models\//, '').trim();
      if (!rawName || !rawName.toLowerCase().includes('gemini')) continue;
      if (isRetiredGeminiModel(rawName) || isNonChatModelId(rawName)) continue;
      if (
        Array.isArray(modelObj?.supportedActions) &&
        modelObj.supportedActions.length > 0 &&
        !modelObj.supportedActions.includes('generateContent')
      ) {
        continue;
      }
      if (rawName.toLowerCase().includes('image') || rawName.toLowerCase().includes('live')) {
        continue;
      }
      ids.push(rawName);
      if (ids.length >= 60) break;
    }

    if (ids.length === 0) {
      discoveredModelsByProvider.gemini = cleanPreferred;
      return filterHealthyModels('gemini', cleanPreferred).slice(0, 5);
    }

    // Keep verified live models from models.list plus core active aliases first
    const merged = [...new Set([...cleanPreferred, ...ids])];
    const rank = (id: string) => {
      const idx = cleanPreferred.indexOf(id);
      if (idx !== -1) return idx;
      if (/flash/i.test(id)) return cleanPreferred.length + 1;
      return cleanPreferred.length + 2;
    };
    const sorted = merged
      .filter((id) => ids.includes(id) || activeDefaults.includes(id))
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 8);
    discoveredModelsCache.set(keyHash, {
      models: sorted,
      expiresAt: Date.now() + MODEL_CACHE_TTL_MS,
    });
    discoveredModelsByProvider.gemini = sorted;
    console.log(
      `[Gemini models discovered] active=${ids.length} top=${sorted.slice(0, 5).join(', ')}`
    );
    return filterHealthyModels('gemini', sorted).slice(0, 5);
  } catch {
    discoveredModelsByProvider.gemini = cleanPreferred;
    return filterHealthyModels('gemini', cleanPreferred).slice(0, 5);
  }
}

async function callOpenAiCompatibleProvider(params: {
  providerId: AiProviderId;
  providerLabel: string;
  chatUrl: string;
  apiKey: string;
  models: string[];
  contents: string;
  systemInstruction: string;
  jsonFormatHint: string;
  extraHeaders?: Record<string, string>;
  timeoutMs?: number;
  maxTokens?: number;
}): Promise<string> {
  const timeoutMs = params.timeoutMs ?? 15000;
  let lastErr: unknown;

  for (let i = 0; i < params.models.length; i++) {
    const model = params.models[i];
    const started = Date.now();
    let useJsonObjectMode = true;

    for (let formatTry = 0; formatTry < 2; formatTry++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const requestBody: Record<string, unknown> = {
          model,
          temperature: 0.25,
          messages: [
            {
              role: 'system',
              content: `${params.systemInstruction}\n\nRespond ONLY with a single valid JSON object (no markdown fences, no commentary) matching this exact structure:\n${params.jsonFormatHint}`,
            },
            {
              role: 'user',
              content: params.contents,
            },
          ],
        };
        if (typeof params.maxTokens === 'number' && params.maxTokens > 0) {
          requestBody.max_tokens = params.maxTokens;
        }
        if (useJsonObjectMode) {
          requestBody.response_format = { type: 'json_object' };
        }

        const resp = await fetch(params.chatUrl, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${params.apiKey}`,
            'Content-Type': 'application/json',
            ...(params.extraHeaders || {}),
          },
          body: JSON.stringify(requestBody),
        });

        const bodyText = await resp.text();
        if (!resp.ok) {
          let errDetail = bodyText.slice(0, 220);
          try {
            const parsedErr = JSON.parse(bodyText) as { error?: { message?: string } };
            if (parsedErr.error?.message) errDetail = parsedErr.error.message;
          } catch {
            // keep raw snippet
          }
          if (
            resp.status === 400 &&
            useJsonObjectMode &&
            /response_format|json_object|structured/i.test(errDetail)
          ) {
            useJsonObjectMode = false;
            continue;
          }
          throw new Error(`${params.providerLabel} ${resp.status}: ${errDetail}`);
        }

        const payload = JSON.parse(bodyText) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = payload.choices?.[0]?.message?.content;
        if (!content) {
          throw new Error(`Empty response from ${params.providerLabel} (${model}).`);
        }
        // Validate JSON early so malformed text falls back cleanly to the next model/provider
        extractJsonFromModelText(content);
        recordModelSuccess(params.providerId, model);
        return content;
      } catch (err) {
        lastErr = err;
        recordModelFailure(params.providerId, model, err);
        const errMsg = err instanceof Error ? err.message : String(err);
        console.error(
          `[${params.providerLabel} attempt ${i + 1}/${params.models.length}] model=${model} elapsed=${Date.now() - started}ms error=${errMsg.slice(0, 260)}`
        );
        break;
      } finally {
        clearTimeout(timer);
      }
    }

    if (isAuthOrKeyError(lastErr)) {
      throw lastErr;
    }
    if (i < params.models.length - 1) {
      await new Promise((r) => setTimeout(r, isRateLimitError(lastErr) ? 800 : 350));
    }
  }

  throw lastErr;
}

async function callGroqJson(params: {
  contents: string;
  systemInstruction: string;
  jsonFormatHint: string;
}): Promise<string> {
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  if (!groqKey) throw new Error('GROQ_NOT_CONFIGURED');

  const models = await discoverProviderChatModels({
    providerId: 'groq',
    providerLabel: 'Groq',
    modelsUrl: 'https://api.groq.com/openai/v1/models',
    apiKey: groqKey,
    preferredOrder: activeRuntimeConfig.groqPreferredModels,
    fallbackModels: [
      'meta-llama/llama-4-scout-17b-16e-instruct',
      'openai/gpt-oss-20b',
      'llama-3.1-8b-instant',
    ],
  });

  return callOpenAiCompatibleProvider({
    providerId: 'groq',
    providerLabel: 'Groq',
    chatUrl: 'https://api.groq.com/openai/v1/chat/completions',
    apiKey: groqKey,
    models,
    contents: params.contents,
    systemInstruction: params.systemInstruction,
    jsonFormatHint: params.jsonFormatHint,
    timeoutMs: 22000,
    maxTokens: 900,
  });
}

async function callOpenRouterJson(params: {
  contents: string;
  systemInstruction: string;
  jsonFormatHint: string;
}): Promise<string> {
  const apiKey = (process.env.OPENROUTER_API_KEY || '').trim();
  if (!apiKey) throw new Error('OPENROUTER_NOT_CONFIGURED');

  const appUrl = (process.env.APP_URL || 'https://maoni-pulse.ai.studio').trim();
  const models = await discoverOpenRouterFreeModels(
    apiKey,
    activeRuntimeConfig.openrouterPreferredModels
  );

  return callOpenAiCompatibleProvider({
    providerId: 'openrouter',
    providerLabel: 'OpenRouter',
    chatUrl: 'https://openrouter.ai/api/v1/chat/completions',
    apiKey,
    models,
    contents: params.contents,
    systemInstruction: params.systemInstruction,
    jsonFormatHint: params.jsonFormatHint,
    extraHeaders: {
      'HTTP-Referer': appUrl,
      'X-Title': 'Maoni Pulse',
    },
    timeoutMs: 24000,
  });
}

async function callCerebrasJson(params: {
  contents: string;
  systemInstruction: string;
  jsonFormatHint: string;
}): Promise<string> {
  const apiKey = (process.env.CEREBRAS_API_KEY || '').trim();
  if (!apiKey) throw new Error('CEREBRAS_NOT_CONFIGURED');

  const models = await discoverProviderChatModels({
    providerId: 'cerebras',
    providerLabel: 'Cerebras',
    modelsUrl: 'https://api.cerebras.ai/v1/models',
    apiKey,
    preferredOrder: activeRuntimeConfig.cerebrasPreferredModels,
    fallbackModels: ['llama-3.3-70b', 'llama3.1-8b'],
  });

  return callOpenAiCompatibleProvider({
    providerId: 'cerebras',
    providerLabel: 'Cerebras',
    chatUrl: 'https://api.cerebras.ai/v1/chat/completions',
    apiKey,
    models,
    contents: params.contents,
    systemInstruction: params.systemInstruction,
    jsonFormatHint: params.jsonFormatHint,
    timeoutMs: 22000,
  });
}

async function callGeminiJson(params: {
  contents: string;
  systemInstruction: string;
  responseSchema: Record<string, unknown>;
}): Promise<string> {
  const ai = getGeminiClient();
  const models = await discoverGeminiModels(ai, activeRuntimeConfig.geminiPreferredModels);
  let lastErr: unknown;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const started = Date.now();
    const timeoutMs = i === 0 ? 28000 : 22000;
    const thinkingLevel = model.includes('lite') ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
    let useThinking = true;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const config: Record<string, unknown> = {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        };
        if (useThinking) {
          config.thinkingConfig = { thinkingLevel };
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
          recordModelSuccess('gemini', model);
          return response.text;
        }
        throw new Error(`Empty response from ${model}.`);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if (useThinking && /thinking|budget|400/i.test(errMsg) && attempt === 0) {
          useThinking = false;
          continue;
        }
        lastErr = err;
        recordModelFailure('gemini', model, err);
        console.error(
          `[Gemini attempt ${i + 1}/${models.length}] model=${model} elapsed=${Date.now() - started}ms error=${errMsg.slice(0, 260)}`
        );
        break;
      }
    }

    if (!shouldTryNextAttempt(lastErr)) {
      throw lastErr;
    }
    if (i < models.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, isRateLimitError(lastErr) ? 1200 : 600));
    }
  }

  throw lastErr;
}

async function generateWithResilience(params: {
  contents: string;
  systemInstruction: string;
  responseSchema: Record<string, unknown>;
  jsonFormatHint: string;
  preferLongContext?: boolean;
}): Promise<{ text: string; engine: AnalysisEngineSource }> {
  loadEnvFiles();
  const keyMap: Record<AiProviderId, boolean> = {
    groq: Boolean((process.env.GROQ_API_KEY || '').trim()),
    cerebras: Boolean((process.env.CEREBRAS_API_KEY || '').trim()),
    openrouter: Boolean((process.env.OPENROUTER_API_KEY || '').trim()),
    gemini: Boolean((process.env.GEMINI_API_KEY || '').trim()),
  };

  if (!Object.values(keyMap).some(Boolean)) {
    throw new Error(
      'No AI API key configured. Add GROQ_API_KEY, OPENROUTER_API_KEY, CEREBRAS_API_KEY, or GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  const providerRunners: Record<
    AiProviderId,
    { label: string; engine: AnalysisEngineSource; runner: () => Promise<string> }
  > = {
    groq: {
      label: 'Groq',
      engine: 'cloud_groq',
      runner: () =>
        callGroqJson({
          contents: params.contents,
          systemInstruction: params.systemInstruction,
          jsonFormatHint: params.jsonFormatHint,
        }),
    },
    cerebras: {
      label: 'Cerebras',
      engine: 'cloud_cerebras',
      runner: () =>
        callCerebrasJson({
          contents: params.contents,
          systemInstruction: params.systemInstruction,
          jsonFormatHint: params.jsonFormatHint,
        }),
    },
    openrouter: {
      label: 'OpenRouter',
      engine: 'cloud_openrouter',
      runner: () =>
        callOpenRouterJson({
          contents: params.contents,
          systemInstruction: params.systemInstruction,
          jsonFormatHint: params.jsonFormatHint,
        }),
    },
    gemini: {
      label: 'Gemini',
      engine: 'cloud_gemini',
      runner: () =>
        callGeminiJson({
          contents: params.contents,
          systemInstruction: params.systemInstruction,
          responseSchema: params.responseSchema,
        }),
    },
  };

  // Large payloads (> ~13.5k chars / ~3.4k tokens) exceed tight free-tier TPM limits on Groq/Cerebras;
  // route long-context requests to Gemini/OpenRouter first when configured so 1M-context models handle them in 1-3 calls.
  const totalPromptChars =
    params.contents.length + params.systemInstruction.length + params.jsonFormatHint.length;
  const isLongPayload = params.preferLongContext ?? params.contents.length > 13500;
  const baseOrder = activeRuntimeConfig.aiProviderOrder;
  const orderedProviders: AiProviderId[] =
    isLongPayload && keyMap.gemini
      ? [
          ...baseOrder.filter((p) => p === 'gemini' || p === 'openrouter'),
          ...baseOrder.filter((p) => p !== 'gemini' && p !== 'openrouter'),
        ]
      : baseOrder;

  const failures: string[] = [];
  let lastError: unknown;

  for (const providerId of orderedProviders) {
    if (!keyMap[providerId]) continue;
    // Groq free-tier enforces 7k-8k TPM / ITPM limits (~16.5k chars max safe budget including output);
    // skip doomed 413 attempts when another provider handled or is configured for long payloads.
    if (providerId === 'groq' && totalPromptChars > 16500) {
      failures.push('Groq: skipped >16.5k char payload (8k TPM limit)');
      continue;
    }
    const spec = providerRunners[providerId];
    if (!spec) continue;
    try {
      const text = await spec.runner();
      return { text, engine: spec.engine };
    } catch (err) {
      lastError = err;
      const reason = err instanceof Error ? err.message : String(err);
      failures.push(`${spec.label}: ${reason.slice(0, 90)}`);
    }
  }

  if (failures.length > 1 && lastError) {
    throw new Error(`All configured AI providers failed (${failures.join(' | ')})`);
  }
  if (!lastError && failures.length > 0) {
    throw new Error(failures.join(' | '));
  }
  throw lastError;
}

// ---------------------------------------------------------------------------
// SSRF-Safe Multi-Platform URL Resolution, si= Stripping & Comment Extractors
// ---------------------------------------------------------------------------

type VideoPlatform = 'tiktok' | 'youtube';

const extractorStatsMap = new Map<string, ExtractorStrategyEntry>();

function recordExtractorOutcome(
  key: string,
  platform: VideoPlatform,
  ok: boolean,
  errMsg?: string
): void {
  let entry = extractorStatsMap.get(key);
  if (!entry) {
    entry = {
      key,
      platform,
      successes: 0,
      failures: 0,
      lastSuccessAtMs: null,
      lastError: null,
    };
    extractorStatsMap.set(key, entry);
  }
  if (ok) {
    entry.successes += 1;
    entry.lastSuccessAtMs = Date.now();
    entry.lastError = null;
  } else {
    entry.failures += 1;
    if (errMsg) entry.lastError = errMsg.slice(0, 140);
  }
}

function rankStrategiesByHealth<T extends string>(
  platform: VideoPlatform,
  orderedKeys: T[],
  keyPrefix = ''
): T[] {
  if (!activeRuntimeConfig.autoHealDiscovery || orderedKeys.length <= 1) {
    return orderedKeys;
  }
  const scored = orderedKeys.map((item, idx) => {
    const stat = extractorStatsMap.get(`${keyPrefix}${item}`);
    const baseScore = (orderedKeys.length - idx) * 2;
    const healthDelta = stat
      ? Math.min(4, stat.successes) - Math.min(6, stat.failures * 2)
      : 0;
    return { item, idx, score: baseScore + healthDelta, platform };
  });
  return scored
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((s) => s.item);
}

const TIKTOK_TRACKING_PARAMS = new Set([
  'is_from_webapp',
  'sender_device',
  'sender_web_id',
  '_r',
  '_t',
  'checksum',
  'sec_uid',
  'sec_user_id',
  'share_app_id',
  'share_author_id',
  'share_link_id',
  'social_sharing',
  'tt_from',
  'u_code',
  'ug_btm',
  'user_id',
  'fbclid',
  'gclid',
  'igsh',
]);

function extractCandidateUrlOrId(rawInput: string): string {
  const trimmed = rawInput.trim();
  const urlMatch = trimmed.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
  if (urlMatch) {
    return urlMatch[0].replace(/[),.;!?]+$/, '');
  }
  return trimmed;
}

function assertSafeExternalUrl(parsed: URL): void {
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP/HTTPS links are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credentials in URLs are not allowed.');
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('Non-standard URL ports are not allowed.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(':')
  ) {
    throw new Error('Direct IP or local network hosts are not allowed.');
  }
}

function validateTikTokUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format. Paste a TikTok link or numeric Video ID.');
  }
  assertSafeExternalUrl(parsed);
  const host = parsed.hostname.toLowerCase();
  const isAllowedHost =
    host === 'tiktok.com' ||
    host.endsWith('.tiktok.com') ||
    host.endsWith('.tiktokv.com');
  if (!isAllowedHost) {
    throw new Error(
      'Only official tiktok.com links (including vm.tiktok.com, vt.tiktok.com, and tiktok.com/t/...) are allowed.'
    );
  }
  return parsed;
}

function validateYouTubeUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format. Paste a YouTube link or 11-character Video ID.');
  }
  assertSafeExternalUrl(parsed);
  const host = parsed.hostname.toLowerCase();
  const isAllowedHost =
    host === 'youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube.com');
  if (!isAllowedHost) {
    throw new Error(
      'Only official youtube.com and youtu.be links are allowed.'
    );
  }
  return parsed;
}

function stripTrackingParams(
  parsed: URL,
  platform: VideoPlatform
): { cleanUrl: URL; strippedParams: string[] } {
  const cleanUrl = new URL(parsed.toString());
  const blocklist =
    platform === 'youtube'
      ? new Set(activeRuntimeConfig.youtubeTrackingParams)
      : TIKTOK_TRACKING_PARAMS;
  const strippedParams: string[] = [];
  for (const key of Array.from(cleanUrl.searchParams.keys())) {
    const lower = key.toLowerCase();
    if (blocklist.has(lower) || lower.startsWith('utm_')) {
      strippedParams.push(key);
      cleanUrl.searchParams.delete(key);
    }
  }
  return { cleanUrl, strippedParams: Array.from(new Set(strippedParams)) };
}

function extractSchemaOrgJsonLdUrls(html: string): string[] {
  if (!html) return [];
  const urls: string[] = [];
  const scriptRe =
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  let blocks = 0;

  const collectStrings = (node: unknown, depth: number) => {
    if (!node || depth > 6 || urls.length >= 25) return;
    if (typeof node === 'string') {
      if (node.startsWith('http://') || node.startsWith('https://')) {
        urls.push(node);
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) collectStrings(item, depth + 1);
      return;
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      for (const k of ['url', 'mainEntityOfPage', '@id', 'embedUrl', 'sameAs', 'sharedContent']) {
        if (k in obj) collectStrings(obj[k], depth + 1);
      }
    }
  };

  while ((match = scriptRe.exec(html)) !== null && blocks < 6) {
    blocks += 1;
    try {
      const parsed = JSON.parse(match[1].trim());
      collectStrings(parsed, 0);
    } catch {
      // Ignore malformed JSON-LD block
    }
  }
  return Array.from(new Set(urls));
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&#x2F;/gi, '/')
    .replace(/&#47;/g, '/')
    .replace(/\\u002F/gi, '/')
    .replace(/\\u0026/gi, '&');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 10000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function safeFollowRedirects(params: {
  initialUrl: string;
  platform: VideoPlatform;
  userAgent: string;
  extraHeaders?: Record<string, string>;
  maxHops?: number;
}): Promise<{ finalUrl: string; hops: string[]; html: string }> {
  const maxHops = params.maxHops ?? 8;
  const validator =
    params.platform === 'youtube' ? validateYouTubeUrl : validateTikTokUrl;

  let currentUrl = params.initialUrl;
  const hops: string[] = [];

  for (let hop = 0; hop <= maxHops; hop++) {
    const parsed = validator(currentUrl);
    const { cleanUrl } = stripTrackingParams(parsed, params.platform);
    currentUrl = cleanUrl.toString();
    hops.push(currentUrl);

    const resp = await fetchWithTimeout(
      currentUrl,
      {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': params.userAgent,
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          ...(params.extraHeaders || {}),
        },
      },
      10000
    );

    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      // Consume body to avoid dangling sockets
      await resp.text().catch(() => '');
      if (!location) {
        return { finalUrl: currentUrl, hops, html: '' };
      }
      const nextResolved = new URL(location, currentUrl);
      validator(nextResolved.toString());
      const cleanedNext = stripTrackingParams(nextResolved, params.platform);
      currentUrl = cleanedNext.cleanUrl.toString();
      continue;
    }

    const html = await resp.text().catch(() => '');
    return { finalUrl: currentUrl, hops, html };
  }

  return { finalUrl: currentUrl, hops, html: '' };
}

function extractTikTokIdFromUrlString(urlStr: string): string | null {
  const normalized = decodeHtmlEntities(urlStr);
  const keywords = new Set(activeRuntimeConfig.tiktokPathKeywords);
  try {
    const u = new URL(normalized);
    const segments = u.pathname.split('/').filter(Boolean);
    for (let i = 0; i < segments.length - 1; i++) {
      if (keywords.has(segments[i].toLowerCase()) && /^\d{10,25}$/.test(segments[i + 1])) {
        return segments[i + 1];
      }
    }
    const qId =
      u.searchParams.get('item_id') ||
      u.searchParams.get('share_item_id') ||
      u.searchParams.get('aweme_id');
    if (qId && /^\d{10,25}$/.test(qId)) return qId;
  } catch {
    // Fallback segment scan for non-full-URL fragments
    const segments = normalized.split(/[/?#]+/).filter(Boolean);
    for (let i = 0; i < segments.length - 1; i++) {
      if (keywords.has(segments[i].toLowerCase()) && /^\d{10,25}$/.test(segments[i + 1])) {
        return segments[i + 1];
      }
    }
  }
  return null;
}

function extractTikTokMetadataFromHtml(html: string): {
  videoId: string | null;
  canonicalUrl: string | null;
  title: string | null;
} {
  if (!html) return { videoId: null, canonicalUrl: null, title: null };

  const canonicalMatch =
    html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ||
    html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i);
  const ogUrlMatch =
    html.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:url["']/i);
  const appUrlMatch =
    html.match(/<meta[^>]+property=["']al:(?:ios|android):url["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']al:(?:ios|android):url["']/i);
  const jsonLdUrls = extractSchemaOrgJsonLdUrls(html);

  const canonicalUrl = canonicalMatch
    ? decodeHtmlEntities(canonicalMatch[1])
    : ogUrlMatch
    ? decodeHtmlEntities(ogUrlMatch[1])
    : jsonLdUrls[0]
    ? decodeHtmlEntities(jsonLdUrls[0])
    : null;

  const candidateUrls = [
    canonicalMatch?.[1],
    ogUrlMatch?.[1],
    appUrlMatch?.[1],
    ...jsonLdUrls,
  ].filter(Boolean) as string[];

  for (const cand of candidateUrls) {
    const id = extractTikTokIdFromUrlString(cand);
    if (id) {
      const titleMatch =
        html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
      return {
        videoId: id,
        canonicalUrl,
        title: titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : null,
      };
    }
  }

  const regexPatterns = [
    /https?:\\?\/\\?\/[^"'\s<>]*tiktok\.com[^"'\s<>]*\/(?:video|photo)\/(\d{10,25})/i,
    /"itemId"\s*:\s*"(\d{10,25})"/i,
    /"aweme_id"\s*:\s*"(\d{10,25})"/i,
    /"video"\s*:\s*\{\s*"id"\s*:\s*"(\d{10,25})"/i,
    /"id"\s*:\s*"(\d{15,22})"/,
    /aweme\/detail\/(\d{10,25})/i,
    /snssdk\d+:\/\/aweme\/detail\/(\d{10,25})/i,
  ];

  for (const re of regexPatterns) {
    const m = html.match(re);
    if (m?.[1]) {
      const titleMatch =
        html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
      return {
        videoId: m[1],
        canonicalUrl,
        title: titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : null,
      };
    }
  }

  return { videoId: null, canonicalUrl, title: null };
}

async function resolveTikTokTarget(urlOrId: string): Promise<{
  videoId: string | null;
  canonicalUrl: string | null;
  title: string | null;
  strippedParams: string[];
  trace: string[];
}> {
  const trace: string[] = [];
  const candidate = extractCandidateUrlOrId(urlOrId);
  if (/^\d{8,25}$/.test(candidate)) {
    trace.push(`Direct numeric TikTok Video ID (${candidate})`);
    return {
      videoId: candidate,
      canonicalUrl: `https://www.tiktok.com/@tiktok/video/${candidate}`,
      title: null,
      strippedParams: [],
      trace,
    };
  }

  const rawUrl = /^https?:\/\//i.test(candidate)
    ? candidate
    : `https://${candidate}`;
  const validated = validateTikTokUrl(rawUrl);
  const { cleanUrl, strippedParams } = stripTrackingParams(validated, 'tiktok');
  if (strippedParams.length > 0) {
    trace.push(`Stripped ${strippedParams.length} TikTok share tracker(s)`);
  }

  const directId = extractTikTokIdFromUrlString(cleanUrl.toString());
  if (directId) {
    trace.push(`Direct TikTok URL ID (${directId})`);
    return {
      videoId: directId,
      canonicalUrl: cleanUrl.toString(),
      title: null,
      strippedParams,
      trace,
    };
  }

  const profileMap: Record<string, { id: string; name: string; ua: string }> = {
    'tiktok:mobile': {
      id: 'tiktok:mobile',
      name: 'Mobile Safari',
      ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    },
    'tiktok:crawler': {
      id: 'tiktok:crawler',
      name: 'Crawler Meta',
      ua: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    },
    'tiktok:desktop': {
      id: 'tiktok:desktop',
      name: 'Desktop Chrome',
      ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    },
  };
  const rankedKeys = rankStrategiesByHealth('tiktok', [
    'tiktok:mobile',
    'tiktok:crawler',
    'tiktok:desktop',
  ]);
  const userAgents = rankedKeys.map((k) => profileMap[k]);

  let lastResolvedUrl = cleanUrl.toString();
  let lastTitle: string | null = null;

  for (const profile of userAgents) {
    try {
      const result = await safeFollowRedirects({
        initialUrl: cleanUrl.toString(),
        platform: 'tiktok',
        userAgent: profile.ua,
      });

      lastResolvedUrl = result.finalUrl || lastResolvedUrl;

      for (const hopUrl of result.hops) {
        const hopId = extractTikTokIdFromUrlString(hopUrl);
        if (hopId) {
          recordExtractorOutcome(profile.id, 'tiktok', true);
          trace.push(
            `Unwrapped ${result.hops.length} hop(s) via ${profile.name} -> Video ${hopId}`
          );
          return {
            videoId: hopId,
            canonicalUrl: hopUrl,
            title: null,
            strippedParams,
            trace,
          };
        }
      }

      const htmlMeta = extractTikTokMetadataFromHtml(result.html);
      if (htmlMeta.title) lastTitle = htmlMeta.title;
      if (htmlMeta.videoId) {
        recordExtractorOutcome(profile.id, 'tiktok', true);
        trace.push(
          `Extracted ID ${htmlMeta.videoId} from ${profile.name} page metadata`
        );
        return {
          videoId: htmlMeta.videoId,
          canonicalUrl: htmlMeta.canonicalUrl || result.finalUrl,
          title: htmlMeta.title,
          strippedParams,
          trace,
        };
      }

      // If canonical/og:url pointed to a new TikTok link without ID yet, unwrap one extra pass
      if (
        htmlMeta.canonicalUrl &&
        htmlMeta.canonicalUrl !== result.finalUrl
      ) {
        try {
          validateTikTokUrl(htmlMeta.canonicalUrl);
          const secondPass = await safeFollowRedirects({
            initialUrl: htmlMeta.canonicalUrl,
            platform: 'tiktok',
            userAgent: profile.ua,
            maxHops: 4,
          });
          const secondId =
            extractTikTokIdFromUrlString(secondPass.finalUrl) ||
            extractTikTokMetadataFromHtml(secondPass.html).videoId;
          if (secondId) {
            recordExtractorOutcome(profile.id, 'tiktok', true);
            trace.push(`Resolved via canonical URL redirect -> ${secondId}`);
            return {
              videoId: secondId,
              canonicalUrl: secondPass.finalUrl,
              title: htmlMeta.title,
              strippedParams,
              trace,
            };
          }
        } catch {
          // Skip invalid canonical target
        }
      }
      recordExtractorOutcome(profile.id, 'tiktok', false, 'No ID found in HTML/hops');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'timeout';
      recordExtractorOutcome(profile.id, 'tiktok', false, msg);
      trace.push(`${profile.name} attempt note: ${msg.slice(0, 60)}`);
    }
  }

  // Final Failsafe: TikTok Official oEmbed API
  const oembedCandidates = Array.from(
    new Set([cleanUrl.toString(), lastResolvedUrl])
  );
  for (const target of oembedCandidates) {
    try {
      const oembedResp = await fetchWithTimeout(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(target)}`,
        {
          headers: {
            'User-Agent': profileMap['tiktok:desktop'].ua,
            Accept: 'application/json',
          },
        },
        8000
      );
      if (oembedResp.ok) {
        const oembed = (await oembedResp.json()) as {
          embed_product_id?: string;
          html?: string;
          title?: string;
          author_unique_id?: string;
        };
        const htmlVid = oembed.html?.match(/data-video-id=["'](\d{10,25})["']/i)?.[1];
        const productVid =
          oembed.embed_product_id && /^\d{10,25}$/.test(oembed.embed_product_id)
            ? oembed.embed_product_id
            : null;
        const resolvedId = productVid || htmlVid || null;
        if (resolvedId) {
          recordExtractorOutcome('tiktok:oembed', 'tiktok', true);
          trace.push(`Resolved via TikTok oEmbed failsafe -> ${resolvedId}`);
          return {
            videoId: resolvedId,
            canonicalUrl: target,
            title: oembed.title || lastTitle,
            strippedParams,
            trace,
          };
        }
      }
      recordExtractorOutcome('tiktok:oembed', 'tiktok', false, `HTTP ${oembedResp.status}`);
    } catch (err) {
      recordExtractorOutcome(
        'tiktok:oembed',
        'tiktok',
        false,
        err instanceof Error ? err.message : 'oEmbed error'
      );
    }
  }

  trace.push('Exhausted redirect unwrapper, HTML parser & TikTok oEmbed');
  return {
    videoId: null,
    canonicalUrl: lastResolvedUrl,
    title: lastTitle,
    strippedParams,
    trace,
  };
}

function extractCommentsFromTikTokHtml(html: string, videoId: string): CommentItem[] {
  if (!html) return [];
  const extracted: CommentItem[] = [];
  const seen = new Set<string>();
  const re =
    /"cid"\s*:\s*"(\d+)"[^}]{0,350}?"text"\s*:\s*"((?:[^"\\]|\\.)+)"/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null && extracted.length < 40) {
    const cid = match[1];
    try {
      const text = JSON.parse(`"${match[2]}"`) as string;
      const cleaned = text.replace(/\s+/g, ' ').trim();
      if (!cleaned || seen.has(cid)) continue;
      seen.add(cid);
      extracted.push({
        id: cid || `${videoId}_html_${extracted.length + 1}`,
        type: 'Comment',
        user: `tiktok_user_${extracted.length + 1}`,
        text: cleaned,
        replyCount: 0,
        platform: 'tiktok',
      });
    } catch {
      // Skip malformed string
    }
  }
  return extracted;
}

const MAX_REPLIES_PER_HEAD = 10;

interface TikTokRawReply {
  cid?: string;
  text?: string;
  digg_count?: number;
  reply_id?: string;
  reply_to_reply_id?: string;
  user?: { unique_id?: string; nickname?: string };
}

async function fetchTikTokDirectReplies(params: {
  commentAid: string;
  videoId: string;
  parentId: string;
  parentUser: string;
  inlineReplies?: TikTokRawReply[];
  headers: Record<string, string>;
  limit: number;
}): Promise<CommentItem[]> {
  const cap = Math.min(MAX_REPLIES_PER_HEAD, Math.max(0, params.limit));
  if (cap <= 0) return [];

  const collected: CommentItem[] = [];
  const seenReplyIds = new Set<string>([params.parentId]);

  const pushIfDirectReply = (r: TikTokRawReply) => {
    if (collected.length >= cap) return;
    if (!r.text) return;
    const rid = String(r.cid || `${params.parentId}_r_${collected.length + 1}`);
    if (seenReplyIds.has(rid)) return;
    // Keep only direct replies to the head comment (exclude nested replies-to-replies)
    const targetReplyId = r.reply_to_reply_id ? String(r.reply_to_reply_id) : '0';
    if (targetReplyId !== '0' && targetReplyId !== params.parentId) return;

    const cleaned = r.text.replace(/\s+/g, ' ').trim();
    if (!cleaned) return;
    seenReplyIds.add(rid);
    collected.push({
      id: rid,
      type: 'Reply',
      parentId: params.parentId,
      parentUser: params.parentUser,
      user: r.user?.unique_id || r.user?.nickname || 'tiktok_user',
      text: cleaned,
      replyCount: 0,
      likes: Number(r.digg_count ?? 0),
      platform: 'tiktok',
    });
  };

  try {
    const replyUrl = `https://www.tiktok.com/api/comment/list/reply/?aid=${encodeURIComponent(
      params.commentAid
    )}&app_language=en&item_id=${encodeURIComponent(
      params.videoId
    )}&comment_id=${encodeURIComponent(params.parentId)}&count=15&cursor=0`;
    const resp = await fetchWithTimeout(replyUrl, { headers: params.headers }, 6500);
    if (resp.ok) {
      const raw = await resp.text();
      const parsed = JSON.parse(raw) as { comments?: TikTokRawReply[] };
      const list = Array.isArray(parsed.comments) ? parsed.comments : [];
      for (const r of list) {
        pushIfDirectReply(r);
      }
    }
  } catch {
    // Non-fatal: fall back to inline replies if present
  }

  if (collected.length === 0 && Array.isArray(params.inlineReplies)) {
    for (const r of params.inlineReplies) {
      pushIfDirectReply(r);
    }
  }

  return collected;
}

async function extractTikTokCommentsWithFailsafes(params: {
  urlOrId: string;
  maxComments: number;
}): Promise<{
  platform: 'tiktok';
  videoId: string;
  canonicalUrl: string;
  title: string | null;
  strippedParams: string[];
  resolutionTrace: string[];
  comments: CommentItem[];
}> {
  const resolved = await resolveTikTokTarget(params.urlOrId);
  if (!resolved.videoId) {
    throw new Error(
      `Could not resolve a valid TikTok Video ID from that link (${resolved.trace.slice(-2).join(' · ')}). Try opening the short link in a browser and pasting the full /video/... URL or numeric ID.`
    );
  }

  const videoId = resolved.videoId;
  const canonicalUrl =
    resolved.canonicalUrl || `https://www.tiktok.com/@tiktok/video/${videoId}`;
  const maxBatches = Math.ceil(params.maxComments / 30);

  const apiProfileMap: Record<string, { id: string; name: string; headers: Record<string, string> }> = {
    'tiktok:mobile': {
      id: 'tiktok:mobile',
      name: 'Android Mobile API',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Android 10; Mobile; rv:109.0)',
        Accept: 'application/json, text/plain, */*',
        Referer: 'https://www.tiktok.com/',
      },
    },
    'tiktok:desktop': {
      id: 'tiktok:desktop',
      name: 'Desktop Web API',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: canonicalUrl,
      },
    },
  };
  const headerProfiles = rankStrategiesByHealth('tiktok', [
    'tiktok:mobile',
    'tiktok:desktop',
  ]).map((k) => apiProfileMap[k]);

  const comments: CommentItem[] = [];
  const seenIds = new Set<string>();
  let lastUpstreamFailure = '';
  const commentAid = activeRuntimeConfig.tiktokCommentAid || '1988';

  for (const profile of headerProfiles) {
    if (comments.length > 0) break;
    let cursor = 0;
    let hasMore = 1;
    let batches = 0;

    while (hasMore && batches < maxBatches && comments.length < params.maxComments) {
      const endpoint = `https://www.tiktok.com/api/comment/list/?aid=${encodeURIComponent(
        commentAid
      )}&app_language=en&aweme_id=${encodeURIComponent(
        videoId
      )}&count=30&cursor=${cursor}`;

      let resp: Response;
      try {
        resp = await fetchWithTimeout(endpoint, { headers: profile.headers }, 10000);
      } catch (err) {
        lastUpstreamFailure =
          err instanceof Error ? err.message : 'Network timeout';
        break;
      }

      if (!resp.ok) {
        lastUpstreamFailure = `TikTok HTTP ${resp.status}`;
        break;
      }

      const rawText = await resp.text();
      let data: {
        comments?: Array<{
          cid?: string;
          text?: string;
          reply_comment_total?: number;
          digg_count?: number;
          user?: { unique_id?: string; nickname?: string };
          reply_comment?: TikTokRawReply[];
        }>;
        has_more?: number;
        cursor?: number;
      };

      try {
        data = JSON.parse(rawText);
      } catch {
        lastUpstreamFailure = `TikTok returned verification challenge (${profile.name})`;
        break;
      }

      const batch = Array.isArray(data.comments) ? data.comments : [];
      if (batch.length === 0) break;

      const batchHeads: Array<{
        head: CommentItem;
        inlineReplies?: TikTokRawReply[];
      }> = [];

      for (const c of batch) {
        if (!c.text) continue;
        const cid = c.cid || `${videoId}_${comments.length + batchHeads.length + 1}`;
        if (seenIds.has(cid)) continue;
        seenIds.add(cid);
        const head: CommentItem = {
          id: cid,
          type: 'Comment',
          user: c.user?.unique_id || c.user?.nickname || 'tiktok_user',
          text: c.text.replace(/\s+/g, ' ').trim(),
          replyCount: Number(c.reply_comment_total ?? 0),
          likes: Number(c.digg_count ?? 0),
          platform: 'tiktok',
        };
        batchHeads.push({
          head,
          inlineReplies: Array.isArray(c.reply_comment) ? c.reply_comment : undefined,
        });
      }

      const replyTargets = batchHeads.filter(
        (entry) =>
          entry.head.replyCount > 0 ||
          (entry.inlineReplies && entry.inlineReplies.length > 0)
      );

      const repliesByHeadId = new Map<string, CommentItem[]>();
      if (replyTargets.length > 0 && comments.length + batchHeads.length < params.maxComments) {
        await runWithConcurrency(replyTargets, 4, async (entry) => {
          const directReplies = await fetchTikTokDirectReplies({
            commentAid,
            videoId,
            parentId: entry.head.id,
            parentUser: entry.head.user,
            inlineReplies: entry.inlineReplies,
            headers: profile.headers,
            limit: MAX_REPLIES_PER_HEAD,
          });
          repliesByHeadId.set(entry.head.id, directReplies);
        });
      }

      for (const entry of batchHeads) {
        if (comments.length >= params.maxComments) break;
        comments.push(entry.head);
        const directReplies = repliesByHeadId.get(entry.head.id) || [];
        for (const r of directReplies.slice(0, MAX_REPLIES_PER_HEAD)) {
          if (comments.length >= params.maxComments) break;
          if (seenIds.has(r.id)) continue;
          seenIds.add(r.id);
          comments.push(r);
        }
      }

      hasMore = Number(data.has_more ?? 0);
      cursor = Number(data.cursor ?? 0);
      batches += 1;

      if (hasMore && batches < maxBatches && comments.length < params.maxComments) {
        await new Promise((r) => setTimeout(r, params.maxComments > 300 ? 180 : 350));
      }
    }

    if (comments.length > 0) {
      resolved.trace.push(`Fetched ${comments.length} comment(s) & direct replies via ${profile.name}`);
    }
  }

  // Failsafe: Check HTML hydration payload on canonical watch page if API endpoint was blocked
  if (comments.length === 0) {
    try {
      const page = await safeFollowRedirects({
        initialUrl: canonicalUrl,
        platform: 'tiktok',
        userAgent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        maxHops: 3,
      });
      const htmlComments = extractCommentsFromTikTokHtml(page.html, videoId);
      if (htmlComments.length > 0) {
        comments.push(...htmlComments.slice(0, params.maxComments));
        resolved.trace.push(
          `Recovered ${comments.length} comment(s) from TikTok page hydration fallback`
        );
      }
    } catch {
      // Ignore fallback page error
    }
  }

  if (comments.length === 0) {
    const err = new Error(
      lastUpstreamFailure
        ? `${lastUpstreamFailure} on the cloud server. Video ID ${videoId} was resolved cleanly—use "Import CSV / Paste Text" or "Load Kenyan Sample" while TikTok restricts cloud scraping.`
        : `No public comments were returned for TikTok Video ${videoId} (comments may be disabled or rate-limited).`
    ) as Error & { statusCode?: number; code?: string; videoId?: string };
    err.statusCode = lastUpstreamFailure ? 502 : 404;
    err.code = lastUpstreamFailure ? 'TIKTOK_BLOCKED' : 'NO_COMMENTS';
    err.videoId = videoId;
    throw err;
  }

  return {
    platform: 'tiktok',
    videoId,
    canonicalUrl,
    title: resolved.title,
    strippedParams: resolved.strippedParams,
    resolutionTrace: resolved.trace,
    comments,
  };
}

// ---------------------------------------------------------------------------
// YouTube Strict si= Stripping + Multi-Failsafe InnerTube / Data API Extractor
// ---------------------------------------------------------------------------

function extractYouTubeIdFromUrlObject(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be') {
    const seg = segments[0];
    if (seg && /^[A-Za-z0-9_-]{11}$/.test(seg)) return seg;
  }
  const v = parsed.searchParams.get('v');
  if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;

  const keywords = new Set(activeRuntimeConfig.youtubePathKeywords);
  if (segments.length >= 2 && keywords.has(segments[0].toLowerCase())) {
    if (/^[A-Za-z0-9_-]{11}$/.test(segments[1])) {
      return segments[1];
    }
  }
  return null;
}

async function resolveYouTubeTarget(urlOrId: string): Promise<{
  videoId: string | null;
  canonicalUrl: string | null;
  strippedParams: string[];
  trace: string[];
}> {
  const trace: string[] = [];
  const candidate = extractCandidateUrlOrId(urlOrId);

  if (/^[A-Za-z0-9_-]{11}$/.test(candidate)) {
    const canonical = `https://www.youtube.com/watch?v=${candidate}`;
    trace.push(`Direct YouTube Video ID (${candidate})`);
    return {
      videoId: candidate,
      canonicalUrl: canonical,
      strippedParams: [],
      trace,
    };
  }

  const rawUrl = /^https?:\/\//i.test(candidate)
    ? candidate
    : `https://${candidate}`;
  let parsed = validateYouTubeUrl(rawUrl);
  const allStripped = new Set<string>();

  // Unwrap attribution_link wrapper safely
  if (parsed.pathname.includes('/attribution_link')) {
    const { strippedParams: outerStripped } = stripTrackingParams(parsed, 'youtube');
    outerStripped.forEach((p) => allStripped.add(p));
    const innerU = parsed.searchParams.get('u');
    if (innerU) {
      const innerResolved = new URL(innerU, 'https://www.youtube.com');
      validateYouTubeUrl(innerResolved.toString());
      parsed = innerResolved;
      trace.push('Unwrapped YouTube attribution_link');
    }
  }

  // CRITICAL: Strip si= and all share-tracking parameters BEFORE any outbound YouTube request
  const { cleanUrl, strippedParams } = stripTrackingParams(parsed, 'youtube');
  strippedParams.forEach((p) => allStripped.add(p));
  if (allStripped.size > 0) {
    trace.push(
      `Stripped tracking param(s) [${Array.from(allStripped).join(', ')}] before requesting YouTube`
    );
  }

  const directId = extractYouTubeIdFromUrlObject(cleanUrl);
  if (directId) {
    const canonical = `https://www.youtube.com/watch?v=${directId}`;
    trace.push(`Canonicalized to watch?v=${directId} (no share params)`);
    return {
      videoId: directId,
      canonicalUrl: canonical,
      strippedParams: Array.from(allStripped),
      trace,
    };
  }

  // Short / clip / unusual YouTube URL resolution AFTER stripping si=
  try {
    const unwrapped = await safeFollowRedirects({
      initialUrl: cleanUrl.toString(),
      platform: 'youtube',
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      extraHeaders: {
        Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+417; PREF=hl=en&gl=KE',
      },
      maxHops: 6,
    });

    for (const hopUrl of unwrapped.hops) {
      try {
        const hopParsed = validateYouTubeUrl(hopUrl);
        const hopId = extractYouTubeIdFromUrlObject(hopParsed);
        if (hopId) {
          trace.push(`Resolved YouTube redirect -> ${hopId}`);
          return {
            videoId: hopId,
            canonicalUrl: `https://www.youtube.com/watch?v=${hopId}`,
            strippedParams: Array.from(allStripped),
            trace,
          };
        }
      } catch {
        // Ignore invalid hop
      }
    }

    const canonicalMatch =
      unwrapped.html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ||
      unwrapped.html.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i);
    const jsonLdCandidates = extractSchemaOrgJsonLdUrls(unwrapped.html);
    const candidateCanUrls = [
      canonicalMatch?.[1] ? decodeHtmlEntities(canonicalMatch[1]) : null,
      ...jsonLdCandidates.map((u) => decodeHtmlEntities(u)),
    ].filter(Boolean) as string[];

    for (const cand of candidateCanUrls) {
      try {
        const canParsed = new URL(cand);
        const canId = extractYouTubeIdFromUrlObject(canParsed);
        if (canId) {
          trace.push(`Resolved via YouTube canonical/Schema.org metadata -> ${canId}`);
          return {
            videoId: canId,
            canonicalUrl: `https://www.youtube.com/watch?v=${canId}`,
            strippedParams: Array.from(allStripped),
            trace,
          };
        }
      } catch {
        // Ignore malformed canonical candidate
      }
    }

    const htmlVidMatch = unwrapped.html.match(/"videoId"\s*:\s*"([A-Za-z0-9_-]{11})"/);
    if (htmlVidMatch?.[1]) {
      trace.push(`Resolved via YouTube page payload -> ${htmlVidMatch[1]}`);
      return {
        videoId: htmlVidMatch[1],
        canonicalUrl: `https://www.youtube.com/watch?v=${htmlVidMatch[1]}`,
        strippedParams: Array.from(allStripped),
        trace,
      };
    }
  } catch (err) {
    trace.push(
      `YouTube redirect lookup failed: ${err instanceof Error ? err.message.slice(0, 70) : 'error'}`
    );
  }

  return {
    videoId: null,
    canonicalUrl: cleanUrl.toString(),
    strippedParams: Array.from(allStripped),
    trace,
  };
}

function extractBalancedJsonFromHtml(html: string, markerRegex: RegExp): unknown | null {
  const match = markerRegex.exec(html);
  if (!match) return null;
  let startIdx = html.indexOf('{', match.index);
  if (startIdx < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startIdx; i < html.length && i - startIdx < 4_000_000; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(startIdx, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function parseCompactCount(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const s = String(raw ?? '').trim().toUpperCase().replace(/,/g, '');
  if (!s) return 0;
  const num = parseFloat(s);
  if (!Number.isFinite(num)) return 0;
  if (s.endsWith('K')) return Math.round(num * 1000);
  if (s.endsWith('M')) return Math.round(num * 1_000_000);
  if (s.endsWith('B')) return Math.round(num * 1_000_000_000);
  return Math.round(num);
}

function textFromYouTubeRuns(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const obj = node as { simpleText?: unknown; content?: unknown; runs?: Array<{ text?: unknown }> };
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (typeof obj.content === 'string') return obj.content;
  if (Array.isArray(obj.runs)) {
    return obj.runs.map((r) => String(r?.text ?? '')).join('');
  }
  return '';
}

function collectYouTubeContinuationTokens(root: unknown): {
  tokens: string[];
  commentsDisabled: boolean;
} {
  const tokens: string[] = [];
  const seen = new Set<string>();
  let commentsDisabled = false;

  const visit = (node: unknown, inCommentsContext: boolean, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 22) return;
    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item, inCommentsContext, depth + 1);
      }
      return;
    }

    const obj = node as Record<string, unknown>;
    const panelId = String(
      obj.panelIdentifier ?? obj.sectionIdentifier ?? obj.targetId ?? ''
    ).toLowerCase();
    const isCommentSection =
      inCommentsContext ||
      panelId.includes('comment') ||
      'commentsEntryPointHeaderRenderer' in obj ||
      'commentsHeaderRenderer' in obj;

    const msgText = textFromYouTubeRuns(obj.text || obj.message).toLowerCase();
    if (msgText.includes('comments are turned off')) {
      commentsDisabled = true;
    }

    // Extract continuation token when inside comments context OR inside itemSectionRenderer targeting comments
    if (isCommentSection) {
      const cmd = obj.continuationCommand as { token?: unknown } | undefined;
      if (cmd && typeof cmd.token === 'string' && cmd.token.length > 16 && !seen.has(cmd.token)) {
        seen.add(cmd.token);
        tokens.push(cmd.token);
      }
      const nextCont = obj.nextContinuationData as { continuation?: unknown } | undefined;
      if (
        nextCont &&
        typeof nextCont.continuation === 'string' &&
        nextCont.continuation.length > 16 &&
        !seen.has(nextCont.continuation)
      ) {
        seen.add(nextCont.continuation);
        tokens.push(nextCont.continuation);
      }
    }

    for (const [k, v] of Object.entries(obj)) {
      const childContext =
        isCommentSection ||
        k.toLowerCase().includes('comment') ||
        k === 'engagementPanels';
      visit(v, childContext, depth + 1);
    }
  };

  visit(root, false, 0);
  return { tokens, commentsDisabled };
}

function indexYouTubeCommentEntities(
  payload: Record<string, unknown>,
  videoId: string
): {
  byKey: Map<string, CommentItem>;
  byId: Map<string, CommentItem>;
  ordered: CommentItem[];
} {
  const mutations = (
    (payload.frameworkUpdates as Record<string, unknown> | undefined)
      ?.entityBatchUpdate as Record<string, unknown> | undefined
  )?.mutations as Array<Record<string, unknown>> | undefined;

  const byKey = new Map<string, CommentItem>();
  const byId = new Map<string, CommentItem>();
  const ordered: CommentItem[] = [];

  if (Array.isArray(mutations)) {
    for (const m of mutations) {
      const entityKey = typeof m.entityKey === 'string' ? m.entityKey : '';
      const pl = (m.payload as Record<string, unknown> | undefined)
        ?.commentEntityPayload as Record<string, unknown> | undefined;
      if (!pl) continue;

      const props = (pl.properties || {}) as Record<string, unknown>;
      const contentObj = (props.content || {}) as Record<string, unknown>;
      const rawText = String(contentObj.content ?? '').replace(/\s+/g, ' ').trim();
      if (!rawText) continue;

      const author = (pl.author || {}) as Record<string, unknown>;
      const rawHandle = String(
        author.handle || author.displayName || 'youtube_user'
      )
        .replace(/^@/, '')
        .trim();

      const toolbar = (pl.toolbar || {}) as Record<string, unknown>;
      const likes = parseCompactCount(
        toolbar.likeCountNotliked || toolbar.likeCountLiked || 0
      );
      const replyCount = parseCompactCount(toolbar.replyCount || 0);
      const commentId = String(
        props.commentId || entityKey || `${videoId}_${ordered.length + 1}`
      );

      const item: CommentItem = {
        id: commentId,
        type: 'Comment',
        user: rawHandle || 'youtube_user',
        text: rawText,
        replyCount,
        likes,
        platform: 'youtube',
      };
      if (entityKey) byKey.set(entityKey, item);
      byId.set(commentId, item);
      ordered.push(item);
    }
  }

  return { byKey, byId, ordered };
}

function resolveYouTubeItemFromNode(
  node: Record<string, unknown>,
  entities: { byKey: Map<string, CommentItem>; byId: Map<string, CommentItem> },
  videoId: string,
  fallbackSuffix: number
): CommentItem | null {
  const cvm =
    (node.commentViewModel as Record<string, unknown> | undefined)?.commentViewModel
      ? ((node.commentViewModel as Record<string, unknown>).commentViewModel as Record<string, unknown>)
      : (node.commentViewModel as Record<string, unknown> | undefined);

  if (cvm) {
    const key = typeof cvm.commentKey === 'string' ? cvm.commentKey : '';
    const cid = typeof cvm.commentId === 'string' ? cvm.commentId : '';
    const matched = (key && entities.byKey.get(key)) || (cid && entities.byId.get(cid));
    if (matched) return { ...matched };
  }

  const legacy =
    ((node.comment as Record<string, unknown> | undefined)?.commentRenderer as
      | Record<string, unknown>
      | undefined) ||
    (node.commentRenderer as Record<string, unknown> | undefined);

  if (legacy) {
    const text = textFromYouTubeRuns(legacy.contentText).replace(/\s+/g, ' ').trim();
    if (!text) return null;
    const cid = String(legacy.commentId || `${videoId}_leg_${fallbackSuffix}`);
    const user =
      textFromYouTubeRuns(legacy.authorText).replace(/^@/, '').trim() || 'youtube_user';
    return {
      id: cid,
      type: 'Comment',
      user,
      text,
      replyCount: parseCompactCount(legacy.replyCount || 0),
      likes: parseCompactCount(textFromYouTubeRuns(legacy.voteCount) || 0),
      platform: 'youtube',
    };
  }

  return null;
}

function parseYouTubeReplyItemsPayload(
  payload: Record<string, unknown>,
  videoId: string,
  parentId: string,
  parentUser: string
): CommentItem[] {
  const entities = indexYouTubeCommentEntities(payload, videoId);
  const replies: CommentItem[] = [];
  const seen = new Set<string>([parentId]);

  const pushDirectReply = (candidate: CommentItem | null) => {
    if (!candidate || replies.length >= MAX_REPLIES_PER_HEAD) return;
    if (seen.has(candidate.id)) return;
    seen.add(candidate.id);
    replies.push({
      ...candidate,
      type: 'Reply',
      parentId,
      parentUser,
      replyCount: 0,
    });
  };

  const endpoints = Array.isArray(payload.onResponseReceivedEndpoints)
    ? (payload.onResponseReceivedEndpoints as Array<Record<string, unknown>>)
    : [];

  for (const ep of endpoints) {
    const lists = [
      (ep.appendContinuationItemsAction as { continuationItems?: unknown[] } | undefined)
        ?.continuationItems,
      (ep.reloadContinuationItemsCommand as { continuationItems?: unknown[] } | undefined)
        ?.continuationItems,
    ];
    for (const items of lists) {
      if (!Array.isArray(items)) continue;
      for (const rawItem of items) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const itemObj = rawItem as Record<string, unknown>;
        if (itemObj.continuationItemRenderer) continue;
        pushDirectReply(
          resolveYouTubeItemFromNode(itemObj, entities, videoId, replies.length + 1)
        );
      }
    }
  }

  if (replies.length === 0 && entities.ordered.length > 0) {
    for (const item of entities.ordered) {
      pushDirectReply(item);
    }
  }

  return replies;
}

function parseYouTubeNextCommentsPayload(
  payload: Record<string, unknown>,
  videoId: string
): {
  comments: CommentItem[];
  nextTokens: string[];
  inlineRepliesByHeadId: Map<string, CommentItem[]>;
  replyTokenByHeadId: Map<string, string>;
} {
  const comments: CommentItem[] = [];
  const seenIds = new Set<string>();
  const nextTokens: string[] = [];
  const seenTokens = new Set<string>();
  const inlineRepliesByHeadId = new Map<string, CommentItem[]>();
  const replyTokenByHeadId = new Map<string, string>();

  const entities = indexYouTubeCommentEntities(payload, videoId);

  const endpoints = Array.isArray(payload.onResponseReceivedEndpoints)
    ? (payload.onResponseReceivedEndpoints as Array<Record<string, unknown>>)
    : [];

  const collectFromContinuationItems = (items: unknown[]) => {
    for (const rawItem of items) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const itemObj = rawItem as Record<string, unknown>;

      // Next page token
      const contRenderer = itemObj.continuationItemRenderer as
        | Record<string, unknown>
        | undefined;
      if (contRenderer) {
        const token = (
          (contRenderer.continuationEndpoint as Record<string, unknown> | undefined)
            ?.continuationCommand as Record<string, unknown> | undefined
        )?.token;
        if (typeof token === 'string' && token.length > 16 && !seenTokens.has(token)) {
          seenTokens.add(token);
          nextTokens.push(token);
        }
      }

      const thread = itemObj.commentThreadRenderer as
        | Record<string, unknown>
        | undefined;
      if (!thread) continue;

      const head = resolveYouTubeItemFromNode(
        thread,
        entities,
        videoId,
        comments.length + 1
      );
      if (!head || seenIds.has(head.id)) continue;
      seenIds.add(head.id);
      comments.push(head);

      // Inspect direct replies & reply continuation inside commentRepliesRenderer
      const repliesRenderer = (
        thread.replies as Record<string, unknown> | undefined
      )?.commentRepliesRenderer as Record<string, unknown> | undefined;

      if (repliesRenderer) {
        const replyContents = Array.isArray(repliesRenderer.contents)
          ? (repliesRenderer.contents as unknown[])
          : [];
        const inlineList: CommentItem[] = [];
        const seenReply = new Set<string>([head.id]);

        for (const rc of replyContents) {
          if (!rc || typeof rc !== 'object') continue;
          const rcObj = rc as Record<string, unknown>;
          const replyCont = rcObj.continuationItemRenderer as
            | Record<string, unknown>
            | undefined;
          if (replyCont) {
            const rToken = (
              (
                (replyCont.continuationEndpoint as Record<string, unknown> | undefined)
                  ?.continuationCommand as Record<string, unknown> | undefined
              )?.token ||
              (
                (
                  (
                    (replyCont.button as Record<string, unknown> | undefined)
                      ?.buttonRenderer as Record<string, unknown> | undefined
                  )?.command as Record<string, unknown> | undefined
                )?.continuationCommand as Record<string, unknown> | undefined
              )?.token
            );
            if (typeof rToken === 'string' && rToken.length > 16 && !replyTokenByHeadId.has(head.id)) {
              replyTokenByHeadId.set(head.id, rToken);
            }
            continue;
          }

          if (inlineList.length < MAX_REPLIES_PER_HEAD) {
            const inlineReply = resolveYouTubeItemFromNode(
              rcObj,
              entities,
              videoId,
              inlineList.length + 1
            );
            if (inlineReply && !seenReply.has(inlineReply.id)) {
              seenReply.add(inlineReply.id);
              inlineList.push({
                ...inlineReply,
                type: 'Reply',
                parentId: head.id,
                parentUser: head.user,
                replyCount: 0,
              });
            }
          }
        }

        if (inlineList.length > 0) {
          inlineRepliesByHeadId.set(head.id, inlineList);
        }

        const viewRepliesToken = (
          (
            (
              (repliesRenderer.viewReplies as Record<string, unknown> | undefined)
                ?.buttonRenderer as Record<string, unknown> | undefined
            )?.command as Record<string, unknown> | undefined
          )?.continuationCommand as Record<string, unknown> | undefined
        )?.token;
        if (
          typeof viewRepliesToken === 'string' &&
          viewRepliesToken.length > 16 &&
          !replyTokenByHeadId.has(head.id)
        ) {
          replyTokenByHeadId.set(head.id, viewRepliesToken);
        }
      }
    }
  };

  for (const ep of endpoints) {
    const reload = ep.reloadContinuationItemsCommand as
      | { continuationItems?: unknown[] }
      | undefined;
    if (Array.isArray(reload?.continuationItems)) {
      collectFromContinuationItems(reload.continuationItems);
    }
    const append = ep.appendContinuationItemsAction as
      | { continuationItems?: unknown[] }
      | undefined;
    if (Array.isArray(append?.continuationItems)) {
      collectFromContinuationItems(append.continuationItems);
    }
  }

  // Fallback if mutations arrived without ordered viewModel links
  if (comments.length === 0 && entities.ordered.length > 0) {
    for (const item of entities.ordered) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        comments.push(item);
      }
    }
  }

  return { comments, nextTokens, inlineRepliesByHeadId, replyTokenByHeadId };
}

async function extractYouTubeViaDataApi(
  videoId: string,
  maxComments: number,
  apiKey: string
): Promise<{ comments: CommentItem[]; title: string | null }> {
  let title: string | null = null;
  try {
    const metaResp = await fetchWithTimeout(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(
        videoId
      )}&key=${encodeURIComponent(apiKey)}`,
      { headers: { Accept: 'application/json' } },
      8000
    );
    if (metaResp.ok) {
      const metaData = (await metaResp.json()) as {
        items?: Array<{ snippet?: { title?: string } }>;
      };
      title = metaData.items?.[0]?.snippet?.title || null;
    }
  } catch {
    // Non-fatal
  }

  const comments: CommentItem[] = [];
  const seenIds = new Set<string>();
  let pageToken = '';
  let pageCalls = 0;

  while (comments.length < maxComments && pageCalls < 15) {
    pageCalls += 1;
    const url =
      `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet,replies&videoId=${encodeURIComponent(
        videoId
      )}&maxResults=100&order=relevance&textFormat=plainText&key=${encodeURIComponent(
        apiKey
      )}` + (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');

    const resp = await fetchWithTimeout(
      url,
      { headers: { Accept: 'application/json' } },
      10000
    );
    if (!resp.ok) {
      throw new Error(`YouTube Data API returned HTTP ${resp.status}`);
    }
    const data = (await resp.json()) as {
      nextPageToken?: string;
      items?: Array<{
        id?: string;
        snippet?: {
          totalReplyCount?: number;
          topLevelComment?: {
            id?: string;
            snippet?: {
              authorDisplayName?: string;
              textDisplay?: string;
              likeCount?: number;
            };
          };
        };
        replies?: {
          comments?: Array<{
            id?: string;
            snippet?: {
              authorDisplayName?: string;
              textDisplay?: string;
              likeCount?: number;
            };
          }>;
        };
      }>;
    };

    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length === 0) break;

    interface ThreadBundle {
      head: CommentItem;
      replies: CommentItem[];
      needsMoreReplies: boolean;
    }

    const bundles: ThreadBundle[] = [];
    for (const item of items) {
      const top = item.snippet?.topLevelComment?.snippet;
      const text = String(top?.textDisplay || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const headId =
        item.snippet?.topLevelComment?.id ||
        item.id ||
        `${videoId}_yt_${comments.length + bundles.length + 1}`;
      if (seenIds.has(headId)) continue;
      seenIds.add(headId);

      const totalReplyCount = Number(item.snippet?.totalReplyCount ?? 0);
      const headUser =
        String(top?.authorDisplayName || 'youtube_user')
          .replace(/^@/, '')
          .trim() || 'youtube_user';

      const head: CommentItem = {
        id: headId,
        type: 'Comment',
        user: headUser,
        text,
        replyCount: totalReplyCount,
        likes: Number(top?.likeCount ?? 0),
        platform: 'youtube',
      };

      const inlineRaw = Array.isArray(item.replies?.comments)
        ? item.replies.comments
        : [];
      const inlineReplies: CommentItem[] = [];
      for (const r of inlineRaw.slice(0, MAX_REPLIES_PER_HEAD)) {
        const rText = String(r.snippet?.textDisplay || '').replace(/\s+/g, ' ').trim();
        if (!rText) continue;
        const rId = r.id || `${headId}_r_${inlineReplies.length + 1}`;
        inlineReplies.push({
          id: rId,
          type: 'Reply',
          parentId: headId,
          parentUser: headUser,
          user:
            String(r.snippet?.authorDisplayName || 'youtube_user')
              .replace(/^@/, '')
              .trim() || 'youtube_user',
          text: rText,
          replyCount: 0,
          likes: Number(r.snippet?.likeCount ?? 0),
          platform: 'youtube',
        });
      }

      const needsMoreReplies =
        totalReplyCount > inlineReplies.length &&
        inlineReplies.length < MAX_REPLIES_PER_HEAD;

      bundles.push({ head, replies: inlineReplies, needsMoreReplies });
    }

    const replyFetchTargets = bundles.filter((b) => b.needsMoreReplies);
    if (replyFetchTargets.length > 0 && comments.length + bundles.length < maxComments) {
      await runWithConcurrency(replyFetchTargets, 4, async (bundle) => {
        try {
          const rUrl = `https://www.googleapis.com/youtube/v3/comments?part=snippet&parentId=${encodeURIComponent(
            bundle.head.id
          )}&maxResults=${MAX_REPLIES_PER_HEAD}&textFormat=plainText&key=${encodeURIComponent(
            apiKey
          )}`;
          const rResp = await fetchWithTimeout(rUrl, { headers: { Accept: 'application/json' } }, 6500);
          if (!rResp.ok) return;
          const rData = (await rResp.json()) as {
            items?: Array<{
              id?: string;
              snippet?: {
                authorDisplayName?: string;
                textDisplay?: string;
                likeCount?: number;
              };
            }>;
          };
          const list = Array.isArray(rData.items) ? rData.items : [];
          if (list.length === 0) return;
          const fetched: CommentItem[] = [];
          for (const r of list.slice(0, MAX_REPLIES_PER_HEAD)) {
            const rText = String(r.snippet?.textDisplay || '').replace(/\s+/g, ' ').trim();
            if (!rText) continue;
            fetched.push({
              id: r.id || `${bundle.head.id}_r_${fetched.length + 1}`,
              type: 'Reply',
              parentId: bundle.head.id,
              parentUser: bundle.head.user,
              user:
                String(r.snippet?.authorDisplayName || 'youtube_user')
                  .replace(/^@/, '')
                  .trim() || 'youtube_user',
              text: rText,
              replyCount: 0,
              likes: Number(r.snippet?.likeCount ?? 0),
              platform: 'youtube',
            });
          }
          if (fetched.length > bundle.replies.length) {
            bundle.replies = fetched;
          }
        } catch {
          // Keep inline replies if per-thread fetch fails
        }
      });
    }

    for (const bundle of bundles) {
      if (comments.length >= maxComments) break;
      comments.push(bundle.head);
      for (const r of bundle.replies.slice(0, MAX_REPLIES_PER_HEAD)) {
        if (comments.length >= maxComments) break;
        if (seenIds.has(r.id)) continue;
        seenIds.add(r.id);
        comments.push(r);
      }
    }

    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  return { comments, title };
}

async function extractYouTubeViaInnerTube(params: {
  videoId: string;
  maxComments: number;
  hostOrigin: string;
  clientName: 'WEB' | 'MWEB';
  clientHeaderId: string;
  userAgent: string;
}): Promise<{
  comments: CommentItem[];
  title: string | null;
  commentsDisabled: boolean;
}> {
  // Always request sanitized canonical watch URL without si= or any share tracker
  const watchUrl = `${params.hostOrigin}/watch?v=${encodeURIComponent(
    params.videoId
  )}&hl=en&gl=KE`;

  const watchResp = await fetchWithTimeout(
    watchUrl,
    {
      headers: {
        'User-Agent': params.userAgent,
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+417; PREF=hl=en&gl=KE',
      },
    },
    12000
  );

  if (!watchResp.ok) {
    throw new Error(`YouTube watch page returned HTTP ${watchResp.status}`);
  }

  const html = await watchResp.text();
  const apiKeyMatch = html.match(/"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/);
  const clientVerMatch = html.match(
    /"INNERTUBE_CLIENT_VERSION"\s*:\s*"([^"]+)"/
  );
  const visitorMatch = html.match(/"VISITOR_DATA"\s*:\s*"([^"]+)"/);
  const titleMatch =
    html.match(/<meta[^>]+name=["']title["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<title[^>]*>([^<]+)<\/title>/i);

  const title = titleMatch
    ? decodeHtmlEntities(titleMatch[1]).replace(/\s*-\s*YouTube$/i, '').trim()
    : null;

  const innertubeKey = apiKeyMatch?.[1];
  const clientVersion = clientVerMatch?.[1] || '2.20250501.00.00';
  const visitorData = visitorMatch?.[1];

  const initialData =
    extractBalancedJsonFromHtml(html, /(?:var\s+|window\[["'])ytInitialData(?:["']\])?\s*=\s*/) ??
    extractBalancedJsonFromHtml(html, /ytInitialData\s*=\s*/);

  if (!innertubeKey || !initialData) {
    throw new Error('Could not locate YouTube InnerTube page configuration.');
  }

  const { tokens, commentsDisabled } = collectYouTubeContinuationTokens(initialData);
  if (commentsDisabled) {
    return { comments: [], title, commentsDisabled: true };
  }
  if (tokens.length === 0) {
    throw new Error('No YouTube comments continuation token found in page data.');
  }

  const comments: CommentItem[] = [];
  const seenIds = new Set<string>();

  const callNextEndpoint = async (continuation: string, timeoutMs = 11000) => {
    const nextHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': params.userAgent,
      Accept: 'application/json',
      Origin: params.hostOrigin,
      Referer: `${params.hostOrigin}/watch?v=${encodeURIComponent(params.videoId)}`,
      'X-YouTube-Client-Name': params.clientHeaderId,
      'X-YouTube-Client-Version': clientVersion,
      Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+417; PREF=hl=en&gl=KE',
    };
    if (visitorData) {
      nextHeaders['X-Goog-Visitor-Id'] = visitorData;
    }

    const nextResp = await fetchWithTimeout(
      `${params.hostOrigin}/youtubei/v1/next?key=${encodeURIComponent(
        innertubeKey
      )}&prettyPrint=false`,
      {
        method: 'POST',
        headers: nextHeaders,
        body: JSON.stringify({
          context: {
            client: {
              clientName: params.clientName,
              clientVersion,
              hl: 'en',
              gl: 'KE',
              ...(visitorData ? { visitorData } : {}),
            },
          },
          continuation,
        }),
      },
      timeoutMs
    );

    if (!nextResp.ok) return null;
    return (await nextResp.json()) as Record<string, unknown>;
  };

  // Try discovered candidate continuation tokens until one yields real comments
  for (const seedToken of tokens.slice(0, 3)) {
    let nextToken: string | null = seedToken;
    let pageCalls = 0;

    while (nextToken && comments.length < params.maxComments && pageCalls < 65) {
      pageCalls += 1;
      const nextPayload = await callNextEndpoint(nextToken, 11000);
      if (!nextPayload) break;

      const parsed = parseYouTubeNextCommentsPayload(nextPayload, params.videoId);
      const pageHeads: CommentItem[] = [];
      for (const c of parsed.comments) {
        if (seenIds.has(c.id)) continue;
        seenIds.add(c.id);
        pageHeads.push(c);
      }

      const replyTokensToFetch = pageHeads
        .map((head) => ({
          head,
          token: parsed.replyTokenByHeadId.get(head.id) || '',
          inline: parsed.inlineRepliesByHeadId.get(head.id) || [],
        }))
        .filter(
          (entry) =>
            entry.token &&
            entry.inline.length < MAX_REPLIES_PER_HEAD &&
            (entry.head.replyCount > 0 || entry.inline.length === 0)
        );

      const fetchedRepliesMap = new Map<string, CommentItem[]>();
      if (
        replyTokensToFetch.length > 0 &&
        comments.length + pageHeads.length < params.maxComments
      ) {
        await runWithConcurrency(replyTokensToFetch, 4, async (entry) => {
          try {
            const replyPayload = await callNextEndpoint(entry.token, 6500);
            if (!replyPayload) return;
            const directReplies = parseYouTubeReplyItemsPayload(
              replyPayload,
              params.videoId,
              entry.head.id,
              entry.head.user
            );
            if (directReplies.length > 0) {
              fetchedRepliesMap.set(entry.head.id, directReplies);
            }
          } catch {
            // Non-fatal: keep inline replies if any
          }
        });
      }

      for (const head of pageHeads) {
        if (comments.length >= params.maxComments) break;
        comments.push(head);
        const directReplies =
          fetchedRepliesMap.get(head.id) ||
          parsed.inlineRepliesByHeadId.get(head.id) ||
          [];
        for (const r of directReplies.slice(0, MAX_REPLIES_PER_HEAD)) {
          if (comments.length >= params.maxComments) break;
          if (seenIds.has(r.id)) continue;
          seenIds.add(r.id);
          comments.push(r);
        }
      }

      nextToken = parsed.nextTokens[0] || null;
      if (parsed.comments.length === 0) break;
    }

    if (comments.length > 0) break;
  }

  return { comments, title, commentsDisabled: false };
}

async function extractYouTubeCommentsWithFailsafes(params: {
  urlOrId: string;
  maxComments: number;
}): Promise<{
  platform: 'youtube';
  videoId: string;
  canonicalUrl: string;
  title: string | null;
  strippedParams: string[];
  resolutionTrace: string[];
  comments: CommentItem[];
}> {
  const resolved = await resolveYouTubeTarget(params.urlOrId);
  if (!resolved.videoId) {
    throw new Error(
      `Could not extract a valid 11-character YouTube Video ID (${resolved.trace.slice(-2).join(' · ')}). Paste a watch, youtu.be, or Shorts link.`
    );
  }

  const videoId = resolved.videoId;
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  let title: string | null = null;
  const errors: string[] = [];

  loadEnvFiles();
  const ytApiKey = (process.env.YOUTUBE_API_KEY || '').trim();
  const rankedLayers = rankStrategiesByHealth(
    'youtube',
    activeRuntimeConfig.youtubeLayerOrder,
    'youtube:'
  );

  for (const layer of rankedLayers) {
    if (layer === 'data_api') {
      if (!ytApiKey) continue;
      try {
        const apiRes = await extractYouTubeViaDataApi(
          videoId,
          params.maxComments,
          ytApiKey
        );
        if (apiRes.title) title = apiRes.title;
        if (apiRes.comments.length > 0) {
          recordExtractorOutcome('youtube:data_api', 'youtube', true);
          resolved.trace.push(
            `Extracted ${apiRes.comments.length} comment(s) via YouTube Data API v3`
          );
          return {
            platform: 'youtube',
            videoId,
            canonicalUrl,
            title,
            strippedParams: resolved.strippedParams,
            resolutionTrace: resolved.trace,
            comments: apiRes.comments,
          };
        }
        recordExtractorOutcome('youtube:data_api', 'youtube', false, 'Returned 0 comments');
        errors.push('Data API returned 0 comments');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'failed';
        recordExtractorOutcome('youtube:data_api', 'youtube', false, msg);
        errors.push(`Data API: ${msg.slice(0, 70)}`);
      }
      continue;
    }

    const isWeb = layer === 'web_innertube';
    const statKey = isWeb ? 'youtube:web_innertube' : 'youtube:mweb_innertube';
    const layerLabel = isWeb ? 'WEB InnerTube' : 'MWEB InnerTube';
    try {
      const ytRes = await extractYouTubeViaInnerTube({
        videoId,
        maxComments: params.maxComments,
        hostOrigin: isWeb ? 'https://www.youtube.com' : 'https://m.youtube.com',
        clientName: isWeb ? 'WEB' : 'MWEB',
        clientHeaderId: isWeb ? '1' : '2',
        userAgent: isWeb
          ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
          : 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36',
      });
      if (!title && ytRes.title) title = ytRes.title;
      if (ytRes.commentsDisabled) {
        const err = new Error(
          `Comments are turned off on this YouTube video (${videoId}).`
        ) as Error & { statusCode?: number; code?: string };
        err.statusCode = 404;
        err.code = 'COMMENTS_DISABLED';
        throw err;
      }
      if (ytRes.comments.length > 0) {
        recordExtractorOutcome(statKey, 'youtube', true);
        resolved.trace.push(
          `Extracted ${ytRes.comments.length} comment(s) via YouTube ${layerLabel}`
        );
        return {
          platform: 'youtube',
          videoId,
          canonicalUrl,
          title,
          strippedParams: resolved.strippedParams,
          resolutionTrace: resolved.trace,
          comments: ytRes.comments,
        };
      }
      recordExtractorOutcome(statKey, 'youtube', false, 'Returned 0 comments');
      errors.push(`${layerLabel} returned 0 comments`);
    } catch (err) {
      if ((err as { code?: string }).code === 'COMMENTS_DISABLED') {
        throw err;
      }
      const msg = err instanceof Error ? err.message : 'failed';
      recordExtractorOutcome(statKey, 'youtube', false, msg);
      errors.push(`${layerLabel}: ${msg.slice(0, 80)}`);
    }
  }

  // Optional oEmbed title check so error is crisp and informative
  if (!title) {
    try {
      const oe = await fetchWithTimeout(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
        { headers: { Accept: 'application/json' } },
        6000
      );
      if (oe.ok) {
        const oeJson = (await oe.json()) as { title?: string };
        if (oeJson.title) title = oeJson.title;
      }
    } catch {
      // Ignore
    }
  }

  const finalErr = new Error(
    `Could not retrieve public YouTube comments for "${title || videoId}" (${errors.join(' | ')}). Ensure comments are enabled on the video, or paste/import comments directly.`
  ) as Error & { statusCode?: number; code?: string; videoId?: string };
  finalErr.statusCode = 502;
  finalErr.code = 'YOUTUBE_BLOCKED';
  finalErr.videoId = videoId;
  throw finalErr;
}

function detectPlatformFromInput(
  urlOrId: string,
  requestedPlatform: 'auto' | 'tiktok' | 'youtube'
): VideoPlatform {
  if (requestedPlatform === 'tiktok' || requestedPlatform === 'youtube') {
    return requestedPlatform;
  }
  const candidate = extractCandidateUrlOrId(urlOrId);
  if (/^\d{8,25}$/.test(candidate)) return 'tiktok';
  if (/^[A-Za-z0-9_-]{11}$/.test(candidate)) return 'youtube';

  const lower = candidate.toLowerCase();
  if (
    lower.includes('youtube.com') ||
    lower.includes('youtu.be') ||
    lower.includes('youtube-nocookie.com')
  ) {
    return 'youtube';
  }
  if (lower.includes('tiktok.com') || lower.includes('tiktokv.com')) {
    return 'tiktok';
  }
  throw new Error(
    'Unrecognized link. Paste a TikTok URL/numeric ID or a YouTube URL/11-character Video ID.'
  );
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

  const hasName = /\bNICKSON(?:\s+OKWARO)?\b/i.test(cleaned);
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
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use('/api', (req, res, next) => {
    res.setHeader(
      'Cache-Control',
      'no-store, no-cache, must-revalidate, proxy-revalidate'
    );
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
    res.setHeader('Vary', 'Origin, Accept, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '4mb' }));

  const aiRateLimit = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 15,
    keyPrefix: 'ai',
  });
  const scrapeRateLimit = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 20,
    keyPrefix: 'scrape',
  });
  const mpesaRateLimit = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    maxRequests: 10,
    keyPrefix: 'mpesa',
  });

  app.get('/api/health', (_req, res) => {
    loadEnvFiles();
    const keyMap: Record<AiProviderId, boolean> = {
      groq: Boolean((process.env.GROQ_API_KEY || '').trim()),
      cerebras: Boolean((process.env.CEREBRAS_API_KEY || '').trim()),
      openrouter: Boolean((process.env.OPENROUTER_API_KEY || '').trim()),
      gemini: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    };
    const configuredProviders = activeRuntimeConfig.aiProviderOrder.filter((id) => keyMap[id]);
    return res.json({
      ok: true,
      groqConfigured: keyMap.groq,
      openrouterConfigured: keyMap.openrouter,
      cerebrasConfigured: keyMap.cerebras,
      geminiConfigured: keyMap.gemini,
      youtubeApiConfigured: Boolean((process.env.YOUTUBE_API_KEY || '').trim()),
      configuredProviders,
      aiConfigured: configuredProviders.length > 0,
      primaryProvider: configuredProviders[0] || 'none',
      runtimeConfigVersion: activeRuntimeConfig.configVersion,
      uptimeSec: Math.floor(process.uptime()),
    });
  });

  // 1A. Unified TikTok + YouTube Comment Extractor (Auth + Rate-Limited + Failsafes)
  app.post('/api/comments/extract', requireVerifiedUser, scrapeRateLimit, async (req: AuthenticatedRequest, res) => {
    try {
      await syncRuntimeConfigFromFirestore(req.authBearerToken).catch(() => false);
      const urlOrId = String(req.body?.urlOrId ?? '').trim();
      const requestedPlatform =
        req.body?.platform === 'tiktok' || req.body?.platform === 'youtube'
          ? req.body.platform
          : 'auto';
      const maxComments = Math.min(Math.max(Number(req.body?.maxComments ?? 150), 30), 1100);

      if (!urlOrId) {
        return res.status(400).json({
          error: 'Please enter a TikTok or YouTube video link (short or full) or Video ID.',
        });
      }

      const detectedPlatform = detectPlatformFromInput(urlOrId, requestedPlatform);

      const extracted =
        detectedPlatform === 'youtube'
          ? await extractYouTubeCommentsWithFailsafes({ urlOrId, maxComments })
          : await extractTikTokCommentsWithFailsafes({ urlOrId, maxComments });

      return res.json({
        platform: extracted.platform,
        videoId: extracted.videoId,
        canonicalUrl: extracted.canonicalUrl,
        sanitized: true,
        strippedParams: extracted.strippedParams,
        title: extracted.title,
        count: extracted.comments.length,
        comments: extracted.comments,
        resolutionTrace: extracted.resolutionTrace,
      });
    } catch (err) {
      const typed = err as Error & {
        statusCode?: number;
        code?: string;
        videoId?: string;
      };
      const status =
        typeof typed.statusCode === 'number' && typed.statusCode >= 400
          ? typed.statusCode
          : 400;
      return res.status(status).json({
        code: typed.code || 'EXTRACTION_ERROR',
        videoId: typed.videoId,
        error: typed.message || 'Failed to extract comments from that link.',
      });
    }
  });

  // 1B. Backwards-Compatible TikTok Scrape Route (delegates to upgraded TikTok failsafe engine)
  app.post('/api/tiktok/scrape', requireVerifiedUser, scrapeRateLimit, async (req: AuthenticatedRequest, res) => {
    try {
      await syncRuntimeConfigFromFirestore(req.authBearerToken).catch(() => false);
      const urlOrId = String(req.body?.urlOrId ?? '').trim();
      const maxComments = Math.min(Math.max(Number(req.body?.maxComments ?? 150), 30), 1100);

      if (!urlOrId) {
        return res.status(400).json({ error: 'Please enter a TikTok video URL or numeric Video ID.' });
      }

      const extracted = await extractTikTokCommentsWithFailsafes({
        urlOrId,
        maxComments,
      });

      return res.json({
        platform: extracted.platform,
        videoId: extracted.videoId,
        canonicalUrl: extracted.canonicalUrl,
        strippedParams: extracted.strippedParams,
        title: extracted.title,
        count: extracted.comments.length,
        comments: extracted.comments,
        resolutionTrace: extracted.resolutionTrace,
      });
    } catch (err) {
      const typed = err as Error & {
        statusCode?: number;
        code?: string;
        videoId?: string;
      };
      const status =
        typeof typed.statusCode === 'number' && typed.statusCode >= 400
          ? typed.statusCode
          : 400;
      return res.status(status).json({
        code: typed.code || 'TIKTOK_ERROR',
        videoId: typed.videoId,
        error: typed.message || 'Failed to extract TikTok comments.',
      });
    }
  });

  // 2. Kenyan-Aware Sentiment & Multi-Orientation Intelligence (Full-Thread AI Analysis)
  app.post('/api/analyze/sentiment', requireVerifiedUser, aiRateLimit, async (req: AuthenticatedRequest, res) => {
    try {
      await syncRuntimeConfigFromFirestore(req.authBearerToken).catch(() => false);
      const rawComments = Array.isArray(req.body?.comments)
        ? (req.body.comments as CommentItem[])
        : [];
      const nonEmptyRaw = rawComments
        .filter((c) => c && typeof c.text === 'string' && c.text.trim().length > 0)
        .slice(0, 1500);

      const videoContext = String(req.body?.videoContext ?? '').trim().slice(0, 300);
      const orientationId = String(req.body?.orientationId ?? 'general_overview').trim() || 'general_overview';
      const customOrientation = String(req.body?.customOrientation ?? '').trim().slice(0, 160);
      const userVibe = String(req.body?.userVibe ?? '').trim().slice(0, 400);
      const rawLength = String(req.body?.lengthPreset ?? 'medium').toLowerCase();
      const lengthPreset: ReportLengthPreset =
        rawLength === 'short' || rawLength === 'long' ? rawLength : 'medium';

      if (nonEmptyRaw.length === 0) {
        return res.status(400).json({ error: 'Provide at least 1 comment to analyze.' });
      }

      const aiPrep = prepareCommentsForAi(nonEmptyRaw);
      const comments = aiPrep.comments;
      if (comments.length === 0) {
        return res.status(400).json({
          error: `No eligible comments remained after removing threads over ${MAX_AI_WORDS_PER_ITEM} words and emoji-only text.`,
        });
      }

      const orientation = getOrientationById(orientationId);
      const isCustomMode = orientationId === 'custom' && customOrientation.length > 0;
      const orientationLabel = isCustomMode
        ? customOrientation
        : customOrientation
        ? `${orientation.label} (${customOrientation})`
        : orientation.label;
      const orientationFocus = isCustomMode
        ? `Custom user orientation: "${customOrientation}". Tailor every insight, signal, challenge, and recommendation directly to this custom goal without forcing sales or business language unless requested.`
        : `${orientation.aiFocus}${customOrientation ? ` Extra custom focus: ${customOrientation}` : ''}`;
      const baselineLabels = orientation.sectionLabels;

      const lengthRules: Record<ReportLengthPreset, string> = {
        short:
          'LENGTH = SHORT: Write a crisp 2-sentence executiveSummary, up to 2 topThemes, up to 2 signals in buyerIntentSignals, 2 actionablePlan steps, 1-2 painPoints, and 4 concise annotatedComments.',
        medium:
          'LENGTH = MEDIUM: Write a balanced 3-4 sentence executiveSummary, 3 topThemes, 3 signals in buyerIntentSignals, 3 actionablePlan steps, 2-3 painPoints, and 8 annotatedComments.',
        long:
          'LENGTH = LONG: Write an in-depth 5-7 sentence executiveSummary, 4-5 rich topThemes, 4-5 signals in buyerIntentSignals, 4-5 detailed actionablePlan steps, 3-4 painPoints, and 14 representative annotatedComments.',
      };

      const compactLines = formatCompactCommentLines(comments, 0, 220);
      const cacheKey = buildCacheKey('sentiment_v2_full', {
        videoContext: videoContext || 'Kenyan TikTok & YouTube video comment section',
        orientationId,
        customOrientation,
        lengthPreset,
        userVibe,
        total: comments.length,
        lines: compactLines,
      });
      const cached = getCachedAiResponse<Record<string, unknown>>(cacheKey);
      if (cached) {
        return res.json(cached);
      }

      const sentimentOutputSchema: Record<string, unknown> = {
        type: Type.OBJECT,
        properties: {
          overallSentiment: {
            type: Type.STRING,
            enum: ['Positive', 'Mixed', 'Negative', 'Neutral'],
          },
          confidenceNote: { type: Type.STRING },
          executiveSummary: { type: Type.STRING },
          sectionLabels: {
            type: Type.OBJECT,
            properties: {
              signalsTitle: { type: Type.STRING },
              signalsSubtitle: { type: Type.STRING },
              themesTitle: { type: Type.STRING },
              challengesTitle: { type: Type.STRING },
              planTitle: { type: Type.STRING },
              planSubtitle: { type: Type.STRING },
              actionColumnLabel: { type: Type.STRING },
            },
            required: [
              'signalsTitle',
              'signalsSubtitle',
              'themesTitle',
              'challengesTitle',
              'planTitle',
              'planSubtitle',
              'actionColumnLabel',
            ],
          },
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
          'sectionLabels',
          'sentimentCounts',
          'languageBreakdown',
          'buyerIntentSignals',
          'topThemes',
          'painPoints',
          'actionablePlan',
          'annotatedComments',
        ],
      };

      const sentimentJsonHint = `{
  "overallSentiment": "Positive | Mixed | Negative | Neutral",
  "confidenceNote": "string",
  "executiveSummary": "string",
  "sectionLabels": {
    "signalsTitle": "string",
    "signalsSubtitle": "string",
    "themesTitle": "string",
    "challengesTitle": "string",
    "planTitle": "string",
    "planSubtitle": "string",
    "actionColumnLabel": "string"
  },
  "sentimentCounts": { "positive": 0, "neutral": 0, "negative": 0, "mixed": 0 },
  "languageBreakdown": [{ "language": "Sheng", "sharePercent": 45, "note": "string" }],
  "buyerIntentSignals": [{ "category": "string", "countEstimate": 3, "sampleQuotes": ["string"], "suggestedReply": "string" }],
  "topThemes": [{ "theme": "string", "sentiment": "Positive", "mentions": 4, "insight": "string", "sampleQuotes": ["string"] }],
  "painPoints": [{ "issue": "string", "severity": "High | Medium | Low", "evidence": "string" }],
  "actionablePlan": [{ "priority": 1, "action": "string", "impact": "string" }],
  "annotatedComments": [{ "user": "string", "text": "string", "sentiment": "Positive | Neutral | Negative | Mixed", "language": "string", "intent": "string" }]
}`;

      const systemInstruction = `You are a senior Kenyan social intelligence & discourse analyst.
Analyze ALL provided TikTok and YouTube comments accurately across English, Kiswahili, and Kenyan Sheng (including code-switching, Nairobi slang, emojis like 🔥😭💀😂, and Kenyan sarcasm).
Examples of Kenyan nuances to judge accurately:
- "Hii kitu ni moto / imeweza / iko juu / noma sana / safi kabisa" = Strongly Positive.
- "Acha uongo / mnatubeba ujinga / hii ni wash wash / bei ya wadosi" = Negative / Skeptical.
- "Bei gani? / Mko wapi? / Mnadeliver Eldoret? / Tuma till" = Purchase intent ONLY when relevant to commerce; otherwise note as viewer curiosity/context.
- Sarcastic praise or playful teasing ("Sasa mbona unatuonyesha vitu hatuna pesa ya kununua 😂") = Mixed or Positive banter depending on context.

CRITICAL ORIENTATION & VIBE RULES:
1. Chosen Report Orientation: "${orientationLabel}" — ${orientationFocus}
2. Do NOT force business, sales, M-Pesa, or marketing framing unless the chosen orientation is actually about business/commerce! If the user picked General Overview, Music, Comedy, News, Civic, Education, Faith, Sports, etc., use that exact lens cleanly.
3. User's Pre-AI Vibe & Direction: "${userVibe || 'Balanced and insightful'}". Honor their requested tone, perspective, and questions directly.
4. Populate "sectionLabels" so every heading (signalsTitle, signalsSubtitle, themesTitle, challengesTitle, planTitle, planSubtitle, actionColumnLabel) fits the chosen orientation cleanly.
5. ${lengthRules[lengthPreset]}
6. Every single one of the totalInputComments MUST be counted in sentimentCounts (positive + neutral + negative + mixed should equal totalInputComments), using verbatim quotes from the input comments.`;

      const hasGeminiLongContext = Boolean((process.env.GEMINI_API_KEY || '').trim());
      const maxBatchComments = hasGeminiLongContext ? 450 : 55;
      const maxBatchChars = hasGeminiLongContext ? 48000 : 5800;
      const perCommentMaxLen = comments.length > 350 ? 160 : 210;
      const budgetedChunks = chunkCommentsByBudget(
        comments,
        maxBatchComments,
        maxBatchChars,
        perCommentMaxLen
      );

      let generatedText = '';
      let usedEngine: AnalysisEngineSource = 'cloud_gemini';
      let exactSummedCounts: {
        positive: number;
        neutral: number;
        negative: number;
        mixed: number;
      } | null = null;
      let batchCountUsed = budgetedChunks.length;

      if (budgetedChunks.length <= 1) {
        const singleChunk = budgetedChunks[0] || {
          comments,
          lines: compactLines,
          chars: compactLines.join('\n').length,
        };
        // Direct single-pass analysis over 100% of comments
        const generated = await generateWithResilience({
          contents: JSON.stringify({
            videoContext: videoContext || 'Kenyan TikTok & YouTube video comment section',
            orientationCategory: isCustomMode ? 'Custom' : orientation.categoryLabel,
            orientationLabel,
            orientationFocus,
            userDesiredVibeAndAngle: userVibe || 'Clear, insightful, natural Kenyan context',
            lengthPreset,
            defaultSectionLabels: baselineLabels,
            totalInputComments: comments.length,
            commentsText: singleChunk.lines.join('\n'),
          }),
          systemInstruction,
          jsonFormatHint: sentimentJsonHint,
          responseSchema: sentimentOutputSchema,
        });
        generatedText = generated.text;
        usedEngine = generated.engine;
      } else {
        // Full-thread Map-Reduce over 100% of comments (paced sequentially to prevent free-tier 429 bursts)
        const batchSchema: Record<string, unknown> = {
          type: Type.OBJECT,
          properties: {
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
            languageShares: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  language: { type: Type.STRING },
                  sharePercent: { type: Type.INTEGER },
                },
                required: ['language', 'sharePercent'],
              },
            },
            signals: {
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
            themes: {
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
                },
                required: ['theme', 'sentiment', 'mentions', 'insight'],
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
            sampleAnnotated: {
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
            'sentimentCounts',
            'languageShares',
            'signals',
            'themes',
            'painPoints',
            'sampleAnnotated',
          ],
        };

        const batchJsonHint = `{
  "sentimentCounts": { "positive": 0, "neutral": 0, "negative": 0, "mixed": 0 },
  "languageShares": [{ "language": "Sheng", "sharePercent": 50 }],
  "signals": [{ "category": "string", "countEstimate": 3, "sampleQuotes": ["string"], "suggestedReply": "string" }],
  "themes": [{ "theme": "string", "sentiment": "Positive", "mentions": 5, "insight": "string" }],
  "painPoints": [{ "issue": "string", "severity": "Medium", "evidence": "string" }],
  "sampleAnnotated": [{ "user": "string", "text": "string", "sentiment": "Positive", "language": "Sheng", "intent": "string" }]
}`;

        const batchResults = await runWithConcurrency(
          budgetedChunks,
          1,
          async (batchChunk, batchIdx) => {
            if (batchIdx > 0) {
              await new Promise((r) => setTimeout(r, 1100));
            }
            const batchGen = await generateWithResilience({
              contents: JSON.stringify({
                batchIndex: batchIdx + 1,
                totalBatches: budgetedChunks.length,
                batchCommentCount: batchChunk.comments.length,
                orientationLabel,
                orientationFocus,
                userVibe: userVibe || 'Clear, natural Kenyan context',
                commentsText: batchChunk.lines.join('\n'),
              }),
              systemInstruction: `You are analyzing Batch ${batchIdx + 1} of ${budgetedChunks.length} (${batchChunk.comments.length} Kenyan TikTok/YouTube comments) for report focus "${orientationLabel}".
Classify ALL ${batchChunk.comments.length} comments in this batch accurately across English, Kiswahili, and Kenyan Sheng so sentimentCounts sums to ${batchChunk.comments.length}. Extract up to 3 top signals, 3 themes, 2 painPoints, and 4 standout sampleAnnotated quotes verbatim from this batch.`,
              jsonFormatHint: batchJsonHint,
              responseSchema: batchSchema,
            });
            const parsedBatch = extractJsonFromModelText(batchGen.text);
            const rawBatchCounts =
              parsedBatch.sentimentCounts && typeof parsedBatch.sentimentCounts === 'object'
                ? (parsedBatch.sentimentCounts as Record<string, unknown>)
                : {};
            return {
              engine: batchGen.engine,
              batchCommentCount: batchChunk.comments.length,
              sentimentCounts: normalizeBatchCounts(rawBatchCounts, batchChunk.comments.length),
              languageShares: Array.isArray(parsedBatch.languageShares)
                ? parsedBatch.languageShares
                : [],
              signals: Array.isArray(parsedBatch.signals) ? parsedBatch.signals : [],
              themes: Array.isArray(parsedBatch.themes) ? parsedBatch.themes : [],
              painPoints: Array.isArray(parsedBatch.painPoints) ? parsedBatch.painPoints : [],
              sampleAnnotated: Array.isArray(parsedBatch.sampleAnnotated)
                ? parsedBatch.sampleAnnotated
                : [],
            };
          }
        );

        exactSummedCounts = batchResults.reduce(
          (acc, b) => ({
            positive: acc.positive + b.sentimentCounts.positive,
            neutral: acc.neutral + b.sentimentCounts.neutral,
            negative: acc.negative + b.sentimentCounts.negative,
            mixed: acc.mixed + b.sentimentCounts.mixed,
          }),
          { positive: 0, neutral: 0, negative: 0, mixed: 0 }
        );

        await new Promise((r) => setTimeout(r, 900));
        const synthGenerated = await generateWithResilience({
          contents: JSON.stringify({
            videoContext: videoContext || 'Kenyan TikTok & YouTube video comment section',
            orientationCategory: isCustomMode ? 'Custom' : orientation.categoryLabel,
            orientationLabel,
            orientationFocus,
            userDesiredVibeAndAngle: userVibe || 'Clear, insightful, natural Kenyan context',
            lengthPreset,
            defaultSectionLabels: baselineLabels,
            totalInputComments: comments.length,
            batchesAnalyzed: budgetedChunks.length,
            exactFullThreadSentimentCounts: exactSummedCounts,
            batchFindings: batchResults.map((b, i) => ({
              batch: i + 1,
              commentsInBatch: b.batchCommentCount,
              counts: b.sentimentCounts,
              languages: b.languageShares,
              signals: b.signals,
              themes: b.themes,
              painPoints: b.painPoints,
              sampleAnnotated: b.sampleAnnotated,
            })),
          }),
          systemInstruction: `${systemInstruction}
You are synthesizing ${budgetedChunks.length} verified batch analyses covering ALL ${comments.length} comments.
Keep sentimentCounts aligned with exactFullThreadSentimentCounts, merge duplicate themes/signals accurately by summing their counts, and preserve verbatim quotes from batchFindings.`,
          jsonFormatHint: sentimentJsonHint,
          responseSchema: sentimentOutputSchema,
        });
        generatedText = synthGenerated.text;
        usedEngine = synthGenerated.engine;
      }

      const raw = extractJsonFromModelText(generatedText);
      const rawCounts = (raw.sentimentCounts && typeof raw.sentimentCounts === 'object'
        ? raw.sentimentCounts
        : {}) as Record<string, unknown>;
      const finalCounts = exactSummedCounts
        ? exactSummedCounts
        : normalizeBatchCounts(rawCounts, comments.length);

      const rawLabels = (raw.sectionLabels && typeof raw.sectionLabels === 'object'
        ? raw.sectionLabels
        : {}) as Partial<SentimentSectionLabels>;
      const fallbackLabels = isCustomMode ? getDefaultSectionLabels('general_overview') : baselineLabels;

      const normalizedSectionLabels: SentimentSectionLabels = {
        signalsTitle: String(rawLabels.signalsTitle || '').trim() || fallbackLabels.signalsTitle,
        signalsSubtitle: String(rawLabels.signalsSubtitle || '').trim() || fallbackLabels.signalsSubtitle,
        themesTitle: String(rawLabels.themesTitle || '').trim() || fallbackLabels.themesTitle,
        challengesTitle: String(rawLabels.challengesTitle || '').trim() || fallbackLabels.challengesTitle,
        planTitle: String(rawLabels.planTitle || '').trim() || fallbackLabels.planTitle,
        planSubtitle: String(rawLabels.planSubtitle || '').trim() || fallbackLabels.planSubtitle,
        actionColumnLabel:
          String(rawLabels.actionColumnLabel || '').trim() || fallbackLabels.actionColumnLabel,
      };

      const coverageNote =
        batchCountUsed > 1
          ? `Analyzed ${comments.length} cleaned comments across ${batchCountUsed} batches (max ${MAX_AI_COMMENTS} total, ≤${MAX_AI_WORDS_PER_ITEM}w threads, ≤${MAX_AI_REPLIES_PER_HEAD} replies/head, emojis stripped). `
          : `Analyzed ${comments.length} cleaned comments (max ${MAX_AI_COMMENTS} total, ≤${MAX_AI_WORDS_PER_ITEM}w threads, ≤${MAX_AI_REPLIES_PER_HEAD} replies/head, emojis stripped). `;

      const normalized = {
        analysisEngine: usedEngine,
        orientationId,
        orientationLabel,
        lengthPreset,
        userVibe,
        sectionLabels: normalizedSectionLabels,
        overallSentiment: ['Positive', 'Mixed', 'Negative', 'Neutral'].includes(
          String(raw.overallSentiment)
        )
          ? raw.overallSentiment
          : 'Mixed',
        confidenceNote: `${coverageNote}${String(
          raw.confidenceNote || 'Evaluated across English, Kiswahili, and Kenyan Sheng.'
        )}`,
        executiveSummary: String(
          raw.executiveSummary || 'Analysis completed for the provided comment thread.'
        ),
        sentimentCounts: finalCounts,
        languageBreakdown: Array.isArray(raw.languageBreakdown) ? raw.languageBreakdown : [],
        buyerIntentSignals: Array.isArray(raw.buyerIntentSignals) ? raw.buyerIntentSignals : [],
        topThemes: Array.isArray(raw.topThemes) ? raw.topThemes : [],
        painPoints: Array.isArray(raw.painPoints) ? raw.painPoints : [],
        actionablePlan: Array.isArray(raw.actionablePlan) ? raw.actionablePlan : [],
        annotatedComments: Array.isArray(raw.annotatedComments) ? raw.annotatedComments : [],
      };
      setCachedAiResponse(cacheKey, normalized);
      return res.json(normalized);
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Creative Lyrics & Poetry Studio (Full-Thread AI Composition)
  app.post('/api/analyze/lyrics', requireVerifiedUser, aiRateLimit, async (req: AuthenticatedRequest, res) => {
    try {
      await syncRuntimeConfigFromFirestore(req.authBearerToken).catch(() => false);
      const rawComments = Array.isArray(req.body?.comments)
        ? (req.body.comments as CommentItem[])
        : [];
      const nonEmptyRaw = rawComments
        .filter((c) => c && typeof c.text === 'string' && c.text.trim().length > 0)
        .slice(0, 1500);

      const format: LyricFormat =
        req.body?.format === 'short_poem' ? 'short_poem' : 'song_lyrics';
      const style: LyricStyle = (
        ['arbantone', 'afrobeats', 'benga', 'shairi', 'spoken_word'].includes(
          String(req.body?.style)
        )
          ? req.body.style
          : 'arbantone'
      ) as LyricStyle;
      const allowedLanguages: LyricLanguage[] = [
        'english',
        'kiswahili',
        'sheng',
        'bilingual_sw_en',
        'trilingual_kenyan',
        'custom',
      ];
      const rawLang = String(req.body?.outputLanguage ?? 'english').toLowerCase() as LyricLanguage;
      const outputLanguage: LyricLanguage = allowedLanguages.includes(rawLang)
        ? rawLang
        : 'english';
      const customLanguage = String(req.body?.customLanguage ?? '').trim().slice(0, 60);
      const topicContext = String(req.body?.topicContext ?? req.body?.videoContext ?? '')
        .trim()
        .slice(0, 300);
      const userVibe = String(req.body?.userVibe ?? req.body?.mood ?? '').trim().slice(0, 400);
      const rawLength = String(req.body?.lengthPreset ?? 'medium').toLowerCase();
      const lengthPreset: ReportLengthPreset =
        rawLength === 'short' || rawLength === 'long' ? rawLength : 'medium';
      const allowedTemplates: LyricPdfTemplateId[] = [
        'tiktok_poster',
        'nairobi_editorial',
        'swahili_shairi',
        'clean_studio',
        'vinyl_liner',
        'matatu_zine',
        'acoustic_parchment',
        'spotlight_broadsheet',
      ];
      const rawTemplate = String(req.body?.templateId ?? 'tiktok_poster') as LyricPdfTemplateId;
      const templateId: LyricPdfTemplateId = allowedTemplates.includes(rawTemplate)
        ? rawTemplate
        : 'tiktok_poster';

      if (nonEmptyRaw.length === 0) {
        return res.status(400).json({ error: 'Provide at least 1 comment to inspire the piece.' });
      }

      const aiPrep = prepareCommentsForAi(nonEmptyRaw);
      const comments = aiPrep.comments;
      if (comments.length === 0) {
        return res.status(400).json({
          error: `No eligible comments remained after removing threads over ${MAX_AI_WORDS_PER_ITEM} words and emoji-only text.`,
        });
      }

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

      const languageDirectives: Record<LyricLanguage, string> = {
        english:
          'CRITICAL LANGUAGE RULE: Write 100% of the title, themeSummary, hookOrRefrain, every stanza line, and tiktokCaption in natural, fluent, rhythmic ENGLISH. Even if the source comments are in Kiswahili, Sheng, or another language, translate and culturally adapt the meaning into pure English—do NOT leave untranslated Swahili/Sheng lines in the verses or hook.',
        kiswahili:
          'CRITICAL LANGUAGE RULE: Write 100% of the title, themeSummary, hookOrRefrain, every stanza line, and tiktokCaption in rich, fluent KISWAHILI. Even if the source comments are in English, Sheng, or another language, translate and adapt every idea into poetic, natural Kiswahili.',
        sheng:
          'CRITICAL LANGUAGE RULE: Write the title, hookOrRefrain, stanzas, and tiktokCaption in authentic, cohesive NAIROBI SHENG street flow. Translate and adapt comments from English, Swahili, or other languages into smooth Sheng bars with natural cadence (keep themeSummary clear in Sheng or crisp Kenyan phrasing).',
        bilingual_sw_en:
          'CRITICAL LANGUAGE RULE: Write the piece as a smooth, intentional ENGLISH + KISWAHILI duet/fusion (natural code-switching between melodic English lines and fluent Swahili lines). Translate any other slang or languages cleanly into English and Kiswahili.',
        trilingual_kenyan:
          'CRITICAL LANGUAGE RULE: Write the piece in a balanced, musical KENYAN BLEND of English, Kiswahili, and tasteful Sheng—keeping rhythm and comprehension tight across every line.',
        custom: `CRITICAL LANGUAGE RULE: Write 100% of the title, themeSummary, hookOrRefrain, every stanza line, and tiktokCaption in ${
          customLanguage || 'English'
        }. Even if the source comments are written in English, Swahili, Sheng, or any other language, translate and culturally adapt the underlying story into fluent, natural ${
          customLanguage || 'English'
        }.`,
      };

      const compactLines = formatCompactCommentLines(comments, 0, 200);
      const cacheKey = buildCacheKey('lyrics_v3_flow_lang', {
        format,
        style,
        outputLanguage,
        customLanguage,
        topicContext,
        lengthPreset,
        userVibe,
        templateId,
        total: comments.length,
        lines: compactLines,
      });
      const cached = getCachedAiResponse<Record<string, unknown>>(cacheKey);
      if (cached) {
        return res.json(cached);
      }

      const stylePrompts: Record<LyricStyle, string> = {
        arbantone:
          'Arbantone / Gengetone bounce: tight 4-beat cadence, crisp internal rhymes, energetic street storytelling, infectious chantable hook.',
        afrobeats:
          'Afrobeats / Afro-Pop: melodic pocket, warm imagery, smooth AABB/ABAB end-rhymes, uplifting sing-along chorus.',
        benga:
          'Kenyan Benga / Acoustic Storytelling: narrative folk flow, vivid everyday scenes, witty social observation, memorable call-and-response refrain.',
        shairi:
          'Kiswahili Shairi / Classical Meter: disciplined syllable balance (mizani), cohesive end-rhymes (vina), rich metaphor and wisdom.',
        spoken_word:
          'Spoken Word / Slam Poetry: evocative imagery, escalating rhythm, deliberate alliteration/cadence, powerful closing punch.',
      };

      const lengthGuidance: Record<ReportLengthPreset, string> = {
        short:
          format === 'short_poem'
            ? 'LENGTH = SHORT: Write exactly 2 tight, cohesive stanzas (4 lines per stanza) plus a concise 2-line refrain.'
            : 'LENGTH = SHORT: Write exactly 2 tight verses + 1 catchy Chorus (4 lines per section) with a 2-line hook.',
        medium:
          format === 'short_poem'
            ? 'LENGTH = MEDIUM: Write 3-4 flowing stanzas (4 lines each) with clear narrative progression plus a memorable refrain.'
            : 'LENGTH = MEDIUM: Write 4 well-paced song sections (Verse 1, Chorus, Verse 2, Outro — 4 lines each) plus a replayable hook.',
        long:
          format === 'short_poem'
            ? 'LENGTH = LONG: Write 5-6 vivid, interconnected stanzas (4-6 lines each) with dramatic story arc and recurring refrain.'
            : 'LENGTH = LONG: Write a complete 5-6 section track (Intro, Verse 1, Chorus, Verse 2, Bridge, Final Chorus/Outro — 4-6 lines per section) with full narrative arc.',
      };

      const templateAestheticNotes: Record<LyricPdfTemplateId, string> = {
        tiktok_poster: 'Bold urban night studio poster energy',
        nairobi_editorial: 'Warm literary print magazine tone',
        swahili_shairi: 'Classic East African manuscript craft',
        clean_studio: 'Crisp vocal booth performance sheet',
        vinyl_liner: 'Collector album liner-notes intimacy and polish',
        matatu_zine: 'High-impact urban culture punchiness',
        acoustic_parchment: 'Warm unplugged storytelling feel',
        spotlight_broadsheet: 'Dramatic stage headline and spoken-word poise',
      };

      const lyricsResponseSchema: Record<string, unknown> = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          outputLanguage: { type: Type.STRING },
          themeSummary: { type: Type.STRING },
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
          'outputLanguage',
          'themeSummary',
          'format',
          'style',
          'tempoOrMood',
          'hookOrRefrain',
          'stanzas',
          'commentCallouts',
          'tiktokCaption',
        ],
      };

      const lyricsJsonHint = `{
  "title": "string",
  "outputLanguage": "${resolvedLanguageLabel}",
  "themeSummary": "1-2 sentences capturing the overall topic, story, and audience mood in ${resolvedLanguageLabel}",
  "format": "song_lyrics | short_poem",
  "style": "string",
  "tempoOrMood": "string",
  "hookOrRefrain": "2-4 rhythmic, rhyming hook lines in ${resolvedLanguageLabel}",
  "stanzas": [{ "label": "Verse 1", "lines": ["line 1", "line 2", "line 3", "line 4"] }],
  "commentCallouts": [{ "user": "string", "comment": "string", "howUsed": "string" }],
  "tiktokCaption": "string"
}`;

      const lyricsSystemInstruction = `You are a master recording-studio songwriter and acclaimed poet creating an original, cohesive ${
        format === 'song_lyrics' ? 'song' : 'poem'
      } inspired by a real social comment thread.

${languageDirectives[outputLanguage]}

SONGWRITING & FLOW RULES (CRITICAL — DO NOT BREAK THESE):
1. TOPIC & STORY ESSENCE FIRST: Distill what the entire comment section and post topic ("${
        topicContext || 'the thread below'
      }") are actually about—the core event, shared emotion, tension, humor, or message. Summarize that essence in "themeSummary" and make every verse and the chorus tell THAT unified story from start to finish.
2. NEVER PASTE OR PARROT COMMENTS: Do NOT copy-paste raw comment text, usernames, or quoted lines (never write lines like 'Someone commented "..."' or slightly tweaked comment sentences). Transform what people felt, debated, and joked about into original, musical, poetic lines.
3. REAL RHYTHM, METER & RHYME: Write lines meant to be sung or performed aloud. Keep consistent syllable flow per bar/line, deliberate end-rhymes or internal rhymes (ABAB or AABB), vivid metaphors, and smooth transitions between Verse -> Hook -> Verse -> Outro.
4. CREDITS STAY SEPARATE: Put specific inspiring comments and @handles ONLY inside "commentCallouts" to explain which theme each audience reaction sparked—never inside the song lyrics or poem stanzas.
5. VIBE & LENGTH: Honor the user's vibe/direction ("${
        userVibe || 'Authentic, expressive, and emotionally resonant'
      }") and presentation feel ("${templateAestheticNotes[templateId]}").
${lengthGuidance[lengthPreset]}

Repeat check: The output lyrics, title, hook, themeSummary, and caption MUST be in ${resolvedLanguageLabel}.`;

      const hasGeminiLongContext = Boolean((process.env.GEMINI_API_KEY || '').trim());
      const maxHarvestComments = hasGeminiLongContext ? 450 : 55;
      const maxHarvestChars = hasGeminiLongContext ? 48000 : 5800;
      const perCommentMaxLen = comments.length > 350 ? 155 : 200;
      const budgetedChunks = chunkCommentsByBudget(
        comments,
        maxHarvestComments,
        maxHarvestChars,
        perCommentMaxLen
      );

      let generated: { text: string; engine: AnalysisEngineSource };

      if (budgetedChunks.length <= 1) {
        const singleChunk = budgetedChunks[0] || {
          comments,
          lines: compactLines,
          chars: compactLines.join('\n').length,
        };
        generated = await generateWithResilience({
          contents: JSON.stringify({
            targetOutputLanguage: resolvedLanguageLabel,
            topicAndPostContext: topicContext || 'Infer the central topic directly from the comment thread',
            format,
            lengthPreset,
            musicalOrPoeticStyle: stylePrompts[style],
            userDesiredVibeAndLook:
              userVibe || 'Cohesive, musical storytelling capturing the heart of the thread',
            visualTemplateStyle: templateAestheticNotes[templateId],
            totalCommentsAnalyzed: comments.length,
            commentsText: singleChunk.lines.join('\n'),
          }),
          systemInstruction: lyricsSystemInstruction,
          jsonFormatHint: lyricsJsonHint,
          responseSchema: lyricsResponseSchema,
        });
      } else {
        // Distill overarching story, themes, and poetic imagery sequentially across 100% of comments
        const harvestSchema: Record<string, unknown> = {
          type: Type.OBJECT,
          properties: {
            batchTopicAndNarrative: { type: Type.STRING },
            sharedEmotionsAndDebates: { type: Type.ARRAY, items: { type: Type.STRING } },
            poeticImageryAndMotifs: { type: Type.ARRAY, items: { type: Type.STRING } },
            standoutMoments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  user: { type: Type.STRING },
                  quote: { type: Type.STRING },
                  angle: { type: Type.STRING },
                },
                required: ['user', 'quote', 'angle'],
              },
            },
          },
          required: [
            'batchTopicAndNarrative',
            'sharedEmotionsAndDebates',
            'poeticImageryAndMotifs',
            'standoutMoments',
          ],
        };

        const harvests = await runWithConcurrency(
          budgetedChunks,
          1,
          async (batchChunk, batchIdx) => {
            if (batchIdx > 0) {
              await new Promise((r) => setTimeout(r, 1100));
            }
            const resHarvest = await generateWithResilience({
              contents: JSON.stringify({
                batchIndex: batchIdx + 1,
                totalBatches: budgetedChunks.length,
                topicContext: topicContext || 'Detect the topic from comments',
                targetOutputLanguage: resolvedLanguageLabel,
                style,
                userVibe: userVibe || 'Cohesive musical storytelling',
                commentsText: batchChunk.lines.join('\n'),
              }),
              systemInstruction: `Read ALL ${batchChunk.comments.length} comments in Batch ${batchIdx + 1}/${budgetedChunks.length} and distill their collective meaning (do NOT just list random comments):
1) batchTopicAndNarrative: 1-2 sentences summarizing what topic, story, or moment people are reacting to here.
2) sharedEmotionsAndDebates: 3-5 core emotions, debates, praise points, or tensions expressed across the batch.
3) poeticImageryAndMotifs: 3-5 vivid images, metaphors, or recurring ideas that can be transformed into flowing ${resolvedLanguageLabel} song/poem lines.
4) standoutMoments: 4 brief audience inspiration credits (@user, short quote, creative angle) for sidebar credits only.`,
              jsonFormatHint: `{
  "batchTopicAndNarrative": "string",
  "sharedEmotionsAndDebates": ["string"],
  "poeticImageryAndMotifs": ["string"],
  "standoutMoments": [{ "user": "string", "quote": "string", "angle": "string" }]
}`,
              responseSchema: harvestSchema,
            });
            return extractJsonFromModelText(resHarvest.text);
          }
        );

        await new Promise((r) => setTimeout(r, 900));
        generated = await generateWithResilience({
          contents: JSON.stringify({
            targetOutputLanguage: resolvedLanguageLabel,
            topicAndPostContext: topicContext || 'Synthesize the unified topic from fullThreadStoryHarvest',
            format,
            lengthPreset,
            musicalOrPoeticStyle: stylePrompts[style],
            userDesiredVibeAndLook:
              userVibe || 'Cohesive, musical storytelling capturing the heart of the thread',
            visualTemplateStyle: templateAestheticNotes[templateId],
            totalCommentsCovered: comments.length,
            batchesHarvested: budgetedChunks.length,
            fullThreadStoryHarvest: harvests,
          }),
          systemInstruction: lyricsSystemInstruction,
          jsonFormatHint: lyricsJsonHint,
          responseSchema: lyricsResponseSchema,
        });
      }

      const raw = extractJsonFromModelText(generated.text);
      const normalized = {
        analysisEngine: generated.engine,
        lengthPreset,
        outputLanguage: String(raw.outputLanguage || resolvedLanguageLabel),
        themeSummary: String(
          raw.themeSummary ||
            `Inspired by ${comments.length} audience reactions${topicContext ? ` around ${topicContext}` : ''}.`
        ),
        userVibe,
        templateId,
        title: String(raw.title || 'Maoni Pulse Song'),
        format: raw.format === 'short_poem' ? 'short_poem' : format,
        style: String(raw.style || style),
        tempoOrMood: String(raw.tempoOrMood || 'Studio Groove'),
        hookOrRefrain: String(raw.hookOrRefrain || ''),
        stanzas: Array.isArray(raw.stanzas) ? raw.stanzas : [],
        commentCallouts: Array.isArray(raw.commentCallouts) ? raw.commentCallouts : [],
        tiktokCaption: String(raw.tiktokCaption || ''),
      };
      setCachedAiResponse(cacheKey, normalized);
      return res.json(normalized);
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. M-Pesa Pochi La Biashara Parser & Verification (Auth + Rate-Limited)
  app.post('/api/mpesa/parse-preview', requireVerifiedUser, (req, res) => {
    const rawInput = String(req.body?.input ?? '');
    const planId = String(req.body?.planId ?? '') as PlanId;
    const expected = PLAN_PRICES[planId]?.priceKes;
    const parsed = parseMpesaInput(rawInput, expected);
    return res.json(parsed);
  });

  app.post('/api/mpesa/verify', requireVerifiedUser, mpesaRateLimit, (req, res) => {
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

  app.get('/api/mpesa/status/:code', requireVerifiedUser, (req, res) => {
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

  app.get('/api/mpesa/ledger', requireAdminUser, (_req, res) => {
    return res.json({
      pochiNumber: POCHI_NUMBER,
      pochiRecipient: POCHI_RECIPIENT,
      strictCashVerification,
      records: mpesaLedger,
    });
  });

  app.post('/api/mpesa/mode', requireAdminUser, (req, res) => {
    strictCashVerification = Boolean(req.body?.strictCashVerification);
    saveLedgerToDisk();
    return res.json({ strictCashVerification });
  });

  app.patch('/api/mpesa/ledger/:id', requireAdminUser, (req, res) => {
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

  const buildRuntimeHealthSnapshot = (): RuntimeHealthSnapshot => ({
    runtimeConfig: activeRuntimeConfig,
    lastFirestoreSyncAtMs,
    discoveredModels: {
      groq: [...discoveredModelsByProvider.groq],
      cerebras: [...discoveredModelsByProvider.cerebras],
      openrouter: [...discoveredModelsByProvider.openrouter],
      gemini: [...discoveredModelsByProvider.gemini],
    },
    modelHealth: Array.from(modelHealthMap.values()).sort((a, b) =>
      `${a.provider}:${a.model}`.localeCompare(`${b.provider}:${b.model}`)
    ),
    extractorStats: Array.from(extractorStatsMap.values()).sort((a, b) =>
      a.key.localeCompare(b.key)
    ),
  });

  // 5. Admin Self-Healing Auto-Discovery & Hot-Patch Runtime Rules
  app.get('/api/admin/runtime-health', requireAdminUser, async (req: AuthenticatedRequest, res) => {
    await syncRuntimeConfigFromFirestore(req.authBearerToken, req.query?.sync === '1').catch(
      () => false
    );
    if (req.query?.refresh === '1') {
      loadEnvFiles();
      const jobs: Promise<unknown>[] = [];
      const groqKey = (process.env.GROQ_API_KEY || '').trim();
      if (groqKey) {
        jobs.push(
          discoverProviderChatModels({
            providerId: 'groq',
            providerLabel: 'Groq',
            modelsUrl: 'https://api.groq.com/openai/v1/models',
            apiKey: groqKey,
            preferredOrder: activeRuntimeConfig.groqPreferredModels,
            fallbackModels: activeRuntimeConfig.groqPreferredModels,
          })
        );
      }
      const cerebrasKey = (process.env.CEREBRAS_API_KEY || '').trim();
      if (cerebrasKey) {
        jobs.push(
          discoverProviderChatModels({
            providerId: 'cerebras',
            providerLabel: 'Cerebras',
            modelsUrl: 'https://api.cerebras.ai/v1/models',
            apiKey: cerebrasKey,
            preferredOrder: activeRuntimeConfig.cerebrasPreferredModels,
            fallbackModels: activeRuntimeConfig.cerebrasPreferredModels,
          })
        );
      }
      const orKey = (process.env.OPENROUTER_API_KEY || '').trim();
      if (orKey) {
        jobs.push(
          discoverOpenRouterFreeModels(orKey, activeRuntimeConfig.openrouterPreferredModels)
        );
      }
      if ((process.env.GEMINI_API_KEY || '').trim()) {
        try {
          jobs.push(
            discoverGeminiModels(getGeminiClient(), activeRuntimeConfig.geminiPreferredModels)
          );
        } catch {
          // Ignore client creation failure
        }
      }
      await Promise.allSettled(jobs);
    }
    return res.json(buildRuntimeHealthSnapshot());
  });

  app.post('/api/admin/runtime-config', requireAdminUser, (req, res) => {
    const incoming = req.body?.runtimeConfig ?? req.body;
    const sanitized = sanitizeRuntimeConfig(incoming);
    activeRuntimeConfig = sanitized;
    lastFirestoreSyncAtMs = Date.now();
    discoveredModelsCache.clear();
    saveRuntimeConfigToDisk();
    return res.json({
      runtimeConfig: activeRuntimeConfig,
      snapshot: buildRuntimeHealthSnapshot(),
    });
  });

  app.post('/api/admin/clear-cooldowns', requireAdminUser, (_req, res) => {
    modelHealthMap.clear();
    discoveredModelsCache.clear();
    for (const stat of extractorStatsMap.values()) {
      stat.failures = 0;
      stat.lastError = null;
    }
    return res.json(buildRuntimeHealthSnapshot());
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

  app.all('/api/*', (req, res) => {
    return res.status(404).json({
      error: `API route not found: ${req.method} ${req.path}`,
    });
  });

  // Guarantee /api/* errors always serialize as JSON rather than falling back to Express HTML error pages
  app.use(
    '/api',
    (
      err: unknown,
      _req: Request,
      res: ExpressResponse,
      _next: NextFunction
    ) => {
      if (res.headersSent) return;
      const statusCode =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : 400;
      const message =
        err instanceof Error ? err.message : 'Invalid API request payload.';
      res.status(statusCode >= 400 ? statusCode : 500).json({ error: message });
    }
  );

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
