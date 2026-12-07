import { useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  BarChart3,
  Bookmark,
  CreditCard,
  FileSpreadsheet,
  KeyRound,
  LogIn,
  LogOut,
  Menu,
  Music,
  ReceiptText,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import { authFetch, buildProxyHtmlMessage, parseApiResponse } from './utils/authFetch';
import type {
  AccessTokenRecord,
  CommentItem,
  LyricsResult,
  MpesaTransactionRecord,
  PlanId,
  RuntimeAppConfig,
  RuntimeHealthSnapshot,
  SavedReportRecord,
  SentimentAnalysisResult,
  ToolId,
  UserWorkspaceState,
} from './types';
import { SAMPLE_KENYAN_COMMENTS } from './data/sampleKenyanComments';
import {
  adminUpdateClaimAndToken,
  canRunToolWithWorkspace,
  consumeToolCreditOrTrial,
  DEFAULT_RUNTIME_CONFIG,
  deleteAllUserSavedReports,
  deleteUserSavedReport,
  fetchAccessTokenByCode,
  fetchBillingMode,
  fetchRuntimeConfig,
  fetchUserOrAdminClaims,
  fetchUserSavedReports,
  fetchUserTokens,
  getWorkspaceToolLabel,
  isTokenUsable,
  isVerifiedAdmin,
  linkTokenToWorkspace,
  persistMpesaClaimAndToken,
  saveAdminRuntimeConfig,
  saveUserReport,
  setAdminBillingMode,
  syncUserProfileAndWorkspace,
} from './utils/workspaceStore';
import { CommentExtractorView } from './components/CommentExtractorView';
import { SentimentInsightsView } from './components/SentimentInsightsView';
import { LyricsStudioView } from './components/LyricsStudioView';
import { MpesaPricingView } from './components/MpesaPricingView';
import { MpesaLedgerView } from './components/MpesaLedgerView';
import { SavedReportsView } from './components/SavedReportsView';

type ActiveTab =
  | 'extractor'
  | 'sentiment'
  | 'lyrics'
  | 'saved'
  | 'pricing'
  | 'ledger';

const TAB_TITLES: Record<ActiveTab, string> = {
  extractor: 'Comment Extractor',
  sentiment: 'Sentiment & Plan',
  lyrics: 'Lyrics & Poems',
  saved: 'Saved Library',
  pricing: 'Tokens & M-Pesa',
  ledger: 'Receipts & Ledger',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('extractor');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [workspace, setWorkspace] = useState<UserWorkspaceState | null>(null);
  const [activeToken, setActiveToken] = useState<AccessTokenRecord | null>(null);
  const [userTokens, setUserTokens] = useState<AccessTokenRecord[]>([]);
  const [ledgerRecords, setLedgerRecords] = useState<MpesaTransactionRecord[]>(
    []
  );
  const [savedReports, setSavedReports] = useState<SavedReportRecord[]>([]);
  const [strictCashVerification, setStrictCashVerification] = useState(true);
  const [anonymizeHandles, setAnonymizeHandles] = useState(true);

  const [comments, setComments] = useState<CommentItem[]>([]);
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [sentimentResult, setSentimentResult] =
    useState<SentimentAnalysisResult | null>(null);
  const [lyricsResult, setLyricsResult] = useState<LyricsResult | null>(null);
  const [runtimeHealth, setRuntimeHealth] =
    useState<RuntimeHealthSnapshot | null>(null);
  const [runtimeLoading, setRuntimeLoading] = useState(false);
  const [runtimeNotice, setRuntimeNotice] = useState<string | null>(null);

  const loadUserData = useCallback(async (currentUser: User) => {
    const ws = await syncUserProfileAndWorkspace(currentUser);
    setWorkspace(ws);

    const [tokensList, claimsList, reportsList, billingStrict] =
      await Promise.all([
        fetchUserTokens(currentUser.uid),
        fetchUserOrAdminClaims(currentUser),
        fetchUserSavedReports(currentUser.uid),
        fetchBillingMode(),
      ]);

    setUserTokens(tokensList);
    setLedgerRecords(claimsList);
    setSavedReports(reportsList);
    setStrictCashVerification(billingStrict);

    if (ws.activeTokenCode) {
      const linked = await fetchAccessTokenByCode(ws.activeTokenCode);
      setActiveToken(linked);
    } else {
      setActiveToken(null);
    }

    if (isVerifiedAdmin(currentUser)) {
      const fsRuntime = await fetchRuntimeConfig();
      if (fsRuntime) {
        setRuntimeHealth((prev) => ({
          runtimeConfig: fsRuntime,
          lastFirestoreSyncAtMs: prev?.lastFirestoreSyncAtMs ?? Date.now(),
          discoveredModels: prev?.discoveredModels ?? {
            groq: [],
            cerebras: [],
            openrouter: [],
            gemini: [],
          },
          modelHealth: prev?.modelHealth ?? [],
          extractorStats: prev?.extractorStats ?? [],
        }));
      }
      try {
        const resp = await authFetch('/api/admin/runtime-health?sync=1', {
          method: 'GET',
        });
        const parsed = await parseApiResponse(resp);
        if (resp.ok && !parsed.parseFailed && !parsed.isHtmlResponse) {
          setRuntimeHealth(parsed.data as unknown as RuntimeHealthSnapshot);
        }
      } catch {
        // Non-fatal if preview backend is temporarily offline
      }
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          await loadUserData(nextUser);
        } catch (err) {
          setAuthError(
            err instanceof Error
              ? 'Could not load your private workspace.'
              : 'Workspace error.'
          );
        }
      } else {
        setWorkspace(null);
        setActiveToken(null);
        setUserTokens([]);
        setLedgerRecords([]);
        setSavedReports([]);
        setComments([]);
        setSentimentResult(null);
        setLyricsResult(null);
        setRuntimeHealth(null);
        setRuntimeNotice(null);
      }
    });
    return () => unsub();
  }, [loadUserData]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Google Sign-In was cancelled or blocked.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleSetComments = (
    next: CommentItem[],
    label: string,
    mode: 'replace' | 'blend' = 'replace'
  ) => {
    if (mode === 'blend' && comments.length > 0 && next.length > 0) {
      const seen = new Set(
        comments.map((c) => `${c.platform || 'social'}:${c.id}:${c.text}`)
      );
      const additions = next.filter(
        (c) => !seen.has(`${c.platform || 'social'}:${c.id}:${c.text}`)
      );
      const merged = [...comments, ...additions];
      setComments(merged);
      setSourceLabel(
        sourceLabel ? `${sourceLabel} + ${label}` : label
      );
    } else {
      setComments(next);
      setSourceLabel(label);
    }
    setSentimentResult(null);
    setLyricsResult(null);
  };

  const handleLoadSample = () => {
    handleSetComments(
      SAMPLE_KENYAN_COMMENTS,
      'Kenyan Streetwear Drop (Sample)',
      'replace'
    );
  };

  const adminUser = isVerifiedAdmin(user);

  const handleConsumeTrial = async (tool: ToolId) => {
    if (!user || !workspace) return;
    if (adminUser) return;
    const res = await consumeToolCreditOrTrial(
      user.uid,
      tool,
      workspace,
      activeToken,
      adminUser
    );
    setWorkspace(res.workspace);
    setActiveToken(res.activeToken);
    if (res.activeToken) {
      setUserTokens((prev) =>
        prev.map((t) =>
          t.code === res.activeToken?.code ? res.activeToken : t
        )
      );
    }
  };

  const handleSubmitMpesaClaim = async (params: {
    planId: PlanId;
    rawInput: string;
    record: MpesaTransactionRecord;
    issuedTokenCode: string;
    creditsTotal: number;
    expiresAtMs: number;
    unlocked: boolean;
  }) => {
    if (!user) return;
    const tokenDoc = await persistMpesaClaimAndToken({
      user,
      record: params.record,
      issuedTokenCode: params.issuedTokenCode,
      creditsTotal: params.creditsTotal,
      expiresAtMs: params.expiresAtMs,
      unlocked: params.unlocked,
    });
    setUserTokens((prev) => [tokenDoc, ...prev]);
    setLedgerRecords((prev) => [
      { ...params.record, ownerUid: user.uid, ownerEmail: user.email || '' },
      ...prev,
    ]);
    if (params.unlocked && workspace) {
      setActiveToken(tokenDoc);
      setWorkspace({ ...workspace, activeTokenCode: tokenDoc.code });
    }
  };

  const handleRedeemTokenCode = async (code: string) => {
    if (!user || !workspace) return;
    const tok = await linkTokenToWorkspace(user.uid, code);
    setActiveToken(tok);
    setWorkspace({ ...workspace, activeTokenCode: tok.code });
  };

  const handleRefreshTokenStatus = async (
    claim: MpesaTransactionRecord
  ): Promise<boolean> => {
    if (!user) return false;
    await loadUserData(user);
    if (claim.issuedTokenCode) {
      const tok = await fetchAccessTokenByCode(claim.issuedTokenCode);
      if (tok && isTokenUsable(tok)) {
        await linkTokenToWorkspace(user.uid, tok.code);
        setActiveToken(tok);
        return true;
      }
    }
    return false;
  };

  const handleToggleStrictMode = async (next: boolean) => {
    if (!user || !isVerifiedAdmin(user)) return;
    await setAdminBillingMode(user.uid, next);
    setStrictCashVerification(next);
    try {
      await authFetch('/api/mpesa/mode', {
        method: 'POST',
        body: JSON.stringify({ strictCashVerification: next }),
      });
    } catch {
      // Non-fatal mirror
    }
  };

  const handleUpdateLedgerStatus = async (
    id: string,
    status: MpesaTransactionRecord['status'],
    tokenCode?: string
  ) => {
    if (!user || !isVerifiedAdmin(user)) return;
    await adminUpdateClaimAndToken({ claimId: id, tokenCode, status });
    await loadUserData(user);
  };

  const handleRefreshRuntimeHealth = async (discoverFresh = false) => {
    if (!user || !isVerifiedAdmin(user)) return;
    setRuntimeLoading(true);
    setRuntimeNotice(null);
    try {
      const resp = await authFetch(
        `/api/admin/runtime-health?sync=1${discoverFresh ? '&refresh=1' : ''}`,
        { method: 'GET' }
      );
      const parsed = await parseApiResponse(resp);
      if (parsed.isHtmlResponse || parsed.isCookieCheckRedirect) {
        setRuntimeNotice(
          buildProxyHtmlMessage({
            isCookieCheckRedirect: parsed.isCookieCheckRedirect,
            status: resp.status,
            htmlTitle: parsed.htmlTitle,
          })
        );
        return;
      }
      if (!resp.ok || parsed.parseFailed) {
        setRuntimeNotice(
          String(parsed.data.error || `Failed to refresh discovery (HTTP ${resp.status}).`)
        );
        return;
      }
      setRuntimeHealth(parsed.data as unknown as RuntimeHealthSnapshot);
      setRuntimeNotice(
        discoverFresh
          ? 'Live AI models discovered and synced.'
          : 'Runtime health snapshot refreshed.'
      );
    } catch (err) {
      setRuntimeNotice(
        err instanceof Error ? err.message : 'Failed to refresh runtime health.'
      );
    } finally {
      setRuntimeLoading(false);
    }
  };

  const handleSaveRuntimeConfig = async (nextConfig: RuntimeAppConfig) => {
    if (!user || !isVerifiedAdmin(user)) return;
    setRuntimeLoading(true);
    setRuntimeNotice(null);
    try {
      const saved = await saveAdminRuntimeConfig(user.uid, nextConfig);
      const resp = await authFetch('/api/admin/runtime-config', {
        method: 'POST',
        body: JSON.stringify({ runtimeConfig: saved }),
      });
      const parsed = await parseApiResponse(resp);
      if (resp.ok && !parsed.parseFailed && !parsed.isHtmlResponse && parsed.data.snapshot) {
        setRuntimeHealth(parsed.data.snapshot as RuntimeHealthSnapshot);
      } else {
        setRuntimeHealth((prev) => ({
          runtimeConfig: saved,
          lastFirestoreSyncAtMs: Date.now(),
          discoveredModels: prev?.discoveredModels ?? {
            groq: [],
            cerebras: [],
            openrouter: [],
            gemini: [],
          },
          modelHealth: prev?.modelHealth ?? [],
          extractorStats: prev?.extractorStats ?? [],
        }));
      }
      setRuntimeNotice(
        `Saved Runtime Rules v${saved.configVersion} to Firestore & live server.`
      );
    } catch (err) {
      setRuntimeNotice(
        err instanceof Error ? err.message : 'Could not save runtime rules.'
      );
    } finally {
      setRuntimeLoading(false);
    }
  };

  const handleClearCooldowns = async () => {
    if (!user || !isVerifiedAdmin(user)) return;
    setRuntimeLoading(true);
    setRuntimeNotice(null);
    try {
      const resp = await authFetch('/api/admin/clear-cooldowns', { method: 'POST' });
      const parsed = await parseApiResponse(resp);
      if (parsed.isHtmlResponse || parsed.isCookieCheckRedirect) {
        setRuntimeNotice(
          buildProxyHtmlMessage({
            isCookieCheckRedirect: parsed.isCookieCheckRedirect,
            status: resp.status,
            htmlTitle: parsed.htmlTitle,
          })
        );
        return;
      }
      if (!resp.ok || parsed.parseFailed) {
        setRuntimeNotice(
          String(parsed.data.error || `Failed to reset cooldowns (HTTP ${resp.status}).`)
        );
        return;
      }
      setRuntimeHealth(parsed.data as unknown as RuntimeHealthSnapshot);
      setRuntimeNotice('Cleared all model cooldowns and extractor failure counters.');
    } catch (err) {
      setRuntimeNotice(
        err instanceof Error ? err.message : 'Failed to clear cooldowns.'
      );
    } finally {
      setRuntimeLoading(false);
    }
  };

  const handleSaveSentiment = async (res: SentimentAnalysisResult) => {
    if (!user) return;
    const id = await saveUserReport({
      uid: user.uid,
      kind: 'sentiment',
      title: `${res.overallSentiment} Sentiment — ${sourceLabel || 'Comment Thread'}`,
      sourceLabel,
      payload: res,
    });
    setSavedReports((prev) => [
      {
        id,
        ownerUid: user.uid,
        kind: 'sentiment',
        title: `${res.overallSentiment} Sentiment — ${sourceLabel || 'Comment Thread'}`,
        sourceLabel,
        payload: res,
        createdAtIso: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  const handleSaveLyrics = async (res: LyricsResult) => {
    if (!user) return;
    const id = await saveUserReport({
      uid: user.uid,
      kind: 'lyrics',
      title: res.title || 'Maoni Freestyle',
      sourceLabel,
      payload: res,
    });
    setSavedReports((prev) => [
      {
        id,
        ownerUid: user.uid,
        kind: 'lyrics',
        title: res.title || 'Maoni Freestyle',
        sourceLabel,
        payload: res,
        createdAtIso: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  const handleOpenSavedReport = (rep: SavedReportRecord) => {
    setSourceLabel(rep.sourceLabel);
    if (rep.kind === 'sentiment') {
      setSentimentResult(rep.payload as SentimentAnalysisResult);
      setActiveTab('sentiment');
    } else {
      setLyricsResult(rep.payload as LyricsResult);
      setActiveTab('lyrics');
    }
  };

  const handleDeleteSavedReport = async (id: string) => {
    await deleteUserSavedReport(id);
    setSavedReports((prev) => prev.filter((r) => r.id !== id));
  };

  const handleDeleteAllSavedReports = async () => {
    if (!user) return;
    await deleteAllUserSavedReports(user.uid);
    setSavedReports([]);
  };

  const selectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const tokenActive = isTokenUsable(activeToken);

  const maskEmail = (email?: string | null) => {
    if (!email || !email.includes('@')) return 'Private Session';
    const [local, domain] = email.split('@');
    if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
    return `${local.slice(0, 2)}***@${domain}`;
  };

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between p-5 pb-20 lg:pb-5 overflow-y-auto bg-[#0B0B0F] text-white">
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-[#25F4EE] shadow-[2px_0_0_#FE2C55]" />
            <span className="font-display text-lg font-bold tracking-tight text-white">
              Maoni Pulse
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            TikTok &amp; YouTube Intelligence
          </p>
        </div>

        <nav className="space-y-1">
          <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
            Studio Tools
          </div>

          <button
            type="button"
            onClick={() => selectTab('extractor')}
            className={`w-full min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'extractor'
                ? 'bg-white text-[#0B0B0F]'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              Extractor
            </span>
            <span
              className={`font-mono tabular-nums text-[11px] shrink-0 ${
                activeTab === 'extractor' ? 'text-[#FE2C55]' : 'text-[#25F4EE]'
              }`}
            >
              {getWorkspaceToolLabel(workspace, activeToken, 'extractor', adminUser)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => selectTab('sentiment')}
            className={`w-full min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'sentiment'
                ? 'bg-white text-[#0B0B0F]'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <BarChart3 className="w-4 h-4 shrink-0" />
              Sentiment &amp; Plan
            </span>
            <span
              className={`font-mono tabular-nums text-[11px] shrink-0 ${
                activeTab === 'sentiment' ? 'text-[#FE2C55]' : 'text-[#25F4EE]'
              }`}
            >
              {getWorkspaceToolLabel(workspace, activeToken, 'sentiment', adminUser)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => selectTab('lyrics')}
            className={`w-full min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'lyrics'
                ? 'bg-white text-[#0B0B0F]'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Music className="w-4 h-4 shrink-0" />
              Lyrics &amp; Poems
            </span>
            <span
              className={`font-mono tabular-nums text-[11px] shrink-0 ${
                activeTab === 'lyrics' ? 'text-[#FE2C55]' : 'text-[#25F4EE]'
              }`}
            >
              {getWorkspaceToolLabel(workspace, activeToken, 'lyrics', adminUser)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => selectTab('saved')}
            className={`w-full min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'saved'
                ? 'bg-white text-[#0B0B0F]'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Bookmark className="w-4 h-4 shrink-0" />
              Saved Library
            </span>
            <span className="font-mono tabular-nums text-[11px] shrink-0 text-slate-400">
              {savedReports.length}
            </span>
          </button>
        </nav>

        <nav className="space-y-1">
          <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
            Tokens &amp; M-Pesa
          </div>

          <button
            type="button"
            onClick={() => selectTab('pricing')}
            className={`w-full min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'pricing'
                ? 'bg-white text-[#0B0B0F]'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <CreditCard className="w-4 h-4 shrink-0" />
              Tokens &amp; M-Pesa
            </span>
            <span className="font-mono text-[11px] shrink-0 text-[#25F4EE]">
              {adminUser
                ? 'Unlimited'
                : tokenActive && activeToken
                ? `${activeToken.creditsRemaining} left`
                : 'KES 10–50'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => selectTab('ledger')}
            className={`w-full min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              activeTab === 'ledger'
                ? 'bg-white text-[#0B0B0F]'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <ReceiptText className="w-4 h-4 shrink-0" />
              {adminUser ? 'Admin Ledger' : 'My Receipts'}
            </span>
            <span className="font-mono tabular-nums text-[11px] shrink-0 text-slate-400">
              {ledgerRecords.length}
            </span>
          </button>
        </nav>
      </div>

      {/* Bottom Workspace Info */}
      <div className="border-t border-white/10 pt-4 space-y-3">
        {tokenActive && activeToken && (
          <div className="bg-white/[0.06] border border-[#25F4EE]/30 rounded-lg p-2.5 text-[11px]">
            <div className="flex items-center gap-1.5 text-[#25F4EE] font-semibold">
              <KeyRound className="w-3 h-3" />
              {activeToken.code}
            </div>
            <div className="mt-0.5 text-slate-300 font-mono tabular-nums">
              {activeToken.creditsRemaining}/{activeToken.creditsTotal} credits remaining
            </div>
          </div>
        )}

        <div className="text-[11px] text-slate-400">
          M-Pesa Pochi Checkout · Private &amp; Verified
        </div>

        {user ? (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
            <div className="min-w-0">
              <div className="text-xs font-medium text-white truncate">
                {user.displayName?.split(' ')[0] || 'Creator'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {maskEmail(user.email)}
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="p-2 text-slate-400 hover:text-white rounded-md hover:bg-white/10 shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleSignIn}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#0B0B0F] bg-[#25F4EE] rounded-lg hover:bg-[#1de2dc]"
          >
            <LogIn className="w-3.5 h-3.5" />
            Sign In with Google
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F7FA] text-slate-900 flex pb-16 lg:pb-0">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-[#0B0B0F] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0B0B0F] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute top-4 right-4 z-20 p-1.5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-1 text-slate-700 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-bold text-slate-900 whitespace-nowrap">
                Maoni Pulse
              </span>
              <span aria-hidden="true">/</span>
              <span className="truncate">{TAB_TITLES[activeTab]}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {adminUser ? (
              <button
                type="button"
                onClick={() => selectTab('ledger')}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono font-semibold text-[#0B0B0F] bg-[#25F4EE]/30 border border-[#25F4EE] rounded-lg whitespace-nowrap shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Owner Unlimited
              </button>
            ) : (
              tokenActive &&
              activeToken && (
                <button
                  type="button"
                  onClick={() => selectTab('pricing')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono font-semibold text-[#0B0B0F] bg-[#25F4EE]/30 border border-[#25F4EE] rounded-lg whitespace-nowrap shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {activeToken.creditsRemaining}/{activeToken.creditsTotal}
                </button>
              )
            )}

            {!user && authReady && (
              <button
                type="button"
                onClick={handleSignIn}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B0B0F] rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 text-[#25F4EE]" />
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => selectTab(adminUser ? 'ledger' : 'pricing')}
              className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-[#FE2C55] rounded-lg hover:bg-[#E02449] transition-colors whitespace-nowrap shrink-0"
            >
              {adminUser ? 'Admin Ledger' : tokenActive ? 'Add Token' : 'KES 10–50'}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8 max-w-6xl w-full mx-auto space-y-6">
          {/* Private Account Sign-In Banner when Signed Out */}
          {authReady && !user && (
            <div className="bg-[#0B0B0F] text-white rounded-xl p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border border-white/10">
              <div className="space-y-1">
                <div className="text-xs font-mono uppercase tracking-wide text-[#25F4EE]">
                  Private Workspace · Cross-Device Sync
                </div>
                <h2 className="text-base sm:text-lg font-bold">
                  Sign in with Google to keep your tokens, trials &amp; PDFs strictly private
                </h2>
                <p className="text-xs text-slate-300 max-w-2xl">
                  Your 5 free runs per tool, KES 10–50 M-Pesa access tokens, and saved reports belong only to your account—and follow you seamlessly across phone and laptop.
                </p>
                {authError && (
                  <p className="text-xs text-[#FE2C55] pt-1">{authError}</p>
                )}
              </div>
              <button
                type="button"
                onClick={handleSignIn}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-[#0B0B0F] bg-[#25F4EE] rounded-lg hover:bg-[#1de2dc] transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-4 h-4" />
                Continue with Google
              </button>
            </div>
          )}

          {activeTab === 'extractor' && (
            <CommentExtractorView
              comments={comments}
              sourceLabel={sourceLabel}
              remainingLabel={getWorkspaceToolLabel(
                workspace,
                activeToken,
                'extractor',
                adminUser
              )}
              canRun={canRunToolWithWorkspace(
                workspace,
                activeToken,
                'extractor',
                adminUser
              )}
              isSignedIn={Boolean(user)}
              anonymizeHandles={anonymizeHandles}
              onToggleAnonymize={setAnonymizeHandles}
              onSetComments={handleSetComments}
              onConsumeTrial={() => handleConsumeTrial('extractor')}
              onOpenPricing={() => selectTab('pricing')}
              onRequestSignIn={handleSignIn}
              onNavigateTool={(tool) => selectTab(tool)}
              onLoadSample={handleLoadSample}
            />
          )}

          {activeTab === 'sentiment' && (
            <SentimentInsightsView
              comments={comments}
              sourceLabel={sourceLabel}
              remainingLabel={getWorkspaceToolLabel(
                workspace,
                activeToken,
                'sentiment',
                adminUser
              )}
              canRun={canRunToolWithWorkspace(
                workspace,
                activeToken,
                'sentiment',
                adminUser
              )}
              isSignedIn={Boolean(user)}
              anonymizeHandles={anonymizeHandles}
              onToggleAnonymize={setAnonymizeHandles}
              result={sentimentResult}
              onResult={setSentimentResult}
              onConsumeTrial={() => handleConsumeTrial('sentiment')}
              onSaveReport={handleSaveSentiment}
              onOpenPricing={() => selectTab('pricing')}
              onRequestSignIn={handleSignIn}
              onLoadSample={handleLoadSample}
            />
          )}

          {activeTab === 'lyrics' && (
            <LyricsStudioView
              comments={comments}
              sourceLabel={sourceLabel}
              remainingLabel={getWorkspaceToolLabel(
                workspace,
                activeToken,
                'lyrics',
                adminUser
              )}
              canRun={canRunToolWithWorkspace(
                workspace,
                activeToken,
                'lyrics',
                adminUser
              )}
              isSignedIn={Boolean(user)}
              anonymizeHandles={anonymizeHandles}
              onToggleAnonymize={setAnonymizeHandles}
              result={lyricsResult}
              onResult={setLyricsResult}
              onConsumeTrial={() => handleConsumeTrial('lyrics')}
              onSaveReport={handleSaveLyrics}
              onOpenPricing={() => selectTab('pricing')}
              onRequestSignIn={handleSignIn}
              onLoadSample={handleLoadSample}
            />
          )}

          {activeTab === 'saved' && (
            <SavedReportsView
              reports={savedReports}
              isSignedIn={Boolean(user)}
              onOpenReport={handleOpenSavedReport}
              onDeleteReport={handleDeleteSavedReport}
              onDeleteAllReports={handleDeleteAllSavedReports}
            />
          )}

          {activeTab === 'pricing' && (
            <MpesaPricingView
              workspace={workspace}
              activeToken={activeToken}
              userTokens={userTokens}
              isSignedIn={Boolean(user)}
              isAdmin={adminUser}
              strictCashVerification={strictCashVerification}
              onSubmitMpesaClaim={handleSubmitMpesaClaim}
              onRedeemTokenCode={handleRedeemTokenCode}
              onRefreshTokenStatus={handleRefreshTokenStatus}
              onRequestSignIn={handleSignIn}
              onOpenLedger={() => selectTab('ledger')}
            />
          )}

          {activeTab === 'ledger' && (
            <MpesaLedgerView
              records={ledgerRecords}
              isAdmin={adminUser}
              strictCashVerification={strictCashVerification}
              onToggleStrictMode={handleToggleStrictMode}
              onRefresh={() => (user ? loadUserData(user) : Promise.resolve())}
              onUpdateStatus={handleUpdateLedgerStatus}
              runtimeHealth={
                adminUser
                  ? runtimeHealth ?? {
                      runtimeConfig: DEFAULT_RUNTIME_CONFIG,
                      lastFirestoreSyncAtMs: null,
                      discoveredModels: {
                        groq: [],
                        cerebras: [],
                        openrouter: [],
                        gemini: [],
                      },
                      modelHealth: [],
                      extractorStats: [],
                    }
                  : null
              }
              runtimeLoading={runtimeLoading}
              runtimeNotice={runtimeNotice}
              onRefreshRuntimeHealth={handleRefreshRuntimeHealth}
              onSaveRuntimeConfig={handleSaveRuntimeConfig}
              onClearCooldowns={handleClearCooldowns}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (44px+ touch targets, <12% viewport height) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0B0B0F] border-t border-white/10 grid grid-cols-5 h-16">
        <button
          type="button"
          onClick={() => selectTab('extractor')}
          className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${
            activeTab === 'extractor' ? 'text-[#25F4EE]' : 'text-slate-400'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          Extract
        </button>
        <button
          type="button"
          onClick={() => selectTab('sentiment')}
          className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${
            activeTab === 'sentiment' ? 'text-[#25F4EE]' : 'text-slate-400'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          Sentiment
        </button>
        <button
          type="button"
          onClick={() => selectTab('lyrics')}
          className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${
            activeTab === 'lyrics' ? 'text-[#25F4EE]' : 'text-slate-400'
          }`}
        >
          <Music className="w-4 h-4" />
          Lyrics
        </button>
        <button
          type="button"
          onClick={() => selectTab('saved')}
          className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${
            activeTab === 'saved' ? 'text-[#25F4EE]' : 'text-slate-400'
          }`}
        >
          <Bookmark className="w-4 h-4" />
          Saved
        </button>
        <button
          type="button"
          onClick={() => selectTab('pricing')}
          className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${
            activeTab === 'pricing' ? 'text-[#FE2C55]' : 'text-slate-400'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          M-Pesa
        </button>
      </nav>
    </div>
  );
}
