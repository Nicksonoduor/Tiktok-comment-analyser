import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type {
  AccessTokenRecord,
  MpesaParsedDetails,
  MpesaTransactionRecord,
  PlanId,
  UserWorkspaceState,
} from '../types';
import { POCHI_DETAILS, PRICING_PLANS } from '../data/sampleKenyanComments';
import {
  authFetch,
  buildProxyHtmlMessage,
  parseApiResponse,
} from '../utils/authFetch';
import { getWorkspaceToolLabel, isTokenUsable } from '../utils/workspaceStore';

interface MpesaPricingViewProps {
  workspace: UserWorkspaceState | null;
  activeToken: AccessTokenRecord | null;
  userTokens: AccessTokenRecord[];
  isSignedIn: boolean;
  isAdmin?: boolean;
  strictCashVerification: boolean;
  onSubmitMpesaClaim: (params: {
    planId: PlanId;
    rawInput: string;
    record: MpesaTransactionRecord;
    issuedTokenCode: string;
    creditsTotal: number;
    expiresAtMs: number;
    unlocked: boolean;
  }) => Promise<void>;
  onRedeemTokenCode: (code: string) => Promise<void>;
  onRefreshTokenStatus: (claim: MpesaTransactionRecord) => Promise<boolean>;
  onRequestSignIn: () => void;
  onOpenLedger: () => void;
}

