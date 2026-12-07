import React, { useEffect, useMemo, useState } from 'react';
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
  LyricLanguage,
  LyricPdfTemplateId,
  LyricStyle,
  LyricsResult,
  ReportLengthPreset,
} from '../types';
import {
  authFetch,
  buildProxyHtmlMessage,
  formatEngineLabel,
  parseApiResponse,
} from '../utils/authFetch';
import { runLocalKenyanLyrics } from '../utils/browserFallbackEngine';
import {
  MAX_AI_COMMENTS,
  MAX_AI_REPLIES_PER_HEAD,
  MAX_AI_WORDS_PER_ITEM,
  prepareCommentsForAi,
  selectCommentFraction,
  type CommentFractionPreset,
} from '../utils/commentSlice';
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

const LENGTH_OPTIONS: Array<{
  id: ReportLengthPreset;
  label: string;
  hint: string;
}> = [
  { id: 'short', label: 'Short', hint: '2 stanzas' },
  { id: 'medium', label: 'Medium', hint: '3 stanzas' },
  { id: 'long', label: 'Long', hint: '4+ stanzas' },
];

const LANGUAGE_OPTIONS: Array<{
  id: LyricLanguage;
  label: string;
  hint: string;
}> = [
  { id: 'english', label: 'English', hint: 'Pure English flow' },
  { id: 'kiswahili', label: 'Kiswahili', hint: 'Fluent Swahili' },
  { id: 'sheng', label: 'Sheng', hint: 'Nairobi street' },
  { id: 'bilingual_sw_en', label: 'Eng + Swahili', hint: 'Afro-fusion blend' },
  { id: 'trilingual_kenyan', label: 'Kenyan Mix', hint: 'Eng + Sw + Sheng' },
  { id: 'custom', label: 'Other Language', hint: 'Any language' },
];

interface SheetStyleConfig {
  container: string;
  headerBorder: string;
  kicker: string;
  hookBox: string;
  hookLabel: string;
  stanzaLabel: string;
  isDark: boolean;
  topRibbon?: [string, string];
}

