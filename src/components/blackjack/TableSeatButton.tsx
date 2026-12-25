import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Crown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PlayerSeat, User, useGameStore } from '@/store/gameStore';
import { useUIStore, selectPersonaComboOffset } from '@/store/uiStore';
import { getAvatarUrl } from '@/utils/avatar';
import { getTableBotPersona } from '@/utils/tablePersonas';
import { soundManager } from '@/lib/sounds';

interface TableSeatButtonProps {
  tableId?: string;
  seat: PlayerSeat;
  seatIdx: number;
  totalSeats: number;
  currentUser: User | null;
  isSelected: boolean;
  dealCountdown: number | null;
  actionCountdown?: number | null;
  shakeSeats: boolean;
  isPending?: boolean;
  isInteractionLocked?: boolean;
  disabledReason?: string;
  isDisconnected?: boolean;
  isActiveTurn?: boolean;
  isDealerButton?: boolean;
  isSmallBlind?: boolean;
  isBigBlind?: boolean;
  isFolded?: boolean;
  isWinner?: boolean;
  /** True when the player joined mid-hand and is waiting for the next round to be dealt in */
  isWaitingNextRound?: boolean;
  chipStack?: number;
  onClick: () => void;
  /** Opens in-game Tip Player popover when clicking another seated player's avatar */
  onTipClick?: () => void;
  isTipSelected?: boolean;
}

