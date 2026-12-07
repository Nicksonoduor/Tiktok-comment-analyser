import React, { useMemo, useState } from 'react';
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
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  getDefaultSectionLabels,
  getOrientationById,
  ORIENTATION_CATEGORIES,
  REPORT_ORIENTATIONS,
  type OrientationCategoryId,
} from '../data/reportOrientations';
import type {
  CommentItem,
  ReportLengthPreset,
  SentimentAnalysisResult,
  SentimentPdfTemplateId,
} from '../types';
import {
  authFetch,
  buildProxyHtmlMessage,
  formatEngineLabel,
  parseApiResponse,
} from '../utils/authFetch';
import { runLocalKenyanSentiment } from '../utils/browserFallbackEngine';
import {
  MAX_AI_COMMENTS,
  MAX_AI_REPLIES_PER_HEAD,
  MAX_AI_WORDS_PER_ITEM,
  prepareCommentsForAi,
  selectCommentFraction,
  type CommentFractionPreset,
} from '../utils/commentSlice';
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

const LENGTH_OPTIONS: Array<{
  id: ReportLengthPreset;
  label: string;
  hint: string;
}> = [
  { id: 'short', label: 'Short', hint: 'Quick brief' },
  { id: 'medium', label: 'Medium', hint: 'Balanced' },
  { id: 'long', label: 'Long', hint: 'Deep audit' },
];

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
  const [orientationId, setOrientationId] = useState<string>('general_overview');
  const [activeCategory, setActiveCategory] = useState<'all' | OrientationCategoryId>('overview');
  const [orientationSearch, setOrientationSearch] = useState('');
  const [customOrientation, setCustomOrientation] = useState('');
  const [lengthPreset, setLengthPreset] = useState<ReportLengthPreset>('medium');
  const [userVibe, setUserVibe] = useState('');
  const [fractionPreset, setFractionPreset] = useState<CommentFractionPreset>('all');
  const [customCommentCount, setCustomCommentCount] = useState<number>(300);

  const [loading, setLoading] = useState(false);
  const [retryingNote, setRetryingNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [proxyRecoveryInfo, setProxyRecoveryInfo] = useState<string | null>(null);
  const [needsFullTab, setNeedsFullTab] = useState(false);
  const [sentimentFilter, setSentimentFilter] = useState<string>('All');
  const [selectedPdfTemplate, setSelectedPdfTemplate] =
    useState<SentimentPdfTemplateId>('tiktok_pulse');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  const visibleOrientations = useMemo(() => {
    const q = orientationSearch.trim().toLowerCase();
    if (q) {
      return REPORT_ORIENTATIONS.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.categoryLabel.toLowerCase().includes(q)
      );
    }
    if (activeCategory === 'all') {
      return REPORT_ORIENTATIONS;
    }
    return REPORT_ORIENTATIONS.filter((item) => item.category === activeCategory);
  }, [orientationSearch, activeCategory]);

  const activeOrientationMeta = useMemo(() => {
    if (orientationId === 'custom') {
      return {
        label: customOrientation.trim() || 'Custom Report Focus',
        description: 'Tailored report built around your custom goal.',
      };
    }
    return getOrientationById(orientationId);
  }, [orientationId, customOrientation]);

  const selectedAnalysisComments = useMemo(
    () => selectCommentFraction(comments, fractionPreset, customCommentCount),
    [comments, fractionPreset, customCommentCount]
  );

  const preparedAiPayload = useMemo(
    () => prepareCommentsForAi(selectedAnalysisComments),
    [selectedAnalysisComments]
  );

  const handleRunLocalFallback = () => {
    setErrorMsg(null);
    setProxyRecoveryInfo(null);
    setNeedsFullTab(false);
    if (selectedAnalysisComments.length === 0) {
      setErrorMsg('Load or extract comments first before running local analysis.');
      return;
    }
    const payloadComments = anonymizeHandles
      ? maskCommentHandles(selectedAnalysisComments)
      : selectedAnalysisComments;
    const localResult = runLocalKenyanSentiment(payloadComments, {
      videoContext: videoContext.trim() || sourceLabel,
      orientationId,
      customOrientation: customOrientation.trim(),
      lengthPreset,
      userVibe: userVibe.trim(),
    });
    setSavedFlag(false);
    onResult(localResult);
  };

  const handleAnalyze = async () => {
    setErrorMsg(null);
    setProxyRecoveryInfo(null);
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
    if (selectedAnalysisComments.length === 0) {
      setErrorMsg('Load or extract comments first before running sentiment analysis.');
      return;
    }
    if (preparedAiPayload.comments.length === 0) {
      setErrorMsg(
        `No eligible comments remained after removing threads over ${MAX_AI_WORDS_PER_ITEM} words and emoji-only text. Try another video or comment slice.`
      );
      return;
    }

    setLoading(true);
    setSavedFlag(false);
    try {
      const payloadComments = anonymizeHandles
        ? maskCommentHandles(preparedAiPayload.comments)
        : preparedAiPayload.comments;

      const callAnalyze = async () => {
        const resp = await authFetch('/api/analyze/sentiment', {
          method: 'POST',
          body: JSON.stringify({
            comments: payloadComments,
            videoContext: videoContext.trim() || sourceLabel,
            orientationId,
            customOrientation: customOrientation.trim(),
            lengthPreset,
            userVibe: userVibe.trim(),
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
        htmlTitle,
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
        } else if (isCookieCheckRedirect || isHtmlResponse) {
          setNeedsFullTab(true);
          setProxyRecoveryInfo(
            buildProxyHtmlMessage({
              isCookieCheckRedirect,
              status: resp.status,
              htmlTitle,
              supportsLocalFallback: true,
            })
          );
        } else {
          const snippet = rawText.replace(/\s+/g, ' ').trim().slice(0, 120);
          setErrorMsg(
            `Unexpected response (HTTP ${resp.status}${contentType ? ` · ${contentType}` : ''})${snippet ? `: ${snippet}` : ''}. Please retry or use the Local Kenyan Engine.`
          );
        }
        return;
      }
      onResult(data as unknown as SentimentAnalysisResult);
      await onConsumeTrial();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setNeedsFullTab(true);
      setProxyRecoveryInfo(
        msg
          ? `Cloud AI connection interrupted (${msg}). You can run the Local Kenyan Engine immediately (zero credits used) or retry Cloud AI.`
          : 'Cloud AI connection interrupted. You can run the Local Kenyan Engine immediately (zero credits used) or retry Cloud AI.'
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

  const sectionLabels =
    result?.sectionLabels ?? getDefaultSectionLabels(result?.orientationId);
  const resultOrientationTitle =
    result?.orientationLabel || getOrientationById(result?.orientationId).label;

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
            Sentiment &amp; Custom Insights
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Pick any of 30 report angles—from general overviews and music drops to civic discourse or brand sales—write your vibe before sending, and export styled PDFs.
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

      {/* Pre-AI Orientation, Vibe & Control Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5 no-print">
        {/* Step 1: 30 Orientations + Custom */}
        <div className="space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="text-xs font-semibold text-slate-900">
                Report Orientation (30 Angles + Custom)
              </span>
              <p className="text-xs text-slate-500 mt-0.5">
                Active focus:{' '}
                <span className="font-medium text-slate-800">
                  {activeOrientationMeta.label}
                </span>
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={orientationSearch}
                onChange={(e) => setOrientationSearch(e.target.value)}
                placeholder="Search 30 angles (music, civic, sales...)"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#FE2C55]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {ORIENTATION_CATEGORIES.map((cat) => {
              const selected = !orientationSearch.trim() && activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setOrientationSearch('');
                    setActiveCategory(cat.id);
                    if (orientationId === 'custom') {
                      const firstInCat = REPORT_ORIENTATIONS.find(
                        (o) => o.category === cat.id
                      );
                      if (firstInCat) setOrientationId(firstInCat.id);
                    }
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'bg-[#0B0B0F] text-white border-[#0B0B0F]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setOrientationSearch('');
                setActiveCategory('all');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                !orientationSearch.trim() && activeCategory === 'all'
                  ? 'bg-[#0B0B0F] text-white border-[#0B0B0F]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All 30
            </button>
            <button
              type="button"
              onClick={() => setOrientationId('custom')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                orientationId === 'custom'
                  ? 'bg-[#FE2C55] text-white border-[#FE2C55]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Custom Angle
            </button>
          </div>

          {orientationId === 'custom' ? (
            <div className="p-3.5 bg-rose-50/40 border border-[#FE2C55]/40 rounded-lg space-y-2">
              <label
                htmlFor="custom-orientation-input"
                className="block text-xs font-medium text-slate-800"
              >
                Describe Your Custom Report Orientation
              </label>
              <input
                id="custom-orientation-input"
                type="text"
                value={customOrientation}
                onChange={(e) => setCustomOrientation(e.target.value)}
                placeholder="e.g. Campus student debate on hostel fees, key gripes, and funny Sheng clapbacks"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 max-h-60 overflow-y-auto pr-0.5">
              {visibleOrientations.map((item) => {
                const selected = orientationId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setOrientationId(item.id)}
                    className={`text-left p-3 rounded-lg border transition-colors ${
                      selected
                        ? 'border-[#FE2C55] bg-rose-50/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {item.label}
                      </span>
                      {orientationSearch.trim() && (
                        <span className="text-[10px] font-medium text-slate-500 shrink-0">
                          {item.categoryLabel}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-600 leading-snug">
                      {item.description}
                    </p>
                  </button>
                );
              })}
              {visibleOrientations.length === 0 && (
                <div className="sm:col-span-2 lg:col-span-3 p-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  No preset matched “{orientationSearch}”. Try another term or click{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setCustomOrientation(orientationSearch);
                      setOrientationId('custom');
                    }}
                    className="font-semibold text-[#FE2C55] hover:underline"
                  >
                    use as Custom Angle
                  </button>
                  .
                </div>
              )}
            </div>
          )}
        </div>

        {/* Step 2: Length + Vibe + Context + Action */}
        <div className="pt-4 border-t border-slate-100 space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <label
                htmlFor="sentiment-user-vibe"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Your Vibe &amp; Specific Direction (sent to AI before analyzing)
              </label>
              <textarea
                id="sentiment-user-vibe"
                rows={2}
                value={userVibe}
                onChange={(e) => setUserVibe(e.target.value)}
                placeholder="Write the tone or lens you want—e.g. 'Keep it crisp and witty like a creative director briefing', or 'Focus on why viewers liked the chorus more than the video'."
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
              />
            </div>

            <div className="lg:col-span-5 flex flex-col justify-between gap-2">
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Report Length
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                  {LENGTH_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLengthPreset(opt.id)}
                      className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        lengthPreset === opt.id
                          ? 'bg-[#0B0B0F] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}{' '}
                      <span
                        className={`hidden sm:inline font-normal ${
                          lengthPreset === opt.id ? 'text-slate-300' : 'text-slate-400'
                        }`}
                      >
                        · {opt.hint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onToggleAnonymize(!anonymizeHandles)}
                className={`w-full min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  anonymizeHandles
                    ? 'bg-[#0B0B0F] text-[#25F4EE] border-[#0B0B0F]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {anonymizeHandles ? 'ODPC Handle Mask: ON' : 'Mask @handles'}
              </button>
            </div>
          </div>

          {comments.length > 0 && (
            <div className="flex flex-col gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-700 mr-1">
                  Comments to Analyze:
                </span>
                {(
                  [
                    { id: 'all', label: 'All (100%)' },
                    { id: '75', label: '75%' },
                    { id: '50', label: '50%' },
                    { id: '25', label: '25%' },
                    { id: 'custom', label: 'Custom' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFractionPreset(opt.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      fractionPreset === opt.id
                        ? 'bg-[#0B0B0F] text-white border-[#0B0B0F]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                {fractionPreset === 'custom' && (
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, comments.length)}
                    value={customCommentCount}
                    onChange={(e) =>
                      setCustomCommentCount(
                        Math.min(
                          Math.max(1, comments.length),
                          Math.max(1, Number(e.target.value) || 1)
                        )
                      )
                    }
                    aria-label="Custom number of comments to analyze"
                    className="w-20 px-2.5 py-1 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
                  />
                )}
              </div>
              <span className="text-xs text-slate-600 tabular-nums">
                AI input:{' '}
                <span className="font-semibold text-slate-900">
                  {preparedAiPayload.outputCount}
                </span>{' '}
                of {comments.length} (max {MAX_AI_COMMENTS} · ≤{MAX_AI_WORDS_PER_ITEM}w threads · ≤{MAX_AI_REPLIES_PER_HEAD} replies · no emojis)
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <label
                htmlFor="video-context"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Optional Post / Thread Context (topic, video title, or background)
              </label>
              <input
                id="video-context"
                type="text"
                value={videoContext}
                onChange={(e) => setVideoContext(e.target.value)}
                placeholder="e.g. New Nairobi acoustic freestyle drop, or County budget townhall livestream"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
              />
            </div>

            <div className="lg:col-span-4 flex items-end">
              {comments.length === 0 ? (
                <button
                  type="button"
                  onClick={onLoadSample}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-900 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-4 h-4" />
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
                      {retryingNote
                        ? 'Retrying...'
                        : `Analyzing ${preparedAiPayload.outputCount} comments...`}
                    </>
                  ) : !isSignedIn ? (
                    'Sign In to Analyze'
                  ) : canRun ? (
                    <>
                      <TrendingUp className="w-4 h-4" />
                      {`Analyze ${preparedAiPayload.outputCount} Cleaned Comments`}
                    </>
                  ) : (
                    'Get KES 10 Token to Continue'
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        {retryingNote && (
          <div className="flex items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0B0B0F] shrink-0" />
            <span>{retryingNote}</span>
          </div>
        )}

        {proxyRecoveryInfo && (
          <div className="flex flex-col gap-3 p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-amber-950">
                  Preview-Pane Proxy Blocked Cloud AI (Zero Credits Deducted)
                </p>
                <p className="text-amber-900 leading-relaxed">{proxyRecoveryInfo}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleRunLocalFallback}
                className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-[#0B0B0F] bg-[#25F4EE] border border-[#19d6d0] rounded-lg hover:bg-[#1de2dc] transition-colors whitespace-nowrap shrink-0"
              >
                Run Local Kenyan Engine
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleAnalyze}
                className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-amber-300 rounded-lg hover:bg-amber-100/60 transition-colors whitespace-nowrap shrink-0"
              >
                Retry Cloud AI
              </button>
              {needsFullTab && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] inline-flex items-center px-3 py-1.5 text-xs font-semibold text-white bg-[#0B0B0F] rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Open in Full Tab
                </a>
              )}
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="flex flex-col gap-2 p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#FE2C55] shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {comments.length > 0 && (
                <button
                  type="button"
                  onClick={handleRunLocalFallback}
                  className="px-3 py-1.5 text-xs font-semibold text-[#0B0B0F] bg-[#25F4EE] rounded-md hover:bg-[#1de2dc] whitespace-nowrap shrink-0"
                >
                  Run Local Kenyan Engine
                </button>
              )}
              {needsFullTab && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B0B0F] rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Open in Full Tab
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Loading State */}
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
              ? `You have ${comments.length} comments loaded (${sourceLabel}). Choose your orientation, length, and vibe above, then click Analyze.`
              : 'Load the Kenyan sample thread or extract comments from TikTok or YouTube to run tailored reports across 30 angles and 8 PDF templates.'}
          </p>
        </div>
      )}

      {/* Results Dashboard */}
      {!loading && result && (
        <div className="space-y-6">
          {/* 8 PDF Template Export Bar */}
          <div className="bg-[#0B0B0F] text-white rounded-xl p-5 sm:p-6 no-print">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Downloadable Sentiment PDF Templates (8 Styles)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Choose any report style and export an instant A4 PDF tailored to your selected angle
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

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                          className="w-2.5 h-2.5 rounded-sm border border-white/20"
                          style={{ backgroundColor: tpl.previewBg }}
                        />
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
                  {sourceLabel} · {resultOrientationTitle}
                  {result.lengthPreset ? ` · ${result.lengthPreset} length` : ''} ·{' '}
                  <span className="font-mono tabular-nums">{totalCounts}</span> comments analyzed
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  Overall Sentiment:{' '}
                  <span className={sentimentColorText(result.overallSentiment)}>
                    {result.overallSentiment}
                  </span>
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span
                  className={`text-xs font-mono px-2.5 py-1 rounded border ${
                    result.analysisEngine === 'local_fallback'
                      ? 'bg-amber-50 text-amber-900 border-amber-200'
                      : 'bg-teal-50 text-teal-800 border-teal-200'
                  }`}
                >
                  {formatEngineLabel(result.analysisEngine)}
                </span>
                {result.analysisEngine === 'local_fallback' && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleAnalyze}
                    className="px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Upgrade via Cloud AI
                  </button>
                )}
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-700">
              {result.executiveSummary}
            </p>
            <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-500">
              <p>Linguistic Accuracy Note: {result.confidenceNote}</p>
              {result.userVibe && result.userVibe.trim() && (
                <p className="text-slate-700">
                  <span className="font-medium text-slate-900">Your Direction:</span>{' '}
                  {result.userVibe}
                </p>
              )}
            </div>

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

          {/* Dynamic Action Plan + Language Mix */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-base font-semibold text-slate-900">
                {sectionLabels.planTitle}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {sectionLabels.planSubtitle}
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

          {/* Dynamic Key Signals Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                {sectionLabels.signalsTitle}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {sectionLabels.signalsSubtitle}
              </p>
            </div>

            {buyerIntentSignals.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                No standout signals flagged for this focus in the comment sample.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">Signal Category</th>
                      <th className="py-2.5 px-4 text-right w-24">Est. Count</th>
                      <th className="py-2.5 px-4">Comment Evidence</th>
                      <th className="py-2.5 px-4">{sectionLabels.actionColumnLabel}</th>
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

          {/* Dynamic Themes & Challenges */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-base font-semibold text-slate-900">
                {sectionLabels.themesTitle}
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
                {sectionLabels.challengesTitle}
              </h3>
              <div className="mt-4 divide-y divide-slate-100">
                {painPoints.length === 0 ? (
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-teal-600" />
                    No major points of friction flagged in this sample.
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
                    <th className="py-2.5 px-4 w-40">Signal / Intent</th>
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
