import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Coins, Loader2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { CoinPackDef } from '@/backend/platform/coinPackCatalog';
import { defaultPurchaseResultMessage } from '@/lib/randseed/purchaseMessages';
import { soundManager } from '@/lib/sounds';
import { useGameStore } from '@/store/gameStore';
import { generatePurchaseRequestUuid } from '@/store/game/walletActions';
import { cn } from '@/lib/utils';

export interface CoinPurchaseConfirmModalProps {
  pack: CoinPackDef | null;
  onClose: () => void;
  onFulfilled?: (coinsAdded: number) => void;
}

export function CoinPurchaseConfirmModal({
  pack,
  onClose,
  onFulfilled,
}: CoinPurchaseConfirmModalProps) {
  const { buyGameCoins, recentPurchaseFeedback, roomStatus, isMatchTransitioning, walletStatus } =
    useGameStore();

  const [requestId, setRequestId] = useState<string>(() => generatePurchaseRequestUuid());
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<{ message: string; retryable: boolean } | null>(null);
  const fulfilledNotifiedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pack) return;
    setRequestId(generatePurchaseRequestUuid());
    setSubmitting(false);
    setLocalError(null);
    fulfilledNotifiedRef.current = null;
  }, [pack?.itemId]);

  const feedback = useMemo(
    () => recentPurchaseFeedback.find((entry) => entry.requestId === requestId) ?? null,
    [recentPurchaseFeedback, requestId]
  );

  const isFulfilled = feedback?.status === 'FULFILLED';
  const isPosted = feedback?.status === 'POSTED';
  const isProcessing = feedback?.status === 'PROCESSING';
  const isDeclined =
    feedback?.status === 'DECLINED_NO_DEBIT' ||
    feedback?.status === 'ACCOUNT_ASSOCIATION_CONFLICT';
  const isRetryableStatus =
    feedback?.status === 'PROCESSING' ||
    feedback?.status === 'TIMED_OUT' ||
    feedback?.status === 'PAYMENT_RESULT_UNRESOLVED' ||
    feedback?.status === 'ERROR';

  useEffect(() => {
    if (!isFulfilled || !feedback) return;
    if (fulfilledNotifiedRef.current === feedback.requestId) return;
    fulfilledNotifiedRef.current = feedback.requestId;
    soundManager.playChip();
    onFulfilled?.(feedback.coinsAdded ?? pack?.coins ?? 0);
  }, [isFulfilled, feedback, onFulfilled, pack?.coins]);

  useEffect(() => {
    if (!pack) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [pack, submitting, onClose]);

  if (!pack || typeof document === 'undefined') return null;

  const canSubmit =
    !submitting &&
    !isFulfilled &&
    !isPosted &&
    !isDeclined &&
    roomStatus === 'connected' &&
    !isMatchTransitioning &&
    walletStatus === 'ready';

  const handlePay = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setLocalError(null);
    soundManager.playClick();
    try {
      const res = await buyGameCoins(pack.itemId, requestId);
      if (!res.ok) {
        const nonRetryable =
          res.code === 'DECLINED_NO_DEBIT' ||
          res.code === 'INSUFFICIENT_BALANCE' ||
          res.code === 'ACCOUNT_ASSOCIATION_CONFLICT' ||
          res.code === 'INVALID_ITEM_ID' ||
          res.code === 'INVALID_REQUEST_ID' ||
          res.code === 'PURCHASE_UNAVAILABLE' ||
          res.code === 'CREATOR_API_NOT_CONFIGURED' ||
          res.code === 'ORDER_CONFLICT';
        setLocalError({
          message: res.error || 'Purchase could not be completed right now.',
          retryable: !nonRetryable,
        });
      }
    } catch {
      setLocalError({
        message: 'Network interruption. Click Check Status to verify your order without double-charging.',
        retryable: true,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const statusTone = isFulfilled
    ? 'emerald'
    : isPosted || isProcessing
    ? 'amber'
    : isDeclined || (localError && !localError.retryable)
    ? 'rose'
    : isRetryableStatus || localError?.retryable
    ? 'amber'
    : null;

  const statusMessage = feedback
    ? feedback.userMessage || defaultPurchaseResultMessage(feedback.status, feedback.code)
    : localError?.message || null;

  const showRetryLabel = isRetryableStatus || Boolean(localError?.retryable);

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
        onClick={() => {
          if (!submitting) onClose();
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 6 }}
          transition={{ duration: 0.16 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="coin-purchase-modal-title"
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[380px] rounded-2xl bg-[#0b1326] border border-[#d8b36a]/45 shadow-[0_24px_64px_rgba(0,0,0,0.92)] overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3.5 bg-[#070d1b] border-b border-white/10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#d8b36a]/15 border border-[#d8b36a]/40 flex items-center justify-center shrink-0">
                <Coins className="w-4 h-4 text-[#f5df9d]" />
              </div>
              <div className="min-w-0">
                <h2
                  id="coin-purchase-modal-title"
                  className="text-sm font-bold text-white leading-tight truncate"
                >
                  Confirm Coin Purchase
                </h2>
                <p className="text-[11px] text-slate-400 leading-tight">
                  {pack.tag} Pack · Server-verified checkout
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              aria-label="Close purchase modal"
              className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-4 space-y-3.5">
            <div className="rounded-xl bg-white/[0.03] border border-[#d8b36a]/25 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-400">You Receive</span>
                <span className="font-mono font-extrabold text-base text-[#f5df9d] tabular-nums">
                  +{pack.coins.toLocaleString()} Coins
                </span>
              </div>
              <div className="h-px bg-white/10" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-400">Price</span>
                <div className="text-right">
                  <div className="font-mono font-bold text-sm text-white tabular-nums">
                    {pack.gcoin.toLocaleString()} GCoin
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    ${pack.usd.toFixed(2)} USD
                  </div>
                </div>
              </div>
            </div>

            {statusMessage && statusTone && (
              <div
                className={cn(
                  'rounded-xl border p-3 text-xs leading-relaxed flex items-start gap-2.5',
                  statusTone === 'emerald' &&
                    'bg-emerald-500/12 border-emerald-400/35 text-emerald-200',
                  statusTone === 'amber' &&
                    'bg-amber-500/12 border-amber-400/35 text-amber-200',
                  statusTone === 'rose' &&
                    'bg-rose-500/12 border-rose-400/35 text-rose-200'
                )}
              >
                {statusTone === 'emerald' ? (
                  <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
                ) : isPosted ? (
                  <Loader2 className="w-4 h-4 shrink-0 mt-0.5 animate-spin text-amber-300" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{statusMessage}</span>
              </div>
            )}

            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Protected by idempotent order ID. Retries never double-charge.</span>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="px-4 py-3 bg-[#070d1b] border-t border-white/10 flex items-center justify-end gap-2.5">
            {isFulfilled ? (
              <button
                type="button"
                onClick={onClose}
                className="w-full h-10 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 text-[#04120c] text-xs font-extrabold uppercase tracking-wider cursor-pointer transition-all"
              >
                Done
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  className="h-10 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40"
                >
                  {isDeclined ? 'Close' : 'Cancel'}
                </button>
                {!isDeclined && (
                  <button
                    type="button"
                    disabled={!canSubmit}
                    onClick={() => void handlePay()}
                    className="flex-1 h-10 px-4 rounded-xl bg-gradient-to-b from-[#efd08a] to-[#b58a3a] hover:from-[#f6dd9f] hover:to-[#c59845] active:scale-[0.98] border border-[#f5df9d]/50 text-[#060912] text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-[0_6px_18px_rgba(216,179,106,0.28)] cursor-pointer transition-all disabled:opacity-55 disabled:cursor-not-allowed"
                  >
                    {submitting || isPosted ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{isPosted ? 'Delivering…' : 'Processing…'}</span>
                      </>
                    ) : showRetryLabel ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Check Status</span>
                      </>
                    ) : (
                      <span>Pay {pack.gcoin} GCoin (${pack.usd})</span>
                    )}
                  </button>
                )}
              </>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
}