export function TableSeatButton({
  tableId = 'table_1',
  seat,
  seatIdx,
  currentUser,
  isSelected,
  shakeSeats,
  isPending = false,
  isInteractionLocked = false,
  disabledReason,
  isDisconnected = false,
  isActiveTurn = false,
  isDealerButton = false,
  isSmallBlind = false,
  isBigBlind = false,
  isFolded = false,
  isWinner = false,
  isWaitingNextRound = false,
  chipStack,
  onClick,
  onTipClick,
  isTipSelected = false,
}: TableSeatButtonProps) {
  const { onlinePlayers, isGameOwner } = useGameStore();
  const personaComboOffset = useUIStore(selectPersonaComboOffset);
  const [imgError, setImgError] = useState(false);

  const isSeated = seat.userId !== null;
  const isBot = Boolean(seat.userId?.startsWith('bot_'));
  const isCurrentUser = Boolean(isSelected || (currentUser && seat.userId === currentUser.id));
  const onlineEntry = React.useMemo(
    () => (seat.userId ? onlinePlayers.find((p) => p.userId === seat.userId) : undefined),
    [onlinePlayers, seat.userId]
  );

  const botPersona = React.useMemo(
    () =>
      isBot
        ? getTableBotPersona(tableId, seatIdx, personaComboOffset, seat.userId)
        : null,
    [isBot, tableId, seatIdx, personaComboOffset, seat.userId]
  );

  const seatStepKey = `${seatIdx}:${seat.userId ?? 'empty'}:${seat.isReady ? 'ready' : 'unready'}`;
  const lockedSeatStepRef = useRef<string | null>(null);
  const [lockedSeatStep, setLockedSeatStep] = useState<string | null>(null);
  const prevIsPendingRef = useRef<boolean>(isPending);

  useEffect(() => {
    if (lockedSeatStep && lockedSeatStep !== seatStepKey) {
      lockedSeatStepRef.current = null;
      setLockedSeatStep(null);
    }
  }, [seatStepKey, lockedSeatStep]);

  const isPendingRef = useRef<boolean>(isPending);
  isPendingRef.current = isPending;

  useEffect(() => {
    if (prevIsPendingRef.current && !isPending) {
      lockedSeatStepRef.current = null;
      setLockedSeatStep(null);
    }
    prevIsPendingRef.current = isPending;
  }, [isPending]);

  const seatAvatar = isBot
    ? botPersona?.avatar
    : getAvatarUrl(
        seat.userId || undefined,
        (isCurrentUser ? currentUser?.avatar : undefined) || onlineEntry?.avatar || seat.avatar
      );
  const seatName = isBot
    ? botPersona?.name || 'Opponent'
    : (isCurrentUser ? currentUser?.name : undefined) ||
      onlineEntry?.name ||
      seat.name ||
      'Player';
  const isSeatOwner = isCurrentUser
    ? Boolean(isGameOwner || onlineEntry?.isGameCreator)
    : Boolean(onlineEntry?.isGameCreator);
  const displaySeatNum = seatIdx + 1;

  useEffect(() => {
    setImgError(false);
  }, [seatAvatar]);

  const canTipSeat = Boolean(isSeated && !isCurrentUser && onTipClick);
  const isStepLocked =
    lockedSeatStepRef.current === seatStepKey || lockedSeatStep === seatStepKey;
  const isDisabled = canTipSeat
    ? false
    : isPending ||
      isInteractionLocked ||
      isStepLocked ||
      (isSeated && !isCurrentUser);

  const handleSeatClick = () => {
    if (canTipSeat && onTipClick) {
      onTipClick();
      return;
    }
    if (isDisabled) return;
    if (lockedSeatStepRef.current === seatStepKey) return;
    lockedSeatStepRef.current = seatStepKey;
    setLockedSeatStep(seatStepKey);
    onClick();
    setTimeout(() => {
      if (!isPendingRef.current && lockedSeatStepRef.current === seatStepKey) {
        lockedSeatStepRef.current = null;
        setLockedSeatStep((cur) => (cur === seatStepKey ? null : cur));
      }
    }, 350);
    setTimeout(() => {
      if (lockedSeatStepRef.current === seatStepKey) {
        lockedSeatStepRef.current = null;
        setLockedSeatStep((cur) => (cur === seatStepKey ? null : cur));
      }
    }, 3500);
  };

  return (
    <div className="pointer-events-auto relative flex flex-col items-center">
      {/* Dealer / Blind Pucks */}
      {(isDealerButton || isSmallBlind || isBigBlind) && (
        <div className="absolute -top-2.5 -right-2.5 z-40 flex items-center gap-0.5 pointer-events-none">
          {isDealerButton && (
            <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-gradient-to-b from-[#faf7f2] to-[#d5cebe] text-[#090d16] border border-[#090d16] font-black text-[10px] sm:text-[11px] flex items-center justify-center shadow-[0_3px_10px_rgba(0,0,0,0.75)]">
              D
            </span>
          )}
          {!isDealerButton && isSmallBlind && (
            <span className="px-1.5 h-5 rounded-full bg-[#1e3a5f] text-[#bae6fd] border border-[#38bdf8]/50 font-bold text-[9px] flex items-center justify-center shadow">
              SB
            </span>
          )}
          {!isDealerButton && isBigBlind && (
            <span className="px-1.5 h-5 rounded-full bg-[#3f2610] text-[#fcd34d] border border-[#d8b36a]/60 font-bold text-[9px] flex items-center justify-center shadow">
              BB
            </span>
          )}
        </div>
      )}

      <motion.button
        type="button"
        aria-label={isSeated ? `Seat ${displaySeatNum} (${seatName})` : `Sit at Seat ${displaySeatNum}`}
        title={
          canTipSeat
            ? `Click to tip ${seatName}`
            : isWaitingNextRound
            ? `${seatName} · Waiting for next round`
            : isBot && botPersona
            ? `${botPersona.name} · ${botPersona.styleLabel}`
            : isSeated
            ? seatName
            : disabledReason || `Sit at Seat ${displaySeatNum}`
        }
        disabled={isDisabled}
        onPointerDown={(e) => {
          if (!isDisabled && e.button === 0) soundManager.playPress();
        }}
        onClick={handleSeatClick}
        animate={shakeSeats && !isSelected && !isSeated ? { x: [-8, 8, -8, 8, 0] } : {}}
        transition={{ duration: 0.35 }}
        className={cn(
          'w-[50px] h-[50px] sm:w-[58px] sm:h-[58px] md:w-[64px] md:h-[64px] rounded-full flex items-center justify-center border-2 transition-all relative focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d8b36a] disabled:cursor-default',
          isSeated
            ? isTipSelected
              ? 'border-[#f5df9d] bg-[#172540] ring-2 ring-[#f5df9d]/60 shadow-[0_0_24px_rgba(245,223,157,0.65)] scale-105 cursor-pointer'
              : isWinner
              ? 'border-[#f5df9d] bg-[#142038] shadow-[0_0_24px_rgba(216,179,106,0.65)]'
              : isActiveTurn
              ? 'border-[#e8c67d] bg-[#142038] ring-2 ring-[#d8b36a]/45 shadow-[0_0_22px_rgba(232,198,125,0.6)]'
              : isCurrentUser
              ? 'border-[#d8b36a]/80 bg-[#0d162a] shadow-[0_6px_18px_rgba(0,0,0,0.6)] cursor-pointer'
              : 'border-white/20 bg-[#0a1020]/90 shadow-[0_6px_18px_rgba(0,0,0,0.6)]'
            : 'border-dashed border-[#d8b36a]/30 bg-[#080d1a]/75 hover:border-[#d8b36a]/80 hover:bg-[#111a30]/90 text-slate-300 hover:text-[#f5df9d] cursor-pointer shadow-lg',
          canTipSeat && !isTipSelected && 'cursor-pointer hover:border-[#f0d89e]/80 hover:scale-105',
          isFolded && 'opacity-50 grayscale-[40%]',
          shakeSeats && !isSelected && !isSeated && 'border-rose-400 text-rose-200 bg-rose-950/60'
        )}
      >
        {(isPending || (isStepLocked && !isSeated)) && (
          <span className="absolute inset-0 rounded-full flex items-center justify-center bg-black/60 z-40 pointer-events-none">
            <span className="w-4 h-4 rounded-full border-2 border-[#d8b36a] border-t-transparent animate-spin" />
          </span>
        )}

        {isSeated ? (
          <div className="w-full h-full rounded-full overflow-hidden flex items-center justify-center relative">
            {seatAvatar && !imgError ? (
              <img
                src={seatAvatar}
                alt={seatName}
                onError={() => setImgError(true)}
                className={cn(
                  'block w-full h-full object-cover',
                  isBot && 'object-center scale-[1.04]'
                )}
              />
            ) : (
              <div
                className={cn(
                  'w-full h-full flex items-center justify-center font-extrabold text-sm sm:text-base select-none',
                  isBot
                    ? 'bg-gradient-to-br from-[#2a3b61] to-[#11192e] text-[#f5df9d]'
                    : 'bg-gradient-to-br from-[#1b2e4d] to-[#0b1324] text-white'
                )}
              >
                {isBot ? '♠' : seatName.charAt(0).toUpperCase()}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center leading-tight">
            <span className="text-[9px] font-mono uppercase tracking-widest text-slate-400">
              {displaySeatNum}
            </span>
            <span className="text-[11px] font-bold uppercase tracking-wider">Sit</span>
          </div>
        )}
      </motion.button>

      {/* Player Nameplate & Stack */}
      {isSeated && (
        <div
          className={cn(
            '-mt-2 z-30 px-2.5 py-0.5 rounded-lg border shadow-[0_6px_14px_rgba(0,0,0,0.7)] flex flex-col items-center min-w-[74px] sm:min-w-[88px] max-w-[108px]',
            isWinner
              ? 'bg-[#2a2110] border-[#e8c67d] text-[#fef3c7]'
              : isActiveTurn
              ? 'bg-[#162038] border-[#d8b36a] text-white'
              : isCurrentUser
              ? 'bg-[#111a2e] border-[#d8b36a]/55 text-white'
              : 'bg-[#090e1c]/95 border-white/15 text-slate-200'
          )}
        >
          {isDisconnected && (
            <span className="text-[8px] font-bold uppercase tracking-wider text-amber-300 leading-none mb-0.5">
              Reconnecting
            </span>
          )}
          {!isDisconnected && isWaitingNextRound && (
            <span className="text-[8px] font-extrabold uppercase tracking-wider text-sky-300 leading-none mb-0.5 whitespace-nowrap">
              Next Round
            </span>
          )}
          <div className="flex items-center justify-center gap-1 max-w-full">
            {isSeatOwner && <Crown className="w-2.5 h-2.5 text-[#e8c67d] shrink-0" />}
            <span className="text-[10px] sm:text-[11px] font-bold truncate leading-tight">
              {seatName}
            </span>
            {isBot && (
              <span className="px-1 py-[0.5px] rounded bg-[#d8b36a]/20 border border-[#d8b36a]/45 text-[8px] font-mono font-bold uppercase text-[#f5df9d] leading-none shrink-0">
                AI
              </span>
            )}
          </div>
          {typeof chipStack === 'number' && (
            <span className="font-mono tabular-nums text-[10px] sm:text-[11px] font-semibold text-[#d8b36a] leading-tight">
              {chipStack.toLocaleString()}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
