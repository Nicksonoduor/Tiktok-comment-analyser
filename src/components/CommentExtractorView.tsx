import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CornerDownRight,
  Download,
  FileSpreadsheet,
  Layers,
  Link2,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CommentItem } from '../types';
import {
  authFetch,
  buildProxyHtmlMessage,
  parseApiResponse,
} from '../utils/authFetch';
import { maskCommentHandles } from '../utils/workspaceStore';
import {
  downloadCommentsCsv,
  downloadJson,
  parseImportedComments,
} from '../utils/exports';
import {
  groupThreadedComments,
  MAX_REPLIES_PER_HEAD,
  selectCommentFraction,
  type CommentFractionPreset,
} from '../utils/commentSlice';
import { inspectAndSanitizeVideoInput } from '../utils/urlSanitizer';

interface CommentExtractorViewProps {
  comments: CommentItem[];
  sourceLabel: string;
  remainingLabel: string;
  canRun: boolean;
  isSignedIn: boolean;
  anonymizeHandles: boolean;
  onToggleAnonymize: (next: boolean) => void;
  onSetComments: (
    comments: CommentItem[],
    sourceLabel: string,
    mode?: 'replace' | 'blend'
  ) => void;
  onConsumeTrial: () => Promise<void> | void;
  onOpenPricing: () => void;
  onRequestSignIn: () => void;
  onNavigateTool: (tool: 'sentiment' | 'lyrics') => void;
  onLoadSample: () => void;
}

