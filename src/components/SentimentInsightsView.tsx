import React, { useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileDown,
  FileText,
  Loader2,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import type {
  CommentItem,
  SentimentAnalysisResult,
  SentimentPdfTemplateId,
} from '../types';
import { authFetch, parseApiResponse } from '../utils/authFetch';
import { maskCommentHandles } from '../utils/workspaceStore';
import {
  buildSentimentMarkdown,
  downloadCommentsCsv,
  downloadJson,
  downloadSentimentMarkdown,
  downloadSentimentWordDoc,
} from '../utils/exports';
import {
  downloadSentimentPdf,
  SENTIMENT_PDF_TEMPLATES,
} from '../utils/pdfTemplates';

interface SentimentInsightsViewProps {
  comments: CommentItem[];
  sourceLabel: string;
  remainingLabel: string;
  canRun: boolean;
  isSignedIn: boolean;
  anonymizeHandles: boolean;
  onToggleAnonymize: (next: boolean) => void;
  result: SentimentAnalysisResult | null;
  onResult: (res: SentimentAnalysisResult) => void;
  onConsumeTrial: () => Promise<void> | void;
  onSaveReport?: (res: SentimentAnalysisResult) => Promise<void>;
  onOpenPricing: () => void;
  onRequestSignIn: () => void;
  onLoadSample: () => void;
}

export const SentimentInsightsView: React.FC<SentimentInsightsViewProps> = ({
  comments,
  sourceLabel,
  remainingLabel,
  canRun,
  isSignedIn,
  anonymizeHandles,
  onToggleAnonymize,
  result,
  onResult,
  onConsumeTrial,
  onSaveReport,
  onOpenPricing,
  onRequestSignIn,
  onLoadSample,
}) => {
  const [videoContext, setVideoContext] = useState('');
  const [loading, setLoading] = useState(false);
  const [retryingNote, setRetryingNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsFullTab, setNeedsFullTab] = useState(false);
  const [sentimentFilter, setSentimentFilter] = useState<string>('All');
  const [selectedPdfTemplate, setSelectedPdfTemplate] =
    useState<SentimentPdfTemplateId>('tiktok_pulse');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  const handleAnalyze = async () => {
    setErrorMsg(null);
    setNeedsFullTab(false);
    setRetryingNote(null);
    if (!isSignedIn) {
      onRequestSignIn();
      return;
    }
    if (!canRun) {
      onOpenPricing();
      return;
    }
    if (comments.length === 0) {
      setErrorMsg('Load or extract comments first before running sentiment analysis.');
      return;
    }

    setLoading(true);
    setSavedFlag(false);
    try {
      const payloadComments = anonymizeHandles
        ? maskCommentHandles(comments)
        : comments;

      const callAnalyze = async () => {
        const resp = await authFetch('/api/analyze/sentiment', {
          method: 'POST',
          body: JSON.stringify({
            comments: payloadComments,
            videoContext: videoContext.trim() || sourceLabel,
          }),
        });
        const parsed = await parseApiResponse(resp);
        return { resp, ...parsed };
      };

      let resultPayload = await callAnalyze();
      if (
        !resultPayload.resp.ok &&
        (resultPayload.resp.status === 503 || resultPayload.resp.status === 504)
      ) {
        setRetryingNote('Free-tier AI momentarily busy — retrying once automatically...');
        await new Promise((r) => setTimeout(r, 2500));
        resultPayload = await callAnalyze();
      }

      const {
        resp,
        data,
        rawText,
        contentType,
        parseFailed,
        isCookieCheckRedirect,
        isHtmlResponse,
      } = resultPayload;

      if (
        !resp.ok ||
        parseFailed ||
        !data ||
        typeof data.sentimentCounts !== 'object' ||
        !data.sentimentCounts
      ) {
        if (typeof data.error === 'string' && data.error) {
          setErrorMsg(data.error);
        } else if (isCookieCheckRedirect) {
          setNeedsFullTab(true);
          setErrorMsg(
            'Your browser blocked or expired the preview iframe session cookie (__cookie_check). Open the app in its own full browser tab (or republish the live app link) so API requests reach the server.'
          );
        } else if (isHtmlResponse) {
          setNeedsFullTab(true);
          setErrorMsg(
            `Server returned an HTML page instead of JSON (HTTP ${resp.status}). Refresh the page or open in a full browser tab.`
          );
        } else {
          const snippet = rawText.replace(/\s+/g, ' ').trim().slice(0, 120);
          setErrorMsg(
            `Unexpected response (HTTP ${resp.status}${contentType ? ` · ${contentType}` : ''})${snippet ? `: ${snippet}` : ''}. Please retry in a few seconds.`
          );
        }
        return;
      }
      onResult(data as unknown as SentimentAnalysisResult);
      await onConsumeTrial();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setErrorMsg(
        msg
          ? `Connection interrupted (${msg}). Please retry—your credit was not deducted.`
          : 'Connection interrupted running sentiment analysis. Please retry.'
      );
    } finally {
      setRetryingNote(null);
      setLoading(false);
    }
  };

  const handleCopySummary = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(buildSentimentMarkdown(result, sourceLabel));
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 1800);
  };

  const handleSave = async () => {
    if (!result || !onSaveReport) return;
    setSaving(true);
    try {
      await onSaveReport(result);
      setSavedFlag(true);
    } finally {
      setSaving(false);
    }
  };

  const counts = result?.sentimentCounts ?? {
    positive: 0,
    neutral: 0,
    mixed: 0,
    negative: 0,
  };

  const totalCounts =
    (counts.positive ?? 0) +
    (counts.neutral ?? 0) +
    (counts.mixed ?? 0) +
    (counts.negative ?? 0);

  const pct = (val: number) =>
    totalCounts > 0 ? Math.round((val / totalCounts) * 100) : 0;

  const annotatedComments = Array.isArray(result?.annotatedComments)
    ? result.annotatedComments
    : [];
  const actionablePlan = Array.isArray(result?.actionablePlan)
    ? result.actionablePlan
    : [];
  const languageBreakdown = Array.isArray(result?.languageBreakdown)
    ? result.languageBreakdown
    : [];
  const buyerIntentSignals = Array.isArray(result?.buyerIntentSignals)
    ? result.buyerIntentSignals
    : [];
  const topThemes = Array.isArray(result?.topThemes) ? result.topThemes : [];
  const painPoints = Array.isArray(result?.painPoints) ? result.painPoints : [];

  const filteredAnnotated = annotatedComments.filter(
    (c) => sentimentFilter === 'All' || c.sentiment === sentimentFilter
  );

  const sentimentColorText = (s: string) => {
    if (s === 'Positive') return 'text-teal-700';
    if (s === 'Negative') return 'text-[#E11D48]';
    if (s === 'Mixed') return 'text-amber-700';
    return 'text-slate-600';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between no-print">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Tool 02 · {remainingLabel}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Sentiment &amp; Actionable Insights
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Built for Kenyan comment threads across English, Kiswahili, and Sheng—catching sarcasm, buyer intent, objections, and exportable client PDFs.
          </p>
        </div>

        {result && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {copiedSummary ? (
                <Check className="w-3.5 h-3.5 text-teal-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedSummary ? 'Copied' : 'Copy Text'}
            </button>
            {isSignedIn && onSaveReport && (
              <button
                type="button"
                disabled={saving || savedFlag}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <BookmarkCheck className="w-3.5 h-3.5 text-[#FE2C55]" />
                {savedFlag ? 'Saved to Account' : saving ? 'Saving...' : 'Save'}
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadSentimentWordDoc(result, sourceLabel)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              Word
            </button>
            <button
              type="button"
              onClick={() => downloadSentimentMarkdown(result, sourceLabel)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              .md
            </button>
            <button
              type="button"
              onClick={() =>
                downloadJson(result, `maoni_sentiment_${Date.now()}.json`)
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              JSON
            </button>
          </div>
        )}
      </div>

      {/* Control Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 no-print">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <label
              htmlFor="video-context"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Optional Video / Business Context (improves accuracy)
            </label>
            <input
              id="video-context"
              type="text"
              value={videoContext}
              onChange={(e) => setVideoContext(e.target.value)}
              placeholder="e.g. Nairobi streetwear drop at CBD, KES 2,500 sneakers, rider delivery"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
            />
          </div>

          <div className="lg:col-span-2 flex items-end">
            <button
              type="button"
              onClick={() => onToggleAnonymize(!anonymizeHandles)}
              className={`w-full min-h-[44px] px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                anonymizeHandles
                  ? 'bg-[#0B0B0F] text-[#25F4EE] border-[#0B0B0F]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {anonymizeHandles ? 'ODPC Mask: ON' : 'Mask @handles'}
            </button>
          </div>

          <div className="lg:col-span-4 flex items-end gap-2">
            {comments.length === 0 ? (
              <button
                type="button"
                onClick={onLoadSample}
                className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-slate-900 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                Load Sample Comments First
              </button>
            ) : (
              <button
                type="button"
                disabled={loading}
                onClick={handleAnalyze}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#FE2C55] rounded-lg hover:bg-[#E02449] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {retryingNote ? 'Retrying...' : `Analyzing ${comments.length} comments...`}
                  </>
                ) : !isSignedIn ? (
                  'Sign In to Analyze'
                ) : canRun ? (
                  <>
                    <TrendingUp className="w-4 h-4" />
                    Analyze {comments.length} Comments
                  </>
                ) : (
                  'Get KES 10 Token to Continue'
                )}
              </button>
            )}
          </div>
        </div>

        {retryingNote && (
          <div className="mt-4 flex items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0B0B0F] shrink-0" />
            <span>{retryingNote}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 flex flex-col gap-2 p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#FE2C55] shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {needsFullTab && typeof window !== 'undefined' && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B0B0F] rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                Open in Full Tab
              </a>
            )}
          </div>
        )}
      </div>

      {/* Empty or Loading State */}
      {loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
          <div className="h-5 w-48 bg-slate-100 rounded animate-pulse" />
          <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
          <div className="h-4 w-5/6 bg-slate-100 rounded animate-pulse" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
            <div className="h-16 bg-slate-100 rounded animate-pulse" />
            <div className="h-16 bg-slate-100 rounded animate-pulse" />
            <div className="h-16 bg-slate-100 rounded animate-pulse" />
            <div className="h-16 bg-slate-100 rounded animate-pulse" />
          </div>
        </div>
      )}

      {!loading && !result && (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
          <p className="text-sm font-semibold text-slate-900">
            No sentiment report generated yet
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            {comments.length > 0
              ? `You have ${comments.length} comments loaded (${sourceLabel}). Click "Analyze ${comments.length} Comments" above to generate your actionable report.`
              : 'Load the Kenyan sample thread or extract comments from TikTok to see Sheng-aware sentiment, buyer leads, and downloadable PDF templates.'}
          </p>
        </div>
      )}

      {/* Results Dashboard */}
      {!loading && result && (
        <div className="space-y-6">
          {/* PDF Template Export Bar */}
          <div className="bg-[#0B0B0F] text-white rounded-xl p-5 sm:p-6 no-print">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Downloadable Sentiment PDF Templates
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Choose a report style and export an instant A4 PDF for your team or client
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadSentimentPdf(result, selectedPdfTemplate, sourceLabel)
                }
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B0B0F] bg-[#25F4EE] rounded-lg hover:bg-[#1de2dc] transition-colors whitespace-nowrap shrink-0"
              >
                <FileDown className="w-4 h-4" />
                Download Selected PDF
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {SENTIMENT_PDF_TEMPLATES.map((tpl) => {
                const active = selectedPdfTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedPdfTemplate(tpl.id)}
                    className={`text-left p-3.5 rounded-lg border transition-all ${
                      active
                        ? 'border-[#25F4EE] bg-white/10'
                        : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        {tpl.name}
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: tpl.accentA }}
                        />
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: tpl.accentB }}
                        />
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300 leading-snug">
                      {tpl.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* KPI & Sentiment Distribution */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs text-slate-500">
                  {sourceLabel} · {totalCounts} comments analyzed
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  Overall Sentiment:{' '}
                  <span className={sentimentColorText(result.overallSentiment)}>
                    {result.overallSentiment}
                  </span>
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-500">
                Kenyan Context Engine
              </span>
            </div>

            <p className="text-sm leading-relaxed text-slate-700">
              {result.executiveSummary}
            </p>
            <p className="text-xs text-slate-500 border-t border-slate-100 pt-3">
              Linguistic Accuracy Note: {result.confidenceNote}
            </p>

            {/* Distribution Bar */}
            <div>
              <div className="h-3 w-full rounded-full overflow-hidden bg-slate-100 flex">
                <div
                  style={{ width: `${pct(counts.positive)}%` }}
                  className="bg-teal-600"
                  title="Positive"
                />
                <div
                  style={{ width: `${pct(counts.neutral)}%` }}
                  className="bg-slate-400"
                  title="Neutral"
                />
                <div
                  style={{ width: `${pct(counts.mixed)}%` }}
                  className="bg-amber-500"
                  title="Mixed / Sarcastic"
                />
                <div
                  style={{ width: `${pct(counts.negative)}%` }}
                  className="bg-[#FE2C55]"
                  title="Negative"
                />
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="border border-slate-200 rounded-lg p-3.5">
                  <div className="text-xs text-slate-500">Positive</div>
                  <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-teal-700">
                    {counts.positive}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      ({pct(counts.positive)}%)
                    </span>
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3.5">
                  <div className="text-xs text-slate-500">Neutral</div>
                  <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-700">
                    {counts.neutral}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      ({pct(counts.neutral)}%)
                    </span>
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3.5">
                  <div className="text-xs text-slate-500">Mixed / Sheng</div>
                  <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-amber-700">
                    {counts.mixed}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      ({pct(counts.mixed)}%)
                    </span>
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3.5">
                  <div className="text-xs text-slate-500">Negative</div>
                  <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#E11D48]">
                    {counts.negative}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      ({pct(counts.negative)}%)
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Actionable Next Steps + Language Mix */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-base font-semibold text-slate-900">
                Actionable Next Steps
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Concrete moves prioritized by sales &amp; community impact
              </p>
              <div className="mt-4 divide-y divide-slate-100">
                {actionablePlan.map((step) => (
                  <div
                    key={step.priority}
                    className="py-3.5 first:pt-0 last:pb-0 flex gap-3.5"
                  >
                    <span className="w-6 h-6 rounded-md bg-[#0B0B0F] text-[#25F4EE] text-xs font-mono tabular-nums font-semibold flex items-center justify-center shrink-0 mt-0.5">
                      {step.priority}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        {step.action}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        Impact: {step.impact}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-base font-semibold text-slate-900">
                Language Breakdown
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                How your audience code-switches across the thread
              </p>
              <div className="mt-4 space-y-4">
                {languageBreakdown.map((lang) => (
                  <div key={lang.language}>
                    <div className="flex items-center justify-between text-xs font-medium text-slate-800">
                      <span>{lang.language}</span>
                      <span className="font-mono tabular-nums">
                        {lang.sharePercent}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${Math.min(100, lang.sharePercent)}%` }}
                        className="h-full bg-[#0B0B0F]"
                      />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{lang.note}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Buyer Intent Signals */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[#FE2C55]" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Buyer &amp; Commercial Intent Signals
                </h3>
                <p className="text-xs text-slate-500">
                  High-intent questions (price, delivery, M-Pesa/Till, locations)
                </p>
              </div>
            </div>

            {buyerIntentSignals.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                No direct purchase or delivery inquiries detected in this comment sample.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">Intent Category</th>
                      <th className="py-2.5 px-4 text-right w-24">Est. Count</th>
                      <th className="py-2.5 px-4">Real Comment Evidence</th>
                      <th className="py-2.5 px-4">Suggested Reply / Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {buyerIntentSignals.map((sig) => (
                      <tr key={sig.category} className="align-top">
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {sig.category}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {sig.countEstimate}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 space-y-1">
                          {(sig.sampleQuotes ?? []).slice(0, 2).map((q, i) => (
                            <div key={i}>“{q}”</div>
                          ))}
                        </td>
                        <td className="py-3 px-4 text-xs text-teal-800">
                          {sig.suggestedReply}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Themes & Pain Points */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-base font-semibold text-slate-900">
                Top Recurring Themes
              </h3>
              <div className="mt-4 divide-y divide-slate-100">
                {topThemes.map((t) => (
                  <div key={t.theme} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900">
                        {t.theme}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        <span className={sentimentColorText(t.sentiment)}>
                          {t.sentiment}
                        </span>{' '}
                        · {t.mentions} mentions
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{t.insight}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-base font-semibold text-slate-900">
                Pain Points &amp; Objections
              </h3>
              <div className="mt-4 divide-y divide-slate-100">
                {painPoints.length === 0 ? (
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-teal-600" />
                    No critical complaints flagged in this sample.
                  </p>
                ) : (
                  painPoints.map((p) => (
                    <div key={p.issue} className="py-3.5 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900">
                          {p.issue}
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            p.severity === 'High'
                              ? 'text-[#E11D48]'
                              : p.severity === 'Medium'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {p.severity}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        Evidence: “{p.evidence}”
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Annotated Comment Sample */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Annotated Comment Verification
                </h3>
                <p className="text-xs text-slate-500">
                  Spot-check how Sheng, Kiswahili, and English comments were classified
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 no-print">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                  {['All', 'Positive', 'Mixed', 'Neutral', 'Negative'].map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setSentimentFilter(tab)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        sentimentFilter === tab
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadCommentsCsv(
                      anonymizeHandles ? maskCommentHandles(comments) : comments,
                      'maoni_labeled_source'
                    )
                  }
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Source CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 w-36">User</th>
                    <th className="py-2.5 px-4">Comment</th>
                    <th className="py-2.5 px-4 w-28">Sentiment</th>
                    <th className="py-2.5 px-4 w-28">Language</th>
                    <th className="py-2.5 px-4 w-40">Intent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredAnnotated.map((row, idx) => (
                    <tr key={`${row.user}_${idx}`} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                        @
                        {anonymizeHandles && !row.user.startsWith('creator_')
                          ? `creator_${idx + 1}`
                          : row.user}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700">
                        {row.text}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-xs font-medium ${sentimentColorText(
                          row.sentiment
                        )}`}
                      >
                        {row.sentiment}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {row.language}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {row.intent}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
