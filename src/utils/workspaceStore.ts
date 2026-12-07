import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { PRICING_PLANS } from '../data/sampleKenyanComments';
import type {
  AccessTokenRecord,
  AiProviderId,
  CommentItem,
  LyricsResult,
  MpesaTransactionRecord,
  PlanId,
  RuntimeAppConfig,
  SavedReportRecord,
  SentimentAnalysisResult,
  ToolId,
  UserWorkspaceState,
  YouTubeLayerId,
} from '../types';

export function isVerifiedAdmin(user: User | null): boolean {
  if (!user || !user.emailVerified) return false;
  return (user.email || '').toLowerCase() === ADMIN_EMAIL;
}

export function maskCommentHandles(comments: CommentItem[]): CommentItem[] {
  const userMap = new Map<string, string>();
  let counter = 1;
  const resolveAlias = (handle: string) => {
    const key = handle.toLowerCase();
    let alias = userMap.get(key);
    if (!alias) {
      alias = `creator_${counter++}`;
      userMap.set(key, alias);
    }
    return alias;
  };
  return comments.map((c) => {
    const alias = resolveAlias(c.user);
    const parentAlias = c.parentUser ? resolveAlias(c.parentUser) : undefined;
    const maskedText = c.text.replace(/@[a-zA-Z0-9._]{2,30}/g, '@member');
    return {
      ...c,
      user: alias,
      ...(parentAlias ? { parentUser: parentAlias } : {}),
      text: maskedText,
    };
  });
}

