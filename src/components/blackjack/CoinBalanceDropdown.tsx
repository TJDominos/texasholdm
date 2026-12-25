import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus, Check, Loader2, Gift, Clock, Lock, RefreshCw, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  COIN_PACK_LIST,
  DAILY_FREE_CLAIM_COINS,
  type CoinPackDef,
} from '@/backend/platform/coinPackCatalog';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { useGameStore } from '@/store/gameStore';
import {
  createDailyClaimClockAnchor,
  formatDailyClaimCountdown,
  getRemainingDailyClaimMs,
  readMonotonicNowMs,
} from '@/lib/dailyClaimCountdown';
import { soundManager } from '@/lib/sounds';
import { cn } from '@/lib/utils';
import { CoinPurchaseConfirmModal } from './CoinPurchaseConfirmModal';

export interface CoinBalanceDropdownProps {
  /** Displayed balance on the button (e.g. wallet coins or table chips) */
  displayBalance: number;
  /** Optional label prefix shown on larger screens (e.g. "Coins") */
  showLabel?: boolean;
  /** Optional tableId when rendered inside a table view */
  tableId?: string;
  /** Optional custom button id (e.g. "balance-container") */
  id?: string;
  /** Whether the displayed balance is a locked table/tournament stack rather than wallet coins */
  stackSubtitle?: string;
  /** Optional callback for Private Table "+ Chips" buy-in button */
  onPrivateTopUp?: () => void;
  /** Whether to offer Daily Free Coins claim inside the dropdown */
  allowFreeRefill?: boolean;
  className?: string;
}

