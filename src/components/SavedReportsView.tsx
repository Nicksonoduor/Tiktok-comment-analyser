import React, { useState } from 'react';
import { BarChart3, Lock, Music, ShieldCheck, Trash2 } from 'lucide-react';
import type { SavedReportRecord } from '../types';

interface SavedReportsViewProps {
  reports: SavedReportRecord[];
  isSignedIn: boolean;
  onOpenReport: (report: SavedReportRecord) => void;
  onDeleteReport: (id: string) => void;
  onDeleteAllReports: () => Promise<void>;
}

export const SavedReportsView: React.FC<SavedReportsViewProps> = ({
  reports,
  isSignedIn,
  onOpenReport,
  onDeleteReport,
  onDeleteAllReports,
}) => {
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [clearedNotice, setClearedNotice] = useState(false);

  const handleConfirmClearAll = async () => {
    setClearingAll(true);
    try {
      await onDeleteAllReports();
      setConfirmClearAll(false);
      setClearedNotice(true);
    } finally {
      setClearingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Private Account Library · Synced Across Devices
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            My Saved Reports &amp; Lyrics
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Everything you save here is private to your signed-in Google account and accessible from any phone or computer.
          </p>
        </div>

        {isSignedIn && reports.length > 0 && (
          <div className="shrink-0">
            {!confirmClearAll ? (
              <button
                type="button"
                onClick={() => {
                  setClearedNotice(false);
                  setConfirmClearAll(true);
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#E11D48] bg-white border border-rose-200 rounded-lg hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete All Saved Data
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 bg-rose-50 border border-rose-200 rounded-lg p-1.5">
                <span className="text-xs font-medium text-rose-900 px-2">
                  Delete {reports.length} saved items?
                </span>
                <button
                  type="button"
                  disabled={clearingAll}
                  onClick={handleConfirmClearAll}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#E11D48] rounded-md hover:bg-rose-700 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {clearingAll ? 'Deleting...' : 'Confirm Delete'}
                </button>
                <button
                  type="button"
                  disabled={clearingAll}
                  onClick={() => setConfirmClearAll(false)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Kenya ODPC Data Protection & Privacy Control Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900">
              Kenya ODPC Data Protection &amp; Isolation
            </div>
            <p className="text-xs text-slate-600 max-w-2xl">
              Your account only stores your signed-in user ID, your M-Pesa claim codes/tokens, and reports you explicitly click &ldquo;Save&rdquo; on. Raw TikTok comment threads stay in browser memory and ODPC <span className="font-mono">@handle</span> masking is enabled by default before analysis.
            </p>
            {clearedNotice && (
              <p className="text-xs font-medium text-teal-700 pt-1">
                All saved reports in your private library have been permanently deleted.
              </p>
            )}
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 bg-slate-100 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0">
          <Lock className="w-3.5 h-3.5 text-slate-500" />
          Owner-Only Access
        </span>
      </div>

      {reports.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
          <p className="text-sm font-semibold text-slate-900">
            No saved reports or lyrics yet
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Run a Sentiment Report or generate Lyrics / Poems and click &ldquo;Save&rdquo; to store it privately in your account for PDF export later.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {reports.map((rep) => (
            <div
              key={rep.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      rep.kind === 'sentiment'
                        ? 'bg-[#0B0B0F] text-[#25F4EE]'
                        : 'bg-rose-50 text-[#FE2C55]'
                    }`}
                  >
                    {rep.kind === 'sentiment' ? (
                      <BarChart3 className="w-4 h-4" />
                    ) : (
                      <Music className="w-4 h-4" />
                    )}
                  </span>
                  <div>
                    <div className="text-xs font-mono text-slate-500 uppercase">
                      {rep.kind === 'sentiment' ? 'Sentiment Report' : 'Lyrics / Poem'}
                    </div>
                    <h2 className="text-sm font-semibold text-slate-900 mt-0.5">
                      {rep.title}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {rep.sourceLabel || 'TikTok Thread'} ·{' '}
                      {new Date(rep.createdAtIso).toLocaleDateString('en-KE')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onOpenReport(rep)}
                  className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B0B0F] rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Open &amp; Export PDF
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteReport(rep.id)}
                  aria-label="Delete saved item"
                  className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-[#E11D48] rounded-lg hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
