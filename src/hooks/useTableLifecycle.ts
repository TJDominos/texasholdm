import { useEffect, useMemo, useRef, useState } from 'react';
import { soundManager } from '@/lib/sounds';
import { isRandseedRoomConnected } from '@/lib/randseedRuntime';
import { getTableBotPersona } from '@/utils/tablePersonas';
import type { Table, User } from '@/store/gameStore';
import {
  SHOWDOWN_DWELL_MIN_MS,
  SHOWDOWN_SKIP_UNLOCK_MS,
  WIN_SWEEP_BASE_DELAY_MS,
  getHoldemCommunityDealDurationMs,
} from '@/components/blackjack/DelayedScore';
import {
  useUIStore,
  selectActionCountdown,
  selectDealCountdown,
  selectConfirmAction,
  selectPersonaComboOffset,
} from '@/store/uiStore';

export const DEFAULT_DEAL_TIMEOUT_SEC = 10;

export interface ShowdownDwellState {
  key: string;
  durationMs: number;
  winnerSummary: string;
  isMyWin: boolean;
  canSkip: boolean;
}

export interface UseTableLifecycleParams {
  table: Table | undefined;
  currentUser: User | null;
  mySeats: number[];
  isTournament: boolean;
  disconnectedPlayerIds?: string[];
  autoDeal?: boolean;
  canAutoDealBalance?: boolean;
  isDealing: boolean;
  hasBlockingModal?: boolean;
  isRoomInteractive?: boolean;
  isDealingAnim: boolean;
  onAutoDeal: () => void;
  onDealTimeout: (tableId: string, seatIndices: number[]) => void;
}