export const CommentExtractorView: React.FC<CommentExtractorViewProps> = ({
  comments,
  sourceLabel,
  remainingLabel,
  canRun,
  isSignedIn,
  anonymizeHandles,
  onToggleAnonymize,
  onSetComments,
  onConsumeTrial,
  onOpenPricing,
  onRequestSignIn,
  onNavigateTool,
  onLoadSample,
}) => {
  const [inputMode, setInputMode] = useState<'url' | 'import'>('url');
  const [platformHint, setPlatformHint] = useState<'auto' | 'tiktok' | 'youtube'>('auto');
  const [mergeMode, setMergeMode] = useState<'replace' | 'blend'>('replace');
  const [urlOrId, setUrlOrId] = useState('');
  const [maxComments, setMaxComments] = useState(300);
  const [customCapMode, setCustomCapMode] = useState(false);
  const [exportFraction, setExportFraction] = useState<CommentFractionPreset>('all');
  const [rawPaste, setRawPaste] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsFullTab, setNeedsFullTab] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const liveInspection = useMemo(
    () => inspectAndSanitizeVideoInput(urlOrId, platformHint),
    [urlOrId, platformHint]
  );

  const effectiveMergeMode: 'replace' | 'blend' =
    comments.length > 0 ? mergeMode : 'replace';

  const platformBreakdown = useMemo(() => {
    const counts = { tiktok: 0, youtube: 0, import: 0, sample: 0 };
    for (const c of comments) {
      const p = c.platform || 'import';
      if (p === 'tiktok') counts.tiktok++;
      else if (p === 'youtube') counts.youtube++;
      else if (p === 'sample') counts.sample++;
      else counts.import++;
    }
    return counts;
  }, [comments]);

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNeedsFullTab(false);
    setStatusNote(null);

    if (!isSignedIn) {
      onRequestSignIn();
      return;
    }

    if (!canRun) {
      onOpenPricing();
      return;
    }

    if (!urlOrId.trim()) {
      setErrorMsg(
        'Enter a TikTok link/ID or a YouTube watch/youtu.be/Shorts link first.'
      );
      return;
    }

    // Never transmit YouTube share-tracking parameters like si= from the client
    const outboundInput =
      liveInspection.platform === 'youtube' && liveInspection.sanitizedUrl
        ? liveInspection.sanitizedUrl
        : liveInspection.cleanedInput || urlOrId.trim();

    const clampedCap = Math.min(1100, Math.max(30, Number(maxComments) || 150));

    setLoading(true);
    try {
      const resp = await authFetch('/api/comments/extract', {
        method: 'POST',
        body: JSON.stringify({
          urlOrId: outboundInput,
          platform: platformHint,
          maxComments: clampedCap,
        }),
      });
      const {
        data,
        parseFailed,
        isCookieCheckRedirect,
        isHtmlResponse,
        htmlTitle,
      } = await parseApiResponse(resp);
      if (isCookieCheckRedirect || isHtmlResponse) {
        setNeedsFullTab(true);
        setErrorMsg(
          `${buildProxyHtmlMessage({
            isCookieCheckRedirect,
            status: resp.status,
            htmlTitle,
          })} Or switch to Import CSV / Paste Text immediately.`
        );
        return;
      }
      if (!resp.ok || parseFailed) {
        setErrorMsg(
          typeof data.error === 'string'
            ? data.error
            : 'Could not extract comments from that link.'
        );
        return;
      }

      const extracted = (data.comments || []) as CommentItem[];
      const extractedPlatform =
        data.platform === 'youtube' ? 'YouTube' : 'TikTok';
      const titleText =
        typeof data.title === 'string' && data.title.trim()
          ? data.title.trim().slice(0, 56)
          : `${extractedPlatform} ${data.videoId}`;

      onSetComments(
        extracted,
        `${extractedPlatform}: ${titleText}`,
        effectiveMergeMode
      );
      await onConsumeTrial();

      setStatusNote(
        effectiveMergeMode === 'blend'
          ? `Added ${extracted.length} ${extractedPlatform} comments to your dataset (${comments.length + extracted.length} total).`
          : `Extracted ${extracted.length} ${extractedPlatform} comments.`
      );
    } catch {
      setErrorMsg(
        'Network error reaching the extractor backend. Try again or import a CSV / paste comments.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleImportText = () => {
    setErrorMsg(null);
    setStatusNote(null);
    const parsed = parseImportedComments(rawPaste);
    if (parsed.length === 0) {
      setErrorMsg(
        'Paste at least one comment line or CSV content (for example Type,User,Text,Reply_Count).'
      );
      return;
    }
    onSetComments(parsed, 'Pasted / Imported Thread', effectiveMergeMode);
    setStatusNote(
      effectiveMergeMode === 'blend'
        ? `Blended ${parsed.length} imported comments into your current dataset.`
        : `Loaded ${parsed.length} comments into your workspace.`
    );
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = parseImportedComments(text);
      if (parsed.length === 0) {
        setErrorMsg('Could not find readable comments inside that file.');
        return;
      }
      onSetComments(parsed, file.name, effectiveMergeMode);
      setStatusNote(
        effectiveMergeMode === 'blend'
          ? `Blended ${parsed.length} comments from ${file.name} into your dataset.`
          : `Imported ${parsed.length} comments from ${file.name}.`
      );
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const displayComments = useMemo(
    () => (anonymizeHandles ? maskCommentHandles(comments) : comments),
    [anonymizeHandles, comments]
  );

  const threadedGroups = useMemo(
    () => groupThreadedComments(displayComments, MAX_REPLIES_PER_HEAD),
    [displayComments]
  );

  const threadSummary = useMemo(() => {
    const headCount = threadedGroups.filter((g) => g.head.type !== 'Reply').length;
    const directReplyCount = threadedGroups.reduce(
      (sum, g) => sum + g.replies.length,
      0
    );
    return { headCount, directReplyCount };
  }, [threadedGroups]);

  const visibleGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threadedGroups;

    const matchesItem = (c: CommentItem) =>
      c.user.toLowerCase().includes(q) ||
      c.text.toLowerCase().includes(q) ||
      (c.platform || '').toLowerCase().includes(q) ||
      (c.parentUser || '').toLowerCase().includes(q);

    return threadedGroups
      .map((group) => {
        if (matchesItem(group.head)) return group;
        const matchedReplies = group.replies.filter(matchesItem);
        if (matchedReplies.length > 0) {
          return { ...group, replies: matchedReplies };
        }
        return null;
      })
      .filter((g): g is NonNullable<typeof g> => g !== null);
  }, [threadedGroups, searchQuery]);

  const filteredComments = useMemo(
    () => visibleGroups.flatMap((g) => [g.head, ...g.replies]),
    [visibleGroups]
  );

  const exportableComments = useMemo(
    () => selectCommentFraction(filteredComments, exportFraction),
    [filteredComments, exportFraction]
  );

  const formatPlatformLabel = (platform?: CommentItem['platform']) => {
    if (platform === 'youtube') return 'YouTube';
    if (platform === 'tiktok') return 'TikTok';
    if (platform === 'sample') return 'Sample';
    return 'Import';
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Tool 01 · {remainingLabel}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            TikTok &amp; YouTube Comment Extractor
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Pull comments from any TikTok or YouTube link, or combine both into one dataset.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onLoadSample}
            className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Load Kenyan Sample
          </button>
        </div>
      </div>

      {/* Input Workspace Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setInputMode('url');
                setErrorMsg(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                inputMode === 'url'
                  ? 'bg-[#0B0B0F] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              TikTok / YouTube URL
            </button>
            <button
              type="button"
              onClick={() => {
                setInputMode('import');
                setErrorMsg(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                inputMode === 'import'
                  ? 'bg-[#0B0B0F] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Import CSV or Paste Text
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {comments.length > 0 && (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMergeMode('replace')}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    mergeMode === 'replace'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => setMergeMode('blend')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    mergeMode === 'blend'
                      ? 'bg-[#0B0B0F] text-[#25F4EE]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  Blend (+{comments.length})
                </button>
              </div>
            )}

            <span className="text-xs text-slate-500">
              {inputMode === 'url'
                ? '1 credit only on successful extraction'
                : 'Free CSV or text import'}
            </span>
          </div>
        </div>

        {inputMode === 'url' ? (
          <form onSubmit={handleExtract} className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'auto', label: 'Auto Detect' },
                    { id: 'tiktok', label: 'TikTok' },
                    { id: 'youtube', label: 'YouTube' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPlatformHint(opt.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      platformHint === opt.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-slate-500">
                Works with TikTok links, YouTube videos, and Shorts
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <label
                  htmlFor="video-url-input"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  TikTok or YouTube Link / Video ID
                </label>
                <div className="relative">
                  <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="video-url-input"
                    type="text"
                    value={urlOrId}
                    onChange={(e) => setUrlOrId(e.target.value)}
                    placeholder="Paste a TikTok or YouTube video link"
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
                  />
                </div>
              </div>

              <div className="lg:col-span-3">
                <label
                  htmlFor="max-comments"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Download Limit (up to 1,100)
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="max-comments"
                    value={customCapMode ? 'custom' : String(maxComments)}
                    onChange={(e) => {
                      if (e.target.value === 'custom') {
                        setCustomCapMode(true);
                      } else {
                        setCustomCapMode(false);
                        setMaxComments(Number(e.target.value));
                      }
                    }}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
                  >
                    <option value="60">60 comments</option>
                    <option value="150">150 comments</option>
                    <option value="300">300 comments</option>
                    <option value="550">550 comments (50%)</option>
                    <option value="825">825 comments (75%)</option>
                    <option value="1100">1,100 comments (Max)</option>
                    <option value="custom">Custom (30–1,100)</option>
                  </select>
                  {customCapMode && (
                    <input
                      type="number"
                      min={30}
                      max={1100}
                      value={maxComments}
                      onChange={(e) => setMaxComments(Number(e.target.value))}
                      aria-label="Custom download limit"
                      className="w-24 px-2.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
                    />
                  )}
                </div>
              </div>

              <div className="lg:col-span-3 flex items-end">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#FE2C55] rounded-lg hover:bg-[#E02449] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Extracting Comments
                    </>
                  ) : !isSignedIn ? (
                    'Sign In to Extract'
                  ) : canRun ? (
                    effectiveMergeMode === 'blend' ? (
                      'Extract & Blend'
                    ) : (
                      'Extract Comments'
                    )
                  ) : (
                    'Get KES 10 Token'
                  )}
                </button>
              </div>
            </div>

            {urlOrId.trim() && liveInspection.platform !== 'unknown' && (
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2 flex items-center justify-between">
                <span className="font-medium text-slate-900">
                  {liveInspection.platform === 'youtube' ? 'YouTube link ready' : 'TikTok link ready'}
                </span>
              </div>
            )}
          </form>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-600">
                Upload a CSV exported from TikTok or YouTube (
                <span className="font-mono">Platform,Type,User,Text,Reply_Count</span>) or paste raw lines below.
              </p>
              <label className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5" />
                Upload CSV File
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleCsvFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <textarea
              rows={5}
              value={rawPaste}
              onChange={(e) => setRawPaste(e.target.value)}
              placeholder={`@kamau_drip: Hii design iko juu sana 🔥 mnapatikana wapi Nairobi CBD?\n@shiko_m: Bei ni ngapi boss? Usiseme DM for price tafadhali 😭`}
              className="w-full p-3.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
            />

            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={handleImportText}
                className="min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-[#FE2C55] rounded-lg hover:bg-[#E02449] transition-colors whitespace-nowrap shrink-0"
              >
                {effectiveMergeMode === 'blend'
                  ? 'Blend Pasted Comments'
                  : 'Load Pasted Comments'}
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#FE2C55] shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {needsFullTab && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 font-semibold text-white bg-[#0B0B0F] rounded hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Open in Full Tab
                </a>
              )}
              <button
                type="button"
                onClick={() => setInputMode('import')}
                className="px-2.5 py-1 font-medium text-rose-900 bg-white border border-rose-200 rounded hover:bg-rose-100 whitespace-nowrap shrink-0"
              >
                Switch to Import
              </button>
              <button
                type="button"
                onClick={onLoadSample}
                className="px-2.5 py-1 font-medium text-white bg-[#FE2C55] rounded hover:bg-[#E02449] whitespace-nowrap shrink-0"
              >
                Use Sample
              </button>
            </div>
          </div>
        )}

        {statusNote && !errorMsg && (
          <div className="mt-4 p-3 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-900">
            <div className="font-medium">{statusNote}</div>
          </div>
        )}
      </div>

      {/* Loaded Dataset Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Extracted Dataset
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {sourceLabel || 'No thread loaded'} ·{' '}
              <span className="tabular-nums font-mono">{threadSummary.headCount}</span>{' '}
              head comments ·{' '}
              <span className="tabular-nums font-mono">{threadSummary.directReplyCount}</span>{' '}
              direct replies (max {MAX_REPLIES_PER_HEAD}/comment)
              {(platformBreakdown.tiktok > 0 || platformBreakdown.youtube > 0) && (
                <span className="font-mono">
                  {' '}
                  ({platformBreakdown.tiktok > 0 ? `TikTok ${platformBreakdown.tiktok}` : ''}
                  {platformBreakdown.tiktok > 0 && platformBreakdown.youtube > 0 ? ' · ' : ''}
                  {platformBreakdown.youtube > 0 ? `YouTube ${platformBreakdown.youtube}` : ''})
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {comments.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onToggleAnonymize(!anonymizeHandles)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
                    anonymizeHandles
                      ? 'bg-[#0B0B0F] text-[#25F4EE] border-[#0B0B0F]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {anonymizeHandles ? 'Handles Masked' : 'Mask @handles'}
                </button>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter comments..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#FE2C55]"
                  />
                </div>
                <select
                  aria-label="Fraction to download"
                  value={exportFraction}
                  onChange={(e) => setExportFraction(e.target.value as CommentFractionPreset)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:border-[#FE2C55]"
                >
                  <option value="all">Download: All (100%)</option>
                  <option value="75">Download: Top 75%</option>
                  <option value="50">Download: Top 50%</option>
                  <option value="25">Download: Top 25%</option>
                </select>
                <button
                  type="button"
                  onClick={() => downloadCommentsCsv(exportableComments, 'maoni_comments')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 tabular-nums"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  CSV ({exportableComments.length})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadJson(
                      {
                        source: sourceLabel,
                        count: exportableComments.length,
                        totalLoaded: displayComments.length,
                        comments: exportableComments,
                      },
                      `maoni_comments_${Date.now()}.json`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 tabular-nums"
                >
                  <Download className="w-3.5 h-3.5" />
                  JSON ({exportableComments.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSetComments([], '', 'replace');
                    setStatusNote(null);
                  }}
                  aria-label="Clear comments"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:text-[#E11D48] hover:border-rose-200 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              </>
            )}
          </div>
        </div>

        {comments.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-900">
              No comments loaded yet
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Paste any TikTok or YouTube link above, upload a CSV, or load our Nairobi sample thread.
            </p>
            <button
              type="button"
              onClick={onLoadSample}
              className="mt-4 min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#FE2C55] rounded-lg hover:bg-[#E02449] transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Load Kenyan Sample Thread
            </button>
          </div>
        ) : (
          <>
            <div className="max-h-[520px] overflow-y-auto divide-y divide-slate-200">
              {visibleGroups.map((group, idx) => {
                const head = group.head;
                const reportedTotalReplies = Math.max(
                  head.replyCount || 0,
                  group.replies.length
                );
                return (
                  <div
                    key={`${head.platform || 'src'}_${head.id}_${idx}`}
                    className="px-5 py-4 hover:bg-slate-50/50 transition-colors"
                  >
                    {/* Head Comment */}
                    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono tabular-nums text-slate-400">
                            #{idx + 1}
                          </span>
                          <span
                            className={`font-mono ${
                              head.platform === 'youtube'
                                ? 'text-[#E11D48] font-medium'
                                : head.platform === 'tiktok'
                                ? 'text-teal-700 font-medium'
                                : 'text-slate-500'
                            }`}
                          >
                            {formatPlatformLabel(head.platform)}
                          </span>
                          <span className="font-semibold text-slate-900">
                            @{head.user}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">
                            {head.type === 'Reply' ? 'Reply' : 'Head comment'}
                          </span>
                        </div>
                        <p className="text-sm text-slate-800 leading-relaxed break-words">
                          {head.text}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-500 shrink-0 sm:pt-0.5">
                        {typeof head.likes === 'number' && head.likes > 0 && (
                          <span>{head.likes} likes</span>
                        )}
                        <span>
                          {group.replies.length > 0
                            ? reportedTotalReplies > group.replies.length
                              ? `${group.replies.length} of ${reportedTotalReplies} replies (max ${MAX_REPLIES_PER_HEAD})`
                              : `${group.replies.length} direct ${
                                  group.replies.length === 1 ? 'reply' : 'replies'
                                }`
                            : `${reportedTotalReplies} ${
                                reportedTotalReplies === 1 ? 'reply' : 'replies'
                              }`}
                        </span>
                      </div>
                    </div>

                    {/* Direct Replies Nested Under Head Comment (Capped at 10) */}
                    {group.replies.length > 0 && (
                      <div className="mt-3 ml-3 sm:ml-7 pl-3.5 border-l-2 border-slate-200 space-y-2">
                        <div className="text-[11px] font-medium text-slate-500 tabular-nums">
                          Direct replies to @{head.user} ({group.replies.length}
                          {reportedTotalReplies > group.replies.length
                            ? ` of ${reportedTotalReplies}, capped at ${MAX_REPLIES_PER_HEAD}`
                            : ''}
                          )
                        </div>
                        {group.replies.map((reply, rIdx) => (
                          <div
                            key={`${reply.platform || 'src'}_${reply.id}_${rIdx}`}
                            className="flex items-start gap-2.5 bg-slate-50 border border-slate-200/80 rounded-lg px-3.5 py-2.5"
                          >
                            <CornerDownRight className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-1" />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-slate-900">
                                    @{reply.user}
                                  </span>
                                  <span className="text-[11px] text-slate-500">
                                    replied to @{reply.parentUser || head.user}
                                  </span>
                                </div>
                                {typeof reply.likes === 'number' && reply.likes > 0 && (
                                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                                    {reply.likes} likes
                                  </span>
                                )}
                              </div>
                              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed break-words">
                                {reply.text}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-600">
                Ready to analyze this thread with Kenyan Sheng &amp; Swahili accuracy?
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateTool('sentiment')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#FE2C55] rounded-lg hover:bg-[#E02449] transition-colors whitespace-nowrap shrink-0"
                >
                  Run Sentiment Report
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTool('lyrics')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B0B0F] bg-[#25F4EE] rounded-lg hover:bg-[#1de2dc] transition-colors whitespace-nowrap shrink-0"
                >
                  Turn into Lyrics / Poem
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
