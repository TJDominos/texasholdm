import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus, Check, Loader2, Gift, Clock, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { useGameStore } from '@/store/gameStore';
import { soundManager } from '@/lib/sounds';
import { cn } from '@/lib/utils';

const DAILY_FREE_COINS = 1000;
const COINS_PER_USD = 10000;

const COIN_PACKS = [
  { usd: 1, coins: 10_000, tag: 'Starter' },
  { usd: 5, coins: 50_000, tag: 'Popular' },
  { usd: 10, coins: 100_000, tag: 'Pro' },
  { usd: 50, coins: 500_000, tag: 'VIP' },
] as const;

function getLocalTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function getCountdownToMidnight(): string {
  const now = new Date();
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0
  );
  const diffSec = Math.max(0, Math.floor((nextMidnight.getTime() - now.getTime()) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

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
  /** Kept optional for backward compatibility */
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
  className,
}: CoinBalanceDropdownProps) {
  const { currentUser, refillGameCoins, buyGameCoins, lastDailyClaimDay } = useGameStore();
  const [open, setOpen] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [buyingUsd, setBuyingUsd] = useState<number | null>(null);
  const [recentNotice, setRecentNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [todayKey, setTodayKey] = useState<string>(() => getLocalTodayKey());
  const [resetCountdown, setResetCountdown] = useState<string>(() => getCountdownToMidnight());
  const containerRef = useRef<HTMLDivElement>(null);

  const walletBalance = Math.floor(currentUser?.balance ?? displayBalance);
  const hasClaimedToday = Boolean(lastDailyClaimDay && lastDailyClaimDay === todayKey);

  useEffect(() => {
    const timer = setInterval(() => {
      const nextDay = getLocalTodayKey();
      if (nextDay !== todayKey) {
        setTodayKey(nextDay);
      }
      if (open) {
        setResetCountdown(getCountdownToMidnight());
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [open, todayKey]);

  useEffect(() => {
    if (!open) return;
    setResetCountdown(getCountdownToMidnight());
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
    const timer = setTimeout(() => setRecentNotice(null), 2600);
    return () => clearTimeout(timer);
  }, [recentNotice]);

  const handleDailyClaim = async () => {
    if (isClaiming || hasClaimedToday || buyingUsd !== null) return;
    setIsClaiming(true);
    setErrorMsg(null);
    soundManager.playClick();
    try {
      const res = await refillGameCoins(tableId);
      if (res.ok) {
        soundManager.playChip();
        setRecentNotice(`+${DAILY_FREE_COINS.toLocaleString()} Daily Coins claimed!`);
      } else {
        setErrorMsg(res.error || "Today's free 1,000 Coins have already been claimed.");
      }
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setIsClaiming(false);
    }
  };

  const handleBuyCoins = async (usdAmount: number) => {
    if (buyingUsd !== null || isClaiming) return;
    setBuyingUsd(usdAmount);
    setErrorMsg(null);
    soundManager.playClick();
    try {
      const res = await buyGameCoins(usdAmount);
      if (res.ok) {
        soundManager.playChip();
        const added = Math.round(usdAmount * COINS_PER_USD);
        setRecentNotice(`+${added.toLocaleString()} Coins purchased!`);
      } else {
        setErrorMsg(res.error || 'Purchase failed. Please try again.');
      }
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setBuyingUsd(null);
    }
  };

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
        title={
          hasClaimedToday
            ? 'Buy Coins or view Wallet'
            : 'Claim Daily Free +1,000 Coins or Buy Coins'
        }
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
            hasClaimedToday
              ? 'bg-[#d8b36a]/15 border-[#d8b36a]/45 text-[#f0d89e]'
              : 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
          )}
        >
          <Plus className="w-2.5 h-2.5 stroke-[3]" />
          {!hasClaimedToday && (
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

      {/* Coins Popover: Daily Free Coins (in-place Claim/Claimed button) + Buy Coins Packs */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            role="menu"
            className="absolute right-0 mt-2 w-[276px] sm:w-[304px] rounded-2xl bg-[#0b1326]/98 backdrop-blur-xl border border-[#d8b36a]/45 shadow-[0_18px_48px_rgba(0,0,0,0.88)] overflow-hidden z-[150]"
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

            <div className="p-3 space-y-3">
              {/* 1. DAILY FREE COINS — Single in-place Claim / Claimed toggle button */}
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-[#d8b36a]/25 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#d8b36a]/15 border border-[#d8b36a]/40 flex items-center justify-center shrink-0">
                    <Gift className="w-4 h-4 text-[#f5df9d]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-extrabold text-sm text-[#f5df9d] tabular-nums leading-tight">
                        +{DAILY_FREE_COINS.toLocaleString()}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                        Daily
                      </span>
                    </div>
                    {hasClaimedToday ? (
                      <div className="mt-0.5 flex items-center gap-1 text-[10px] font-mono text-slate-400 tabular-nums">
                        <Clock className="w-2.5 h-2.5 shrink-0" />
                        <span>Resets in {resetCountdown}</span>
                      </div>
                    ) : (
                      <div className="mt-0.5 text-[10px] text-slate-400 leading-tight truncate">
                        Free Coins · 1x / Day
                      </div>
                    )}
                  </div>
                </div>

                {/* Single toggle button: Claim <-> Claimed */}
                <button
                  type="button"
                  role="menuitem"
                  disabled={hasClaimedToday || isClaiming || buyingUsd !== null}
                  onClick={() => void handleDailyClaim()}
                  className={cn(
                    'h-8 min-w-[78px] px-2.5 rounded-lg text-[11px] font-extrabold uppercase tracking-wider flex items-center justify-center gap-1 shrink-0 transition-all border',
                    hasClaimedToday
                      ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-300 cursor-default'
                      : 'bg-gradient-to-b from-[#efd08a] to-[#b58a3a] hover:from-[#f6dd9f] hover:to-[#c59845] active:scale-[0.97] border-[#f5df9d]/50 text-[#060912] shadow-[0_4px_12px_rgba(216,179,106,0.28)] cursor-pointer disabled:opacity-60'
                  )}
                >
                  {isClaiming ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : hasClaimedToday ? (
                    <>
                      <Check className="w-3 h-3 stroke-[3]" />
                      <span>Claimed</span>
                    </>
                  ) : (
                    <span>Claim</span>
                  )}
                </button>
              </div>

              {/* 2. BUY COINS PACKS ($1 = 10,000 Coins) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2 px-0.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-white flex items-center gap-1.5">
                    <Sparkles className="w-3 h-3 text-[#f0d89e]" />
                    Buy Coins
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                    $1 = {COINS_PER_USD.toLocaleString()}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {COIN_PACKS.map((pack) => {
                    const isLoadingThis = buyingUsd === pack.usd;
                    return (
                      <button
                        key={pack.usd}
                        type="button"
                        role="menuitem"
                        disabled={buyingUsd !== null || isClaiming}
                        onClick={() => void handleBuyCoins(pack.usd)}
                        className="group relative p-2.5 rounded-xl bg-white/[0.035] hover:bg-[#d8b36a]/12 border border-white/10 hover:border-[#d8b36a]/55 text-left transition-all cursor-pointer disabled:opacity-50 active:scale-[0.98]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 group-hover:text-[#f0d89e] transition-colors">
                            {pack.tag}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#d8b36a]/18 border border-[#d8b36a]/35 font-mono font-extrabold text-[11px] text-[#f5df9d] tabular-nums">
                            ${pack.usd}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          {isLoadingThis ? (
                            <Loader2 className="w-3.5 h-3.5 text-[#f0d89e] animate-spin shrink-0" />
                          ) : (
                            <CurrencyIcon currency="Chip" className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="font-mono font-extrabold text-xs sm:text-sm text-white tabular-nums">
                            +{pack.coins.toLocaleString()}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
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
    </div>
  );
}
