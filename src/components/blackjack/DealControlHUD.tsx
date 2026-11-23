import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Table } from '@/store/gameStore';

interface DealControlHUDProps {
  table: Table;
  mySeats: number[];
  betAmountStr?: string;
  onBetChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBetBlur?: () => void;
  onMinus?: () => void;
  onPlus?: () => void;
  sideBetsEnabled?: boolean;
  pairBetStr?: string;
  onPairChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onPairBlur?: () => void;
  onPairMinus?: () => void;
  onPairPlus?: () => void;
  plus3BetStr?: string;
  onPlus3Change?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onPlus3Blur?: () => void;
  onPlus3Minus?: () => void;
  onPlus3Plus?: () => void;
  onDeal: () => void;
  isDealing?: boolean;
  dealCountdown: number | null;
  isTournament: boolean;
  onSideBetsToggle?: () => void;
  autoDeal?: boolean;
  onAutoDealToggle?: () => void;
  className?: string;
}

export function DealControlHUD({
  table,
  mySeats,
  onDeal,
  isDealing = false,
  dealCountdown,
  isTournament,
  autoDeal = false,
  onAutoDealToggle,
  className,
}: DealControlHUDProps) {
  const isAnySeatNotReady = mySeats.some((sIdx) => !table.seats[sIdx]?.isReady);
  const dealStepKey = `${table.id}:${table.roundsPlayed ?? 0}:${table.status}:${mySeats.join(',')}:${isAnySeatNotReady ? 'unready' : 'ready'}`;

  const lockedDealKeyRef = useRef<string | null>(null);
  const [lockedDealKey, setLockedDealKey] = useState<string | null>(null);
  const prevIsDealingRef = useRef<boolean>(isDealing);

  useEffect(() => {
    if (lockedDealKey && lockedDealKey !== dealStepKey) {
      lockedDealKeyRef.current = null;
      setLockedDealKey(null);
    }
  }, [dealStepKey, lockedDealKey]);

  useEffect(() => {
    if (prevIsDealingRef.current && !isDealing && isAnySeatNotReady) {
      lockedDealKeyRef.current = null;
      setLockedDealKey(null);
    }
    prevIsDealingRef.current = isDealing;
  }, [isDealing, isAnySeatNotReady]);

  const effectiveIsDealing =
    isDealing ||
    (mySeats.length > 0 &&
      (lockedDealKeyRef.current === dealStepKey || lockedDealKey === dealStepKey));

  const bigBlind = Math.max(
    2,
    isTournament
      ? table.settings.tournament?.minBetChips || table.settings.minBet || 50
      : table.settings.minBet || 10
  );
  const smallBlind = Math.max(1, Math.floor(bigBlind / 2));

  const humanSeatedCount = table.seats.filter(
    (s) => s.userId !== null && !s.userId.startsWith('bot_')
  ).length;
  const minTournamentPlayers = Math.max(2, table.settings.tournament?.minSeats || 2);
  const needsMoreTournamentPlayers = isTournament && humanSeatedCount < minTournamentPlayers;

  const handleDealClick = () => {
    if (effectiveIsDealing || needsMoreTournamentPlayers) return;
    if (mySeats.length === 0) {
      onDeal();
      return;
    }
    if (lockedDealKeyRef.current === dealStepKey) return;
    lockedDealKeyRef.current = dealStepKey;
    setLockedDealKey(dealStepKey);
    onDeal();
  };

  return (
    <div
      className={
        className ||
        'absolute bottom-2 sm:bottom-4 w-full flex flex-col items-center z-30 px-4 pointer-events-none'
      }
    >
      <div className="pointer-events-auto flex items-center justify-between gap-3 sm:gap-5 px-4 sm:px-5 py-2.5 rounded-2xl bg-[#0a1020]/92 backdrop-blur-md border border-[#d8b36a]/30 shadow-[0_14px_34px_rgba(0,0,0,0.7)] max-w-[460px] w-full">
        {/* Blinds Info */}
        <div className="flex flex-col">
          <span className="text-[10px] uppercase tracking-[0.16em] text-slate-400 font-semibold">
            {isTournament ? 'Tournament Blinds' : 'No-Limit Blinds'}
          </span>
          <span className="font-mono tabular-nums text-sm sm:text-base font-bold text-[#f5df9d]">
            {smallBlind.toLocaleString()} / {bigBlind.toLocaleString()}
          </span>
        </div>

        {/* Deal Hand Primary CTA */}
        <button
          type="button"
          onClick={handleDealClick}
          disabled={effectiveIsDealing || needsMoreTournamentPlayers}
          className={cn(
            'min-h-[42px] px-5 sm:px-7 py-2 rounded-xl font-extrabold uppercase tracking-wider text-xs sm:text-sm whitespace-nowrap shrink-0 flex items-center justify-center gap-2 transition-all cursor-pointer',
            needsMoreTournamentPlayers
              ? 'bg-white/10 text-slate-400 border border-white/10 cursor-not-allowed'
              : 'bg-gradient-to-b from-[#e8c67d] to-[#b58a3a] hover:from-[#f2d490] hover:to-[#c49744] text-[#090d16] shadow-[0_6px_20px_rgba(216,179,106,0.3)] active:scale-95'
          )}
        >
          {effectiveIsDealing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Dealing...</span>
            </>
          ) : needsMoreTournamentPlayers ? (
            <span>
              Waiting ({humanSeatedCount}/{minTournamentPlayers})
            </span>
          ) : mySeats.length === 0 ? (
            <span>Sit to Play</span>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>
                {dealCountdown !== null ? `Deal (${dealCountdown}s)` : 'Deal Hand'}
              </span>
            </>
          )}
        </button>

        {/* Auto-Deal Toggle */}
        {onAutoDealToggle && (
          <button
            type="button"
            onClick={onAutoDealToggle}
            className={cn(
              'min-h-[38px] px-3 py-1.5 rounded-xl border text-[11px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors cursor-pointer',
              autoDeal
                ? 'bg-[#d8b36a]/20 border-[#d8b36a]/60 text-[#f5df9d]'
                : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
            )}
          >
            Auto
          </button>
        )}
      </div>
    </div>
  );
}
