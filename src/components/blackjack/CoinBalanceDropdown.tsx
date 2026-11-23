import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus, Check, Loader2, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { useGameStore } from '@/store/gameStore';
import { soundManager } from '@/lib/sounds';
import { cn } from '@/lib/utils';

const COINS_PER_USD = 10_000;

interface CoinPack {
  usd: number;
  coins: number;
  tag?: string;
}

const COIN_PACKS: CoinPack[] = [
  { usd: 1, coins: 1 * COINS_PER_USD },
  { usd: 5, coins: 5 * COINS_PER_USD, tag: 'Popular' },
  { usd: 10, coins: 10 * COINS_PER_USD },
  { usd: 50, coins: 50 * COINS_PER_USD, tag: 'VIP' },
  { usd: 100, coins: 100 * COINS_PER_USD },
];

interface CoinBalanceDropdownProps {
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
  /** Allow free +5K refill option inside dropdown when wallet is empty */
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
  const { currentUser, buyGameCoins, refillGameCoins } = useGameStore();
  const [open, setOpen] = useState(false);
  const [pendingUsd, setPendingUsd] = useState<number | null>(null);
  const [recentAdded, setRecentAdded] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const walletBalance = Math.floor(currentUser?.balance ?? displayBalance);

  useEffect(() => {
    if (!open) return;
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
    if (!recentAdded) return;
    const timer = setTimeout(() => setRecentAdded(null), 2200);
    return () => clearTimeout(timer);
  }, [recentAdded]);

  const handleBuyPack = async (pack: CoinPack) => {
    if (pendingUsd !== null) return;
    setPendingUsd(pack.usd);
    setErrorMsg(null);
    soundManager.playClick();
    try {
      const res = await buyGameCoins(pack.usd);
      if (res.ok) {
        soundManager.playChip();
        setRecentAdded(pack.coins);
      } else {
        setErrorMsg(res.error || 'Purchase failed. Please try again.');
      }
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setPendingUsd(null);
    }
  };

  const handleFreeRefill = async () => {
    if (pendingUsd !== null) return;
    setPendingUsd(0);
    setErrorMsg(null);
    try {
      const res = await refillGameCoins(tableId);
      if (res.ok) {
        soundManager.playChip();
        setRecentAdded(5000);
      } else {
        setErrorMsg(res.error || 'Refill unavailable right now.');
      }
    } finally {
      setPendingUsd(null);
    }
  };

  return (
    <div ref={containerRef} id={id} className={cn('relative shrink-0', className)}>
      {/* Interactive Coin Balance Button */}
      <button
        type="button"
        onClick={() => {
          soundManager.playClick();
          setErrorMsg(null);
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        title="Click to buy Game Coins ($1 = 10,000 Coins)"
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
        <span className="w-4 h-4 rounded-md bg-[#d8b36a]/20 border border-[#d8b36a]/45 flex items-center justify-center text-[#f5df9d] shrink-0">
          <Plus className="w-2.5 h-2.5 stroke-[3]" />
        </span>
        <ChevronDown
          className={cn(
            'w-3.5 h-3.5 text-slate-400 transition-transform duration-150 shrink-0',
            open && 'rotate-180 text-[#f0d89e]'
          )}
        />
      </button>

      {/* Dropdown Purchase Menu */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            role="menu"
            className="absolute right-0 mt-2 w-[264px] sm:w-[288px] rounded-2xl bg-[#0b1326]/98 backdrop-blur-xl border border-[#d8b36a]/45 shadow-[0_18px_48px_rgba(0,0,0,0.85)] overflow-hidden z-[120]"
          >
            {/* Header */}
            <div className="px-3.5 py-3 bg-[#070d1b] border-b border-white/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-[0.12em] text-white">
                  Add Game Coins
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#d8b36a]/15 border border-[#d8b36a]/35 text-[10px] font-mono font-bold text-[#f5df9d] whitespace-nowrap">
                  $1 = 10,000
                </span>
              </div>
              {stackSubtitle && (
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                  <span>{stackSubtitle}</span>
                  <span className="font-mono text-[#f0d89e] font-semibold">
                    Wallet: {walletBalance.toLocaleString()}
                  </span>
                </div>
              )}
            </div>

            {/* Optional Private Table Buy-In Shortcut */}
            {onPrivateTopUp && (
              <div className="px-2.5 pt-2.5">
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

            {/* Coin Packs List */}
            <div className="p-2.5 space-y-1.5">
              {COIN_PACKS.map((pack) => {
                const isBuying = pendingUsd === pack.usd;
                return (
                  <button
                    key={pack.usd}
                    type="button"
                    role="menuitem"
                    disabled={pendingUsd !== null}
                    onClick={() => void handleBuyPack(pack)}
                    className={cn(
                      'w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-all cursor-pointer disabled:opacity-60 text-left group',
                      pack.tag === 'Popular'
                        ? 'bg-[#12203d]/90 hover:bg-[#17284a] border-[#d8b36a]/45 hover:border-[#f0d89e]'
                        : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/10 hover:border-[#d8b36a]/45'
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CurrencyIcon currency="Chip" className="w-4 h-4 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-extrabold text-xs sm:text-sm text-white group-hover:text-[#f5df9d] tabular-nums">
                            +{pack.coins.toLocaleString()}
                          </span>
                          {pack.tag && (
                            <span className="px-1.5 py-[1px] rounded text-[9px] font-bold uppercase tracking-wider bg-[#d8b36a]/20 text-[#f5df9d] border border-[#d8b36a]/35">
                              {pack.tag}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">Game Coins</div>
                      </div>
                    </div>

                    <span className="px-2.5 py-1 rounded-lg bg-gradient-to-b from-[#e8c67d] to-[#b58a3a] group-hover:from-[#f2d490] group-hover:to-[#c49744] text-[#060912] font-mono font-extrabold text-xs tabular-nums min-w-[56px] text-center flex items-center justify-center shadow-sm shrink-0">
                      {isBuying ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        `$${pack.usd}`
                      )}
                    </span>
                  </button>
                );
              })}

              {/* Free +5K Emergency Refill when wallet is empty */}
              {allowFreeRefill && walletBalance <= 0 && (
                <button
                  type="button"
                  disabled={pendingUsd !== null}
                  onClick={() => void handleFreeRefill()}
                  className="w-full mt-1 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/30 text-sky-200 text-xs font-semibold cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                    <span>Free Refill (+5,000)</span>
                  </span>
                  <span className="font-mono font-bold text-sky-300">Free</span>
                </button>
              )}
            </div>

            {/* Instant Confirmation / Error Footer */}
            {recentAdded !== null && (
              <div className="px-3.5 py-2 bg-emerald-500/15 border-t border-emerald-400/30 flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">
                  +{recentAdded.toLocaleString()} Coins added to wallet!
                </span>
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
