import React from 'react';
import { BarChart3, Music, Trash2 } from 'lucide-react';
import type { SavedReportRecord } from '../types';

interface SavedReportsViewProps {
  reports: SavedReportRecord[];
  onOpenReport: (report: SavedReportRecord) => void;
  onDeleteReport: (id: string) => void;
}

export const SavedReportsView: React.FC<SavedReportsViewProps> = ({
  reports,
  onOpenReport,
  onDeleteReport,
}) => {
  return (
    <div className="space-y-6">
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
