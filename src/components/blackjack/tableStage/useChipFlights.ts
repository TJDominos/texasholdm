import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Table, User } from '@/store/gameStore';
import type { ChipFlightEvent } from '../PokerChipsFX';
import {
  WIN_SWEEP_BASE_DELAY_MS,
  getHoldemCommunityDealDurationMs,
} from '../DelayedScore';
import { getTableBotPersona } from '@/utils/tablePersonas';
import { soundManager } from '@/lib/sounds';
import type { OvalSlotCoord, RotatedSeatEntry } from './seatLayout';

export interface ActiveTipToast {
  id: string;
  toSeatIdx: number;
  amount: number;
  fromName: string;
  toName: string;
}

interface UseChipFlightsParams {
  table: Table;
  currentUser: User;
  rotatedSeats: RotatedSeatEntry[];
  ovalCoords: OvalSlotCoord[];
  effectiveBigBlind: number;
  personaComboOffset: number;
}

export function useChipFlights({
  table,
  currentUser,
  rotatedSeats,
  ovalCoords,
  effectiveBigBlind,
  personaComboOffset,
}: UseChipFlightsParams) {
  const holdem = table.holdem;
  const activeHandId = holdem?.handId ?? 0;

  const [desktopChipFlights, setDesktopChipFlights] = useState<ChipFlightEvent[]>([]);
  const [mobileChipFlights, setMobileChipFlights] = useState<ChipFlightEvent[]>([]);
  const [potPulseKey, setPotPulseKey] = useState<number>(0);
  const [activeTipToast, setActiveTipToast] = useState<ActiveTipToast | null>(null);

  const lastSeenTipIdRef = useRef<string | null>(table.lastTipEvent?.id ?? null);
  const prevBetTrackRef = useRef<{
    tableId: string;
    handId: number;
    status: string;
    bets: Record<number, number>;
  }>({
    tableId: table.id,
    handId: activeHandId,
    status: table.status,
    bets: {},
  });

  const flightTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const prevWinSweepKeyRef = useRef<string>('');
  const prevBoardCountRef = useRef<{ tableId: string; handId: number; count: number }>({
    tableId: table.id,
    handId: activeHandId,
    count: holdem?.communityCards?.length ?? 0,
  });

  useEffect(() => {
    return () => {
      flightTimersRef.current.forEach(clearTimeout);
      flightTimersRef.current.clear();
    };
  }, []);

  // 1. Bet / Blind / Call / Raise chip slide from seats -> center pot
  useLayoutEffect(() => {
    const curHandId = holdem?.handId ?? 0;
    const prev = prevBetTrackRef.current;
    const isSameTable = prev.tableId === table.id;
    const isNewHandStarting =
      !isSameTable ||
      (prev.status !== 'playing' && table.status === 'playing') ||
      (table.status === 'playing' && curHandId > 0 && prev.handId !== curHandId);

    const nextBets: Record<number, number> = {};
    const newDesktop: ChipFlightEvent[] = [];
    const newMobile: ChipFlightEvent[] = [];
    let slidePan = 0;

    rotatedSeats.forEach(({ seat, origIdx, visualSlot }) => {
      const totalHandBet = Math.max(seat.hand?.bet || 0, seat.hand?.streetBet || 0);
      nextBets[origIdx] = totalHandBet;

      if (totalHandBet <= 0 || !isSameTable) return;
      if (table.status !== 'playing' && prev.status !== 'playing') return;

      const prevBet = isNewHandStarting ? 0 : (prev.bets[origIdx] ?? 0);
      const delta = totalHandBet - prevBet;
      if (delta <= 0) return;

      const coord = ovalCoords[visualSlot] || {
        leftPct: 50,
        topPct: 87,
        zone: 'bottom' as const,
      };
      slidePan = coord.zone === 'left' ? -0.35 : coord.zone === 'right' ? 0.35 : 0;

      const chipCount = Math.max(
        2,
        Math.min(4, Math.round(2 + Math.log2(1 + delta / Math.max(2, effectiveBigBlind)) * 0.6))
      );
      const flightId = `bet-${curHandId}-${origIdx}-${totalHandBet}-${Date.now()}`;

      newDesktop.push({
        id: flightId,
        kind: 'bet',
        fromLeftPct: coord.leftPct,
        fromTopPct: coord.zone === 'bottom' ? coord.topPct - 5 : coord.topPct + 3,
        toLeftPct: 50,
        toTopPct: 35,
        amount: delta,
        chipCount,
      });

      const isHeroSlot = visualSlot === 0;
      const oppSpread =
        !isHeroSlot && rotatedSeats.length > 2
          ? 24 + ((visualSlot - 1) / Math.max(1, rotatedSeats.length - 2)) * 52
          : 50;
      newMobile.push({
        id: `${flightId}-m`,
        kind: 'bet',
        fromLeftPct: isHeroSlot ? 50 : oppSpread,
        fromTopPct: isHeroSlot ? 80 : 18,
        toLeftPct: 50,
        toTopPct: 44,
        amount: delta,
        chipCount,
      });
    });

    prevBetTrackRef.current = {
      tableId: table.id,
      handId: curHandId,
      status: table.status,
      bets: nextBets,
    };

    if (newDesktop.length > 0) {
      soundManager.playChipSlide(slidePan);
      setDesktopChipFlights((cur) => [...cur, ...newDesktop]);
      setMobileChipFlights((cur) => [...cur, ...newMobile]);

      const pulseTimer = setTimeout(() => {
        flightTimersRef.current.delete(pulseTimer);
        setPotPulseKey((k) => k + 1);
      }, 420);
      flightTimersRef.current.add(pulseTimer);

      const ids = new Set(newDesktop.map((f) => f.id));
      const mIds = new Set(newMobile.map((f) => f.id));
      const clearTimer = setTimeout(() => {
        flightTimersRef.current.delete(clearTimer);
        setDesktopChipFlights((cur) => cur.filter((f) => !ids.has(f.id)));
        setMobileChipFlights((cur) => cur.filter((f) => !mIds.has(f.id)));
      }, 820);
      flightTimersRef.current.add(clearTimer);
    }
  }, [
    table.id,
    table.status,
    holdem?.handId,
    holdem?.street,
    holdem?.pot,
    rotatedSeats,
    ovalCoords,
    effectiveBigBlind,
  ]);

  // 2. Win pot-sweep animation from center pot -> winner(s) after board cards finish landing
  useEffect(() => {
    const curHandId = holdem?.handId ?? table.roundsPlayed ?? 0;
    const curBoardCount = holdem?.communityCards?.length ?? 0;
    const prevBoard = prevBoardCountRef.current;
    const sameHandBoard = prevBoard.tableId === table.id && prevBoard.handId === curHandId;
    const runoutDealMs =
      sameHandBoard && curBoardCount > prevBoard.count
        ? getHoldemCommunityDealDurationMs(prevBoard.count, curBoardCount)
        : 0;

    prevBoardCountRef.current = {
      tableId: table.id,
      handId: curHandId,
      count: curBoardCount,
    };

    const winners = holdem?.winners;
    if (!winners || winners.length === 0 || table.status !== 'waiting') return;

    const sweepKey = `${table.id}:${curHandId}:${table.roundsPlayed ?? 0}:${winners
      .map((w) => `${w.seatIndex}-${w.amount}`)
      .join(',')}`;
    if (prevWinSweepKeyRef.current === sweepKey) return;
    prevWinSweepKeyRef.current = sweepKey;

    const launchDelayMs = Math.max(WIN_SWEEP_BASE_DELAY_MS, runoutDealMs + 420);

    const launchTimer = setTimeout(() => {
      flightTimersRef.current.delete(launchTimer);

      const winDesktop: ChipFlightEvent[] = [];
      const winMobile: ChipFlightEvent[] = [];
      let sweepPan = 0;

      winners.forEach((w, idx) => {
        const visualEntry = rotatedSeats.find((r) => r.origIdx === w.seatIndex);
        const visualSlot = visualEntry ? visualEntry.visualSlot : 0;
        const coord = ovalCoords[visualSlot] || {
          leftPct: 50,
          topPct: 87,
          zone: 'bottom' as const,
        };
        sweepPan = coord.zone === 'left' ? -0.35 : coord.zone === 'right' ? 0.35 : 0;

        const chipCount = Math.max(
          8,
          Math.min(12, Math.round(8 + Math.log2(1 + w.amount / Math.max(2, effectiveBigBlind))))
        );
        const id = `win-${curHandId}-${w.seatIndex}-${idx}-${Date.now()}`;

        winDesktop.push({
          id,
          kind: 'win',
          fromLeftPct: 50,
          fromTopPct: 35,
          toLeftPct: coord.leftPct,
          toTopPct: coord.zone === 'bottom' ? coord.topPct - 4 : coord.topPct + 3,
          amount: w.amount,
          chipCount,
        });

        const isHeroSlot = visualSlot === 0;
        const oppSpread =
          !isHeroSlot && rotatedSeats.length > 2
            ? 24 + ((visualSlot - 1) / Math.max(1, rotatedSeats.length - 2)) * 52
            : 50;
        winMobile.push({
          id: `${id}-m`,
          kind: 'win',
          fromLeftPct: 50,
          fromTopPct: 44,
          toLeftPct: isHeroSlot ? 50 : oppSpread,
          toTopPct: isHeroSlot ? 81 : 17,
          amount: w.amount,
          chipCount,
        });
      });

      if (winDesktop.length > 0) {
        soundManager.playPotSweep(sweepPan);
        setDesktopChipFlights((cur) => [...cur, ...winDesktop]);
        setMobileChipFlights((cur) => [...cur, ...winMobile]);

        const ids = new Set(winDesktop.map((f) => f.id));
        const mIds = new Set(winMobile.map((f) => f.id));
        const clearTimer = setTimeout(() => {
          flightTimersRef.current.delete(clearTimer);
          setDesktopChipFlights((cur) => cur.filter((f) => !ids.has(f.id)));
          setMobileChipFlights((cur) => cur.filter((f) => !mIds.has(f.id)));
        }, 2700);
        flightTimersRef.current.add(clearTimer);
      }
    }, launchDelayMs);

    flightTimersRef.current.add(launchTimer);
  }, [
    table.id,
    table.status,
    table.roundsPlayed,
    holdem?.handId,
    holdem?.communityCards?.length,
    holdem?.winners,
    rotatedSeats,
    ovalCoords,
    effectiveBigBlind,
  ]);

  // 3. Player tip chip flight & floating toast badge
  useEffect(() => {
    const tipEv = table.lastTipEvent;
    if (!tipEv || !tipEv.id) return;
    if (lastSeenTipIdRef.current === tipEv.id) return;
    lastSeenTipIdRef.current = tipEv.id;

    const toVisual = rotatedSeats.find((r) => r.origIdx === tipEv.toSeatIndex);
    const fromVisual =
      tipEv.fromSeatIndex >= 0
        ? rotatedSeats.find((r) => r.origIdx === tipEv.fromSeatIndex)
        : rotatedSeats[0];

    const fromCoord = ovalCoords[fromVisual ? fromVisual.visualSlot : 0] || {
      leftPct: 50,
      topPct: 87,
      zone: 'bottom' as const,
    };
    const toCoord = ovalCoords[toVisual ? toVisual.visualSlot : 1] || {
      leftPct: 50,
      topPct: 16,
      zone: 'top' as const,
    };

    const chipCount = tipEv.amount >= 500 ? 6 : tipEv.amount >= 100 ? 5 : tipEv.amount >= 50 ? 4 : 3;
    const flightId = `tip-${tipEv.id}-${Date.now()}`;

    soundManager.playChipSlide(toCoord.zone === 'left' ? -0.35 : toCoord.zone === 'right' ? 0.35 : 0);

    const desktopFlight: ChipFlightEvent = {
      id: flightId,
      kind: 'win',
      fromLeftPct: fromCoord.leftPct,
      fromTopPct: fromCoord.zone === 'bottom' ? fromCoord.topPct - 5 : fromCoord.topPct + 3,
      toLeftPct: toCoord.leftPct,
      toTopPct: toCoord.zone === 'bottom' ? toCoord.topPct - 4 : toCoord.topPct + 3,
      amount: tipEv.amount,
      chipCount,
    };

    const toVisualSlot = toVisual ? toVisual.visualSlot : 1;
    const isToHero = toVisualSlot === 0;
    const toOppSpread =
      !isToHero && rotatedSeats.length > 2
        ? 24 + ((toVisualSlot - 1) / Math.max(1, rotatedSeats.length - 2)) * 52
        : 50;
    const mobileFlight: ChipFlightEvent = {
      id: `${flightId}-m`,
      kind: 'win',
      fromLeftPct: 50,
      fromTopPct: 80,
      toLeftPct: isToHero ? 50 : toOppSpread,
      toTopPct: isToHero ? 80 : 18,
      amount: tipEv.amount,
      chipCount,
    };

    setDesktopChipFlights((cur) => [...cur, desktopFlight]);
    setMobileChipFlights((cur) => [...cur, mobileFlight]);

    const resolvedToName = tipEv.toPlayerId.startsWith('bot_')
      ? getTableBotPersona(table.id, tipEv.toSeatIndex, personaComboOffset, tipEv.toPlayerId).name
      : tipEv.toName;
    const resolvedFromName = tipEv.fromPlayerId === currentUser.id ? 'You' : tipEv.fromName;

    setActiveTipToast({
      id: tipEv.id,
      toSeatIdx: tipEv.toSeatIndex,
      amount: tipEv.amount,
      fromName: resolvedFromName,
      toName: resolvedToName,
    });

    const clearFlightTimer = setTimeout(() => {
      flightTimersRef.current.delete(clearFlightTimer);
      setDesktopChipFlights((cur) => cur.filter((f) => f.id !== flightId));
      setMobileChipFlights((cur) => cur.filter((f) => f.id !== `${flightId}-m`));
    }, 1700);
    flightTimersRef.current.add(clearFlightTimer);

    const clearToastTimer = setTimeout(() => {
      flightTimersRef.current.delete(clearToastTimer);
      setActiveTipToast((cur) => (cur?.id === tipEv.id ? null : cur));
    }, 2800);
    flightTimersRef.current.add(clearToastTimer);
  }, [table.id, table.lastTipEvent, rotatedSeats, ovalCoords, personaComboOffset, currentUser.id]);

  return {
    desktopChipFlights,
    mobileChipFlights,
    potPulseKey,
    activeTipToast,
  };
}
