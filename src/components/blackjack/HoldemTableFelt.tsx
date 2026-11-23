import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import type { Table, User, PlayerSeat, Hand } from '@/store/gameStore';
import { PlayingCard } from './PlayingCardUI';
import { DealerArea } from './DealerAreaUI';
import { TableSeatButton } from './TableSeatButton';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import holdemTableFeltImg from '@/assets/images/holdem_table_felt_1795333072016.jpg';

interface HoldemTableFeltProps {
  table: Table;
  currentUser: User;
  isPrivateSession?: boolean;
  isTournament?: boolean;
  effectiveBigBlind: number;
  actionCountdown: number | null;
  dealCountdown: number | null;
  shakeSeats: boolean;
  pendingSeatIndex: number | null;
  onSeatClick: (seatIndex: number) => void;
  seatsContainerRef?: React.RefObject<HTMLDivElement | null>;
}

const ACTION_TAG_STYLES: Record<string, string> = {
  FOLD: 'bg-slate-800/90 text-slate-400 border-slate-600/50',
  CHECK: 'bg-sky-950/90 text-sky-200 border-sky-400/40',
  CALL: 'bg-emerald-950/90 text-emerald-200 border-emerald-400/40',
  BET: 'bg-amber-950/90 text-[#f0d89e] border-[#d8b36a]/50',
  RAISE: 'bg-amber-900/90 text-[#ffe6a6] border-[#d8b36a]/70',
  'ALL-IN': 'bg-rose-950/95 text-rose-200 border-rose-400/70',
  SB: 'bg-sky-950/85 text-sky-200 border-sky-400/35',
  BB: 'bg-amber-950/85 text-amber-200 border-amber-400/40',
  ANTE: 'bg-slate-900/85 text-slate-300 border-white/20',
  WIN: 'bg-emerald-500 text-slate-950 border-emerald-200 font-extrabold',
  SPLIT: 'bg-[#d8b36a] text-[#090d16] border-[#f6e3b4] font-extrabold',
};

interface OvalSlotCoord {
  /** Percentage left within the oval arena */
  leftPct: number;
  /** Percentage top within the oval arena */
  topPct: number;
  /** Where the cards & bet chip sit relative to the seat puck */
  zone: 'bottom' | 'top' | 'left' | 'right';
}

/**
 * Computes classic 360° Texas Hold'em oval seat coordinates.
 * Slot 0 is ALWAYS bottom-center (6 o'clock — Hero position).
 * Remaining seats flow clockwise around the left, top, and right perimeter.
 */
function getOvalSeatCoords(totalSeats: number): OvalSlotCoord[] {
  if (totalSeats <= 1) {
    return [{ leftPct: 50, topPct: 86, zone: 'bottom' }];
  }
  if (totalSeats === 2) {
    return [
      { leftPct: 50, topPct: 85, zone: 'bottom' },
      { leftPct: 50, topPct: 12, zone: 'top' },
    ];
  }
  if (totalSeats === 3) {
    return [
      { leftPct: 50, topPct: 85, zone: 'bottom' },
      { leftPct: 16, topPct: 24, zone: 'left' },
      { leftPct: 84, topPct: 24, zone: 'right' },
    ];
  }
  if (totalSeats === 4) {
    return [
      { leftPct: 50, topPct: 85, zone: 'bottom' },
      { leftPct: 11, topPct: 48, zone: 'left' },
      { leftPct: 50, topPct: 12, zone: 'top' },
      { leftPct: 89, topPct: 48, zone: 'right' },
    ];
  }
  if (totalSeats === 5) {
    return [
      { leftPct: 50, topPct: 85, zone: 'bottom' },
      { leftPct: 11, topPct: 58, zone: 'left' },
      { leftPct: 27, topPct: 13, zone: 'top' },
      { leftPct: 73, topPct: 13, zone: 'top' },
      { leftPct: 89, topPct: 58, zone: 'right' },
    ];
  }
  if (totalSeats === 6) {
    return [
      { leftPct: 50, topPct: 85, zone: 'bottom' },
      { leftPct: 11, topPct: 62, zone: 'left' },
      { leftPct: 18, topPct: 17, zone: 'top' },
      { leftPct: 50, topPct: 11, zone: 'top' },
      { leftPct: 82, topPct: 17, zone: 'top' },
      { leftPct: 89, topPct: 62, zone: 'right' },
    ];
  }
  // 7+ seats full ring
  const fullRing: OvalSlotCoord[] = [
    { leftPct: 50, topPct: 86, zone: 'bottom' },
    { leftPct: 13, topPct: 72, zone: 'left' },
    { leftPct: 11, topPct: 30, zone: 'left' },
    { leftPct: 35, topPct: 11, zone: 'top' },
    { leftPct: 65, topPct: 11, zone: 'top' },
    { leftPct: 89, topPct: 30, zone: 'right' },
    { leftPct: 87, topPct: 72, zone: 'right' },
  ];
  return fullRing.slice(0, totalSeats);
}

