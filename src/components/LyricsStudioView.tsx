import React, { useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  Check,
  Copy,
  Download,
  FileDown,
  Loader2,
  Music,
} from 'lucide-react';
import type {
  CommentItem,
  LyricFormat,
  LyricPdfTemplateId,
  LyricStyle,
  LyricsResult,
} from '../types';
import { authFetch, parseApiResponse } from '../utils/authFetch';
import { maskCommentHandles } from '../utils/workspaceStore';
import { downloadLyricsText } from '../utils/exports';
import { downloadLyricsPdf, LYRIC_PDF_TEMPLATES } from '../utils/pdfTemplates';

interface LyricsStudioViewProps {
  comments: CommentItem[];
  sourceLabel: string;
  remainingLabel: string;
  canRun: boolean;
  isSignedIn: boolean;
  anonymizeHandles: boolean;
  onToggleAnonymize: (next: boolean) => void;
  result: LyricsResult | null;
  onResult: (res: LyricsResult) => void;
  onConsumeTrial: () => Promise<void> | void;
  onSaveReport?: (res: LyricsResult) => Promise<void>;
  onOpenPricing: () => void;
  onRequestSignIn: () => void;
  onLoadSample: () => void;
}

const STYLE_OPTIONS: Array<{ id: LyricStyle; label: string; desc: string }> = [
  { id: 'arbantone', label: 'Arbantone / Gengetone', desc: 'High-energy Nairobi Sheng bars & hook' },
  { id: 'afrobeats', label: 'Afrobeats / Afro-Pop', desc: 'Melodic chorus blending English & Swahili' },
  { id: 'benga', label: 'Benga / Acoustic', desc: 'Witty Kenyan storytelling & sing-along refrain' },
  { id: 'shairi', label: 'Kiswahili Shairi', desc: 'Structured Swahili rhyming stanzas (vina)' },
  { id: 'spoken_word', label: 'Spoken Word / Slam', desc: 'Punchy Nairobi spoken-word poetry' },
];