function getPreviewSheetStyle(templateId: LyricPdfTemplateId): SheetStyleConfig {
  switch (templateId) {
    case 'tiktok_poster':
      return {
        container: 'bg-[#0B0B0F] text-white border-[#25F4EE]/30',
        headerBorder: 'border-white/10',
        kicker: 'text-[#25F4EE]',
        hookBox: 'bg-white/[0.04] border-[#FE2C55]/40',
        hookLabel: 'text-[#FE2C55]',
        stanzaLabel: 'text-[#25F4EE]',
        isDark: true,
        topRibbon: ['#25F4EE', '#FE2C55'],
      };
    case 'nairobi_editorial':
      return {
        container: 'bg-[#FAF8F5] text-slate-900 border-stone-300 font-serif',
        headerBorder: 'border-stone-200',
        kicker: 'text-[#FE2C55]',
        hookBox: 'bg-[#F3EFE8] border-stone-300',
        hookLabel: 'text-[#E11D48]',
        stanzaLabel: 'text-stone-500',
        isDark: false,
      };
    case 'swahili_shairi':
      return {
        container:
          'bg-[#FFFDF7] text-emerald-950 border-emerald-700/50 ring-1 ring-inset ring-amber-600/30 font-serif',
        headerBorder: 'border-emerald-800/20',
        kicker: 'text-emerald-800',
        hookBox: 'bg-emerald-50/80 border-emerald-700/30',
        hookLabel: 'text-emerald-800',
        stanzaLabel: 'text-amber-800',
        isDark: false,
      };
    case 'vinyl_liner':
      return {
        container:
          'bg-[#18181B] text-zinc-100 border-amber-500/40 ring-1 ring-inset ring-amber-500/20 font-serif',
        headerBorder: 'border-zinc-700/80',
        kicker: 'text-amber-400',
        hookBox: 'bg-zinc-800/80 border-amber-500/30',
        hookLabel: 'text-amber-400',
        stanzaLabel: 'text-amber-300',
        isDark: true,
      };
    case 'matatu_zine':
      return {
        container: 'bg-[#1E293B] text-slate-50 border-amber-400/40',
        headerBorder: 'border-slate-700',
        kicker: 'text-amber-400',
        hookBox: 'bg-slate-900/70 border-cyan-400/35',
        hookLabel: 'text-cyan-300',
        stanzaLabel: 'text-amber-400',
        isDark: true,
        topRibbon: ['#F59E0B', '#22D3EE'],
      };
    case 'acoustic_parchment':
      return {
        container:
          'bg-[#F5EFE6] text-stone-900 border-amber-900/30 ring-1 ring-inset ring-orange-900/20 font-serif',
        headerBorder: 'border-stone-300',
        kicker: 'text-orange-800',
        hookBox: 'bg-[#EDE3D4] border-orange-900/25',
        hookLabel: 'text-orange-900',
        stanzaLabel: 'text-stone-600',
        isDark: false,
      };
    case 'spotlight_broadsheet':
      return {
        container: 'bg-[#F8FAFC] text-zinc-950 border-zinc-300 font-serif',
        headerBorder: 'border-zinc-300',
        kicker: 'text-rose-700',
        hookBox: 'bg-zinc-100 border-zinc-300',
        hookLabel: 'text-rose-700',
        stanzaLabel: 'text-zinc-600',
        isDark: false,
        topRibbon: ['#BE123C', '#1E293B'],
      };
    case 'clean_studio':
    default:
      return {
        container: 'bg-white text-slate-900 border-slate-300',
        headerBorder: 'border-slate-200',
        kicker: 'text-[#FE2C55]',
        hookBox: 'bg-slate-50 border-slate-200',
        hookLabel: 'text-[#E11D48]',
        stanzaLabel: 'text-slate-500',
        isDark: false,
      };
  }
}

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
  const [outputLanguage, setOutputLanguage] = useState<LyricLanguage>('english');
  const [customLanguage, setCustomLanguage] = useState('');
  const [topicContext, setTopicContext] = useState('');
  const [lengthPreset, setLengthPreset] = useState<ReportLengthPreset>('medium');
  const [userVibe, setUserVibe] = useState('');
  const [fractionPreset, setFractionPreset] = useState<CommentFractionPreset>('all');
  const [customCommentCount, setCustomCommentCount] = useState<number>(300);
  const [selectedTemplate, setSelectedTemplate] =
    useState<LyricPdfTemplateId>('tiktok_poster');

  const [loading, setLoading] = useState(false);
  const [retryingNote, setRetryingNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [proxyRecoveryInfo, setProxyRecoveryInfo] = useState<string | null>(null);
  const [needsFullTab, setNeedsFullTab] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  // Sync visual template if user loads a saved LyricsResult that stored a templateId
  useEffect(() => {
    if (result?.templateId) {
      setSelectedTemplate(result.templateId);
    }
  }, [result?.templateId]);

  const selectedStudioComments = useMemo(
    () => selectCommentFraction(comments, fractionPreset, customCommentCount),
    [comments, fractionPreset, customCommentCount]
  );

  const preparedAiPayload = useMemo(
    () => prepareCommentsForAi(selectedStudioComments),
    [selectedStudioComments]
  );

  const handleRunLocalFallback = () => {
    setErrorMsg(null);
    setProxyRecoveryInfo(null);
    setNeedsFullTab(false);
    if (selectedStudioComments.length === 0) {
      setErrorMsg('Load or extract comments first to compose lyrics or a poem.');
      return;
    }
    const payloadComments = anonymizeHandles
      ? maskCommentHandles(selectedStudioComments)
      : selectedStudioComments;
    const localPiece = runLocalKenyanLyrics(payloadComments, format, style, {
      mood: userVibe.trim(),
      userVibe: userVibe.trim(),
      lengthPreset,
      templateId: selectedTemplate,
      outputLanguage,
      customLanguage: customLanguage.trim(),
      topicContext: topicContext.trim() || sourceLabel,
    });
    setSavedFlag(false);
    onResult(localPiece);
  };

  const handleGenerate = async () => {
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
    if (selectedStudioComments.length === 0) {
      setErrorMsg('Load or extract comments first to generate lyrics or a poem.');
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

      const callLyrics = async () => {
        const resp = await authFetch('/api/analyze/lyrics', {
          method: 'POST',
          body: JSON.stringify({
            comments: payloadComments,
            format,
            style,
            outputLanguage,
            customLanguage: customLanguage.trim(),
            topicContext: topicContext.trim() || sourceLabel,
            mood: userVibe.trim(),
            userVibe: userVibe.trim(),
            lengthPreset,
            templateId: selectedTemplate,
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
        htmlTitle,
      } = resultPayload;

      if (!resp.ok || parseFailed || !data || !Array.isArray(data.stanzas)) {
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
      onResult(data as unknown as LyricsResult);
      await onConsumeTrial();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setNeedsFullTab(true);
      setProxyRecoveryInfo(
        msg
          ? `Cloud AI connection interrupted (${msg}). You can compose using the Local Kenyan Engine immediately (zero credits used) or retry Cloud AI.`
          : 'Cloud AI connection interrupted. You can compose using the Local Kenyan Engine immediately (zero credits used) or retry Cloud AI.'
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
      `Social Caption: ${result.tiktokCaption}`,
    ].join('\n');
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSave = async () => {
    if (!result || !onSaveReport) return;
    setSaving(true);
    try {
      await onSaveReport({
        ...result,
        templateId: selectedTemplate,
      });
      setSavedFlag(true);
    } finally {
      setSaving(false);
    }
  };

  const sheetTheme = getPreviewSheetStyle(selectedTemplate);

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
            Turn your comment section’s slang, inside jokes, and reactions into Kenyan song lyrics or poems—set your length, vibe, and visual style before generating, then export across 8 PDF looks.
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

      {/* Pre-AI Studio Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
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

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {LENGTH_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLengthPreset(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    lengthPreset === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}{' '}
                  <span className="hidden sm:inline text-slate-400 font-normal">
                    ({opt.hint})
                  </span>
                </button>
              ))}
            </div>
          </div>

          <span className="text-xs text-slate-500">
            Source: {sourceLabel || 'None'} ·{' '}
            <span className="font-mono tabular-nums">
              {preparedAiPayload.outputCount}
            </span>
            {comments.length > 0 && preparedAiPayload.outputCount !== comments.length && (
              <>
                {' '}
                / <span className="font-mono tabular-nums">{comments.length}</span>
              </>
            )}{' '}
            AI comments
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

        {/* Pre-AI Output Aesthetic / Template Choice (8 Templates) */}
        <div>
          <span className="block text-xs font-medium text-slate-700 mb-2">
            Output Look &amp; PDF Style (8 Templates — informs tone before AI writes)
          </span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {LYRIC_PDF_TEMPLATES.map((tpl) => {
              const active = selectedTemplate === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setSelectedTemplate(tpl.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 text-left rounded-lg border transition-colors ${
                    active
                      ? 'border-[#0B0B0F] bg-slate-100'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <span className="text-xs font-medium text-slate-900 truncate">
                    {tpl.name}
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm border border-slate-300"
                      style={{ backgroundColor: tpl.previewBg }}
                    />
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: tpl.accentA }}
                    />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Target Output Language (translates/adapts comments from any source language) */}
        <div className="space-y-2.5">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs font-medium text-slate-700">
              Song / Poem Output Language (auto-adapts comments from any language)
            </span>
            {outputLanguage === 'custom' && (
              <input
                type="text"
                value={customLanguage}
                onChange={(e) => setCustomLanguage(e.target.value)}
                placeholder="Type language (e.g. Dholuo, Kikuyu, French, Luganda)"
                aria-label="Custom output language"
                className="w-full sm:w-72 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
              />
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {LANGUAGE_OPTIONS.map((lang) => {
              const active = outputLanguage === lang.id;
              return (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => setOutputLanguage(lang.id)}
                  className={`text-left px-3 py-2 rounded-lg border transition-colors ${
                    active
                      ? 'border-[#0B0B0F] bg-[#0B0B0F] text-white'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold">{lang.label}</div>
                  <div
                    className={`text-[11px] ${
                      active ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {lang.hint}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {comments.length > 0 && (
          <div className="flex flex-col gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-700 mr-1">
                Comments to Use:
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
                  aria-label="Custom number of comments to use"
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

        <div>
          <label
            htmlFor="lyric-topic"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Video / Post Topic (helps the song tell one unified story instead of loose lines)
          </label>
          <input
            id="lyric-topic"
            type="text"
            value={topicContext}
            onChange={(e) => setTopicContext(e.target.value)}
            placeholder="e.g. Reaction to new Nairobi matatu art showcase, or album launch livestream"
            className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <label
              htmlFor="lyric-vibe"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Write Your Vibe, Storyline &amp; Creative Direction (sent to AI)
            </label>
            <textarea
              id="lyric-vibe"
              rows={2}
              value={userVibe}
              onChange={(e) => setUserVibe(e.target.value)}
              placeholder="e.g. Upbeat celebration with smooth chorus flow, or reflective late-night story capturing why fans were moved"
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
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
                    {retryingNote
                      ? 'Retrying...'
                      : `Writing from ${preparedAiPayload.outputCount}...`}
                  </>
                ) : !isSignedIn ? (
                  'Sign In to Generate'
                ) : canRun ? (
                  <>
                    <Music className="w-4 h-4" />
                    {format === 'song_lyrics'
                      ? `Generate Song Lyrics (${preparedAiPayload.outputCount})`
                      : `Generate Short Poem (${preparedAiPayload.outputCount})`}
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
                onClick={handleGenerate}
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

      {/* Empty State */}
      {!loading && !result && (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
          <p className="text-sm font-semibold text-slate-900">
            Creative studio is ready
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Pick your format, length, visual look, and vibe above to craft a Kenyan song or short poem from real audience comments—export across 8 PDF poster and manuscript templates.
          </p>
        </div>
      )}

      {/* Result + 8 Selectable PDF Templates */}
      {!loading && result && (
        <div className="space-y-6">
          {/* PDF Style Selector */}
          <div className="bg-[#0B0B0F] text-white rounded-xl p-5 sm:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Choose PDF Poster / Manuscript Style (8 Looks)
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
              className={`lg:col-span-8 border rounded-xl p-6 sm:p-8 space-y-6 transition-colors relative overflow-hidden ${sheetTheme.container}`}
            >
              {sheetTheme.topRibbon && (
                <div className="absolute top-0 left-0 right-0 h-1.5 flex">
                  <div
                    className="flex-1"
                    style={{ backgroundColor: sheetTheme.topRibbon[0] }}
                  />
                  <div
                    className="flex-1"
                    style={{ backgroundColor: sheetTheme.topRibbon[1] }}
                  />
                </div>
              )}

              <div
                className={`pb-4 border-b flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between ${sheetTheme.headerBorder}`}
              >
                <div>
                  <p
                    className={`text-xs font-mono uppercase tracking-wide ${sheetTheme.kicker}`}
                  >
                    {result.format === 'song_lyrics' ? 'Song Lyrics' : 'Short Poem'} ·{' '}
                    {result.style}
                    {result.outputLanguage ? ` · ${result.outputLanguage}` : ''} ·{' '}
                    {result.tempoOrMood}
                    {result.lengthPreset ? ` · ${result.lengthPreset}` : ''}
                  </p>
                  <h2 className="mt-1.5 text-2xl font-bold">{result.title}</h2>
                  {result.themeSummary && result.themeSummary.trim() && (
                    <p
                      className={`mt-1.5 text-xs leading-relaxed ${
                        sheetTheme.isDark ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {result.themeSummary}
                    </p>
                  )}
                  {result.userVibe && result.userVibe.trim() && (
                    <p
                      className={`mt-1 text-xs ${
                        sheetTheme.isDark ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      Direction: {result.userVibe}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span
                    className={`text-[11px] font-mono px-2.5 py-1 rounded border ${
                      result.analysisEngine === 'local_fallback'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-400/40'
                        : sheetTheme.isDark
                        ? 'bg-white/10 text-[#25F4EE] border-[#25F4EE]/30'
                        : 'bg-teal-50 text-teal-800 border-teal-200'
                    }`}
                  >
                    {formatEngineLabel(result.analysisEngine)}
                  </span>
                  {result.analysisEngine === 'local_fallback' && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleGenerate}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-900 bg-white border border-slate-300 rounded hover:bg-slate-100 whitespace-nowrap shrink-0"
                    >
                      Upgrade via Cloud AI
                    </button>
                  )}
                </div>
              </div>

              <div className={`p-4 rounded-lg border ${sheetTheme.hookBox}`}>
                <div
                  className={`text-xs font-semibold uppercase tracking-wide ${sheetTheme.hookLabel}`}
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
                      className={`text-xs font-mono font-semibold mb-2 uppercase ${sheetTheme.stanzaLabel}`}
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
                  Suggested Part-2 Post Caption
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