export function HoldemTableFelt({
  table,
  currentUser,
  isPrivateSession = false,
  isTournament = false,
  effectiveBigBlind,
  actionCountdown,
  dealCountdown,
  shakeSeats,
  pendingSeatIndex,
  onSeatClick,
  seatsContainerRef,
}: HoldemTableFeltProps) {
  const holdem = table.holdem;
  const visibleSeats = useMemo(
    () =>
      table.seats
        .map((seat, origIdx) => ({ seat, origIdx }))
        .filter((entry) => !entry.seat.isSplitHand),
    [table.seats]
  );

  // Rotate visual order so local player's seat is anchored at bottom-center (6 o'clock)
  const heroVisualAnchorIndex = useMemo(() => {
    const myPos = visibleSeats.findIndex((e) => e.seat.userId === currentUser.id);
    return myPos >= 0 ? myPos : 0;
  }, [visibleSeats, currentUser.id]);

  const rotatedSeats = useMemo(() => {
    const len = visibleSeats.length;
    if (len === 0) return [];
    const out: { seat: PlayerSeat; origIdx: number; visualSlot: number }[] = [];
    for (let i = 0; i < len; i++) {
      const entry = visibleSeats[(heroVisualAnchorIndex + i) % len];
      out.push({ ...entry, visualSlot: i });
    }
    return out;
  }, [visibleSeats, heroVisualAnchorIndex]);

  const ovalCoords = useMemo(
    () => getOvalSeatCoords(rotatedSeats.length),
    [rotatedSeats.length]
  );

  const playerNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const { seat } of visibleSeats) {
      if (seat.userId) {
        map[seat.userId] =
          seat.userId === currentUser.id
            ? currentUser.name || seat.name || 'You'
            : seat.name || (seat.userId === 'bot_dealer' ? 'Pro Bot' : seat.userId.slice(0, 10));
      }
    }
    return map;
  }, [visibleSeats, currentUser.id, currentUser.name]);

  const winnerSeatIndices = useMemo(() => {
    const set = new Set<number>();
    if (holdem?.winners) {
      for (const w of holdem.winners) set.add(w.seatIndex);
    }
    return set;
  }, [holdem?.winners]);

  const getSeatChipStack = (seat: PlayerSeat): number | undefined => {
    if (!seat.userId) return undefined;
    if (isTournament || isPrivateSession) {
      return Math.floor(table.userBalances?.[seat.userId]?.balance ?? 0);
    }
    if (seat.userId === currentUser.id) {
      return Math.floor(table.userBalances?.[seat.userId]?.balance ?? currentUser.balance);
    }
    const bal = table.userBalances?.[seat.userId]?.balance;
    return typeof bal === 'number' ? Math.floor(bal) : undefined;
  };

  const renderSeatNode = (
    seat: PlayerSeat,
    origIdx: number,
    zone: 'bottom' | 'top' | 'left' | 'right',
    isCompactMobile = false
  ) => {
    const isOccupied = seat.userId !== null;
    const isMe = seat.userId === currentUser.id;
    const isHeroBottom = zone === 'bottom';
    const isActiveTurn = table.status === 'playing' && table.currentTurnIndex === origIdx;
    const isFolded = Boolean(seat.hand?.folded);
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

    const cards = seat.hand?.cards || [];
    const streetBet = seat.hand?.streetBet || 0;
    const lastAction = seat.hand?.lastAction;
    const handRankLabel = seat.hand?.handRankLabel;
    const bestFiveSet = new Set(
      holdem?.street === 'showdown' ? seat.hand?.bestFiveKeys || [] : []
    );
    const chipStack = getSeatChipStack(seat);
    const winnerEntry = holdem?.winners?.find((w) => w.seatIndex === origIdx);
    const showHandRank =
      Boolean(handRankLabel) && !isFolded && (isMe || holdem?.street === 'showdown');

    const showCountdown =
      isActiveTurn && actionCountdown !== null
        ? actionCountdown
        : table.status === 'waiting' &&
          isMe &&
          !seat.isReady &&
          dealCountdown !== null &&
          dealCountdown > 0
        ? dealCountdown
        : null;

    const betOrActionBadge = winnerEntry ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500 text-slate-950 text-[10px] font-mono font-extrabold shadow-md tabular-nums whitespace-nowrap">
        +{winnerEntry.amount.toLocaleString()}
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
          return (
            <div
              key={`seat-${origIdx}-card-${cIdx}`}
              className={cn(
                'transition-transform duration-200',
                cIdx === 0 ? '-rotate-3' : 'rotate-3'
              )}
            >
              <PlayingCard
                card={card}
                overlap={cIdx > 0}
                isHighlighted={isCardHighlighted}
                isDimmed={isFolded}
                className={
                  isHeroBottom && !isCompactMobile
                    ? 'w-[54px] h-[76px] sm:w-[60px] sm:h-[84px]'
                    : isHeroBottom && isCompactMobile
                    ? 'w-[48px] h-[68px]'
                    : 'w-[38px] h-[54px] sm:w-[44px] sm:h-[62px]'
                }
              />
            </div>
          );
        })}
      </div>
    );

    const puckEl = (
      <TableSeatButton
        seat={seat}
        seatIdx={origIdx}
        totalSeats={visibleSeats.length}
        currentUser={currentUser}
        isSelected={isMe}
        dealCountdown={dealCountdown}
        actionCountdown={showCountdown}
        shakeSeats={shakeSeats}
        isPending={pendingSeatIndex === origIdx}
        isInteractionLocked={table.status !== 'waiting'}
        chipStack={chipStack}
        isActiveTurn={isActiveTurn}
        isDealerButton={isDealerButton}
        isSmallBlind={isSmallBlind}
        isBigBlind={isBigBlind}
        isFolded={isFolded}
        isWinner={isWinner}
        onClick={() => onSeatClick(origIdx)}
      />
    );

    // Hero seat at bottom (6 o'clock): horizontal pairing of puck + big private hole cards + hand rank
    if (isHeroBottom) {
      return (
        <motion.div
          key={`seat-${origIdx}-${seat.userId || 'empty'}`}
          id={`seat-${origIdx}`}
          animate={
            shakeSeats && !isOccupied ? { x: [0, -5, 5, -4, 4, 0] } : { x: 0 }
          }
          transition={{ duration: 0.35 }}
          className={cn(
            'flex flex-col items-center gap-1 transition-opacity',
            isFolded && table.status === 'playing' && 'opacity-65'
          )}
        >
          {/* Inward Bet / Action Chip above hero */}
          <div className="h-5 flex items-center justify-center">{betOrActionBadge}</div>

          <div className="flex items-end justify-center gap-2.5 sm:gap-3.5">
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

    // Top opponents (12 o'clock / upper rail): puck on top, cards + bet pushed inward toward center pot
    if (zone === 'top') {
      return (
        <motion.div
          key={`seat-${origIdx}-${seat.userId || 'empty'}`}
          id={`seat-${origIdx}`}
          animate={
            shakeSeats && !isOccupied ? { x: [0, -5, 5, -4, 4, 0] } : { x: 0 }
          }
          transition={{ duration: 0.35 }}
          className={cn(
            'flex flex-col items-center gap-1 transition-opacity',
            isFolded && table.status === 'playing' && 'opacity-65'
          )}
        >
          <div className="flex items-center gap-1.5">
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

    // Left / Right side rail opponents: cards & bet point inward toward center pot
    const isLeft = zone === 'left';
    return (
      <motion.div
        key={`seat-${origIdx}-${seat.userId || 'empty'}`}
        id={`seat-${origIdx}`}
        animate={
          shakeSeats && !isOccupied ? { x: [0, -5, 5, -4, 4, 0] } : { x: 0 }
        }
        transition={{ duration: 0.35 }}
        className={cn(
          'flex items-center gap-2 transition-opacity',
          isLeft ? 'flex-row' : 'flex-row-reverse',
          isFolded && table.status === 'playing' && 'opacity-65'
        )}
      >
        {puckEl}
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
  };

  // Split for compact mobile layout (< md)
  const heroEntry = rotatedSeats[0];
  const opponentEntries = rotatedSeats.slice(1);

  return (
    <div
      ref={seatsContainerRef}
      className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-center px-2 sm:px-4 md:px-6 py-2 sm:py-3 overflow-hidden"
    >
      {/* DESKTOP / TABLET: Authentic 360° Oval Poker Ring */}
      <div className="hidden md:flex relative w-full h-full max-w-[1120px] max-h-[620px] items-center justify-center">
        {/* Oval Wooden & Brass Rail + Midnight Sapphire Felt */}
        <div className="relative w-[84%] h-[78%] rounded-[999px] p-[11px] bg-gradient-to-b from-[#33261b] via-[#1d150f] to-[#110c09] shadow-[0_28px_72px_rgba(0,0,0,0.9),inset_0_1px_1px_rgba(240,216,158,0.35)] border border-[#d8b36a]/35">
          {/* Inner Sapphire Felt */}
          <div className="relative w-full h-full rounded-[999px] overflow-hidden bg-[#0a162c] shadow-[inset_0_0_72px_rgba(0,0,0,0.82)] flex items-center justify-center">
            <img
              src={holdemTableFeltImg}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover opacity-85 pointer-events-none select-none"
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 48%, rgba(30, 68, 128, 0.28) 0%, rgba(7, 13, 28, 0.62) 72%, rgba(4, 7, 16, 0.92) 100%)',
              }}
            />
            {/* Inner Brass Betting Line */}
            <div className="absolute inset-5 lg:inset-7 rounded-[999px] border border-[#d8b36a]/22 pointer-events-none" />

            {/* CENTER COMMUNITY BOARD & POT */}
            <div className="relative z-10 flex items-center justify-center px-4">
              <DealerArea
                houseId={table.houseId}
                name={table.name}
                houseName={table.houseName}
                houseAvatar={table.houseAvatar}
                dealerHand={
                  table.dealerHand ||
                  ({ cards: [], bet: 0, status: 'playing', score: 0 } as Hand)
                }
                holdem={holdem || undefined}
                minBet={effectiveBigBlind}
                playerNames={playerNames}
              />
            </div>
          </div>
        </div>

        {/* 360° Perimeter Seats Positioned Around the Oval */}
        {rotatedSeats.map(({ seat, origIdx, visualSlot }) => {
          const coord = ovalCoords[visualSlot] || {
            leftPct: 50,
            topPct: 85,
            zone: 'bottom' as const,
          };
          return (
            <div
              key={`oval-seat-${origIdx}`}
              style={{
                left: `${coord.leftPct}%`,
                top: `${coord.topPct}%`,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
            >
              {renderSeatNode(seat, origIdx, coord.zone, false)}
            </div>
          );
        })}
      </div>

      {/* MOBILE / COMPACT (< md): 3-Band Poker Table (Opponents Top · Felt Board Middle · Hero Bottom) */}
      <div className="flex md:hidden relative w-full h-full rounded-[28px] p-[6px] bg-gradient-to-b from-[#2c2118] via-[#1c1510] to-[#120d0a] shadow-[0_18px_48px_rgba(0,0,0,0.85)] border border-[#d8b36a]/30 flex-col overflow-hidden">
        <div className="relative flex-1 min-h-0 w-full rounded-[22px] overflow-hidden bg-[#0a162c] shadow-[inset_0_0_52px_rgba(0,0,0,0.8)] flex flex-col justify-between py-2 px-2">
          <img
            src={holdemTableFeltImg}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-80 pointer-events-none select-none"
          />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at 50% 48%, rgba(28, 62, 114, 0.25) 0%, rgba(7, 13, 28, 0.7) 78%, rgba(4, 7, 16, 0.92) 100%)',
            }}
          />
          <div className="absolute inset-2.5 rounded-[18px] border border-[#d8b36a]/20 pointer-events-none" />

          {/* Top Band: Opponents */}
          <div className="relative z-20 w-full overflow-hidden">
            <div className="flex flex-wrap items-start justify-center gap-x-1.5 gap-y-1 w-full px-0.5">
              {opponentEntries.map(({ seat, origIdx }) =>
                renderSeatNode(seat, origIdx, 'top', true)
              )}
            </div>
          </div>

          {/* Center Band: Community Cards & Pot */}
          <div className="relative z-10 flex-1 flex items-center justify-center py-1">
            <DealerArea
              houseId={table.houseId}
              name={table.name}
              houseName={table.houseName}
              houseAvatar={table.houseAvatar}
              dealerHand={
                table.dealerHand ||
                ({ cards: [], bet: 0, status: 'playing', score: 0 } as Hand)
              }
              holdem={holdem || undefined}
              minBet={effectiveBigBlind}
              playerNames={playerNames}
            />
          </div>

          {/* Bottom Band: Hero Seat */}
          {heroEntry && (
            <div className="relative z-20 w-full flex items-end justify-center pb-0.5">
              {renderSeatNode(heroEntry.seat, heroEntry.origIdx, 'bottom', true)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
