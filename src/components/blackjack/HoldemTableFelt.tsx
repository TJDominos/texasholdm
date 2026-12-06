import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore, type Table, type User, type Hand } from '@/store/gameStore';
import { useUIStore, selectPersonaComboOffset } from '@/store/uiStore';
import { DealerArea } from './DealerAreaUI';
import { FlyingChipsOverlay } from './PokerChipsFX';
import { getTableDealerPersona } from '@/utils/tablePersonas';
import { soundManager } from '@/lib/sounds';
import holdemTableFeltImg from '@/assets/images/holdem_table_felt_1795333072016.jpg';
import {
  buildDealOrderMap,
  getOvalSeatCoords,
  resolveTablePlayerNames,
  type RotatedSeatEntry,
} from './tableStage/seatLayout';
import { useChipFlights } from './tableStage/useChipFlights';
import { TableSeatNode } from './tableStage/TableSeatNode';
import { TipPlayerPopover } from './tableStage/TipPlayerPopover';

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

export function HoldemTableFelt({
  table,
  currentUser,
  isPrivateSession = false,
  isTournament = false,
  effectiveBigBlind,
  dealCountdown,
  shakeSeats,
  pendingSeatIndex,
  onSeatClick,
  seatsContainerRef,
}: HoldemTableFeltProps) {
  const personaComboOffset = useUIStore(selectPersonaComboOffset);
  const dealerPersona = useMemo(
    () => getTableDealerPersona(table.id, personaComboOffset),
    [table.id, personaComboOffset]
  );
  const feltTheme = dealerPersona.feltTheme;
  const holdem = table.holdem;
  const activeHandId = holdem?.handId ?? 0;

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

  const rotatedSeats = useMemo<RotatedSeatEntry[]>(() => {
    const len = visibleSeats.length;
    if (len === 0) return [];
    const out: RotatedSeatEntry[] = [];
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

  const { tipPlayer } = useGameStore();
  const [tipSeatIdx, setTipSeatIdx] = useState<number | null>(null);
  const [tipSendingAmount, setTipSendingAmount] = useState<number | null>(null);
  const [tipError, setTipError] = useState<string | null>(null);
  const tipPopoverRef = useRef<HTMLDivElement>(null);

  const { desktopChipFlights, mobileChipFlights, potPulseKey, activeTipToast } =
    useChipFlights({
      table,
      currentUser,
      rotatedSeats,
      ovalCoords,
      effectiveBigBlind,
      personaComboOffset,
    });

  // Dismiss Tip popover on outside click / Escape / seat vacated
  useEffect(() => {
    if (tipSeatIdx === null) return;
    const seatStillOccupied =
      table.seats[tipSeatIdx]?.userId && table.seats[tipSeatIdx]?.userId !== currentUser.id;
    if (!seatStillOccupied) {
      setTipSeatIdx(null);
      return;
    }
    const handleOutside = (e: MouseEvent) => {
      if (tipPopoverRef.current && !tipPopoverRef.current.contains(e.target as Node)) {
        setTipSeatIdx(null);
        setTipError(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTipSeatIdx(null);
        setTipError(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [tipSeatIdx, table.seats, currentUser.id]);

  const handleSendTip = async (amount: number) => {
    if (tipSeatIdx === null || tipSendingAmount !== null) return;
    const targetSeat = table.seats[tipSeatIdx];
    if (!targetSeat || !targetSeat.userId || targetSeat.userId === currentUser.id) return;

    setTipSendingAmount(amount);
    setTipError(null);
    soundManager.playClick();
    try {
      const res = await tipPlayer(table.id, targetSeat.userId, tipSeatIdx, amount);
      if (res.ok) {
        setTipSeatIdx(null);
      } else {
        setTipError(res.error || 'Unable to send tip.');
      }
    } finally {
      setTipSendingAmount(null);
    }
  };

  const dealOrderMap = useMemo(
    () =>
      buildDealOrderMap(
        visibleSeats,
        holdem?.dealerSeatIndex ?? table.dealerButtonSeatIndex ?? 0
      ),
    [visibleSeats, holdem?.dealerSeatIndex, table.dealerButtonSeatIndex]
  );

  const playerNames = useMemo(
    () => resolveTablePlayerNames(table.id, visibleSeats, currentUser, personaComboOffset),
    [table.id, visibleSeats, currentUser, personaComboOffset]
  );

  const winnerSeatIndices = useMemo(() => {
    const set = new Set<number>();
    if (holdem?.winners) {
      for (const w of holdem.winners) set.add(w.seatIndex);
    }
    return set;
  }, [holdem?.winners]);

  const heroEntry = rotatedSeats[0];
  const opponentEntries = rotatedSeats.slice(1);

  const handleSelectTipSeat = (origIdx: number) => {
    setTipError(null);
    setTipSeatIdx((cur) => (cur === origIdx ? null : origIdx));
  };

  const renderSeat = (
    entry: RotatedSeatEntry,
    zone: 'bottom' | 'top' | 'left' | 'right',
    isCompactMobile: boolean
  ) => (
    <TableSeatNode
      table={table}
      seat={entry.seat}
      origIdx={entry.origIdx}
      totalVisibleSeats={visibleSeats.length}
      zone={zone}
      isCompactMobile={isCompactMobile}
      currentUser={currentUser}
      isTournament={isTournament}
      isPrivateSession={isPrivateSession}
      effectiveBigBlind={effectiveBigBlind}
      dealCountdown={dealCountdown}
      shakeSeats={shakeSeats}
      pendingSeatIndex={pendingSeatIndex}
      winnerSeatIndices={winnerSeatIndices}
      dealRank={dealOrderMap.rankBySeat.get(entry.origIdx) ?? 0}
      dealtTotal={Math.max(1, dealOrderMap.totalDealt)}
      activeHandId={activeHandId}
      tipSeatIdx={tipSeatIdx}
      activeTipToast={activeTipToast}
      onSeatClick={onSeatClick}
      onSelectTipSeat={handleSelectTipSeat}
    />
  );

  const dealerAreaProps = {
    tableId: table.id,
    houseId: table.houseId,
    name: table.name,
    houseName: table.houseName,
    houseAvatar: table.houseAvatar,
    dealerHand:
      table.dealerHand || ({ cards: [], bet: 0, status: 'playing', score: 0 } as Hand),
    holdem: holdem || undefined,
    minBet: effectiveBigBlind,
    playerNames,
    potPulseKey,
  };

  return (
    <div
      ref={seatsContainerRef}
      style={{ backgroundImage: feltTheme.backdropAura }}
      className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-center px-1.5 sm:px-3 md:px-4 py-1 sm:py-2 overflow-hidden transition-all duration-700"
    >
      {/* DESKTOP / TABLET: 360° Oval Poker Ring */}
      <div className="hidden md:flex relative w-full h-full max-w-[1232px] max-h-[682px] items-center justify-center">
        <div
          style={{
            background: feltTheme.railGradient,
            borderColor: feltTheme.railBorder,
            boxShadow: feltTheme.ambientShadow,
          }}
          className="relative w-[91%] h-[85%] rounded-[999px] p-[11px] border transition-all duration-700"
        >
          <div
            style={{
              backgroundColor: feltTheme.baseBg,
              backgroundImage: feltTheme.feltGradient,
            }}
            className="relative w-full h-full rounded-[999px] overflow-hidden shadow-[inset_0_0_72px_rgba(0,0,0,0.78)] flex items-center justify-center transition-all duration-700"
          >
            <img
              src={holdemTableFeltImg}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover opacity-[0.18] grayscale mix-blend-soft-light pointer-events-none select-none"
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 48%, rgba(255, 255, 255, 0.05) 0%, rgba(0, 0, 0, 0.22) 68%, rgba(0, 0, 0, 0.62) 100%)',
              }}
            />
            <div
              style={{ borderColor: feltTheme.innerLineBorder }}
              className="absolute inset-5 lg:inset-7 rounded-[999px] border pointer-events-none transition-colors duration-700"
            />

            <div className="relative z-10 flex items-center justify-center px-4 pt-3 lg:pt-4">
              <DealerArea {...dealerAreaProps} />
            </div>
          </div>
        </div>

        <FlyingChipsOverlay flights={desktopChipFlights} />

        {rotatedSeats.map((entry) => {
          const coord = ovalCoords[entry.visualSlot] || {
            leftPct: 50,
            topPct: 87,
            zone: 'bottom' as const,
          };
          return (
            <div
              key={`oval-seat-${entry.origIdx}`}
              style={{ left: `${coord.leftPct}%`, top: `${coord.topPct}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
            >
              {renderSeat(entry, coord.zone, false)}
            </div>
          );
        })}
      </div>

      {/* MOBILE / COMPACT (< md): 3-Band Poker Table */}
      <div
        style={{
          background: feltTheme.railGradient,
          borderColor: feltTheme.railBorder,
          boxShadow: feltTheme.ambientShadow,
        }}
        className="flex md:hidden relative w-full h-full rounded-[26px] p-[5px] border flex-col overflow-hidden transition-all duration-700"
      >
        <div
          style={{
            backgroundColor: feltTheme.baseBg,
            backgroundImage: feltTheme.feltGradient,
          }}
          className="relative flex-1 min-h-0 w-full rounded-[21px] overflow-hidden shadow-[inset_0_0_52px_rgba(0,0,0,0.75)] flex flex-col justify-between py-1.5 px-1.5 transition-all duration-700"
        >
          <img
            src={holdemTableFeltImg}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-[0.18] grayscale mix-blend-soft-light pointer-events-none select-none"
          />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at 50% 48%, rgba(255, 255, 255, 0.04) 0%, rgba(0, 0, 0, 0.26) 72%, rgba(0, 0, 0, 0.62) 100%)',
            }}
          />
          <div
            style={{ borderColor: feltTheme.innerLineBorder }}
            className="absolute inset-2 rounded-[17px] border pointer-events-none transition-colors duration-700"
          />

          <div className="relative z-20 w-full overflow-hidden">
            <div className="flex flex-wrap items-start justify-center gap-x-1.5 gap-y-1 w-full px-0.5">
              {opponentEntries.map((entry) => (
                <React.Fragment key={`seat-${entry.origIdx}-${entry.seat.userId || 'empty'}`}>
                  {renderSeat(entry, 'top', true)}
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="relative z-10 flex-1 flex items-center justify-center py-0.5">
            <DealerArea {...dealerAreaProps} />
          </div>

          <FlyingChipsOverlay flights={mobileChipFlights} />

          {heroEntry && (
            <div className="relative z-20 w-full flex items-end justify-center pb-0.5">
              {renderSeat(heroEntry, 'bottom', true)}
            </div>
          )}
        </div>
      </div>

      <TipPlayerPopover
        table={table}
        currentUser={currentUser}
        tipSeatIdx={tipSeatIdx}
        playerNames={playerNames}
        personaComboOffset={personaComboOffset}
        tipSendingAmount={tipSendingAmount}
        tipError={tipError}
        popoverRef={tipPopoverRef}
        onSendTip={(amt) => void handleSendTip(amt)}
        onClose={() => {
          setTipSeatIdx(null);
          setTipError(null);
        }}
      />
    </div>
  );
}
