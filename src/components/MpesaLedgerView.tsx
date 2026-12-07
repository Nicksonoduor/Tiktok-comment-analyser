import React, { useEffect, useState } from 'react';
import {
  Activity,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import type {
  AiProviderId,
  MpesaTransactionRecord,
  RuntimeAppConfig,
  RuntimeHealthSnapshot,
} from '../types';
import { POCHI_DETAILS } from '../data/sampleKenyanComments';
import {
  DEFAULT_RUNTIME_CONFIG,
  sanitizeRuntimeConfigForClient,
} from '../utils/workspaceStore';

interface MpesaLedgerViewProps {
  records: MpesaTransactionRecord[];
  isAdmin: boolean;
  strictCashVerification: boolean;
  onToggleStrictMode: (next: boolean) => void;
  onRefresh: () => void;
  onUpdateStatus: (
    id: string,
    status: MpesaTransactionRecord['status'],
    tokenCode?: string
  ) => void;
  runtimeHealth?: RuntimeHealthSnapshot | null;
  runtimeLoading?: boolean;
  runtimeNotice?: string | null;
  onRefreshRuntimeHealth?: (discoverFresh?: boolean) => Promise<void>;
  onSaveRuntimeConfig?: (config: RuntimeAppConfig) => Promise<void>;
  onClearCooldowns?: () => Promise<void>;
}

const PROVIDER_LABELS: Record<AiProviderId, string> = {
  groq: 'Groq',
  cerebras: 'Cerebras',
  openrouter: 'OpenRouter',
  gemini: 'Gemini',
};

function parseListInput(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export const MpesaLedgerView: React.FC<MpesaLedgerViewProps> = ({
  records,
  isAdmin,
  strictCashVerification,
  onToggleStrictMode,
  onRefresh,
  onUpdateStatus,
  runtimeHealth,
  runtimeLoading = false,
  runtimeNotice = null,
  onRefreshRuntimeHealth,
  onSaveRuntimeConfig,
  onClearCooldowns,
}) => {
  const [adminSubView, setAdminSubView] = useState<'claims' | 'runtime'>('claims');

  const activeConfig = runtimeHealth?.runtimeConfig ?? DEFAULT_RUNTIME_CONFIG;
  const [autoHealDiscovery, setAutoHealDiscovery] = useState<boolean>(
    activeConfig.autoHealDiscovery
  );
  const [aiProviderOrderText, setAiProviderOrderText] = useState<string>(
    activeConfig.aiProviderOrder.join(', ')
  );
  const [youtubeLayerOrderText, setYoutubeLayerOrderText] = useState<string>(
    activeConfig.youtubeLayerOrder.join(', ')
  );
  const [groqModelsText, setGroqModelsText] = useState<string>(
    activeConfig.groqPreferredModels.join(', ')
  );
  const [cerebrasModelsText, setCerebrasModelsText] = useState<string>(
    activeConfig.cerebrasPreferredModels.join(', ')
  );
  const [openrouterModelsText, setOpenrouterModelsText] = useState<string>(
    activeConfig.openrouterPreferredModels.join(', ')
  );
  const [geminiModelsText, setGeminiModelsText] = useState<string>(
    activeConfig.geminiPreferredModels.join(', ')
  );
  const [ytPathKeywordsText, setYtPathKeywordsText] = useState<string>(
    activeConfig.youtubePathKeywords.join(', ')
  );
  const [ytTrackingParamsText, setYtTrackingParamsText] = useState<string>(
    activeConfig.youtubeTrackingParams.join(', ')
  );
  const [ttPathKeywordsText, setTtPathKeywordsText] = useState<string>(
    activeConfig.tiktokPathKeywords.join(', ')
  );
  const [ttAidText, setTtAidText] = useState<string>(activeConfig.tiktokCommentAid);

  useEffect(() => {
    const cfg = runtimeHealth?.runtimeConfig;
    if (!cfg) return;
    setAutoHealDiscovery(cfg.autoHealDiscovery);
    setAiProviderOrderText(cfg.aiProviderOrder.join(', '));
    setYoutubeLayerOrderText(cfg.youtubeLayerOrder.join(', '));
    setGroqModelsText(cfg.groqPreferredModels.join(', '));
    setCerebrasModelsText(cfg.cerebrasPreferredModels.join(', '));
    setOpenrouterModelsText(cfg.openrouterPreferredModels.join(', '));
    setGeminiModelsText(cfg.geminiPreferredModels.join(', '));
    setYtPathKeywordsText(cfg.youtubePathKeywords.join(', '));
    setYtTrackingParamsText(cfg.youtubeTrackingParams.join(', '));
    setTtPathKeywordsText(cfg.tiktokPathKeywords.join(', '));
    setTtAidText(cfg.tiktokCommentAid);
  }, [runtimeHealth?.runtimeConfig]);

  const applyDraftToForm = (cfg: RuntimeAppConfig) => {
    setAutoHealDiscovery(cfg.autoHealDiscovery);
    setAiProviderOrderText(cfg.aiProviderOrder.join(', '));
    setYoutubeLayerOrderText(cfg.youtubeLayerOrder.join(', '));
    setGroqModelsText(cfg.groqPreferredModels.join(', '));
    setCerebrasModelsText(cfg.cerebrasPreferredModels.join(', '));
    setOpenrouterModelsText(cfg.openrouterPreferredModels.join(', '));
    setGeminiModelsText(cfg.geminiPreferredModels.join(', '));
    setYtPathKeywordsText(cfg.youtubePathKeywords.join(', '));
    setYtTrackingParamsText(cfg.youtubeTrackingParams.join(', '));
    setTtPathKeywordsText(cfg.tiktokPathKeywords.join(', '));
    setTtAidText(cfg.tiktokCommentAid);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveRuntimeConfig) return;
    const nextVersion = Math.min(1_000_000, Math.max(1, (activeConfig.configVersion || 1) + 1));
    const draft = sanitizeRuntimeConfigForClient({
      aiProviderOrder: parseListInput(aiProviderOrderText) as RuntimeAppConfig['aiProviderOrder'],
      youtubeLayerOrder: parseListInput(
        youtubeLayerOrderText
      ) as RuntimeAppConfig['youtubeLayerOrder'],
      groqPreferredModels: parseListInput(groqModelsText),
      cerebrasPreferredModels: parseListInput(cerebrasModelsText),
      openrouterPreferredModels: parseListInput(openrouterModelsText),
      geminiPreferredModels: parseListInput(geminiModelsText),
      youtubePathKeywords: parseListInput(ytPathKeywordsText),
      youtubeTrackingParams: parseListInput(ytTrackingParamsText),
      tiktokPathKeywords: parseListInput(ttPathKeywordsText),
      tiktokCommentAid: ttAidText.trim(),
      autoHealDiscovery,
      configVersion: nextVersion,
    });
    applyDraftToForm(draft);
    await onSaveRuntimeConfig(draft);
  };

  const handleResetDefaults = () => {
    const nextVersion = Math.min(1_000_000, Math.max(1, (activeConfig.configVersion || 1) + 1));
    applyDraftToForm({
      ...DEFAULT_RUNTIME_CONFIG,
      configVersion: nextVersion,
    });
  };

  const statusLabel = (s: MpesaTransactionRecord['status']) => {
    if (s === 'verified_prototype') return 'Cash Confirmed';
    if (s === 'flagged') return 'Flagged Scam';
    return 'Pending Check';
  };

  const statusColor = (s: MpesaTransactionRecord['status']) => {
    if (s === 'verified_prototype') return 'text-teal-700';
    if (s === 'flagged') return 'text-[#E11D48]';
    return 'text-amber-700';
  };

  const nowMs = Date.now();
  const cooledModels = (runtimeHealth?.modelHealth ?? []).filter(
    (entry) => entry.cooldownUntilMs !== null && entry.cooldownUntilMs > nowMs
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {isAdmin
              ? `Pochi La Biashara · ${POCHI_DETAILS.number} · ${POCHI_DETAILS.recipient}`
              : 'Private Account Receipts · M-Pesa Pochi Checkout'}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            {isAdmin
              ? adminSubView === 'runtime'
                ? 'Owner Auto-Heal & Runtime Rules'
                : 'Admin M-Pesa Reconciliation Ledger'
              : 'My M-Pesa Receipts'}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            {isAdmin
              ? adminSubView === 'runtime'
                ? 'Live AI model auto-discovery, cooldown circuit breakers, and hot-patchable YouTube/TikTok URL rules stored in Firestore.'
                : `Compare submitted M-Pesa claims against your actual ${POCHI_DETAILS.number} Pochi balance, activate access tokens, or block suspicious codes.`
              : 'Private history of your own M-Pesa submissions and issued access tokens. You only see your own account receipts.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && (
            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setAdminSubView('claims')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  adminSubView === 'claims'
                    ? 'bg-[#0B0B0F] text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                M-Pesa Claims
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminSubView('runtime');
                  if (!runtimeHealth && onRefreshRuntimeHealth) {
                    void onRefreshRuntimeHealth(false);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  adminSubView === 'runtime'
                    ? 'bg-[#0B0B0F] text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                Auto-Heal &amp; Rules
              </button>
            </div>
          )}

          {(!isAdmin || adminSubView === 'claims') && (
            <button
              type="button"
              onClick={onRefresh}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          )}
        </div>
      </div>

      {/* Claims View (Default for Admin, Always for Regular Users) */}
      {(!isAdmin || adminSubView === 'claims') && (
        <>
          {isAdmin && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                {strictCashVerification ? (
                  <ShieldCheck className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {strictCashVerification
                      ? 'Strict Cash-Flow Mode (Owner Confirmation Required)'
                      : 'Prototype Demo Mode (Auto-Unlock Valid Full SMS)'}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {strictCashVerification
                      ? 'All claims (full SMS and code-only) stay Pending until you confirm cash on 0116343338.'
                      : 'Full SMS passing anti-scam checks activates tokens immediately; code-only entries still wait for you.'}
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleStrictMode(false)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    !strictCashVerification
                      ? 'bg-[#0B0B0F] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Prototype Mode
                </button>
                <button
                  type="button"
                  onClick={() => onToggleStrictMode(true)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    strictCashVerification
                      ? 'bg-[#0B0B0F] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Strict Cash Mode
                </button>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {records.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <p className="text-sm font-medium text-slate-900">
                  No M-Pesa submissions yet
                </p>
                <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                  Submitted M-Pesa confirmation codes and issued access tokens will appear privately here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">M-Pesa Code</th>
                      <th className="py-2.5 px-4">Token</th>
                      <th className="py-2.5 px-4">Bundle</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4">Checks &amp; Flags</th>
                      <th className="py-2.5 px-4">Status</th>
                      {isAdmin && (
                        <th className="py-2.5 px-4 text-right">Admin Action</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {records.map((rec) => (
                      <tr key={rec.id} className="align-top hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {rec.code}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-teal-700 whitespace-nowrap">
                          {rec.issuedTokenCode || '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                          {rec.planLabel}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-slate-800 whitespace-nowrap">
                          {rec.parsedAmount !== null && rec.parsedAmount > 0
                            ? `KES ${rec.parsedAmount}`
                            : `KES ${rec.expectedAmount} (exp)`}
                        </td>
                        <td className="py-3 px-4 text-xs max-w-xs space-y-1">
                          {rec.checks && rec.checks.length > 0 && (
                            <div className="text-teal-800">
                              {rec.checks.join(' · ')}
                            </div>
                          )}
                          {rec.riskFlags && rec.riskFlags.length > 0 && (
                            <div className="text-amber-800 font-medium">
                              Flags: {rec.riskFlags.join(' · ')}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-500 break-words">
                            {rec.rawInput}
                          </div>
                        </td>
                        <td
                          className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${statusColor(
                            rec.status
                          )}`}
                        >
                          {statusLabel(rec.status)}
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {rec.status !== 'verified_prototype' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateStatus(
                                      rec.id,
                                      'verified_prototype',
                                      rec.issuedTokenCode
                                    )
                                  }
                                  className="px-2.5 py-1 text-xs font-medium text-white bg-teal-700 rounded hover:bg-teal-800 whitespace-nowrap shrink-0"
                                >
                                  Confirm Cash
                                </button>
                              )}
                              {rec.status !== 'flagged' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateStatus(
                                      rec.id,
                                      'flagged',
                                      rec.issuedTokenCode
                                    )
                                  }
                                  className="px-2.5 py-1 text-xs font-medium text-[#E11D48] bg-rose-50 border border-rose-200 rounded hover:bg-rose-100 whitespace-nowrap shrink-0"
                                >
                                  Flag Scam
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Owner-Only Self-Healing & Hot-Patch Runtime Rules Sub-View */}
      {isAdmin && adminSubView === 'runtime' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Activity className="w-4 h-4 text-teal-700" />
                Live Discovery &amp; Circuit Breaker Snapshot
              </div>
              <p className="text-xs text-slate-600 font-mono tabular-nums">
                Active Rule Version: v{activeConfig.configVersion}
                {runtimeHealth?.lastFirestoreSyncAtMs
                  ? ` · Synced ${new Date(runtimeHealth.lastFirestoreSyncAtMs).toLocaleTimeString()}`
                  : ' · Ready to sync'}
              </p>
              {runtimeNotice && (
                <p className="text-xs font-medium text-teal-800">{runtimeNotice}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={runtimeLoading}
                onClick={() => onRefreshRuntimeHealth && void onRefreshRuntimeHealth(true)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0B0B0F] rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${runtimeLoading ? 'animate-spin' : ''}`} />
                Refresh Live Discovery
              </button>
              <button
                type="button"
                disabled={runtimeLoading}
                onClick={() => onClearCooldowns && void onClearCooldowns()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Cooldowns
              </button>
            </div>
          </div>

          {/* Discovered Models & Circuit Breaker Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Discovered Live Models (By Provider)
              </h2>
              <div className="space-y-2.5 text-xs">
                {(['groq', 'cerebras', 'openrouter', 'gemini'] as AiProviderId[]).map((pid) => {
                  const list = runtimeHealth?.discoveredModels?.[pid] ?? [];
                  return (
                    <div key={pid} className="border-t border-slate-100 pt-2 first:border-t-0 first:pt-0">
                      <div className="font-semibold text-slate-800">{PROVIDER_LABELS[pid]}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-600 break-words">
                        {list.length > 0
                          ? list.slice(0, 6).join(', ')
                          : 'No live scan cached yet (uses preferred list or click Refresh Live Discovery)'}
                      </div>
                    </div>
                  );
                })}
              </div>

              {cooledModels.length > 0 && (
                <div className="border-t border-amber-200 pt-3 mt-3 space-y-1.5">
                  <div className="text-xs font-semibold text-amber-800">
                    Circuit Breaker Cooldowns ({cooledModels.length})
                  </div>
                  {cooledModels.map((m) => {
                    const minsLeft = Math.max(
                      1,
                      Math.ceil(((m.cooldownUntilMs ?? nowMs) - nowMs) / 60_000)
                    );
                    return (
                      <div
                        key={`${m.provider}:${m.model}`}
                        className="text-[11px] font-mono text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5"
                      >
                        {PROVIDER_LABELS[m.provider]} · {m.model} — {minsLeft}m left (
                        {m.cooldownReason || m.lastError || 'error'})
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Adaptive Extractor Strategy Health
              </h2>
              {(runtimeHealth?.extractorStats ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  No extractions recorded in this server session yet. Extract a TikTok or YouTube thread to populate live strategy success/failure metrics.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {(runtimeHealth?.extractorStats ?? []).map((st) => (
                    <div key={st.key} className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-slate-800 truncate">
                          {st.key}
                        </div>
                        {st.lastError && (
                          <div className="text-[11px] text-rose-700 break-words mt-0.5">
                            {st.lastError}
                          </div>
                        )}
                      </div>
                      <div className="font-mono tabular-nums text-[11px] text-slate-600 shrink-0">
                        {st.successes} ok / {st.failures} fail
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Hot-Patch Runtime Configuration Form */}
          <form
            onSubmit={handleSaveForm}
            className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Hot-Patch Rules (Synced to Firestore &amp; Backend)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Update model priorities, YouTube/TikTok path keywords, tracking params, or TikTok comment app ID without redeploying code.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={autoHealDiscovery}
                  onChange={(e) => setAutoHealDiscovery(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0B0B0F]"
                />
                Enable Auto-Heal Discovery
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  AI Provider Order (groq, cerebras, openrouter, gemini)
                </span>
                <input
                  type="text"
                  value={aiProviderOrderText}
                  onChange={(e) => setAiProviderOrderText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  YouTube Layer Order (data_api, web_innertube, mweb_innertube)
                </span>
                <input
                  type="text"
                  value={youtubeLayerOrderText}
                  onChange={(e) => setYoutubeLayerOrderText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  Groq Preferred Models (up to 12)
                </span>
                <textarea
                  rows={2}
                  value={groqModelsText}
                  onChange={(e) => setGroqModelsText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  Cerebras Preferred Models (up to 12)
                </span>
                <textarea
                  rows={2}
                  value={cerebrasModelsText}
                  onChange={(e) => setCerebrasModelsText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  OpenRouter Free Models (up to 12)
                </span>
                <textarea
                  rows={2}
                  value={openrouterModelsText}
                  onChange={(e) => setOpenrouterModelsText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  Gemini Preferred Models (up to 12)
                </span>
                <textarea
                  rows={2}
                  value={geminiModelsText}
                  onChange={(e) => setGeminiModelsText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  YouTube URL Path Keywords
                </span>
                <input
                  type="text"
                  value={ytPathKeywordsText}
                  onChange={(e) => setYtPathKeywordsText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  YouTube Tracking Params to Strip (si, pp, feature...)
                </span>
                <input
                  type="text"
                  value={ytTrackingParamsText}
                  onChange={(e) => setYtTrackingParamsText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  TikTok URL Path Keywords
                </span>
                <input
                  type="text"
                  value={ttPathKeywordsText}
                  onChange={(e) => setTtPathKeywordsText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  TikTok Comment App ID (aid)
                </span>
                <input
                  type="text"
                  value={ttAidText}
                  onChange={(e) => setTtAidText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleResetDefaults}
                className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap"
              >
                Reset Defaults
              </button>

              <button
                type="submit"
                disabled={runtimeLoading}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#FE2C55] rounded-lg hover:bg-[#E02449] disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                Save Runtime Rules (v{Math.min(1_000_000, (activeConfig.configVersion || 1) + 1)})
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