export function CoinBalanceDropdown({
  displayBalance,
  showLabel = false,
  tableId,
  id,
  stackSubtitle,
  onPrivateTopUp,
  allowFreeRefill = true,
  className,
}: CoinBalanceDropdownProps) {
  const {
    currentUser,
    refillGameCoins,
    dailyClaimServerTimeMs,
    nextDailyClaimAtMs,
    dailyClaimSyncedAtPerfMs,
    walletStatus,
    isWalletLoading,
    walletLoadError,
    roomStatus,
    isMatchTransitioning,
    isActionPending,
    loadWallet,
    syncStateFromServer,
  } = useGameStore();
  const [open, setOpen] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [selectedPack, setSelectedPack] = useState<CoinPackDef | null>(null);
  const [recentNotice, setRecentNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [perfNowMs, setPerfNowMs] = useState<number>(() => readMonotonicNowMs());
  const containerRef = useRef<HTMLDivElement>(null);

  const canClaimDaily = allowFreeRefill;
  const walletBalance = Math.floor(currentUser?.balance ?? displayBalance);
  const clockAnchor = createDailyClaimClockAnchor(
    { serverTimeMs: dailyClaimServerTimeMs, nextEligibleAtMs: nextDailyClaimAtMs },
    dailyClaimSyncedAtPerfMs ?? perfNowMs
  );
  const remainingClaimMs = getRemainingDailyClaimMs(clockAnchor, perfNowMs);
  const isCoolingDown = remainingClaimMs > 0;
  const resetCountdown = formatDailyClaimCountdown(remainingClaimMs);
  const isRoomReady = roomStatus === 'connected' && !isMatchTransitioning;

  useEffect(() => {
    setPerfNowMs(readMonotonicNowMs());
  }, [dailyClaimServerTimeMs, nextDailyClaimAtMs, dailyClaimSyncedAtPerfMs]);

  useEffect(() => {
    if (!canClaimDaily) return;
    const handleResumeSync = () => {
      if (document.visibilityState === 'hidden') return;
      setPerfNowMs(readMonotonicNowMs());
      void syncStateFromServer(true);
    };
    document.addEventListener('visibilitychange', handleResumeSync);
    window.addEventListener('focus', handleResumeSync);
    return () => {
      document.removeEventListener('visibilitychange', handleResumeSync);
      window.removeEventListener('focus', handleResumeSync);
    };
  }, [canClaimDaily, syncStateFromServer]);

  useEffect(() => {
    if (!open || !canClaimDaily || !isCoolingDown) return;
    const timer = setInterval(() => {
      setPerfNowMs(readMonotonicNowMs());
    }, 500);
    return () => clearInterval(timer);
  }, [open, canClaimDaily, isCoolingDown]);

  useEffect(() => {
    if (!open) return;
    setPerfNowMs(readMonotonicNowMs());
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  useEffect(() => {
    if (!recentNotice) return;
    const timer = setTimeout(() => setRecentNotice(null), 2800);
    return () => clearTimeout(timer);
  }, [recentNotice]);

  const handleDailyClaim = async () => {
    if (!canClaimDaily || isClaiming || isCoolingDown || !isRoomReady || isActionPending) return;
    setIsClaiming(true);
    setErrorMsg(null);
    soundManager.playClick();
    try {
      const res = await refillGameCoins(tableId);
      if (res.ok) {
        soundManager.playChip();
        setRecentNotice(`+${DAILY_FREE_CLAIM_COINS.toLocaleString()} Daily Coins claimed!`);
      } else {
        setErrorMsg(res.error || 'Free 1,000 Coins can be claimed once every 24 hours.');
      }
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setIsClaiming(false);
    }
  };

  if (walletStatus !== 'ready') {
    const isInUse = walletStatus === 'in_use';
    const hasFailed = !isWalletLoading && Boolean(walletLoadError);
    const canRetryWallet = !isWalletLoading && isRoomReady;
    return (
      <div id={id} className={cn('relative shrink-0', className)}>
        <button
          type="button"
          disabled={!canRetryWallet}
          onClick={() => {
            soundManager.playClick();
            void loadWallet(true);
          }}
          title={
            walletLoadError ||
            (isInUse
              ? 'Coins reserved in another room. Click to recheck.'
              : 'Loading wallet balance…')
          }
          className={cn(
            'flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 min-h-[40px] rounded-xl border text-xs font-semibold transition-all select-none',
            isInUse
              ? 'bg-amber-950/60 border-amber-400/45 text-amber-200 hover:bg-amber-950/80 cursor-pointer disabled:opacity-60'
              : hasFailed
              ? 'bg-rose-950/60 border-rose-400/45 text-rose-200 hover:bg-rose-950/80 cursor-pointer disabled:opacity-60'
              : 'bg-[#050811] border-[#d8b36a]/35 text-[#f0d89e] cursor-default'
          )}
        >
          {isWalletLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#f0d89e]" />
          ) : isInUse ? (
            <Lock className="w-3.5 h-3.5 shrink-0 text-amber-300" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 shrink-0 text-rose-300" />
          )}
          <span className="whitespace-nowrap">
            {isWalletLoading ? 'Syncing…' : isInUse ? 'In Use' : hasFailed ? 'Retry Wallet' : 'Syncing…'}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div ref={containerRef} id={id} className={cn('relative shrink-0', className)}>
      {/* Interactive Coin Balance Trigger */}
      <button
        type="button"
        onClick={() => {
          soundManager.playClick();
          setErrorMsg(null);
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        title="Claim daily coins or buy coin packs"
        className={cn(
          'flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 min-h-[40px] rounded-xl border transition-all cursor-pointer tabular-nums select-none',
          open
            ? 'bg-[#101c34] border-[#f0d89e]/75 shadow-[0_0_20px_rgba(216,179,106,0.22)]'
            : 'bg-[#050811] hover:bg-[#0d1629] border-[#d8b36a]/35 hover:border-[#d8b36a]/70'
        )}
      >
        <CurrencyIcon currency="Chip" className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
        {showLabel && (
          <span className="text-slate-400 text-xs hidden lg:inline">Coins</span>
        )}
        <span className="text-xs sm:text-sm md:text-base font-mono font-bold text-[#f0d89e]">
          {Math.floor(displayBalance).toLocaleString()}
        </span>
        <span
          className={cn(
            'relative w-4 h-4 rounded-md border flex items-center justify-center shrink-0',
            canClaimDaily && !isCoolingDown
              ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
              : 'bg-[#d8b36a]/15 border-[#d8b36a]/45 text-[#f0d89e]'
          )}
        >
          <Plus className="w-2.5 h-2.5 stroke-[3]" />
          {canClaimDaily && !isCoolingDown && (
            <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
          )}
        </span>
        <ChevronDown
          className={cn(
            'w-3.5 h-3.5 text-slate-400 transition-transform duration-150 shrink-0',
            open && 'rotate-180 text-[#f0d89e]'
          )}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            role="menu"
            className="absolute right-0 mt-2 w-[300px] sm:w-[332px] rounded-2xl bg-[#0b1326]/98 backdrop-blur-xl border border-[#d8b36a]/45 shadow-[0_18px_48px_rgba(0,0,0,0.88)] overflow-hidden z-[150]"
          >
            {/* Header */}
            <div className="px-3.5 py-2.5 bg-[#070d1b] border-b border-white/10">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
                <span className="font-semibold uppercase tracking-wider text-slate-300">
                  {stackSubtitle ? `${stackSubtitle} · Wallet` : 'Wallet Balance'}
                </span>
                <span className="font-mono text-[#f5df9d] font-bold text-xs">
                  {walletBalance.toLocaleString()} Coins
                </span>
              </div>
            </div>

            {/* Optional Private Table Buy-In Shortcut */}
            {onPrivateTopUp && (
              <div className="px-3 pt-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onPrivateTopUp();
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 text-xs font-bold flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span>Transfer Wallet to Table Chips</span>
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            )}

            {/* Daily Free Coins */}
            {canClaimDaily && (
              <div className="px-3 pt-3">
                <div className="p-2.5 rounded-xl bg-white/[0.03] border border-[#d8b36a]/25 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#d8b36a]/15 border border-[#d8b36a]/40 flex items-center justify-center shrink-0">
                      <Gift className="w-4 h-4 text-[#f5df9d]" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-extrabold text-sm text-[#f5df9d] tabular-nums leading-tight">
                          +{DAILY_FREE_CLAIM_COINS.toLocaleString()}
                        </span>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                          Daily
                        </span>
                      </div>
                      {isCoolingDown ? (
                        <div className="mt-0.5 flex items-center gap-1 text-[10px] font-mono text-slate-400 tabular-nums whitespace-nowrap">
                          <Clock className="w-2.5 h-2.5 shrink-0" />
                          <span>Resets in {resetCountdown}</span>
                        </div>
                      ) : (
                        <div className="mt-0.5 text-[10px] text-slate-400 leading-tight truncate">
                          Free Coins · Every 24h
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={isCoolingDown || isClaiming || !isRoomReady || isActionPending}
                    onClick={() => void handleDailyClaim()}
                    className={cn(
                      'h-8 min-w-[78px] px-2.5 rounded-lg text-[11px] font-extrabold uppercase tracking-wider flex items-center justify-center gap-1 shrink-0 transition-all border',
                      isCoolingDown
                        ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-300 cursor-default'
                        : 'bg-gradient-to-b from-[#efd08a] to-[#b58a3a] hover:from-[#f6dd9f] hover:to-[#c59845] active:scale-[0.97] border-[#f5df9d]/50 text-[#060912] shadow-[0_4px_12px_rgba(216,179,106,0.28)] cursor-pointer disabled:opacity-60'
                    )}
                  >
                    {isClaiming ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : isCoolingDown ? (
                      <>
                        <Check className="w-3 h-3 stroke-[3]" />
                        <span>Claimed</span>
                      </>
                    ) : (
                      <span>Claim</span>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Buy Coins Packs (2x2 Grid matching BLJ) */}
            <div className="p-3 space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  <Sparkles className="w-3 h-3 text-[#f5df9d]" />
                  <span>Buy Coins</span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">$1 = 10,000</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {COIN_PACK_LIST.map((pack) => {
                  const isPopular = pack.usd === 5;
                  return (
                    <button
                      key={pack.itemId}
                      type="button"
                      role="menuitem"
                      disabled={!isRoomReady}
                      onClick={() => {
                        soundManager.playClick();
                        setErrorMsg(null);
                        setOpen(false);
                        setSelectedPack(pack);
                      }}
                      className={cn(
                        'group p-2.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50',
                        isPopular
                          ? 'bg-[#d8b36a]/12 hover:bg-[#d8b36a]/20 border-[#d8b36a]/55'
                          : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/10 hover:border-[#d8b36a]/45'
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 group-hover:text-slate-200">
                          {pack.tag}
                        </span>
                        <span className="text-[11px] font-mono font-extrabold text-[#f5df9d] tabular-nums">
                          ${pack.usd}
                        </span>
                      </div>
                      <div className="mt-1 font-mono font-extrabold text-sm text-white tabular-nums">
                        +{pack.coins.toLocaleString()}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400 tabular-nums">
                        {pack.gcoin} GCoin
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Instant Confirmation / Error Footer */}
            {recentNotice && (
              <div className="px-3.5 py-2 bg-emerald-500/15 border-t border-emerald-400/30 flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">{recentNotice}</span>
              </div>
            )}
            {errorMsg && (
              <div className="px-3.5 py-2 bg-rose-500/15 border-t border-rose-400/30 text-xs text-rose-300">
                {errorMsg}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <CoinPurchaseConfirmModal
        pack={selectedPack}
        onClose={() => setSelectedPack(null)}
        onFulfilled={(coinsAdded) => {
          setRecentNotice(`+${coinsAdded.toLocaleString()} Coins added!`);
        }}
      />
    </div>
  );
}
