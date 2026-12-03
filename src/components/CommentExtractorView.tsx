import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Download,
  FileSpreadsheet,
  Link2,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { CommentItem } from '../types';
import { authFetch, parseApiResponse } from '../utils/authFetch';
import { maskCommentHandles } from '../utils/workspaceStore';
import {
  downloadCommentsCsv,
  downloadJson,
  parseImportedComments,
} from '../utils/exports';

interface CommentExtractorViewProps {
  comments: CommentItem[];
  sourceLabel: string;
  remainingLabel: string;
  canRun: boolean;
  isSignedIn: boolean;
  anonymizeHandles: boolean;
  onToggleAnonymize: (next: boolean) => void;
  onSetComments: (comments: CommentItem[], sourceLabel: string) => void;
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
  const [urlOrId, setUrlOrId] = useState('');
  const [maxComments, setMaxComments] = useState(150);
  const [rawPaste, setRawPaste] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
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
      setErrorMsg('Enter a TikTok video link or numeric Video ID first.');
      return;
    }

    setLoading(true);
    try {
      const resp = await authFetch('/api/tiktok/scrape', {
        method: 'POST',
        body: JSON.stringify({ urlOrId: urlOrId.trim(), maxComments }),
      });
      const { data, parseFailed, isCookieCheckRedirect, isHtmlResponse } =
        await parseApiResponse(resp);
      if (isCookieCheckRedirect || isHtmlResponse) {
        setErrorMsg(
          'Your preview iframe session cookie expired (__cookie_check). Open the app in a full browser tab or refresh the page and retry.'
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
      onSetComments(extracted, `TikTok Video ${data.videoId}`);
      await onConsumeTrial();
      setStatusNote(
        `Extracted ${extracted.length} comments from Video ID ${data.videoId}.`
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
    onSetComments(parsed, 'Pasted / Imported Thread');
    setStatusNote(`Loaded ${parsed.length} comments into your workspace.`);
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
      onSetComments(parsed, file.name);
      setStatusNote(`Imported ${parsed.length} comments from ${file.name}.`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const displayComments = anonymizeHandles
    ? maskCommentHandles(comments)
    : comments;

  const filteredComments = displayComments.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.user.toLowerCase().includes(q) || c.text.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Tool 01 · {remainingLabel}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            TikTok Comment Extractor
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Resolve TikTok short links or Video IDs, export clean Excel-ready CSVs, or import CSV files from your mobile scraper.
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
              TikTok URL / Video ID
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

          <span className="text-xs text-slate-500">
            {inputMode === 'url'
              ? 'Uses 1 Extractor credit only when extraction succeeds'
              : 'Free to import your own CSV or pasted thread'}
          </span>
        </div>

        {inputMode === 'url' ? (
          <form onSubmit={handleExtract} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <label
                  htmlFor="tiktok-url"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  TikTok Video Link or Numeric ID
                </label>
                <div className="relative">
                  <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="tiktok-url"
                    type="text"
                    value={urlOrId}
                    onChange={(e) => setUrlOrId(e.target.value)}
                    placeholder="https://vm.tiktok.com/... or https://www.tiktok.com/@user/video/73..."
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
                  />
                </div>
              </div>

              <div className="lg:col-span-3">
                <label
                  htmlFor="max-comments"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Batch Cap
                </label>
                <select
                  id="max-comments"
                  value={maxComments}
                  onChange={(e) => setMaxComments(Number(e.target.value))}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
                >
                  <option value={60}>60 comments</option>
                  <option value={150}>150 comments</option>
                  <option value={300}>300 comments</option>
                </select>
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
                      Extracting
                    </>
                  ) : !isSignedIn ? (
                    'Sign In to Extract'
                  ) : canRun ? (
                    'Extract Comments'
                  ) : (
                    'Get KES 10 Token'
                  )}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-600">
                Upload a CSV exported from your Android scraper (
                <span className="font-mono">Type,User,Text,Reply_Count</span>) or paste raw lines below.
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
                Load Pasted Comments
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
            <div className="flex items-center gap-2 shrink-0">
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
            {statusNote}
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
              <span className="tabular-nums font-mono">{comments.length}</span>{' '}
              comments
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
                <button
                  type="button"
                  onClick={() => downloadCommentsCsv(displayComments, 'maoni_tiktok')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Download CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadJson(
                      { source: sourceLabel, count: displayComments.length, comments: displayComments },
                      `maoni_comments_${Date.now()}.json`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  JSON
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
              Paste a TikTok video link above, upload a CSV exported from your phone, or load our Nairobi sample thread to test Sentiment &amp; Lyrics immediately.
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
            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 sticky top-0 border-b border-slate-200">
                  <tr className="text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4 w-14">#</th>
                    <th className="py-2.5 px-4 w-44">Username</th>
                    <th className="py-2.5 px-4">Comment</th>
                    <th className="py-2.5 px-4 text-right w-24">Replies</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredComments.map((c, idx) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 text-xs font-mono tabular-nums text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                        @{c.user}
                      </td>
                      <td className="py-2.5 px-4 text-sm text-slate-700">
                        {c.text}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-mono tabular-nums text-slate-500 text-right">
                        {c.replyCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
