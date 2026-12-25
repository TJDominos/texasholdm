import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Gift } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useGameStore, type PlayerSeat, type Table, type User } from '@/store/gameStore';
import { isSeatWaitingForNextRound } from '@/lib/turnCapabilities';
import { PlayingCard } from '../PlayingCardUI';
import { TableSeatButton } from '../TableSeatButton';
import { SeatChipStack } from '../PokerChipsFX';
import {
  CARD_DEAL_STEP_SEC,
  HOLE_PASS_GAP_SEC,
  HOLE_START_DELAY_SEC,
} from '../DelayedScore';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { soundManager } from '@/lib/sounds';
import { ACTION_TAG_STYLES, resolveSeatChipStack } from './seatLayout';
import type { ActiveTipToast } from './useChipFlights';

interface TableSeatNodeProps {
  table: Table;
  seat: PlayerSeat;
  origIdx: number;
  totalVisibleSeats: number;
  zone: 'bottom' | 'top' | 'left' | 'right';
  isCompactMobile?: boolean;
  currentUser: User;
  isTournament: boolean;
  isPrivateSession: boolean;
  effectiveBigBlind: number;
  dealCountdown: number | null;
  shakeSeats: boolean;
  pendingSeatIndex: number | null;
  winnerSeatIndices: Set<number>;
  dealRank: number;
  dealtTotal: number;
  activeHandId: number;
  tipSeatIdx: number | null;
  activeTipToast: ActiveTipToast | null;
  onSeatClick: (seatIndex: number) => void;
  onSelectTipSeat: (seatIndex: number) => void;
}