export function useTableLifecycle({
  table,
  currentUser,
  mySeats,
  isTournament,
  disconnectedPlayerIds = [],
  autoDeal = false,
  canAutoDealBalance = true,
  isDealing,
  hasBlockingModal = false,
  isRoomInteractive = true,
  isDealingAnim,
  onAutoDeal,
  onDealTimeout,
}: UseTableLifecycleParams) {
  const uiStore = useUIStore();
  const actionCountdown = useUIStore(selectActionCountdown);
  const setActionCountdown = uiStore.setActionCountdown;
  const dealCountdown = useUIStore(selectDealCountdown);
  const setDealCountdown = uiStore.setDealCountdown;
  const confirmAction = useUIStore(selectConfirmAction);
  const setRecentWinAmount = uiStore.setRecentWinAmount;
  const personaComboOffset = useUIStore(selectPersonaComboOffset);

  const [showdownDwell, setShowdownDwell] = useState<ShowdownDwellState | null>(null);
  const prevStatusRef = useRef<string | undefined>(undefined);
  const prevRoundsRef = useRef<number | undefined>(undefined);
  const prevBoardCountRef = useRef<number>(0);
  const prevTurnBellKeyRef = useRef<string>('');
  const winClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const winAudioTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showdownDwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showdownSkipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onAutoDealRef = useRef(onAutoDeal);
  const onDealTimeoutRef = useRef(onDealTimeout);
  onAutoDealRef.current = onAutoDeal;
  onDealTimeoutRef.current = onDealTimeout;

  const activeSeatIndex = table?.status === 'playing' ? table.currentTurnIndex : -1;
  const activeTurnSeat =
    activeSeatIndex >= 0 && table ? table.seats[activeSeatIndex] : undefined;
  const isMyTurn = Boolean(
    table &&
      currentUser &&
      table.status === 'playing' &&
      activeTurnSeat &&
      activeTurnSeat.userId === currentUser.id
  );
  const turnKey = table
    ? `${table.id}:${table.status}:${table.currentTurnIndex ?? -1}:${table.holdem?.street ?? ''}:${table.holdem?.pot ?? 0}:${table.holdem?.actedThisStreet?.length ?? 0}`
    : '';

  // Reset timers when switching tables or unmounting
  useEffect(() => {
    setShowdownDwell(null);
    return () => {
      if (winClearTimerRef.current) clearTimeout(winClearTimerRef.current);
      if (winAudioTimerRef.current) clearTimeout(winAudioTimerRef.current);
      if (showdownDwellTimerRef.current) clearTimeout(showdownDwellTimerRef.current);
      if (showdownSkipTimerRef.current) clearTimeout(showdownSkipTimerRef.current);
    };
  }, [table?.id]);

  // 1. Round settlement -> runout-synced showdown viewing dwell, win banner, & audio
  useEffect(() => {
    if (!table) return;
    const curBoardCount = table.holdem?.communityCards?.length ?? 0;
    const settledNow =
      table.status === 'waiting' &&
      (prevStatusRef.current === 'playing' ||
        (prevRoundsRef.current !== undefined &&
          (table.roundsPlayed || 0) > prevRoundsRef.current));

    if (table.status === 'playing') {
      if (showdownDwellTimerRef.current) clearTimeout(showdownDwellTimerRef.current);
      if (showdownSkipTimerRef.current) clearTimeout(showdownSkipTimerRef.current);
      if (winAudioTimerRef.current) clearTimeout(winAudioTimerRef.current);
      setShowdownDwell(null);
    }

    if (settledNow) {
      const runoutMs =
        curBoardCount > prevBoardCountRef.current
          ? getHoldemCommunityDealDurationMs(prevBoardCountRef.current, curBoardCount)
          : 0;
      const dwellMs = Math.max(SHOWDOWN_DWELL_MIN_MS, runoutMs + 3600);
      const skipUnlockMs = Math.max(SHOWDOWN_SKIP_UNLOCK_MS, runoutMs + 1900);
      const audioDelayMs = Math.max(WIN_SWEEP_BASE_DELAY_MS, runoutMs + 380);

      const winners = table.holdem?.winners || [];
      const winningSeats = winners.map((w) => w.seatIndex);
      const myWon = winners.some((w) => w.playerId === currentUser?.id);
      const myWonAmount = winners
        .filter((w) => w.playerId === currentUser?.id)
        .reduce((sum, w) => sum + w.amount, 0);

      const primaryWinner = winners[0];
      let winnerSummary = 'Showdown · Reviewing Hand';
      if (primaryWinner) {
        const winnerName =
          primaryWinner.playerId === currentUser?.id
            ? 'You'
            : primaryWinner.playerId.startsWith('bot_')
            ? getTableBotPersona(
                table.id,
                primaryWinner.seatIndex,
                personaComboOffset,
                primaryWinner.playerId
              ).name
            : table.seats[primaryWinner.seatIndex]?.name || 'Winner';
        const handSuffix = primaryWinner.handName ? ` · ${primaryWinner.handName}` : '';
        winnerSummary = `${winnerName} won +${primaryWinner.amount.toLocaleString()}${handSuffix}`;
      }

      const dwellKey = `${table.id}:${table.roundsPlayed ?? 0}:${Date.now()}`;
      setShowdownDwell({
        key: dwellKey,
        canSkip: false,
        durationMs: dwellMs,
        winnerSummary,
        isMyWin: myWon,
      });

      if (showdownSkipTimerRef.current) clearTimeout(showdownSkipTimerRef.current);
      showdownSkipTimerRef.current = setTimeout(() => {
        setShowdownDwell((cur) =>
          cur && cur.key === dwellKey ? { ...cur, canSkip: true } : cur
        );
      }, skipUnlockMs);

      if (showdownDwellTimerRef.current) clearTimeout(showdownDwellTimerRef.current);
      showdownDwellTimerRef.current = setTimeout(() => {
        setShowdownDwell((cur) => (cur && cur.key === dwellKey ? null : cur));
      }, dwellMs);

      if (winningSeats.length > 0) {
        setRecentWinAmount({
          amount: myWonAmount,
          won: myWon,
          seats: winningSeats,
        });
        if (winClearTimerRef.current) clearTimeout(winClearTimerRef.current);
        winClearTimerRef.current = setTimeout(() => {
          setRecentWinAmount(null);
        }, dwellMs + 600);
      }

      if (winAudioTimerRef.current) clearTimeout(winAudioTimerRef.current);
      winAudioTimerRef.current = setTimeout(() => {
        if (myWon) {
          soundManager.playWin(0);
        } else if (mySeats.length > 0) {
          soundManager.playLose(0);
        }
      }, audioDelayMs);
    }

    prevStatusRef.current = table.status;
    prevRoundsRef.current = table.roundsPlayed;
    prevBoardCountRef.current = curBoardCount;
  }, [
    table?.id,
    table?.status,
    table?.roundsPlayed,
    table?.holdem?.communityCards?.length,
    table?.holdem?.winners,
    table?.seats,
    currentUser?.id,
    personaComboOffset,
    mySeats.length,
    setRecentWinAmount,
  ]);

  const isShowdownDwellActive = Boolean(showdownDwell && table?.status === 'waiting');

  // 2. Action turn countdown (strictly >= 0) & turn bell
  useEffect(() => {
    if (table?.status === 'playing' && table.currentTurnIndex >= 0 && !isDealingAnim) {
      setActionCountdown(Math.max(5, table.settings.actionTimeLimit || 20));
    } else {
      setActionCountdown(null);
    }
  }, [
    turnKey,
    isDealingAnim,
    table?.status,
    table?.currentTurnIndex,
    table?.settings.actionTimeLimit,
    setActionCountdown,
  ]);

  useEffect(() => {
    if (isDealingAnim || actionCountdown === null || actionCountdown <= 0) return;
    if (isMyTurn && actionCountdown <= 5) {
      soundManager.playTick(0);
    }
    const nextValue = Math.max(0, actionCountdown - 1);
    const timer = setTimeout(() => setActionCountdown(nextValue), 1000);
    return () => clearTimeout(timer);
  }, [isDealingAnim, actionCountdown, isMyTurn, setActionCountdown]);

  useEffect(() => {
    if (!table || !currentUser || isDealingAnim) return;
    if (isMyTurn) {
      if (prevTurnBellKeyRef.current !== turnKey) {
        soundManager.playBell(0);
        prevTurnBellKeyRef.current = turnKey;
      }
    } else {
      prevTurnBellKeyRef.current = '';
    }
  }, [turnKey, isDealingAnim, isMyTurn, table, currentUser]);

  // 3. Deal countdown (strictly non-negative: NEVER reaches -1!)
  const mySeatReadyKey = useMemo(
    () =>
      mySeats
        .map((idx) => `${idx}:${table?.seats[idx]?.isReady ? '1' : '0'}`)
        .join(','),
    [mySeats, table?.seats]
  );

  const humanSeatedCount = useMemo(
    () =>
      (table?.seats || []).filter(
        (s) => s.userId !== null && !s.userId.startsWith('bot_')
      ).length,
    [table?.seats]
  );
  const minTournamentPlayers = Math.max(2, table?.settings?.tournament?.minSeats || 2);

  const isWaitingForMyDeal = Boolean(
    table &&
      currentUser &&
      table.status === 'waiting' &&
      !isShowdownDwellActive &&
      mySeats.length > 0 &&
      mySeats.some((idx) => !table.seats[idx]?.isReady) &&
      (!isTournament || humanSeatedCount >= minTournamentPlayers)
  );

  const dealWaitKey = `${table?.id || ''}:${table?.status || ''}:${table?.roundsPlayed ?? 0}:${isShowdownDwellActive ? 'dwell' : 'ready'}:${mySeatReadyKey}:${isTournament ? (humanSeatedCount >= minTournamentPlayers ? 'ready' : 'wait') : 'reg'}`;

  useEffect(() => {
    if (isWaitingForMyDeal) {
      setDealCountdown(DEFAULT_DEAL_TIMEOUT_SEC);
    } else {
      setDealCountdown(null);
    }
  }, [dealWaitKey, isWaitingForMyDeal, setDealCountdown]);

  const mySeatsKey = mySeats.join(',');
  const hasDisconnectedPlayerOnTable = Boolean(
    table?.seats.some((s) => s.userId && disconnectedPlayerIds.includes(s.userId))
  );

  useEffect(() => {
    if (!table || !currentUser) return;
    if (!isWaitingForMyDeal || dealCountdown === null) return;

    // Terminate cleanly at 0 BEFORE any pause guards so countdown can NEVER reach -1.
    if (dealCountdown <= 0) {
      setDealCountdown(null);
      const isPaused =
        isDealing ||
        !isRoomInteractive ||
        hasBlockingModal ||
        confirmAction !== null ||
        (!isTournament && (!isRandseedRoomConnected() || hasDisconnectedPlayerOnTable));
      if (!isPaused && mySeats.length > 0) {
        onDealTimeoutRef.current(table.id, mySeats);
      }
      return;
    }

    if (confirmAction !== null || hasBlockingModal || isDealing || !isRoomInteractive) return;
    if (!isTournament && (!isRandseedRoomConnected() || hasDisconnectedPlayerOnTable)) return;

    if (dealCountdown <= 5) {
      soundManager.playTick(0);
    }

    const nextValue = Math.max(0, dealCountdown - 1);
    const timer = setTimeout(() => {
      setDealCountdown(nextValue);
    }, 1000);
    return () => clearTimeout(timer);
  }, [
    dealCountdown,
    isWaitingForMyDeal,
    isTournament,
    table?.id,
    table?.status,
    currentUser?.id,
    mySeatsKey,
    confirmAction,
    hasBlockingModal,
    isDealing,
    isRoomInteractive,
    hasDisconnectedPlayerOnTable,
    setDealCountdown,
  ]);

  // 4. Auto-deal scheduler (regular tables when Auto mode is active)
  const placeBetsGuard = table?.actionGuards?.placeBets ?? null;
  useEffect(() => {
    if (isTournament || !table || !currentUser) return;
    if (
      !autoDeal ||
      !canAutoDealBalance ||
      !isRoomInteractive ||
      !placeBetsGuard ||
      isShowdownDwellActive ||
      !isWaitingForMyDeal ||
      confirmAction !== null ||
      hasBlockingModal ||
      isDealing
    ) {
      return;
    }
    if (!isRandseedRoomConnected() || hasDisconnectedPlayerOnTable) return;

    const timer = setTimeout(() => {
      onAutoDealRef.current();
    }, 2000);
    return () => clearTimeout(timer);
  }, [
    isTournament,
    autoDeal,
    canAutoDealBalance,
    isRoomInteractive,
    placeBetsGuard,
    isShowdownDwellActive,
    isWaitingForMyDeal,
    confirmAction,
    hasBlockingModal,
    isDealing,
    hasDisconnectedPlayerOnTable,
    table?.id,
    table?.status,
    table?.roundsPlayed,
    mySeatsKey,
    currentUser?.id,
  ]);

  return {
    actionCountdown,
    dealCountdown,
    setDealCountdown,
    showdownDwell,
    setShowdownDwell,
    isShowdownDwellActive,
    activeSeatIndex,
    activeTurnSeat,
    isMyTurn,
    turnKey,
    isWaitingForMyDeal,
  };
}
