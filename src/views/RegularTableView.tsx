import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  useGameStore,
  isPrivateSessionRegularTable,
} from '@/store/gameStore';
import {
  useUIStore,
  selectAutoDeal,
  selectShowHistory,
  selectShowRules,
  selectIsMuted,
  selectShakeSeats,
  selectIsTablePlayersOpen,
  selectConfirmAction,
  selectActionCountdown,
  selectDealCountdown,
} from '@/store/uiStore';
import {
  LogOut,
  Volume2,
  VolumeX,
  Menu,
  ShieldCheck,
  History,
  Users,
  Landmark,
  Coins,
  Loader2,
  X,
  Plus,
  User,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { soundManager } from '@/lib/sounds';
import { isRandseedRoomConnected, setRandseedMuted } from '@/lib/randseedRuntime';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { HoldemTableFelt } from '@/components/blackjack/HoldemTableFelt';
import { CoinBalanceDropdown } from '@/components/blackjack/CoinBalanceDropdown';
import { DealControlHUD } from '@/components/blackjack/DealControlHUD';
import { ActiveTurnHUD } from '@/components/blackjack/ActiveTurnHUD';
import { WinAnimation } from '@/components/blackjack/WinAnimation';
import { ConfirmModal } from '@/components/blackjack/ConfirmModal';
import { TablePlayersSidebar } from '@/components/blackjack/TablePlayersSidebar';
import { RankWidget } from '@/components/blackjack/RankWidget';
import {
  PrivateBuyInModal,
  PrivateHostBankrollModal,
} from '@/components/blackjack/PrivateTableFinanceModals';
import { RulesModal } from './RulesModal';

const STREET_LABELS: Record<string, string> = {
  preflop: 'Pre-Flop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
  showdown: 'Showdown',
  waiting: 'Waiting',
};

export function RegularTableView({
  onNavigate,
  onToggleSidebar,
}: {
  onNavigate: (
    view: 'lobby' | 'create' | 'table' | 'host_table' | 'manage_tables'
  ) => boolean | void;
  onToggleSidebar?: () => void;
  isSidebarOpen?: boolean;
}) {
  const {
    tables,
    activeTableId,
    currentUser,
    disconnectedPlayerIds,
    leaveTable,
    joinTable,
    buyInTableChips,
    depositLiquidity,
    withdrawLiquidity,
    closeTable,
    startGame,
    gameRecords: allGameRecords,
    refillGameCoins,
  } = useGameStore();

  const uiStore = useUIStore();
  const autoDeal = useUIStore(selectAutoDeal);
  const setAutoDeal = uiStore.setAutoDeal;
  const showHistory = useUIStore(selectShowHistory);
  const setShowHistory = uiStore.setShowHistory;
  const showRules = useUIStore(selectShowRules);
  const setShowRules = uiStore.setShowRules;
  const isMuted = useUIStore(selectIsMuted);
  const setIsMuted = uiStore.setIsMuted;
  const shakeSeats = useUIStore(selectShakeSeats);
  const setShakeSeats = uiStore.setShakeSeats;
  const isTablePlayersOpen = useUIStore(selectIsTablePlayersOpen);
  const setIsTablePlayersOpen = uiStore.setIsTablePlayersOpen;
  const confirmAction = useUIStore(selectConfirmAction);
  const setConfirmAction = uiStore.setConfirmAction;
  const actionCountdown = useUIStore(selectActionCountdown);
  const setActionCountdown = uiStore.setActionCountdown;
  const dealCountdown = useUIStore(selectDealCountdown);
  const setDealCountdown = uiStore.setDealCountdown;
  const setRecentWinAmount = uiStore.setRecentWinAmount;

  const [buyInModalState, setBuyInModalState] = useState<{
    mode: 'sit' | 'topup';
    seatIndex?: number;
  } | null>(null);
  const [showHostBankrollModal, setShowHostBankrollModal] = useState(false);
  const [showMyStats, setShowMyStats] = useState(false);
  const [pendingSeatIndex, setPendingSeatIndex] = useState<number | null>(null);
  const [isDealing, setIsDealing] = useState(false);

  const seatsContainerRef = useRef<HTMLDivElement>(null);
  const seatActionInFlightRef = useRef(false);
  const dealingRef = useRef(false);
  const prevStatusRef = useRef<string | undefined>(undefined);
  const prevRoundsRef = useRef<number | undefined>(undefined);
  const winClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevTurnBellKeyRef = useRef<string>('');

  const table = tables[activeTableId || ''];

  const mySeats = useMemo(
    () =>
      table?.seats
        .map((s, i) => (s.userId === currentUser?.id && !s.isSplitHand ? i : -1))
        .filter((i) => i >= 0) || [],
    [table?.seats, currentUser?.id]
  );

  const gameRecords = useMemo(() => {
    if (!table) return [];
    return allGameRecords.filter((r) => r.tableId === table.id);
  }, [allGameRecords, table?.id]);

  // Sync sound manager mute state
  useEffect(() => {
    soundManager.setMuted(isMuted);
  }, [isMuted]);

  // Trigger win/lose celebration & sound when a hand settles
  useEffect(() => {
    if (!table) return;
    const settledNow =
      table.status === 'waiting' &&
      (prevStatusRef.current === 'playing' ||
        (prevRoundsRef.current !== undefined &&
          (table.roundsPlayed || 0) > prevRoundsRef.current));

    if (settledNow) {
      const winners = table.holdem?.winners || [];
      const winningSeats = winners.map((w) => w.seatIndex);
      const myWon = winners.some((w) => w.playerId === currentUser?.id);
      const myWonAmount = winners
        .filter((w) => w.playerId === currentUser?.id)
        .reduce((sum, w) => sum + w.amount, 0);

      if (winningSeats.length > 0) {
        setRecentWinAmount({
          amount: myWonAmount,
          won: myWon,
          seats: winningSeats,
        });
        if (winClearTimerRef.current) clearTimeout(winClearTimerRef.current);
        winClearTimerRef.current = setTimeout(() => {
          setRecentWinAmount(null);
        }, 4200);
      }

      if (myWon) {
        soundManager.playWin(0);
      } else if (mySeats.length > 0) {
        soundManager.playLose(0);
      }
    }

    prevStatusRef.current = table.status;
    prevRoundsRef.current = table.roundsPlayed;
  }, [
    table?.status,
    table?.roundsPlayed,
    table?.holdem?.winners,
    currentUser?.id,
    mySeats.length,
    setRecentWinAmount,
  ]);

  // Action turn countdown timer
  const turnKey = `${table?.id || ''}:${table?.status || ''}:${table?.currentTurnIndex ?? -1}:${table?.holdem?.street || ''}:${table?.holdem?.pot ?? 0}:${table?.holdem?.actedThisStreet?.length ?? 0}`;

  useEffect(() => {
    if (table?.status === 'playing' && table.currentTurnIndex >= 0) {
      setActionCountdown(table.settings.actionTimeLimit || 20);
    } else {
      setActionCountdown(null);
    }
  }, [turnKey, table?.status, table?.currentTurnIndex, table?.settings.actionTimeLimit, setActionCountdown]);

  useEffect(() => {
    if (actionCountdown === null || actionCountdown <= 0) return;
    const isTurn =
      table?.status === 'playing' &&
      table.currentTurnIndex >= 0 &&
      table.seats[table.currentTurnIndex]?.userId === currentUser?.id;
    if (isTurn && actionCountdown <= 5) {
      soundManager.playTick(0);
    }
    const timer = setTimeout(() => setActionCountdown(actionCountdown - 1), 1000);
    return () => clearTimeout(timer);
  }, [actionCountdown, table?.status, table?.currentTurnIndex, table?.seats, currentUser?.id, setActionCountdown]);

  // Play subtle bell when it becomes the user's turn
  useEffect(() => {
    if (!table || !currentUser) return;
    const isTurn =
      table.status === 'playing' &&
      table.currentTurnIndex >= 0 &&
      table.seats[table.currentTurnIndex]?.userId === currentUser.id;
    if (isTurn) {
      if (prevTurnBellKeyRef.current !== turnKey) {
        soundManager.playBell(0);
        prevTurnBellKeyRef.current = turnKey;
      }
    } else {
      prevTurnBellKeyRef.current = '';
    }
  }, [turnKey, table, currentUser]);

  // Auto-deal timer when Auto mode is toggled on
  useEffect(() => {
    if (!table || !currentUser) return;
    if (!autoDeal || table.status !== 'waiting' || mySeats.length === 0 || confirmAction !== null) {
      setDealCountdown(null);
      return;
    }

    const isPrivate = isPrivateSessionRegularTable(table);
    const bal = isPrivate
      ? table.userBalances?.[currentUser.id]?.balance ?? 0
      : table.userBalances?.[currentUser.id]?.balance ?? currentUser.balance;
    if (bal < 1) {
      setDealCountdown(null);
      return;
    }

    const hasGraceWait =
      !isRandseedRoomConnected() ||
      table.seats.some((s) => s.userId && disconnectedPlayerIds.includes(s.userId));
    if (hasGraceWait) return;

    const timer = setTimeout(() => {
      if (!dealingRef.current) {
        void handleStartGame();
      }
    }, 3200);
    return () => clearTimeout(timer);
  }, [
    autoDeal,
    table?.status,
    table?.roundsPlayed,
    mySeats.length,
    confirmAction,
    disconnectedPlayerIds,
    currentUser?.id,
    currentUser?.balance,
  ]);

  if (!table || !currentUser) {
    return (
      <div className="w-full flex-1 flex items-center justify-center bg-[#060912]">
        <Loader2 className="w-8 h-8 animate-spin text-[#d8b36a]" />
      </div>
    );
  }

  const isPrivateSession = isPrivateSessionRegularTable(table);
  const isHostOfThisTable = table.houseId === currentUser.id;
  const bigBlind = Math.max(2, table.holdem?.bigBlind || table.settings.minBet || 10);
  const smallBlind = Math.max(1, Math.floor(bigBlind / 2));

  const myUserBal = isPrivateSession
    ? Math.floor(table.userBalances?.[currentUser.id]?.balance ?? 0)
    : Math.floor(table.userBalances?.[currentUser.id]?.balance ?? currentUser.balance);

  const activeSeatIndex = table.currentTurnIndex;
  const isMyTurn =
    table.status === 'playing' &&
    activeSeatIndex >= 0 &&
    table.seats[activeSeatIndex]?.userId === currentUser.id;

  const activeTurnSeat =
    table.status === 'playing' && activeSeatIndex >= 0
      ? table.seats[activeSeatIndex]
      : null;

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundManager.setMuted(next);
    setRandseedMuted(next).catch(() => {});
  };

  const handleSeatClick = async (seatIndex: number) => {
    if (seatActionInFlightRef.current || dealingRef.current || pendingSeatIndex !== null) return;
    if (table.status !== 'waiting') {
      setConfirmAction({
        title: 'Hand in Progress',
        message: 'Please wait for the current Hold\'em hand to finish before changing seats.',
        confirmText: 'OK',
        onConfirm: () => {},
      });
      return;
    }

    const seat = table.seats[seatIndex];
    if (!seat) return;
    if (seat.userId !== null && seat.userId !== currentUser.id) return;

    // For private PIN tables, prompt for buy-in when sitting with 0 table chips
    if (isPrivateSession && seat.userId === null && myUserBal <= 0) {
      soundManager.playClick(0);
      setBuyInModalState({ mode: 'sit', seatIndex });
      return;
    }

    // In Texas Hold'em, 1 seat per player per table
    if (seat.userId === null && mySeats.length > 0) {
      setConfirmAction({
        title: 'Already Seated',
        message: 'In Texas Hold\'em you can hold one seat at a time. Click your current seat to stand up before moving.',
        confirmText: 'OK',
        onConfirm: () => {},
      });
      return;
    }

    seatActionInFlightRef.current = true;
    setPendingSeatIndex(seatIndex);
    soundManager.playClick(0);

    try {
      const res =
        seat.userId === null
          ? await joinTable(table.id, seatIndex, 'Gcoin')
          : await leaveTable(table.id, seatIndex);
      if (res && !res.ok) {
        setConfirmAction({
          title: seat.userId === null ? 'Cannot Join Seat' : 'Cannot Stand Up',
          message: res.error || 'Unable to update seat right now.',
          confirmText: 'OK',
          onConfirm: () => {},
        });
      }
    } finally {
      seatActionInFlightRef.current = false;
      setPendingSeatIndex(null);
    }
  };

  const handleStartGame = async () => {
    if (dealingRef.current || seatActionInFlightRef.current) return;
    if (table.status !== 'waiting') return;

    soundManager.playChip();
    setRecentWinAmount(null);

    if (mySeats.length === 0) {
      setShakeSeats(true);
      setTimeout(() => setShakeSeats(false), 500);
      return;
    }

    if (myUserBal < 1) {
      if (isPrivateSession) {
        setBuyInModalState({ mode: 'topup' });
      } else {
        setConfirmAction({
          title: 'Free 5,000 Game Coins Refill',
          message: 'Your stack is empty! Claim a free 5,000 Game Coins refill to deal the next hand.',
          confirmText: 'Claim 5,000 Coins',
          onConfirm: async () => {
            await refillGameCoins(table.id);
          },
        });
      }
      return;
    }

    try {
      dealingRef.current = true;
      setIsDealing(true);
      await startGame(table.id);
    } finally {
      dealingRef.current = false;
      setIsDealing(false);
    }
  };

  return (
    <div className="w-full flex-1 min-h-0 flex flex-col bg-[#060912] text-slate-100 select-none overflow-hidden relative">
      {/* TOP TABLE BAR */}
      <header className="w-full h-14 sm:h-[60px] shrink-0 bg-[#0a1020]/95 backdrop-blur-md border-b border-[#d8b36a]/20 px-3 sm:px-4 flex items-center justify-between gap-2 z-40">
        {/* Left: Lobby Exit, Tables Drawer, Table Name & Blinds */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('lobby')}
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition-colors shrink-0 cursor-pointer"
            title="Back to Lobby"
          >
            <LogOut className="w-4 h-4 scale-x-[-1]" />
          </button>

          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-300 hover:text-[#f0d89e] transition-colors shrink-0 cursor-pointer"
              title="Switch Tables"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}

          <div className="min-w-0 pl-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#f5e6c8] truncate">
                {table.name}
              </h1>
            </div>
            <div className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
              NL Hold&apos;em · Blinds {smallBlind.toLocaleString()}/{bigBlind.toLocaleString()}
              {table.roundsPlayed > 0 ? ` · Hand #${table.roundsPlayed}` : ''}
            </div>
          </div>
        </div>

        {/* Right: Stack, Private Controls, Utilities */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Interactive Player Stack / Coin Balance Dropdown */}
          <CoinBalanceDropdown
            id="balance-container"
            displayBalance={myUserBal}
            tableId={table.id}
            stackSubtitle={isPrivateSession ? 'Table Chips' : undefined}
            onPrivateTopUp={
              isPrivateSession ? () => setBuyInModalState({ mode: 'topup' }) : undefined
            }
          />

          {isPrivateSession && isHostOfThisTable && (
            <button
              type="button"
              onClick={() => setShowHostBankrollModal(true)}
              className="h-10 px-2.5 sm:px-3 rounded-xl bg-[#d8b36a]/15 hover:bg-[#d8b36a]/25 border border-[#d8b36a]/40 text-[#f0d89e] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              title="Manage Host Bankroll"
            >
              <Landmark className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline">Bankroll</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsTablePlayersOpen(true)}
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
            title="Play Board & Standings"
          >
            <Users className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowHistory(true)}
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
            title="Hand History"
          >
            <History className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowRules(true)}
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-300 hover:text-[#f0d89e] transition-colors cursor-pointer shrink-0"
            title="Hold'em Rules & Hand Rankings"
          >
            <ShieldCheck className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowMyStats(true)}
            className="hidden sm:flex w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 items-center justify-center text-slate-300 hover:text-[#f0d89e] transition-colors cursor-pointer shrink-0"
            title="My Career Stats"
          >
            <User className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
            title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* MAIN POKER TABLE FELT */}
      <HoldemTableFelt
        table={table}
        currentUser={currentUser}
        isPrivateSession={isPrivateSession}
        isTournament={false}
        effectiveBigBlind={bigBlind}
        actionCountdown={actionCountdown}
        dealCountdown={dealCountdown}
        shakeSeats={shakeSeats}
        pendingSeatIndex={pendingSeatIndex}
        onSeatClick={handleSeatClick}
        seatsContainerRef={seatsContainerRef}
      />

      {/* PINNED BOTTOM POKER ACTION DOCK */}
      <div className="w-full shrink-0 bg-[#080d1a]/95 backdrop-blur-md border-t border-[#d8b36a]/20 px-3 sm:px-4 py-2.5 sm:py-3 z-30">
        {table.status === 'playing' ? (
          isMyTurn ? (
            <ActiveTurnHUD tableId={table.id} activeSeatIndex={activeSeatIndex} />
          ) : (
            <div className="max-w-[560px] mx-auto flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#0d1629] border border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#d8b36a] animate-pulse shrink-0" />
                <span className="text-xs sm:text-sm font-semibold text-slate-200 truncate">
                  {activeTurnSeat
                    ? `Waiting on ${
                        activeTurnSeat.name ||
                        (activeTurnSeat.userId === 'bot_dealer' ? 'Pro Bot' : 'Player')
                      }...`
                    : `${STREET_LABELS[table.holdem?.street || 'playing'] || 'Dealing'}...`}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono text-[#f0d89e] tabular-nums shrink-0">
                <Coins className="w-3.5 h-3.5 text-[#d8b36a]" />
                <span>Pot {(table.holdem?.pot || 0).toLocaleString()}</span>
              </div>
            </div>
          )
        ) : (
          <DealControlHUD
            table={table}
            mySeats={mySeats}
            onDeal={handleStartGame}
            isDealing={isDealing}
            dealCountdown={dealCountdown}
            isTournament={false}
            autoDeal={autoDeal}
            onAutoDealToggle={() => setAutoDeal(!autoDeal)}
            className="w-full flex flex-col items-center"
          />
        )}
      </div>

      {/* FLOATING COIN WIN CELEBRATION */}
      <WinAnimation />

      {/* HAND HISTORY MODAL */}
      <AnimatePresence>
        {showHistory && (
          <div
            className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowHistory(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="w-full max-w-md bg-[#0d1424] border border-[#d8b36a]/30 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#080d18]">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-[#d8b36a]" />
                  <h3 className="text-base font-bold text-white">Hand History</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHistory(false)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="overflow-y-auto p-4 space-y-2.5 hide-scrollbar">
                {gameRecords.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No hands played at this table yet.
                  </div>
                ) : (
                  gameRecords.slice(0, 30).map((rec) => {
                    const mySeatRes = rec.seatResults?.find(
                      (s) => s.userId === currentUser.id
                    );
                    const net = mySeatRes?.net ?? rec.amountWon ?? 0;
                    return (
                      <div
                        key={rec.id}
                        className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-200 truncate">
                            {mySeatRes?.handRankLabel || mySeatRes?.action || rec.result}
                          </span>
                          <span
                            className={cn(
                              'font-mono font-bold tabular-nums',
                              net > 0
                                ? 'text-emerald-400'
                                : net < 0
                                ? 'text-rose-400'
                                : 'text-slate-300'
                            )}
                          >
                            {net > 0 ? '+' : ''}
                            {net.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                          <span>Committed: {(mySeatRes?.bet || 0).toLocaleString()}</span>
                          <span>
                            {new Date(rec.timestamp || Date.now()).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* RULES MODAL */}
      <AnimatePresence>
        {showRules && (
          <RulesModal
            onClose={() => setShowRules(false)}
            winningRule={table.settings.winningRule}
            settings={table.settings}
          />
        )}
      </AnimatePresence>

      {/* PLAY BOARD SIDEBAR */}
      <TablePlayersSidebar
        isOpen={isTablePlayersOpen}
        onClose={() => setIsTablePlayersOpen(false)}
        table={table}
        gameRecords={gameRecords}
      />

      {/* CAREER STATS DRAWER */}
      <RankWidget
        externalOpen={showMyStats}
        onExternalClose={() => setShowMyStats(false)}
        hideFloatingTrigger
      />

      {/* PRIVATE TABLE BUY-IN MODAL */}
      {buyInModalState && isPrivateSession && (
        <PrivateBuyInModal
          table={table}
          walletBalance={currentUser.balance}
          currentTableChips={myUserBal}
          mode={buyInModalState.mode}
          onConfirm={async (amount) => {
            const res = await buyInTableChips(table.id, amount);
            if (res.ok && buyInModalState.mode === 'sit' && buyInModalState.seatIndex !== undefined) {
              await joinTable(table.id, buyInModalState.seatIndex, 'Gcoin');
            }
            return res;
          }}
          onClose={() => setBuyInModalState(null)}
        />
      )}

      {/* PRIVATE TABLE HOST BANKROLL MODAL */}
      {showHostBankrollModal && isPrivateSession && isHostOfThisTable && (
        <PrivateHostBankrollModal
          table={table}
          walletBalance={currentUser.balance}
          isMidHand={table.status === 'playing'}
          onDeposit={(amount) => depositLiquidity(table.id, amount)}
          onWithdraw={(amount) => withdrawLiquidity(table.id, amount)}
          onCloseTable={async () => {
            await closeTable(table.id);
            onNavigate('lobby');
          }}
          onClose={() => setShowHostBankrollModal(false)}
        />
      )}

      {/* CONFIRM / ALERT MODAL */}
      {confirmAction && (
        <ConfirmModal
          action={confirmAction}
          onClose={() => setConfirmAction(null)}
        />
      )}
    </div>
  );
}