export const LyricsStudioView: React.FC<LyricsStudioViewProps> = ({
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
  const [format, setFormat] = useState<LyricFormat>('song_lyrics');
  const [style, setStyle] = useState<LyricStyle>('arbantone');
  const [mood, setMood] = useState('');
  const [loading, setLoading] = useState(false);
  const [retryingNote, setRetryingNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsFullTab, setNeedsFullTab] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [selectedTemplate, setSelectedTemplate] =
    useState<LyricPdfTemplateId>('tiktok_poster');

  const handleGenerate = async () => {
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
      setErrorMsg('Load or extract comments first to generate lyrics or a poem.');
      return;
    }

    setLoading(true);
    setSavedFlag(false);
    try {
      const payloadComments = anonymizeHandles
        ? maskCommentHandles(comments)
        : comments;

      const callLyrics = async () => {
        const resp = await authFetch('/api/analyze/lyrics', {
          method: 'POST',
          body: JSON.stringify({
            comments: payloadComments,
            format,
            style,
            mood: mood.trim(),
          }),
        });
        const parsed = await parseApiResponse(resp);
        return { resp, ...parsed };
      };

      let resultPayload = await callLyrics();
      if (
        !resultPayload.resp.ok &&
        (resultPayload.resp.status === 503 || resultPayload.resp.status === 504)
      ) {
        setRetryingNote('Free-tier AI momentarily busy — retrying once automatically...');
        await new Promise((r) => setTimeout(r, 2500));
        resultPayload = await callLyrics();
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

      if (!resp.ok || parseFailed || !data || !Array.isArray(data.stanzas)) {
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
      onResult(data as unknown as LyricsResult);
      await onConsumeTrial();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setErrorMsg(
        msg
          ? `Connection interrupted (${msg}). Please retry—your credit was not deducted.`
          : 'Connection interrupted generating creative output. Please retry.'
      );
    } finally {
      setRetryingNote(null);
      setLoading(false);
    }
  };

  const handleCopyAll = async () => {
    if (!result) return;
    const text = [
      result.title,
      '',
      `Hook: ${result.hookOrRefrain}`,
      '',
      ...(result.stanzas ?? []).flatMap((s) => [`[${s.label}]`, ...(s.lines ?? []), '']),
      `TikTok Caption: ${result.tiktokCaption}`,
    ].join('\n');
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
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

  const previewSheetClasses =
    selectedTemplate === 'tiktok_poster'
      ? 'bg-[#0B0B0F] text-white border-[#25F4EE]/30'
      : selectedTemplate === 'nairobi_editorial'
      ? 'bg-[#FAF8F5] text-slate-900 border-stone-300 font-serif'
      : selectedTemplate === 'swahili_shairi'
      ? 'bg-[#FFFDF7] text-emerald-950 border-emerald-700/50 ring-1 ring-inset ring-amber-600/30 font-serif'
      : 'bg-white text-slate-900 border-slate-300';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Tool 03 · {remainingLabel}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Lyrics &amp; Poetry Studio
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Turn your comment section’s slang, inside jokes, and hype into catchy Kenyan song lyrics or short poems—copy directly or download in styled PDF templates.
          </p>
        </div>

        {result && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-teal-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? 'Copied' : 'Copy Piece'}
            </button>
            {isSignedIn && onSaveReport && (
              <button
                type="button"
                disabled={saving || savedFlag}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <BookmarkCheck className="w-3.5 h-3.5 text-[#FE2C55]" />
                {savedFlag ? 'Saved' : saving ? 'Saving...' : 'Save'}
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadLyricsText(result, false)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              .txt
            </button>
            <button
              type="button"
              onClick={() => downloadLyricsText(result, true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              .md
            </button>
          </div>
        )}
      </div>

      {/* Studio Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setFormat('song_lyrics')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                format === 'song_lyrics'
                  ? 'bg-[#0B0B0F] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Song Lyrics
            </button>
            <button
              type="button"
              onClick={() => setFormat('short_poem')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                format === 'short_poem'
                  ? 'bg-[#0B0B0F] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Short Poem
            </button>
          </div>

          <span className="text-xs text-slate-500">
            Source: {sourceLabel || 'None'} ·{' '}
            <span className="font-mono tabular-nums">{comments.length}</span> comments
          </span>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-700 mb-2">
            Kenyan Sound / Poetic Style
          </span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStyle(opt.id)}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  style === opt.id
                    ? 'border-[#FE2C55] bg-rose-50/60'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">
                  {opt.label}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 leading-snug">
                  {opt.desc}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <label
              htmlFor="lyric-mood"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Optional Mood or Shoutout Angle
            </label>
            <input
              id="lyric-mood"
              type="text"
              value={mood}
              onChange={(e) => setMood(e.target.value)}
              placeholder="e.g. Playful reply to people asking for discounts before payday"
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

          <div className="lg:col-span-4 flex items-end">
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
                onClick={handleGenerate}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#FE2C55] rounded-lg hover:bg-[#E02449] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {retryingNote ? 'Retrying...' : 'Writing Piece...'}
                  </>
                ) : !isSignedIn ? (
                  'Sign In to Generate'
                ) : canRun ? (
                  <>
                    <Music className="w-4 h-4" />
                    {format === 'song_lyrics'
                      ? 'Generate Song Lyrics'
                      : 'Generate Short Poem'}
                  </>
                ) : (
                  'Get KES 10 Token to Continue'
                )}
              </button>
            )}
          </div>
        </div>

        {retryingNote && (
          <div className="flex items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0B0B0F] shrink-0" />
            <span>{retryingNote}</span>
          </div>
        )}

        {errorMsg && (
          <div className="flex flex-col gap-2 p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 sm:flex-row sm:items-center sm:justify-between">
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

      {/* Empty State */}
      {!loading && !result && (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
          <p className="text-sm font-semibold text-slate-900">
            Creative studio is ready
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Generate a Kenyan song or short poem from your comment section, preview it in 4 styled PDF poster templates, or copy-paste straight into TikTok captions.
          </p>
        </div>
      )}

      {/* Result + Selectable PDF Templates */}
      {!loading && result && (
        <div className="space-y-6">
          {/* PDF Style Selector */}
          <div className="bg-[#0B0B0F] text-white rounded-xl p-5 sm:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Choose PDF Poster / Manuscript Style
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Preview updates live below—download as PDF or copy plain text anytime
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyAll}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-white/10 border border-white/15 rounded-lg hover:bg-white/15 whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#25F4EE]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied Text' : 'Copy & Paste'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadLyricsPdf(result, selectedTemplate, sourceLabel)
                  }
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B0B0F] bg-[#25F4EE] rounded-lg hover:bg-[#1de2dc] transition-colors whitespace-nowrap shrink-0"
                >
                  <FileDown className="w-4 h-4" />
                  Save Styled PDF
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {LYRIC_PDF_TEMPLATES.map((tpl) => {
                const active = selectedTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplate(tpl.id)}
                    className={`text-left p-3 rounded-lg border transition-all ${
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
                          className="w-3 h-3 rounded-sm border border-white/20"
                          style={{ backgroundColor: tpl.previewBg }}
                        />
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: tpl.accentA }}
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

          {/* Live Template Preview Sheet */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div
              className={`lg:col-span-8 border rounded-xl p-6 sm:p-8 space-y-6 transition-colors relative overflow-hidden ${previewSheetClasses}`}
            >
              {selectedTemplate === 'tiktok_poster' && (
                <div className="absolute top-0 left-0 right-0 h-1.5 flex">
                  <div className="flex-1 bg-[#25F4EE]" />
                  <div className="flex-1 bg-[#FE2C55]" />
                </div>
              )}

              <div
                className={`pb-4 border-b ${
                  selectedTemplate === 'tiktok_poster'
                    ? 'border-white/10'
                    : 'border-slate-200/80'
                }`}
              >
                <p
                  className={`text-xs font-mono uppercase tracking-wide ${
                    selectedTemplate === 'tiktok_poster'
                      ? 'text-[#25F4EE]'
                      : 'text-[#FE2C55]'
                  }`}
                >
                  {result.format === 'song_lyrics' ? 'Song Lyrics' : 'Short Poem'} ·{' '}
                  {result.style} · {result.tempoOrMood}
                </p>
                <h2 className="mt-1.5 text-2xl font-bold">{result.title}</h2>
              </div>

              <div
                className={`p-4 rounded-lg border ${
                  selectedTemplate === 'tiktok_poster'
                    ? 'bg-white/[0.04] border-[#FE2C55]/40'
                    : selectedTemplate === 'swahili_shairi'
                    ? 'bg-emerald-50/80 border-emerald-700/30'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div
                  className={`text-xs font-semibold uppercase tracking-wide ${
                    selectedTemplate === 'tiktok_poster'
                      ? 'text-[#FE2C55]'
                      : selectedTemplate === 'swahili_shairi'
                      ? 'text-emerald-800'
                      : 'text-[#E11D48]'
                  }`}
                >
                  Hook / Refrain
                </div>
                <p className="mt-1.5 text-base font-medium whitespace-pre-line leading-relaxed">
                  {result.hookOrRefrain}
                </p>
              </div>

              <div className="space-y-6">
                {(result.stanzas ?? []).map((stanza, idx) => (
                  <div key={`${stanza.label}_${idx}`}>
                    <div
                      className={`text-xs font-mono font-semibold mb-2 uppercase ${
                        selectedTemplate === 'tiktok_poster'
                          ? 'text-[#25F4EE]'
                          : 'text-slate-500'
                      }`}
                    >
                      [{stanza.label}]
                    </div>
                    <div className="space-y-1 text-sm leading-relaxed">
                      {(stanza.lines ?? []).map((line, lineIdx) => (
                        <p key={lineIdx}>{line}</p>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-4 space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h3 className="text-sm font-semibold text-slate-900">
                  Inspired by Real Commenters
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  How audience lines were woven into the piece
                </p>
                <div className="mt-4 divide-y divide-slate-100">
                  {(result.commentCallouts ?? []).map((c, idx) => (
                    <div key={idx} className="py-3 first:pt-0 last:pb-0">
                      <div className="text-xs font-medium text-slate-800">
                        @{c.user}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">
                        “{c.comment}”
                      </p>
                      <p className="mt-1 text-xs text-teal-700">{c.howUsed}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h3 className="text-sm font-semibold text-slate-900">
                  Suggested Part-2 TikTok Caption
                </h3>
                <p className="mt-2 text-xs text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                  {result.tiktokCaption}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