export const MpesaPricingView: React.FC<MpesaPricingViewProps> = ({
  workspace,
  activeToken,
  userTokens,
  isSignedIn,
  isAdmin = false,
  strictCashVerification,
  onSubmitMpesaClaim,
  onRedeemTokenCode,
  onRefreshTokenStatus,
  onRequestSignIn,
  onOpenLedger,
}) => {
  const [selectedPlanId, setSelectedPlanId] = useState<PlanId>('mtaa_pack');
  const [mpesaInput, setMpesaInput] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [parsedPreview, setParsedPreview] = useState<MpesaParsedDetails | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsFullTab, setNeedsFullTab] = useState(false);
  const [tokenMessage, setTokenMessage] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    code: string;
    tokenCode: string;
    planName: string;
  } | null>(null);
  const [pendingRecord, setPendingRecord] =
    useState<MpesaTransactionRecord | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const selectedPlan =
    PRICING_PLANS.find((p) => p.id === selectedPlanId) || PRICING_PLANS[1];

  useEffect(() => {
    const trimmed = mpesaInput.trim();
    if (!trimmed || !isSignedIn) {
      setParsedPreview(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const resp = await authFetch('/api/mpesa/parse-preview', {
          method: 'POST',
          body: JSON.stringify({ input: trimmed, planId: selectedPlanId }),
        });
        const parsed = await parseApiResponse(resp);
        if (resp.ok && !parsed.parseFailed && !parsed.isHtmlResponse) {
          setParsedPreview(parsed.data as unknown as MpesaParsedDetails);
        }
      } catch {
        // Ignore transient preview errors
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [mpesaInput, selectedPlanId, isSignedIn]);

  const handleCopyPhone = async () => {
    await navigator.clipboard.writeText(POCHI_DETAILS.number);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1800);
  };

  const handleCopyToken = async (code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedToken(code);
    setTimeout(() => setCopiedToken(null), 1800);
  };

  const handleInsertSampleSms = () => {
    const now = new Date();
    const d = now.getDate();
    const m = now.getMonth() + 1;
    const y = String(now.getFullYear()).slice(-2);
    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const code = `UBK7${randomSuffix}2P`.slice(0, 10);
    setMpesaInput(
      `${code} Confirmed. Ksh${selectedPlan.priceKes}.00 sent to ${POCHI_DETAILS.recipient} ${POCHI_DETAILS.number} on ${d}/${m}/${y} at 3:40 PM. New M-PESA balance is Ksh3,120.00.`
    );
    setErrorMsg(null);
  };

  const handleInsertSampleCodeOnly = () => {
    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const code = `SLQ8${randomSuffix}9M`.slice(0, 10);
    setMpesaInput(code);
    setErrorMsg(null);
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNeedsFullTab(false);
    setSuccessInfo(null);
    setPendingRecord(null);

    if (!isSignedIn) {
      onRequestSignIn();
      return;
    }
    if (!mpesaInput.trim()) {
      setErrorMsg(
        'Paste your M-Pesa confirmation code or your full M-Pesa SMS message.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const resp = await authFetch('/api/mpesa/verify', {
        method: 'POST',
        body: JSON.stringify({
          input: mpesaInput.trim(),
          planId: selectedPlanId,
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
          buildProxyHtmlMessage({
            isCookieCheckRedirect,
            status: resp.status,
            htmlTitle,
          })
        );
        return;
      }

      if (!resp.ok || parseFailed) {
        setErrorMsg(
          typeof data.error === 'string' && data.error
            ? data.error
            : 'Could not verify that M-Pesa submission.'
        );
        return;
      }

      const record = data.record as MpesaTransactionRecord;
      const issuedTokenCode = String(
        data.issuedTokenCode || record.issuedTokenCode || ''
      );
      const creditsTotal = Number(
        data.creditsTotal || selectedPlan.tokenCredits
      );
      const expiresAtMs = Number(data.expiresAtMs || 0);
      const unlocked = Boolean(data.unlocked);

      await onSubmitMpesaClaim({
        planId: selectedPlanId,
        rawInput: mpesaInput.trim(),
        record,
        issuedTokenCode,
        creditsTotal,
        expiresAtMs,
        unlocked,
      });

      setMpesaInput('');
      setParsedPreview(null);

      if (unlocked) {
        setSuccessInfo({
          code: record.code,
          tokenCode: issuedTokenCode,
          planName: selectedPlan.name,
        });
      } else {
        setPendingRecord(record);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setErrorMsg(msg || 'Network error verifying M-Pesa payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRedeemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTokenMessage(null);
    setErrorMsg(null);

    if (!isSignedIn) {
      onRequestSignIn();
      return;
    }
    if (!tokenInput.trim()) {
      setTokenMessage('Enter your MP-XXXX-XXXX access token first.');
      return;
    }

    setRedeeming(true);
    try {
      await onRedeemTokenCode(tokenInput.trim().toUpperCase());
      setTokenMessage(`Token ${tokenInput.trim().toUpperCase()} linked to this device.`);
      setTokenInput('');
    } catch (err) {
      setTokenMessage(
        err instanceof Error ? err.message : 'Could not redeem that token.'
      );
    } finally {
      setRedeeming(false);
    }
  };

  const handleCheckPendingStatus = async () => {
    if (!pendingRecord) return;
    setCheckingStatus(true);
    setErrorMsg(null);
    try {
      const approved = await onRefreshTokenStatus(pendingRecord);
      if (approved) {
        setSuccessInfo({
          code: pendingRecord.code,
          tokenCode: pendingRecord.issuedTokenCode || '',
          planName: selectedPlan.name,
        });
        setPendingRecord(null);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not check status right now.'
      );
    } finally {
      setCheckingStatus(false);
    }
  };

  const tokenActive = isTokenUsable(activeToken);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <p className="text-xs font-medium text-slate-500">
          Kenyan Micro-Pricing · Min KES 10 · Max KES 50/Day
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          M-Pesa Bundles &amp; Cross-Device Tokens
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">
          Every account gets 5 free runs per tool. Need more? Pay from KES 10 to KES 50/day via Pochi La Biashara to get a portable Access Token that works across your phone and laptop.
        </p>
      </div>

      {/* Allowance + Portable Token Entry */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Your Account Allowance
              </h2>
              <p className="text-xs text-slate-500">
                {isAdmin
                  ? 'Owner account active — unlimited runs across all tools with no token deductions'
                  : tokenActive && activeToken
                  ? `Active Token ${activeToken.code} (${activeToken.planName}) — ${activeToken.creditsRemaining} of ${activeToken.creditsTotal} credits remaining`
                  : isSignedIn
                  ? '5 free runs per tool synced privately to your Google account'
                  : 'Sign in with Google to save trials & use cross-device tokens'}
              </p>
            </div>
            {tokenActive && activeToken && (
              <button
                type="button"
                onClick={() => handleCopyToken(activeToken.code)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono font-semibold text-[#0B0B0F] bg-[#25F4EE]/25 border border-[#25F4EE] rounded-md whitespace-nowrap shrink-0"
              >
                {copiedToken === activeToken.code ? (
                  <Check className="w-3.5 h-3.5 text-teal-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {activeToken.code}
              </button>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="border border-slate-200 rounded-lg p-3.5">
              <div className="text-xs text-slate-500">01. Comment Extractor</div>
              <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                {getWorkspaceToolLabel(workspace, activeToken, 'extractor', isAdmin)}
              </div>
            </div>
            <div className="border border-slate-200 rounded-lg p-3.5">
              <div className="text-xs text-slate-500">02. Sentiment &amp; Plan</div>
              <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                {getWorkspaceToolLabel(workspace, activeToken, 'sentiment', isAdmin)}
              </div>
            </div>
            <div className="border border-slate-200 rounded-lg p-3.5">
              <div className="text-xs text-slate-500">03. Lyrics &amp; Poems</div>
              <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                {getWorkspaceToolLabel(workspace, activeToken, 'lyrics', isAdmin)}
              </div>
            </div>
          </div>
        </div>

        {/* Redeem Existing Token on Any Device */}
        <form
          onSubmit={handleRedeemSubmit}
          className="lg:col-span-5 bg-[#0B0B0F] text-white rounded-xl p-6 flex flex-col justify-between space-y-4"
        >
          <div>
            <div className="flex items-center gap-2 text-[#25F4EE]">
              <KeyRound className="w-4 h-4" />
              <span className="text-xs font-semibold">
                Already Bought a Token? Use on Any Device
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Paste your <span className="font-mono text-white">MP-XXXX-XXXX</span> token to pull its remaining balance onto this phone or computer.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                placeholder="MP-7K9P-4M2X"
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono uppercase bg-white/10 border border-white/15 rounded-lg text-white placeholder:text-slate-400 focus:outline-none focus:border-[#25F4EE]"
              />
              <button
                type="submit"
                disabled={redeeming}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-[#0B0B0F] bg-[#25F4EE] rounded-lg hover:bg-[#1de2dc] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {redeeming ? 'Linking...' : 'Use Token'}
              </button>
            </div>
            {tokenMessage && (
              <p className="text-xs text-[#25F4EE]">{tokenMessage}</p>
            )}
          </div>
        </form>
      </div>

      {/* Kenyan KES Pricing Tiers */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {PRICING_PLANS.map((plan) => {
          const isSelected = plan.id === selectedPlanId;
          return (
            <div
              key={plan.id}
              onClick={() => setSelectedPlanId(plan.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedPlanId(plan.id);
                }
              }}
              className={`text-left bg-white rounded-xl p-6 border transition-all cursor-pointer flex flex-col justify-between ${
                isSelected
                  ? 'border-[#FE2C55] ring-2 ring-[#FE2C55]/20'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-bold text-slate-900">
                    {plan.name}
                  </span>
                  <span className="text-xs font-mono text-slate-500">
                    {plan.cadence}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{plan.audience}</p>

                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="text-xs font-medium text-slate-500">KES</span>
                  <span className="text-3xl font-bold font-mono tabular-nums text-slate-900">
                    {plan.priceKes}
                  </span>
                </div>
                <p className="mt-1 text-xs font-semibold text-teal-700">
                  {plan.limitsSummary}
                </p>

                <ul className="mt-5 space-y-2 border-t border-slate-100 pt-4">
                  {plan.highlights.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-xs text-slate-600"
                    >
                      <Check className="w-3.5 h-3.5 text-[#FE2C55] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPlanId(plan.id);
                }}
                className={`mt-6 w-full min-h-[42px] py-2 px-4 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'bg-[#FE2C55] text-white'
                    : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                }`}
              >
                {isSelected ? 'Selected for M-Pesa Checkout' : `Select ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* M-Pesa Pochi La Biashara Checkout */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left: Pochi Details */}
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center gap-2 text-teal-700">
              <Smartphone className="w-4 h-4" />
              <span className="text-xs font-semibold">
                {POCHI_DETAILS.method}
              </span>
            </div>

            <h2 className="text-xl font-bold text-slate-900">
              Pay KES {selectedPlan.priceKes} to Receive Your Token
            </h2>

            {isSignedIn ? (
              <>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs text-slate-500">Pochi Phone Number</div>
                      <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                        {POCHI_DETAILS.number}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyPhone}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
                    >
                      {copiedPhone ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-teal-700" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy Number
                        </>
                      )}
                    </button>
                  </div>

                  <div className="border-t border-slate-200 pt-2.5 flex items-center justify-between text-xs">
                    <span className="text-slate-500">Account Name</span>
                    <span className="font-semibold text-slate-900">
                      {POCHI_DETAILS.recipient}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Exact Amount</span>
                    <span className="font-semibold font-mono tabular-nums text-teal-700">
                      KES {selectedPlan.priceKes} ({selectedPlan.tokenCredits} credits)
                    </span>
                  </div>
                </div>

                <ol className="space-y-1.5 text-xs text-slate-600 list-decimal list-inside">
                  <li>Open M-Pesa → Lipa na M-Pesa → Pochi La Biashara.</li>
                  <li>
                    Send <span className="font-mono font-medium text-slate-900">KES {selectedPlan.priceKes}</span> to{' '}
                    <span className="font-mono font-medium text-slate-900">{POCHI_DETAILS.number}</span> ({POCHI_DETAILS.recipient}).
                  </li>
                  <li>Paste your 10-character code or full M-Pesa confirmation SMS to claim your portable <span className="font-mono text-slate-900">MP-...</span> token.</li>
                </ol>
              </>
            ) : (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3 text-xs text-slate-600">
                <p className="font-medium text-slate-900">
                  Sign in with Google to reveal Pochi La Biashara payment details
                </p>
                <p>
                  For privacy and anti-fraud protection, checkout payment details and token issuance are displayed only inside signed-in sessions.
                </p>
                <button
                  type="button"
                  onClick={onRequestSignIn}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#0B0B0F] rounded-lg hover:bg-slate-800"
                >
                  Continue with Google
                </button>
              </div>
            )}

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>
                Anti-scam engine blocks duplicate codes, incoming &ldquo;received&rdquo; fakes, underpayments, wrong recipients, and holds code-only claims for owner check.
              </span>
            </div>
          </div>

          {/* Right: Smart Code / Full Statement Input */}
          <form onSubmit={handleVerify} className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="mpesa-statement"
                className="text-xs font-medium text-slate-700"
              >
                Paste M-Pesa Transaction Code OR Full Confirmation SMS
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleInsertSampleCodeOnly}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  Test code only
                </button>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={handleInsertSampleSms}
                  className="text-xs font-medium text-[#E11D48] hover:text-[#FE2C55] underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  Test full SMS
                </button>
              </div>
            </div>

            <textarea
              id="mpesa-statement"
              rows={4}
              value={mpesaInput}
              onChange={(e) => {
                setMpesaInput(e.target.value);
                setErrorMsg(null);
              }}
              placeholder={`Paste either:\n• Code only: UBK74X9M2P\n• Full M-Pesa SMS: UBK74X9M2P Confirmed. Ksh${selectedPlan.priceKes}.00 sent to NICKSON OKWARO 0116343338...`}
              className="w-full p-3.5 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FE2C55]/20 focus:border-[#FE2C55]"
            />

            {parsedPreview && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-slate-800">
                    Detected:{' '}
                    {parsedPreview.inputType === 'code_only'
                      ? 'Code Only (Requires Owner Check)'
                      : parsedPreview.inputType === 'full_statement'
                      ? 'Full M-Pesa SMS Statement'
                      : 'Unrecognized Format'}
                  </span>
                  {parsedPreview.code && (
                    <span className="font-mono font-semibold text-slate-900">
                      Code: {parsedPreview.code}
                    </span>
                  )}
                </div>

                {parsedPreview.checks.length > 0 && (
                  <div className="text-teal-800">
                    Passed: {parsedPreview.checks.join(' · ')}
                  </div>
                )}

                {parsedPreview.riskFlags.length > 0 && (
                  <div className="text-amber-800 font-medium">
                    Flags: {parsedPreview.riskFlags.join(' · ')}
                  </div>
                )}

                {parsedPreview.warnings.length > 0 && (
                  <p className="text-slate-600">
                    {parsedPreview.warnings.join(' ')}
                  </p>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="flex flex-col gap-2 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2">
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

            {pendingRecord && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950 space-y-2.5">
                <div className="flex items-start gap-2">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      Submitted for Cash-Flow Confirmation ({pendingRecord.code})
                    </p>
                    <p className="mt-0.5 text-amber-900">
                      Reserved Token:{' '}
                      <span className="font-mono font-bold">
                        {pendingRecord.issuedTokenCode}
                      </span>
                      . Once confirmed on {POCHI_DETAILS.number}, this token unlocks automatically across your devices.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  <button
                    type="button"
                    disabled={checkingStatus}
                    onClick={handleCheckPendingStatus}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white bg-amber-800 rounded-md hover:bg-amber-900 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`}
                    />
                    Check Approval Status
                  </button>
                  <button
                    type="button"
                    onClick={onOpenLedger}
                    className="font-medium underline underline-offset-2 whitespace-nowrap shrink-0"
                  >
                    View My Payment Ledger
                  </button>
                </div>
              </div>
            )}

            {successInfo && (
              <div className="p-4 bg-[#0B0B0F] text-white border border-[#25F4EE]/50 rounded-lg text-xs space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#25F4EE] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-white">
                        {successInfo.planName} Unlocked (M-Pesa {successInfo.code})
                      </p>
                      <p className="mt-0.5 text-slate-300">
                        Save this token to use your remaining credits on any phone or laptop:
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 bg-white/10 px-3 py-2 rounded-md">
                  <span className="font-mono text-sm font-bold tracking-wider text-[#25F4EE]">
                    {successInfo.tokenCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyToken(successInfo.tokenCode)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0B0B0F] bg-[#25F4EE] rounded whitespace-nowrap shrink-0"
                  >
                    {copiedToken === successInfo.tokenCode ? (
                      <>
                        <Check className="w-3 h-3" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> Copy Token
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-1">
              <span className="text-xs text-slate-500">
                {strictCashVerification
                  ? 'Strict Cash-Flow Mode: all claims await owner check on 0116343338'
                  : 'Prototype Mode: verified full SMS issues active token immediately'}
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#FE2C55] rounded-lg hover:bg-[#E02449] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Checking...
                  </>
                ) : !isSignedIn ? (
                  'Sign In to Purchase'
                ) : (
                  `Verify & Issue Token`
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* User's Own Purchased Tokens */}
      {isSignedIn && userTokens.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              My Issued Access Tokens
            </h3>
            <p className="text-xs text-slate-500">
              Private to your account—copy any active token to sign into another device
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Token</th>
                  <th className="py-2.5 px-4">Bundle</th>
                  <th className="py-2.5 px-4">M-Pesa Code</th>
                  <th className="py-2.5 px-4 text-right">Remaining Credits</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {userTokens.map((tok) => (
                  <tr key={tok.code}>
                    <td className="py-3 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {tok.code}
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {tok.planName}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {tok.mpesaCode}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {tok.creditsRemaining} / {tok.creditsTotal}
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-700">
                      {tok.status}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleCopyToken(tok.code)}
                        className="px-2.5 py-1 text-xs font-medium text-slate-800 bg-slate-100 rounded hover:bg-slate-200"
                      >
                        {copiedToken === tok.code ? 'Copied' : 'Copy'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