export async function syncUserProfileAndWorkspace(
  user: User
): Promise<UserWorkspaceState> {
  const profilePath = `users/${user.uid}/private/profile`;
  try {
    const profileRef = doc(db, 'users', user.uid, 'private', 'profile');
    const profileSnap = await getDoc(profileRef);
    const displayName = (user.displayName || user.email || 'Creator').slice(0, 120);
    const email = (user.email || '').slice(0, 254);
    const photoUrl = (user.photoURL || '').slice(0, 512);

    if (!profileSnap.exists()) {
      await setDoc(profileRef, {
        uid: user.uid,
        email,
        displayName,
        photoUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, {
        email,
        displayName,
        photoUrl,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }

  const wsPath = `userWorkspaces/${user.uid}`;
  try {
    const wsRef = doc(db, 'userWorkspaces', user.uid);
    const wsSnap = await getDoc(wsRef);
    if (!wsSnap.exists()) {
      const initial: UserWorkspaceState = {
        ownerUid: user.uid,
        extractorFreeLeft: 5,
        sentimentFreeLeft: 5,
        lyricsFreeLeft: 5,
        activeTokenCode: '',
      };
      await setDoc(wsRef, {
        ...initial,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return initial;
    }
    const data = wsSnap.data();
    return {
      ownerUid: String(data.ownerUid || user.uid),
      extractorFreeLeft: Number(data.extractorFreeLeft ?? 5),
      sentimentFreeLeft: Number(data.sentimentFreeLeft ?? 5),
      lyricsFreeLeft: Number(data.lyricsFreeLeft ?? 5),
      activeTokenCode: String(data.activeTokenCode || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, wsPath);
  }
}

export async function fetchAccessTokenByCode(
  codeRaw: string
): Promise<AccessTokenRecord | null> {
  const code = codeRaw.trim().toUpperCase();
  if (!/^MP-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) {
    return null;
  }
  const path = `accessTokens/${code}`;
  try {
    const snap = await getDoc(doc(db, 'accessTokens', code));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      code: String(d.code),
      ownerUid: String(d.ownerUid),
      claimId: String(d.claimId),
      planId: d.planId as PlanId,
      planName: String(d.planName),
      mpesaCode: String(d.mpesaCode),
      creditsTotal: Number(d.creditsTotal ?? 0),
      creditsRemaining: Number(d.creditsRemaining ?? 0),
      status: d.status as AccessTokenRecord['status'],
      expiresAtMs: Number(d.expiresAtMs ?? 0),
      lastUsedByUid: String(d.lastUsedByUid || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function isTokenUsable(token: AccessTokenRecord | null): boolean {
  if (!token) return false;
  if (token.status !== 'active') return false;
  if (token.creditsRemaining <= 0) return false;
  if (token.expiresAtMs > 0 && token.expiresAtMs <= Date.now()) return false;
  return true;
}

export async function linkTokenToWorkspace(
  uid: string,
  codeRaw: string
): Promise<AccessTokenRecord> {
  const code = codeRaw.trim().toUpperCase();
  if (!/^MP-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) {
    throw new Error('Enter a valid access token format (example: MP-7K9P-4M2X).');
  }
  const token = await fetchAccessTokenByCode(code);
  if (!token) {
    throw new Error(`Access token ${code} was not found.`);
  }
  if (token.status === 'pending') {
    throw new Error(
      `Token ${code} is still pending M-Pesa confirmation on 0116343338.`
    );
  }
  if (token.status === 'revoked') {
    throw new Error(`Token ${code} has been revoked.`);
  }
  if (token.creditsRemaining <= 0 || token.status === 'exhausted') {
    throw new Error(`Token ${code} has 0 credits remaining.`);
  }
  if (token.expiresAtMs > 0 && token.expiresAtMs <= Date.now()) {
    throw new Error(`Day Pass token ${code} has expired.`);
  }

  const wsPath = `userWorkspaces/${uid}`;
  try {
    await updateDoc(doc(db, 'userWorkspaces', uid), {
      activeTokenCode: token.code,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, wsPath);
  }
  return token;
}

export function canRunToolWithWorkspace(
  workspace: UserWorkspaceState | null,
  activeToken: AccessTokenRecord | null,
  tool: ToolId,
  isAdmin = false
): boolean {
  if (isAdmin) return true;
  if (isTokenUsable(activeToken)) return true;
  if (!workspace) return false;
  if (tool === 'extractor') return workspace.extractorFreeLeft > 0;
  if (tool === 'sentiment') return workspace.sentimentFreeLeft > 0;
  return workspace.lyricsFreeLeft > 0;
}

export function getWorkspaceToolLabel(
  workspace: UserWorkspaceState | null,
  activeToken: AccessTokenRecord | null,
  tool: ToolId,
  isAdmin = false
): string {
  if (isAdmin) return 'Owner · ∞';
  if (isTokenUsable(activeToken) && activeToken) {
    return `${activeToken.creditsRemaining}/${activeToken.creditsTotal} token`;
  }
  if (!workspace) return 'Sign in';
  const count =
    tool === 'extractor'
      ? workspace.extractorFreeLeft
      : tool === 'sentiment'
      ? workspace.sentimentFreeLeft
      : workspace.lyricsFreeLeft;
  return `${count}/5 free`;
}

export async function consumeToolCreditOrTrial(
  uid: string,
  tool: ToolId,
  workspace: UserWorkspaceState,
  activeToken: AccessTokenRecord | null,
  isAdmin = false
): Promise<{
  workspace: UserWorkspaceState;
  activeToken: AccessTokenRecord | null;
}> {
  if (isAdmin) {
    return { workspace, activeToken };
  }
  if (isTokenUsable(activeToken) && activeToken) {
    const nextCredits = Math.max(0, activeToken.creditsRemaining - 1);
    const nextStatus: AccessTokenRecord['status'] =
      nextCredits > 0 ? 'active' : 'exhausted';
    const tokenPath = `accessTokens/${activeToken.code}`;
    try {
      await updateDoc(doc(db, 'accessTokens', activeToken.code), {
        creditsRemaining: nextCredits,
        status: nextStatus,
        lastUsedByUid: uid,
        updatedAt: serverTimestamp(),
      });
      return {
        workspace,
        activeToken: {
          ...activeToken,
          creditsRemaining: nextCredits,
          status: nextStatus,
          lastUsedByUid: uid,
        },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, tokenPath);
    }
  }

  const nextWorkspace: UserWorkspaceState = { ...workspace };
  if (tool === 'extractor' && nextWorkspace.extractorFreeLeft > 0) {
    nextWorkspace.extractorFreeLeft -= 1;
  } else if (tool === 'sentiment' && nextWorkspace.sentimentFreeLeft > 0) {
    nextWorkspace.sentimentFreeLeft -= 1;
  } else if (tool === 'lyrics' && nextWorkspace.lyricsFreeLeft > 0) {
    nextWorkspace.lyricsFreeLeft -= 1;
  }

  const wsPath = `userWorkspaces/${uid}`;
  try {
    await updateDoc(doc(db, 'userWorkspaces', uid), {
      extractorFreeLeft: nextWorkspace.extractorFreeLeft,
      sentimentFreeLeft: nextWorkspace.sentimentFreeLeft,
      lyricsFreeLeft: nextWorkspace.lyricsFreeLeft,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, wsPath);
  }
  return { workspace: nextWorkspace, activeToken };
}

export async function persistMpesaClaimAndToken(params: {
  user: User;
  record: MpesaTransactionRecord;
  issuedTokenCode: string;
  creditsTotal: number;
  expiresAtMs: number;
  unlocked: boolean;
}): Promise<AccessTokenRecord> {
  const { user, record, issuedTokenCode, creditsTotal, expiresAtMs, unlocked } =
    params;
  const plan = PRICING_PLANS.find((p) => p.id === record.planId);
  const claimId = record.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  const lockCode = record.code.trim().toUpperCase();

  // Check & claim permanent M-Pesa anti-replay lock first
  const lockPath = `mpesaCodeLocks/${lockCode}`;
  try {
    const existingLock = await getDoc(doc(db, 'mpesaCodeLocks', lockCode));
    if (existingLock.exists()) {
      throw new Error(
        `Transaction code ${lockCode} has already been redeemed. Duplicate codes are permanently blocked.`
      );
    }
    await setDoc(doc(db, 'mpesaCodeLocks', lockCode), {
      code: lockCode,
      ownerUid: user.uid,
      claimId,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('already been redeemed')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, lockPath);
  }

  const claimPath = `mpesaClaims/${claimId}`;
  try {
    await setDoc(doc(db, 'mpesaClaims', claimId), {
      ownerUid: user.uid,
      ownerEmail: (user.email || 'user@example.com').slice(0, 254),
      code: lockCode,
      rawInput: record.rawInput.slice(0, 1000),
      inputType: record.inputType,
      parsedAmount: record.parsedAmount ?? 0,
      expectedAmount: record.expectedAmount,
      recipientMatched: Boolean(record.recipientMatched),
      recipientText: (record.recipientText || '').slice(0, 120),
      planId: record.planId,
      planLabel: record.planLabel.slice(0, 100),
      issuedTokenCode,
      status: record.status,
      note: record.note.slice(0, 300),
      riskFlags: (record.riskFlags || []).slice(0, 10),
      checks: (record.checks || []).slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, claimPath);
  }

  const tokenStatus: AccessTokenRecord['status'] = unlocked
    ? 'active'
    : 'pending';
  const tokenDoc: AccessTokenRecord = {
    code: issuedTokenCode,
    ownerUid: user.uid,
    claimId,
    planId: record.planId,
    planName: (plan?.name || record.planLabel).slice(0, 80),
    mpesaCode: lockCode,
    creditsTotal,
    creditsRemaining: creditsTotal,
    status: tokenStatus,
    expiresAtMs,
    lastUsedByUid: '',
  };

  const tokenPath = `accessTokens/${issuedTokenCode}`;
  try {
    await setDoc(doc(db, 'accessTokens', issuedTokenCode), {
      ...tokenDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, tokenPath);
  }

  if (unlocked) {
    const wsPath = `userWorkspaces/${user.uid}`;
    try {
      await updateDoc(doc(db, 'userWorkspaces', user.uid), {
        activeTokenCode: issuedTokenCode,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, wsPath);
    }
  }

  return tokenDoc;
}

export async function fetchUserOrAdminClaims(
  user: User
): Promise<MpesaTransactionRecord[]> {
  const admin = isVerifiedAdmin(user);
  const path = 'mpesaClaims';
  try {
    const q = admin
      ? query(collection(db, 'mpesaClaims'), orderBy('createdAt', 'desc'))
      : query(
          collection(db, 'mpesaClaims'),
          where('ownerUid', '==', user.uid)
        );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt?.toDate ? data.createdAt.toDate() : new Date();
      return {
        id: d.id,
        ownerUid: String(data.ownerUid || ''),
        ownerEmail: String(data.ownerEmail || ''),
        code: String(data.code || ''),
        rawInput: String(data.rawInput || ''),
        inputType: data.inputType as MpesaTransactionRecord['inputType'],
        parsedAmount:
          typeof data.parsedAmount === 'number' ? data.parsedAmount : null,
        recipientMatched: Boolean(data.recipientMatched),
        recipientText: data.recipientText ? String(data.recipientText) : null,
        planId: data.planId as PlanId,
        planLabel: String(data.planLabel || ''),
        expectedAmount: Number(data.expectedAmount ?? 0),
        issuedTokenCode: String(data.issuedTokenCode || ''),
        status: data.status as MpesaTransactionRecord['status'],
        createdAt: ts.toISOString(),
        note: String(data.note || ''),
        riskFlags: Array.isArray(data.riskFlags) ? data.riskFlags : [],
        checks: Array.isArray(data.checks) ? data.checks : [],
      };
    });
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUserTokens(uid: string): Promise<AccessTokenRecord[]> {
  const path = 'accessTokens';
  try {
    const q = query(
      collection(db, 'accessTokens'),
      where('ownerUid', '==', uid)
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const ts = d.createdAt?.toDate ? d.createdAt.toDate().getTime() : 0;
      return {
        ts,
        token: {
          code: String(d.code),
          ownerUid: String(d.ownerUid),
          claimId: String(d.claimId),
          planId: d.planId as PlanId,
          planName: String(d.planName),
          mpesaCode: String(d.mpesaCode),
          creditsTotal: Number(d.creditsTotal ?? 0),
          creditsRemaining: Number(d.creditsRemaining ?? 0),
          status: d.status as AccessTokenRecord['status'],
          expiresAtMs: Number(d.expiresAtMs ?? 0),
          lastUsedByUid: String(d.lastUsedByUid || ''),
        },
      };
    });
    return rows.sort((a, b) => b.ts - a.ts).map((r) => r.token);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateClaimAndToken(params: {
  claimId: string;
  tokenCode?: string;
  status: MpesaTransactionRecord['status'];
}): Promise<void> {
  const { claimId, tokenCode, status } = params;
  const note =
    status === 'flagged'
      ? 'Flagged as suspicious / cash not received; code and token remain blocked.'
      : status === 'verified_prototype'
      ? `Cash confirmed on 0116343338 (NICKSON). Token ${tokenCode || ''} active.`
      : 'Returned to pending check.';

  const claimPath = `mpesaClaims/${claimId}`;
  try {
    await updateDoc(doc(db, 'mpesaClaims', claimId), {
      status,
      note,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, claimPath);
  }

  if (tokenCode && /^MP-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(tokenCode)) {
    const nextTokenStatus: AccessTokenRecord['status'] =
      status === 'verified_prototype'
        ? 'active'
        : status === 'flagged'
        ? 'revoked'
        : 'pending';
    const tokenPath = `accessTokens/${tokenCode}`;
    try {
      await updateDoc(doc(db, 'accessTokens', tokenCode), {
        status: nextTokenStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, tokenPath);
    }
  }
}

export async function fetchBillingMode(): Promise<boolean> {
  const path = 'appConfig/billing';
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'billing'));
    if (!snap.exists()) return true;
    return Boolean(snap.data().strictCashVerification);
  } catch {
    return true;
  }
}

export async function setAdminBillingMode(
  uid: string,
  strictCashVerification: boolean
): Promise<void> {
  const path = 'appConfig/billing';
  try {
    await setDoc(doc(db, 'appConfig', 'billing'), {
      strictCashVerification,
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export const DEFAULT_RUNTIME_CONFIG: RuntimeAppConfig = {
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

const ALLOWED_PROVIDERS: AiProviderId[] = ['groq', 'cerebras', 'openrouter', 'gemini'];
const ALLOWED_LAYERS: YouTubeLayerId[] = ['data_api', 'web_innertube', 'mweb_innertube'];
const RETIRED_GEMINI_MODEL_RE =
  /^(?:gemini-1(?:\.\d+)?|gemini-2\.0|gemini-2\.5-flash|gemini-3-flash-preview|gemini-pro$)/i;

function sanitizeBoundedList(
  raw: unknown,
  pattern: RegExp,
  maxItems: number,
  fallback: string[],
  lowercase = false
): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const clean = lowercase ? String(item ?? '').trim().toLowerCase() : String(item ?? '').trim();
    if (!clean || !pattern.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out.length > 0 ? out : [...fallback];
}

export function sanitizeRuntimeConfigForClient(
  raw: Partial<RuntimeAppConfig> | null | undefined
): RuntimeAppConfig {
  const src = raw && typeof raw === 'object' ? raw : {};

  const providerList = Array.isArray(src.aiProviderOrder)
    ? Array.from(
        new Set(
          src.aiProviderOrder.filter((p): p is AiProviderId =>
            ALLOWED_PROVIDERS.includes(p as AiProviderId)
          )
        )
      ).slice(0, 4)
    : [];

  const layerList = Array.isArray(src.youtubeLayerOrder)
    ? Array.from(
        new Set(
          src.youtubeLayerOrder.filter((l): l is YouTubeLayerId =>
            ALLOWED_LAYERS.includes(l as YouTubeLayerId)
          )
        )
      ).slice(0, 3)
    : [];

  const aidRaw = String(src.tiktokCommentAid ?? '').trim();
  const tiktokCommentAid = /^[0-9]{1,16}$/.test(aidRaw)
    ? aidRaw
    : DEFAULT_RUNTIME_CONFIG.tiktokCommentAid;

  const rawVersion = Math.trunc(Number(src.configVersion ?? 1));
  const configVersion =
    Number.isFinite(rawVersion) && rawVersion >= 1 && rawVersion <= 1_000_000
      ? rawVersion
      : DEFAULT_RUNTIME_CONFIG.configVersion;

  const modelPattern = /^[a-zA-Z0-9._:/-]{2,80}$/;
  const keywordPattern = /^[a-zA-Z0-9_-]{1,24}$/;
  const paramPattern = /^[a-z0-9_.-]{1,32}$/;

  const sanitizedGeminiModels = sanitizeBoundedList(
    Array.isArray(src.geminiPreferredModels)
      ? src.geminiPreferredModels.filter((m) => !RETIRED_GEMINI_MODEL_RE.test(String(m ?? '').trim()))
      : src.geminiPreferredModels,
    modelPattern,
    12,
    DEFAULT_RUNTIME_CONFIG.geminiPreferredModels
  );

  return {
    aiProviderOrder:
      providerList.length > 0 ? providerList : [...DEFAULT_RUNTIME_CONFIG.aiProviderOrder],
    groqPreferredModels: sanitizeBoundedList(
      src.groqPreferredModels,
      modelPattern,
      12,
      DEFAULT_RUNTIME_CONFIG.groqPreferredModels
    ),
    cerebrasPreferredModels: sanitizeBoundedList(
      src.cerebrasPreferredModels,
      modelPattern,
      12,
      DEFAULT_RUNTIME_CONFIG.cerebrasPreferredModels
    ),
    openrouterPreferredModels: sanitizeBoundedList(
      src.openrouterPreferredModels,
      modelPattern,
      12,
      DEFAULT_RUNTIME_CONFIG.openrouterPreferredModels
    ),
    geminiPreferredModels: sanitizedGeminiModels,
    youtubePathKeywords: sanitizeBoundedList(
      src.youtubePathKeywords,
      keywordPattern,
      12,
      DEFAULT_RUNTIME_CONFIG.youtubePathKeywords,
      true
    ),
    youtubeTrackingParams: sanitizeBoundedList(
      src.youtubeTrackingParams,
      paramPattern,
      30,
      DEFAULT_RUNTIME_CONFIG.youtubeTrackingParams,
      true
    ),
    tiktokPathKeywords: sanitizeBoundedList(
      src.tiktokPathKeywords,
      keywordPattern,
      12,
      DEFAULT_RUNTIME_CONFIG.tiktokPathKeywords,
      true
    ),
    tiktokCommentAid,
    youtubeLayerOrder:
      layerList.length > 0 ? layerList : [...DEFAULT_RUNTIME_CONFIG.youtubeLayerOrder],
    autoHealDiscovery:
      typeof src.autoHealDiscovery === 'boolean'
        ? src.autoHealDiscovery
        : DEFAULT_RUNTIME_CONFIG.autoHealDiscovery,
    configVersion,
  };
}

export async function fetchRuntimeConfig(): Promise<RuntimeAppConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'runtime'));
    if (!snap.exists()) return null;
    return sanitizeRuntimeConfigForClient(snap.data() as Partial<RuntimeAppConfig>);
  } catch {
    return null;
  }
}

export async function saveAdminRuntimeConfig(
  uid: string,
  nextConfig: RuntimeAppConfig
): Promise<RuntimeAppConfig> {
  const sanitized = sanitizeRuntimeConfigForClient(nextConfig);
  const path = 'appConfig/runtime';
  try {
    await setDoc(doc(db, 'appConfig', 'runtime'), {
      ...sanitized,
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUserReport(params: {
  uid: string;
  kind: 'sentiment' | 'lyrics';
  title: string;
  sourceLabel: string;
  payload: SentimentAnalysisResult | LyricsResult;
}): Promise<string> {
  const id = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `savedReports/${id}`;
  try {
    await setDoc(doc(db, 'savedReports', id), {
      ownerUid: params.uid,
      kind: params.kind,
      title: params.title.slice(0, 160),
      sourceLabel: (params.sourceLabel || 'TikTok Thread').slice(0, 160),
      payload: params.payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchUserSavedReports(
  uid: string
): Promise<SavedReportRecord[]> {
  const path = 'savedReports';
  try {
    const q = query(
      collection(db, 'savedReports'),
      where('ownerUid', '==', uid)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt?.toDate ? data.createdAt.toDate() : new Date();
      return {
        id: d.id,
        ownerUid: String(data.ownerUid),
        kind: data.kind as 'sentiment' | 'lyrics',
        title: String(data.title || 'Saved Output'),
        sourceLabel: String(data.sourceLabel || ''),
        payload: data.payload as SentimentAnalysisResult | LyricsResult,
        createdAtIso: ts.toISOString(),
      };
    });
    return items.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteUserSavedReport(id: string): Promise<void> {
  const path = `savedReports/${id}`;
  try {
    await deleteDoc(doc(db, 'savedReports', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteAllUserSavedReports(uid: string): Promise<number> {
  const reports = await fetchUserSavedReports(uid);
  await Promise.all(reports.map((r) => deleteUserSavedReport(r.id)));
  return reports.length;
}
