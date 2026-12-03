import React from 'react';
import { RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { MpesaTransactionRecord } from '../types';
import { POCHI_DETAILS } from '../data/sampleKenyanComments';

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
}

export const MpesaLedgerView: React.FC<MpesaLedgerViewProps> = ({
  records,
  isAdmin,
  strictCashVerification,
  onToggleStrictMode,
  onRefresh,
  onUpdateStatus,
}) => {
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
            {isAdmin ? 'Admin M-Pesa Reconciliation Ledger' : 'My M-Pesa Receipts'}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            {isAdmin
              ? `Compare submitted M-Pesa claims against your actual ${POCHI_DETAILS.number} Pochi balance, activate access tokens, or block suspicious codes.`
              : 'Private history of your own M-Pesa submissions and issued access tokens. You only see your own account receipts.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {/* Admin Verification Mode Control */}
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
    </div>
  );
};
