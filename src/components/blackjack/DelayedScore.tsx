import React, { useState, useEffect, useRef } from 'react';
import type { Table } from '@/store/gameStore';

/**
 * Authentic live casino croupier dealing cadence:
 * Unhurried, tactile 2-pass hole deal + deliberate burn-paused Flop/Turn/River reveals.
 */
export const CARD_DEAL_STEP_SEC = 0.58;
export const CARD_DEAL_STEP_MS = 580;
export const CARD_FLIGHT_SEC = 0.64;
export const CARD_FLIGHT_MS = 640;
export const CARD_LAND_BUFFER_MS = 240;
/** Brief beat so blind chips finish gliding into the pot before hole card 1 deals */
export const HOLE_START_DELAY_SEC = 0.58;
export const HOLE_PASS_GAP_SEC = 0.34;
/** Burn pauses ensure street-closing Call/Bet chips finish sliding into pot before Flop/Turn/River deals */
export const FLOP_BURN_PAUSE_SEC = 0.72;
export const TURN_BURN_PAUSE_SEC = 0.8;
export const RIVER_BURN_PAUSE_SEC = 0.92;
/** End-of-hand showdown dwell & pot-to-winner sweep timing (real-world table viewing cadence) */
export const WIN_SWEEP_BASE_DELAY_MS = 850;
export const SHOWDOWN_DWELL_MIN_MS = 4600;
export const SHOWDOWN_SKIP_UNLOCK_MS = 2300;

/**
 * Exact ms until the last hole card in a 2-pass clockwise Hold'em deal lands on the felt.
 */
export function getHoldemHoleDealDurationMs(dealtPlayerCount: number): number {
  const n = Math.max(1, dealtPlayerCount);
  const lastCardDelaySec =
    HOLE_START_DELAY_SEC +
    n * CARD_DEAL_STEP_SEC +
    HOLE_PASS_GAP_SEC +
    (n - 1) * CARD_DEAL_STEP_SEC;
  return Math.round((lastCardDelaySec + CARD_FLIGHT_SEC) * 1000) + CARD_LAND_BUFFER_MS;
}

/**
 * Exact ms until newly dealt community cards (Flop / Turn / River) finish landing.
 */
export function getHoldemCommunityDealDurationMs(
  prevCount: number,
  nextCount: number
): number {
  if (nextCount <= prevCount) return 0;
  let lastDelaySec = 0;
  for (let slot = prevCount; slot < nextCount; slot++) {
    const slotDelay =
      slot < 3
        ? FLOP_BURN_PAUSE_SEC + slot * CARD_DEAL_STEP_SEC
        : slot === 3
        ? TURN_BURN_PAUSE_SEC
        : RIVER_BURN_PAUSE_SEC;
    if (slotDelay > lastDelaySec) lastDelaySec = slotDelay;
  }
  return Math.round((lastDelaySec + CARD_FLIGHT_SEC) * 1000) + CARD_LAND_BUFFER_MS;
}

/**
 * Gate hook that keeps the Action Panel hidden until all newly dealt Hole Cards,
 * Flop, Turn, or River cards have completely landed on the table.
 * Detects transitions synchronously on render so Action HUD never flashes early.
 */
