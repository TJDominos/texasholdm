import React, { useEffect, useRef, useState } from 'react';
import { Clock, Loader2, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useGameStore, type Table } from '@/store/gameStore';
import { soundManager } from '@/lib/sounds';
import { AutoDealButton } from './AutoDealButton';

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
  const { roomStatus, hasReceivedRoomSnapshot, isMatchTransitioning, isActionPending } = useGameStore();
  const isRoomUnavailable =
    roomStatus !== 'connected' || !hasReceivedRoomSnapshot || isMatchTransitioning;
  const isMissingDealGuard = mySeats.length > 0 && !table.actionGuards?.placeBets;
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
  const isDealDisabled =
    effectiveIsDealing ||
    isActionPending ||
    isRoomUnavailable ||
    isMissingDealGuard ||
    needsMoreTournamentPlayers;

  const handleDealClick = () => {
    if (isDealDisabled) return;
    if (mySeats.length === 0) {
      onDeal();
      return;
    }
    if (lockedDealKeyRef.current === dealStepKey) return;
    lockedDealKeyRef.current = dealStepKey;
    setLockedDealKey(dealStepKey);
    onDeal();
  };

  const hasCountdown = dealCountdown !== null && dealCountdown > 0;
  const dealTimerPct = hasCountdown ? Math.max(0, Math.min(100, (dealCountdown / 10) * 100)) : null;
  const isUrgent = hasCountdown && dealCountdown <= 5;

  return (
    <div
      className={
        className ||
        'w-full flex flex-col items-center pointer-events-none'
      }
    >
      <div className="pointer-events-auto relative rounded-xl bg-[#0a1020]/90 backdrop-blur-md border border-[#d8b36a]/28 shadow-[0_10px_24px_rgba(0,0,0,0.6)] max-w-[404px] w-full">
        {/* Slim Deal Countdown Progress Bar */}
        {dealTimerPct !== null && (
          <div className="w-full h-[3px] rounded-t-xl bg-white/10 overflow-hidden">
            <div
              className={cn(
                'h-full transition-[width] duration-700 ease-linear',
                isUrgent ? 'bg-rose-500' : 'bg-gradient-to-r from-[#b58a3a] to-[#f5df9d]'
              )}
              style={{ width: `${dealTimerPct}%` }}
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-2.5 px-3 py-1.5">
          {/* Compact Blinds + Clear Deal Countdown */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex flex-col leading-tight">
              <span className="text-[9px] uppercase tracking-[0.14em] text-slate-400 font-semibold">
                {isTournament ? 'Blinds' : 'NL Blinds'}
              </span>
              <span className="font-mono tabular-nums text-xs font-bold text-[#f5df9d]">
                {smallBlind.toLocaleString()}/{bigBlind.toLocaleString()}
              </span>
            </div>

            {hasCountdown && (
              <span
                className={cn(
                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono tabular-nums text-xs font-extrabold leading-none border shrink-0',
                  isUrgent
                    ? 'bg-rose-500/20 border-rose-400/60 text-rose-300 animate-pulse'
                    : 'bg-[#d8b36a]/15 border-[#d8b36a]/45 text-[#f5df9d]'
                )}
              >
                <Clock className="w-3 h-3 shrink-0" />
                <span>{dealCountdown}s</span>
              </span>
            )}
          </div>

          {/* Compact Deal CTA + Tactile 3D Circular Auto Button */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onPointerDown={(e) => {
                if (!isDealDisabled && e.button === 0) soundManager.playPress();
              }}
              onClick={handleDealClick}
              disabled={isDealDisabled}
              className={cn(
                'h-9 sm:h-10 px-4 sm:px-5 rounded-lg font-extrabold uppercase tracking-wider text-[11px] sm:text-xs whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed',
                needsMoreTournamentPlayers || isRoomUnavailable || isMissingDealGuard
                  ? 'bg-white/10 text-slate-400 border border-white/10 cursor-not-allowed'
                  : 'bg-gradient-to-b from-[#e8c67d] to-[#b58a3a] hover:from-[#f2d490] hover:to-[#c49744] text-[#090d16] shadow-[0_3px_0_#7d5d21,0_5px_12px_rgba(0,0,0,0.45)] active:translate-y-[2px] active:shadow-[0_1px_0_#7d5d21]'
              )}
            >
              {effectiveIsDealing || isActionPending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{effectiveIsDealing ? 'Dealing...' : 'Confirming...'}</span>
                </>
              ) : isRoomUnavailable || isMissingDealGuard ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{roomStatus === 'reconnecting' ? 'Reconnecting...' : 'Syncing...'}</span>
                </>
              ) : needsMoreTournamentPlayers ? (
                <span>
                  Wait ({humanSeatedCount}/{minTournamentPlayers})
                </span>
              ) : mySeats.length === 0 ? (
                <span>Sit to Play</span>
              ) : (
                <>
                  <Play className="w-3 h-3 fill-current" />
                  <span>Deal</span>
                </>
              )}
            </button>

            {onAutoDealToggle && (
              <AutoDealButton
                autoDeal={autoDeal}
                onToggle={onAutoDealToggle}
                size="md"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