export function TableSeatNode({
  table,
  seat,
  origIdx,
  totalVisibleSeats,
  zone,
  isCompactMobile = false,
  currentUser,
  isTournament,
  isPrivateSession,
  effectiveBigBlind,
  dealCountdown,
  shakeSeats,
  pendingSeatIndex,
  winnerSeatIndices,
  dealRank,
  dealtTotal,
  activeHandId,
  tipSeatIdx,
  activeTipToast,
  onSeatClick,
  onSelectTipSeat,
}: TableSeatNodeProps) {
  const holdem = table.holdem;
  const isOccupied = seat.userId !== null;
  const isMe = seat.userId === currentUser.id;
  const isHeroBottom = zone === 'bottom';
  const isActiveTurn = table.status === 'playing' && table.currentTurnIndex === origIdx;
  const isFolded = Boolean(seat.hand?.folded);
  const isWaitingNextRound = isSeatWaitingForNextRound(table.status, seat);

  const isWinner =
    winnerSeatIndices.has(origIdx) ||
    (table.status === 'waiting' &&
      (seat.hand?.status === 'won' || seat.hand?.status === 'blackjack'));
  const isDealerButton = holdem
    ? holdem.dealerSeatIndex === origIdx
    : table.dealerButtonSeatIndex === origIdx;
  const isSmallBlind =
    Boolean(holdem) && table.status === 'playing'
      ? holdem!.smallBlindSeatIndex === origIdx
      : false;
  const isBigBlind =
    Boolean(holdem) && table.status === 'playing'
      ? holdem!.bigBlindSeatIndex === origIdx
      : false;

  const { roomStatus, hasReceivedRoomSnapshot, isMatchTransitioning, isActionPending, walletStatus } =
    useGameStore();
  const isRoomBusy =
    roomStatus !== 'connected' ||
    !hasReceivedRoomSnapshot ||
    isMatchTransitioning ||
    isActionPending;
  const hasJoinSeatGuard = Boolean(table.actionGuards?.joinSeatBySeat?.[String(origIdx)]);
  const isWalletBlocked = !isOccupied && walletStatus !== 'ready';
  const walletBlockedReason = !isWalletBlocked
    ? undefined
    : walletStatus === 'in_use'
    ? 'Your Coins are reserved in another room'
    : 'Waiting for your wallet to finish loading…';

  // On regular tables, empty seats and own mid-hand waiting seat remain interactive during 'playing'
  const canInteractMidHand =
    !isTournament && table.status === 'playing' && (!isOccupied || (isMe && !seat.hand));
  const isInteractionLocked =
    isRoomBusy ||
    isWalletBlocked ||
    (!isOccupied && !hasJoinSeatGuard) ||
    (table.status !== 'waiting' && !canInteractMidHand);

  const cards = seat.hand?.cards || [];
  const streetBet = seat.hand?.streetBet || 0;
  const lastAction = seat.hand?.lastAction;
  const handRankLabel = seat.hand?.handRankLabel;
  const bestFiveSet = new Set(
    holdem?.street === 'showdown' ? seat.hand?.bestFiveKeys || [] : []
  );
  const chipStack = resolveSeatChipStack(
    table,
    seat,
    currentUser,
    isTournament,
    isPrivateSession
  );
  const winnerEntry = holdem?.winners?.find((w) => w.seatIndex === origIdx);
  const showHandRank =
    Boolean(handRankLabel) &&
    !isFolded &&
    (isMe || holdem?.street === 'showdown' || Boolean(holdem?.isAllInRunout));

  const stereoPan = zone === 'left' ? -0.45 : zone === 'right' ? 0.45 : 0;
  const seatDealFrom =
    zone === 'bottom'
      ? { x: 0, y: -130 }
      : zone === 'top'
      ? { x: 0, y: 74 }
      : zone === 'left'
      ? { x: 112, y: -16 }
      : { x: -112, y: -16 };

  const betOrActionBadge = winnerEntry ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500 text-slate-950 text-[10px] font-mono font-extrabold shadow-md tabular-nums whitespace-nowrap">
      +{winnerEntry.amount.toLocaleString()}
    </span>
  ) : isWaitingNextRound ? (
    <span className="px-2 py-0.5 rounded-md border border-sky-400/45 bg-sky-950/90 text-sky-200 text-[9px] font-bold uppercase tracking-wider leading-none whitespace-nowrap shadow">
      Waiting for next round
    </span>
  ) : streetBet > 0 && table.status === 'playing' ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#070d1c]/95 border border-[#d8b36a]/50 text-[#f0d89e] text-[10px] font-mono font-bold shadow tabular-nums whitespace-nowrap">
      <CurrencyIcon currency="Chip" className="w-3 h-3 shrink-0" />
      <span>{streetBet.toLocaleString()}</span>
    </span>
  ) : lastAction ? (
    <span
      className={cn(
        'px-1.5 py-0.5 rounded-md border text-[9px] font-bold uppercase tracking-wider leading-none whitespace-nowrap',
        ACTION_TAG_STYLES[lastAction] || 'bg-slate-900/80 text-slate-200 border-white/20'
      )}
    >
      {lastAction}
    </span>
  ) : null;

  const holeCardsEl = cards.length > 0 && (
    <div className="flex items-center justify-center">
      {cards.slice(0, 2).map((card, cIdx) => {
        const cardKeyStr = `${card.value}:${card.suit}`;
        const isCardHighlighted =
          !card.isHidden &&
          holdem?.street === 'showdown' &&
          isWinner &&
          bestFiveSet.has(cardKeyStr);
        const casinoHoleDelaySec =
          cIdx === 0
            ? HOLE_START_DELAY_SEC + dealRank * CARD_DEAL_STEP_SEC
            : HOLE_START_DELAY_SEC +
              dealtTotal * CARD_DEAL_STEP_SEC +
              HOLE_PASS_GAP_SEC +
              dealRank * CARD_DEAL_STEP_SEC;
        return (
          <div
            key={`h${activeHandId}-seat-${origIdx}-card-${cIdx}`}
            className={cn(
              'transition-transform duration-200',
              cIdx === 0 ? '-rotate-3' : 'rotate-3'
            )}
          >
            <PlayingCard
              card={card}
              index={cIdx}
              overlap={cIdx > 0}
              pan={stereoPan}
              dealFrom={seatDealFrom}
              customDelaySec={casinoHoleDelaySec}
              isHighlighted={isCardHighlighted}
              isDimmed={isFolded}
              className={
                isHeroBottom && !isCompactMobile
                  ? 'w-[60px] h-[84px] sm:w-[66px] sm:h-[92px]'
                  : isHeroBottom && isCompactMobile
                  ? 'w-[53px] h-[75px]'
                  : 'w-[42px] h-[60px] sm:w-[48px] sm:h-[68px]'
              }
            />
          </div>
        );
      })}
    </div>
  );

  const isTippedHere = activeTipToast?.toSeatIdx === origIdx;
  const canTipThisSeat = isOccupied && !isMe;

  const puckEl = (
    <div className="relative">
      <TableSeatButton
        tableId={table.id}
        seat={seat}
        seatIdx={origIdx}
        totalSeats={totalVisibleSeats}
        currentUser={currentUser}
        isSelected={isMe}
        dealCountdown={dealCountdown}
        actionCountdown={null}
        shakeSeats={shakeSeats}
        isPending={pendingSeatIndex === origIdx}
        isInteractionLocked={isInteractionLocked}
        disabledReason={walletBlockedReason}
        isWaitingNextRound={isWaitingNextRound}
        chipStack={chipStack}
        isActiveTurn={isActiveTurn}
        isDealerButton={isDealerButton}
        isSmallBlind={isSmallBlind}
        isBigBlind={isBigBlind}
        isFolded={isFolded}
        isWinner={isWinner}
        onClick={() => onSeatClick(origIdx)}
        onTipClick={
          canTipThisSeat
            ? () => {
                soundManager.playClick();
                onSelectTipSeat(origIdx);
              }
            : undefined
        }
        isTipSelected={tipSeatIdx === origIdx}
      />

      <AnimatePresence>
        {isTippedHere && activeTipToast && (
          <motion.div
            key={activeTipToast.id}
            initial={{ opacity: 0, y: 8, scale: 0.85 }}
            animate={{ opacity: 1, y: -10, scale: 1 }}
            exit={{ opacity: 0, y: -22, scale: 0.9 }}
            transition={{ duration: 0.3 }}
            className="absolute -top-7 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-2 py-0.5 rounded-full bg-gradient-to-b from-[#f5df9d] to-[#c49744] text-[#060912] border border-[#060912]/60 shadow-[0_6px_18px_rgba(216,179,106,0.65)] text-[10px] font-mono font-black whitespace-nowrap flex items-center gap-1"
          >
            <Gift className="w-2.5 h-2.5 shrink-0" />
            <span>+{activeTipToast.amount.toLocaleString()} Tip</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  if (isHeroBottom) {
    return (
      <motion.div
        id={`seat-${origIdx}`}
        animate={shakeSeats && !isOccupied ? { x: [0, -5, 5, -4, 4, 0] } : { x: 0 }}
        transition={{ duration: 0.35 }}
        className={cn(
          'flex flex-col items-center gap-1 transition-opacity',
          isFolded && table.status === 'playing' && 'opacity-65'
        )}
      >
        <div className="h-5 flex items-center justify-center">{betOrActionBadge}</div>
        <div className="flex items-end justify-center gap-2 sm:gap-3">
          {isOccupied && typeof chipStack === 'number' && chipStack > 0 && (
            <SeatChipStack
              amount={chipStack}
              bigBlind={effectiveBigBlind}
              isHero={true}
              compact={isCompactMobile}
              className="mb-0.5"
            />
          )}
          {puckEl}
          {cards.length > 0 && (
            <div className="flex flex-col items-center gap-1">
              {holeCardsEl}
              {showHandRank && (
                <div className="px-2.5 py-0.5 rounded-md bg-[#070d1c]/95 border border-[#d8b36a]/60 text-[#f5dfab] text-[10px] sm:text-[11px] font-bold tracking-wide whitespace-nowrap shadow">
                  {handRankLabel}
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>
    );
  }

  if (zone === 'top') {
    return (
      <motion.div
        id={`seat-${origIdx}`}
        animate={shakeSeats && !isOccupied ? { x: [0, -5, 5, -4, 4, 0] } : { x: 0 }}
        transition={{ duration: 0.35 }}
        className={cn(
          'flex flex-col items-center gap-1 transition-opacity',
          isFolded && table.status === 'playing' && 'opacity-65'
        )}
      >
        <div className="flex items-end gap-1.5 sm:gap-2">
          {isOccupied && typeof chipStack === 'number' && chipStack > 0 && (
            <SeatChipStack
              amount={chipStack}
              bigBlind={effectiveBigBlind}
              isHero={false}
              compact={isCompactMobile}
              showAmountLabel={true}
              className="mb-0.5"
            />
          )}
          {puckEl}
          {cards.length > 0 && (
            <div className="flex flex-col items-center gap-0.5">
              {holeCardsEl}
              {showHandRank && (
                <div className="px-1.5 py-0.5 rounded bg-[#070d1c]/95 border border-[#d8b36a]/50 text-[#f5dfab] text-[9px] font-bold whitespace-nowrap shadow">
                  {handRankLabel}
                </div>
              )}
            </div>
          )}
        </div>
        {betOrActionBadge && (
          <div className="h-5 flex items-center justify-center">{betOrActionBadge}</div>
        )}
      </motion.div>
    );
  }

  const isLeft = zone === 'left';
  return (
    <motion.div
      id={`seat-${origIdx}`}
      animate={shakeSeats && !isOccupied ? { x: [0, -5, 5, -4, 4, 0] } : { x: 0 }}
      transition={{ duration: 0.35 }}
      className={cn(
        'flex items-end gap-1.5 sm:gap-2 transition-opacity',
        isLeft ? 'flex-row' : 'flex-row-reverse',
        isFolded && table.status === 'playing' && 'opacity-65'
      )}
    >
      {puckEl}
      {isOccupied && typeof chipStack === 'number' && chipStack > 0 && (
        <SeatChipStack
          amount={chipStack}
          bigBlind={effectiveBigBlind}
          isHero={false}
          compact={true}
          showAmountLabel={true}
          className="mb-0.5"
        />
      )}
      {(cards.length > 0 || betOrActionBadge) && (
        <div className="flex flex-col items-center gap-1">
          {holeCardsEl}
          {showHandRank && (
            <div className="px-1.5 py-0.5 rounded bg-[#070d1c]/95 border border-[#d8b36a]/50 text-[#f5dfab] text-[9px] font-bold whitespace-nowrap shadow">
              {handRankLabel}
            </div>
          )}
          {betOrActionBadge}
        </div>
      )}
    </motion.div>
  );
}