export function useHoldemDealGate(table: Table | undefined): {
  isDealingAnim: boolean;
  dealingLabel: string;
} {
  const tableId = table?.id ?? '';
  const status = table?.status ?? 'waiting';
  const roundsPlayed = table?.roundsPlayed ?? 0;
  const handId = table?.holdem?.handId ?? 0;
  const communityCount = table?.holdem?.communityCards?.length ?? 0;
  const dealtPlayersCount = (table?.seats || []).filter(
    (s) => s.userId && !s.isSplitHand && (s.hand?.cards?.length ?? 0) > 0
  ).length;

  const prevStateRef = useRef<{
    tableId: string;
    status: string;
    roundsPlayed: number;
    handId: number;
    communityCount: number;
    dealtPlayersCount: number;
  }>({
    tableId,
    status,
    roundsPlayed,
    handId,
    communityCount,
    dealtPlayersCount,
  });

  const [gateState, setGateState] = useState<{
    active: boolean;
    label: string;
    seq: number;
  }>({ active: false, label: '', seq: 0 });

  const prev = prevStateRef.current;
  const isSameTable = prev.tableId === tableId;
  const isNewHoleDeal =
    status === 'playing' &&
    dealtPlayersCount > 0 &&
    (!isSameTable ||
      prev.status !== 'playing' ||
      (handId > 0 && prev.handId !== handId) ||
      (handId === 0 && prev.roundsPlayed !== roundsPlayed) ||
      (prev.dealtPlayersCount === 0 && dealtPlayersCount > 0));

  const isNewCommunityDeal =
    isSameTable &&
    status === 'playing' &&
    !isNewHoleDeal &&
    communityCount > prev.communityCount;

  const pendingSyncLabel = isNewHoleDeal
    ? 'Dealing Hole Cards...'
    : isNewCommunityDeal
    ? communityCount === 3
      ? 'Dealing Flop...'
      : communityCount === 4
      ? 'Dealing Turn...'
      : 'Dealing River...'
    : '';

  useEffect(() => {
    const prevSnap = prevStateRef.current;
    const sameTable = prevSnap.tableId === tableId;

    const newHole =
      status === 'playing' &&
      dealtPlayersCount > 0 &&
      (!sameTable ||
        prevSnap.status !== 'playing' ||
        (handId > 0 && prevSnap.handId !== handId) ||
        (handId === 0 && prevSnap.roundsPlayed !== roundsPlayed) ||
        (prevSnap.dealtPlayersCount === 0 && dealtPlayersCount > 0));

    const newCommunity =
      sameTable &&
      status === 'playing' &&
      !newHole &&
      communityCount > prevSnap.communityCount;

    const prevCommCount = sameTable ? prevSnap.communityCount : 0;

    prevStateRef.current = {
      tableId,
      status,
      roundsPlayed,
      handId,
      communityCount,
      dealtPlayersCount,
    };

    if (status !== 'playing') {
      setGateState((s) => (s.active ? { active: false, label: '', seq: s.seq + 1 } : s));
      return;
    }

    let durationMs = 0;
    let label = '';

    if (newHole) {
      durationMs = getHoldemHoleDealDurationMs(dealtPlayersCount);
      label = 'Dealing Hole Cards...';
    } else if (newCommunity) {
      durationMs = getHoldemCommunityDealDurationMs(prevCommCount, communityCount);
      label =
        communityCount === 3
          ? 'Dealing Flop...'
          : communityCount === 4
          ? 'Dealing Turn...'
          : 'Dealing River...';
    }

    if (durationMs > 0) {
      setGateState((s) => ({ active: true, label, seq: s.seq + 1 }));
      const timer = setTimeout(() => {
        setGateState((s) => ({ ...s, active: false }));
      }, durationMs);
      return () => clearTimeout(timer);
    }
  }, [tableId, status, roundsPlayed, handId, communityCount, dealtPlayersCount]);

  if (status !== 'playing') {
    return { isDealingAnim: false, dealingLabel: '' };
  }

  if (isNewHoleDeal || isNewCommunityDeal) {
    return { isDealingAnim: true, dealingLabel: pendingSyncLabel };
  }

  return {
    isDealingAnim: gateState.active,
    dealingLabel: gateState.label || 'Dealing...',
  };
}

/**
 * Computes the exact sequential dealing order of occupied seats that have cards in this round.
 */
export function computeActiveDealtSeatOrder(
  seats: Array<{ userId: string | null; hand: any; isSplitHand?: boolean }> | undefined,
  turnOrder?: number[]
): number[] {
  if (!Array.isArray(seats) || seats.length === 0) return [];
  const baseOrder =
    Array.isArray(turnOrder) && turnOrder.length === seats.length
      ? turnOrder
      : Array.from({ length: seats.length }, (_, i) => seats.length - 1 - i);

  const ordered: number[] = [];
  const seen = new Set<number>();

  for (const idx of baseOrder) {
    if (seen.has(idx) || idx < 0 || idx >= seats.length) continue;
    seen.add(idx);
    const s = seats[idx];
    if (s && s.userId && s.hand && !s.isSplitHand) {
      ordered.push(idx);
    }
  }

  for (let idx = seats.length - 1; idx >= 0; idx--) {
    if (seen.has(idx)) continue;
    const s = seats[idx];
    if (s && s.userId && s.hand && !s.isSplitHand) {
      ordered.push(idx);
    }
  }

  return ordered;
}

export function getInitialDealTotalMs(activeDealtCount: number): number {
  const n = Math.max(1, activeDealtCount);
  return (2 * n + 1) * CARD_DEAL_STEP_MS + CARD_LAND_BUFFER_MS;
}

export interface DelayedScoreProps {
  score: number;
  cardsLength: number;
  totalSeats: number;
  seatIdx?: number;
  dealRank?: number;
  activeDealtCount?: number;
  isDealer?: boolean;
  tableStatus?: string;
  isSplitHand?: boolean;
  forceInitialDealDelay?: boolean;
}

export const DelayedScore: React.FC<DelayedScoreProps> = ({
  score,
  cardsLength,
  totalSeats,
  seatIdx = 0,
  dealRank,
  activeDealtCount,
  isDealer = false,
  tableStatus = 'playing',
  isSplitHand = false,
  forceInitialDealDelay = false,
}) => {
  const [displayedScore, setDisplayedScore] = useState<number | string>(score);

  useEffect(() => {
    let delay = 0;
    const n = Math.max(1, activeDealtCount ?? totalSeats);
    const rank =
      typeof dealRank === 'number' && dealRank >= 0
        ? dealRank
        : Math.max(0, Math.min(n - 1, totalSeats - 1 - seatIdx));

    if (isSplitHand) {
      delay = cardsLength <= 2 && tableStatus === 'playing' ? 180 : 0;
    } else if (cardsLength <= 2 && (tableStatus === 'playing' || forceInitialDealDelay)) {
      setDisplayedScore('');
      if (isDealer) {
        delay = (2 * n + 1) * CARD_DEAL_STEP_MS + CARD_LAND_BUFFER_MS;
      } else {
        delay = (n + 1 + rank) * CARD_DEAL_STEP_MS + CARD_LAND_BUFFER_MS;
      }
    } else {
      delay = 0;
    }

    const timeout = setTimeout(() => {
      setDisplayedScore(score);
    }, delay);

    return () => clearTimeout(timeout);
  }, [
    score,
    cardsLength,
    seatIdx,
    totalSeats,
    dealRank,
    activeDealtCount,
    isDealer,
    tableStatus,
    isSplitHand,
    forceInitialDealDelay,
  ]);

  return <>{displayedScore !== '' && displayedScore !== 0 ? displayedScore : ''}</>;
};

export function useDealRevealedSeats(
  tableStatus: string | undefined,
  activeDealtOrder: number[],
  holdReveal: boolean = false
): (seatIdx: number, originalSeatIndex?: number) => boolean {
  const [revealedSeats, setRevealedSeats] = useState<Record<number, boolean>>({});
  const [allInitialDealt, setAllInitialDealt] = useState<boolean>(tableStatus !== 'playing');
  const prevStatusRef = React.useRef<string | undefined>(tableStatus);
  const isJustStartingPlay =
    holdReveal || (tableStatus === 'playing' && prevStatusRef.current !== 'playing');

  const orderKey = activeDealtOrder.join(',');

  useEffect(() => {
    if (holdReveal) {
      if (tableStatus === 'playing') {
        setRevealedSeats({});
        setAllInitialDealt(false);
      }
      return;
    }

    if (tableStatus === 'playing' && prevStatusRef.current !== 'playing') {
      prevStatusRef.current = 'playing';
      setRevealedSeats({});
      setAllInitialDealt(false);

      const timers: ReturnType<typeof setTimeout>[] = [];
      const order = activeDealtOrder.length > 0 ? activeDealtOrder : [0];
      const n = order.length;

      order.forEach((sIdx, rank) => {
        const delay = (n + 1 + rank) * CARD_DEAL_STEP_MS + CARD_LAND_BUFFER_MS;
        const timer = setTimeout(() => {
          setRevealedSeats((prev) => ({ ...prev, [sIdx]: true }));
        }, delay);
        timers.push(timer);
      });

      const fullDealTimer = setTimeout(() => {
        setAllInitialDealt(true);
      }, getInitialDealTotalMs(n));
      timers.push(fullDealTimer);

      return () => {
        timers.forEach(clearTimeout);
      };
    }

    if (tableStatus !== 'playing') {
      prevStatusRef.current = tableStatus;
      setAllInitialDealt(true);
    }
  }, [tableStatus, orderKey, holdReveal]);

  return (seatIdx: number, originalSeatIndex?: number) => {
    if (holdReveal) return false;
    if (tableStatus !== 'playing') return true;
    if (isJustStartingPlay) return false;
    const lookupIdx = originalSeatIndex !== undefined ? originalSeatIndex : seatIdx;
    return allInitialDealt && Boolean(revealedSeats[lookupIdx] || allInitialDealt);
  };
}
