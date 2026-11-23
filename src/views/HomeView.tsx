import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Crown,
  Trophy,
  Plus,
  Users,
  Lock,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  X,
  Settings,
  Volume2,
  VolumeX,
  BarChart3,
  RefreshCw,
  KeyRound,
  LogOut,
  User,
  Zap,
  Loader2,
  AlertCircle,
  Landmark,
  LayoutGrid,
  List
} from 'lucide-react';
import { useGameStore, isPrivateTableLockedForUser, isPrivateSessionRegularTable, getRuntimeGameStats, TableSettings, TournamentSettings } from '@/store/gameStore';
import { useUIStore, selectIsMuted } from '@/store/uiStore';
import { systemConfig } from '@/config/systemConfig';
import { calculateBaseRTP } from '@/backend/gameRules';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { RankWidget } from '@/components/blackjack/RankWidget';
import { RoyalBlackjackLogo } from '@/components/blackjack/DealerAreaUI';
import { CoinBalanceDropdown } from '@/components/blackjack/CoinBalanceDropdown';
import {
  POKER_HAND_RANKINGS,
  PokerHandsShowcase,
  FeaturedPokerHandStage,
} from '@/components/blackjack/PokerHandsShowcase';
import { soundManager } from '@/lib/sounds';
import { setRandseedMuted } from '@/lib/randseedRuntime';
import { cn } from '@/lib/utils';

interface HomeViewProps {
  onSelectTable: (tableId: string) => void;
  onNavigate: (view: 'lobby' | 'table' | 'host_table' | 'manage_tables', tableId?: string) => void;
}

type RoomFilter = 'regular' | 'tournament' | 'online';

export function HomeView({ onSelectTable, onNavigate }: HomeViewProps) {
  const {
    tables,
    currentUser,
    isGameOwner,
    onlinePlayers,
    unlockedTableIds,
    createTable,
    gameRecords,
    setCreatorIdentity,
    verifyPublisher,
    exitPublisherMode,
    refillGameCoins,
    roomStatus,
    roomError,
    reconnectRoom
  } = useGameStore();
  const isMuted = useUIStore(selectIsMuted);
  const setIsMuted = useUIStore(state => state.setIsMuted);

  const [roomFilter, setRoomFilter] = useState<RoomFilter>('regular');
  const [tableViewOverride, setTableViewOverride] = useState<'auto' | 'cards' | 'list'>('auto');
  const [activeRulesTab, setActiveRulesTab] = useState<'hands' | 'core' | 'modes'>('hands');
  const [selectedHandRank, setSelectedHandRank] = useState<number>(1);
  const [isMobileOnlineExpanded, setIsMobileOnlineExpanded] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showMyStatsModal, setShowMyStatsModal] = useState(false);

  const userHostedTables = useMemo(
    () => Object.values(tables).filter(t => t.houseId === currentUser?.id && t.status !== 'closed'),
    [tables, currentUser?.id]
  );

  // Real online players list enriched with current table info & SDK profile fields
  const realOnlineList = useMemo(() => {
    const map = new Map<
      string,
      {
        userId: string;
        name: string;
        avatar?: string;
        isGameCreator?: boolean;
        tableId?: string;
        tableName?: string;
        isPlaying?: boolean;
      }
    >();

    for (const p of onlinePlayers) {
      if (!p.userId || p.userId === 'connecting_player') continue;
      const isMe = p.userId === currentUser?.id;
      map.set(p.userId, {
        userId: p.userId,
        name: isMe ? (currentUser.name || p.name) : p.name,
        avatar: isMe ? (currentUser.avatar || p.avatar) : p.avatar,
        isGameCreator: isMe ? Boolean(isGameOwner || p.isGameCreator) : Boolean(p.isGameCreator),
        tableId: p.tableId,
        tableName: p.tableName,
        isPlaying: p.isPlaying,
      });
    }

    // Enrich connected or 10s-grace seated human players with their current table seat info
    for (const t of Object.values(tables)) {
      if (t.status === 'closed' || t.status === 'closing') continue;
      for (const s of t.seats) {
        if (!s.userId || s.userId.startsWith('bot_') || s.userId === 'connecting_player') continue;
        const existing = map.get(s.userId);
        if (!existing && onlinePlayers.length > 0) continue;
        const isMe = s.userId === currentUser?.id;
        map.set(s.userId, {
          userId: s.userId,
          name: isMe ? (currentUser?.name || s.name || 'Player') : (existing?.name || s.name || s.userId.substring(0, 12)),
          avatar: isMe ? (currentUser?.avatar || s.avatar) : (existing?.avatar || s.avatar),
          isGameCreator: isMe ? Boolean(isGameOwner || existing?.isGameCreator) : Boolean(existing?.isGameCreator),
          tableId: t.id,
          tableName: t.name,
          isPlaying: Boolean(s.hand) || t.status === 'playing',
        });
      }
    }

    if (
      currentUser &&
      (currentUser.id !== 'connecting_player' || map.size === 0) &&
      !map.has(currentUser.id)
    ) {
      map.set(currentUser.id, {
        userId: currentUser.id,
        name: currentUser.name || 'Player',
        avatar: currentUser.avatar,
        isGameCreator: Boolean(isGameOwner),
        isPlaying: false,
      });
    }

    return Array.from(map.values());
  }, [onlinePlayers, tables, currentUser, isGameOwner]);

  // Report is hidden by default and only displayed once SDK/server confirms the player is the game owner
  const isCreator = Boolean(isGameOwner);

  const [showStatsModal, setShowStatsModal] = useState(false);
  const [showCreatorAuthModal, setShowCreatorAuthModal] = useState(false);
  const [creatorAuthError, setCreatorAuthError] = useState<string | null>(null);
  const [serverStats, setServerStats] = useState<any>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(false);

  // Creator Custom Room state
  const [roomName, setRoomName] = useState('');
  const [roomDesc, setRoomDesc] = useState('');
  const [roomMode, setRoomMode] = useState<'regular' | 'tournament'>('regular');
  const [minBet, setMinBet] = useState(10);
  const [maxBet, setMaxBet] = useState(200);
  const [ticketPrice, setTicketPrice] = useState(100);
  const [startingChips, setStartingChips] = useState(5000);
  const [minBetChips, setMinBetChips] = useState(50);
  const [minSeats, setMinSeats] = useState(3);
  const [hostFeePct, setHostFeePct] = useState(3);
  const [isSurvivorCap, setIsSurvivorCap] = useState(true);
  const [targetSurvivors, setTargetSurvivors] = useState(1);
  const [isHardCapRounds, setIsHardCapRounds] = useState(true);
  const [maxRounds, setMaxRounds] = useState(20);
  const [isForcedAnte, setIsForcedAnte] = useState(false);
  const [antePct, setAntePct] = useState(1);
  const [isScheduledEscalation, setIsScheduledEscalation] = useState(true);
  const [escalationRounds, setEscalationRounds] = useState(5);
  const [prizeDistribution, setPrizeDistribution] = useState<'survivorPaytable' | 'splitByChips'>('survivorPaytable');
  const [maxSeats, setMaxSeats] = useState(5);
  const [actionTimeLimit, setActionTimeLimit] = useState(systemConfig.actionTimeLimit.normal);
  const [winningRule, setWinningRule] = useState<'standard' | 'dealer_wins_ties'>('standard');
  const [tableCode, setTableCode] = useState('');
  const [hostBankrollDeposit, setHostBankrollDeposit] = useState(500);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const minRequiredBankroll = Math.max(1, minBet) * 10 * Math.max(1, maxSeats);

  useEffect(() => {
    setHostBankrollDeposit((prev) => (prev < minRequiredBankroll ? minRequiredBankroll : prev));
  }, [minRequiredBankroll]);

  const filteredRooms = useMemo(() => {
    let list = Object.values(tables).filter(t => t.status !== 'closed' && t.status !== 'closing');

    if (roomFilter === 'regular') {
      list = list.filter(t => t.settings.mode !== 'tournament');
    } else if (roomFilter === 'tournament') {
      list = list.filter(t => t.settings.mode === 'tournament');
    }

    list.sort((a, b) => {
      if (a.houseId === 'system' && b.houseId !== 'system') return -1;
      if (b.houseId === 'system' && a.houseId !== 'system') return 1;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });

    return list;
  }, [tables, roomFilter]);

  // Adaptive lobby density: <=2 tables show rich Mini-Oval cards; >=3 tables auto-switch to Compact Pro List
  const effectiveTableView: 'cards' | 'list' =
    tableViewOverride === 'auto'
      ? filteredRooms.length >= 3
        ? 'list'
        : 'cards'
      : tableViewOverride;

  const loadRuntimeStats = async (silentBackground = false) => {
    setStatsError(null);
    if (!silentBackground) {
      try {
        setServerStats(getRuntimeGameStats());
      } catch {
        // Fallback to network fetch below
      }
      setIsLoadingStats(false);
    }
    try {
      const statsUrl = new URL('./api/stats', window.location.href).href;
      const res = await fetch(statsUrl, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        const statsData = await res.json();
        setServerStats(statsData);
      }
    } catch {
      // Runtime snapshot stats already shown instantaneously
    } finally {
      setIsLoadingStats(false);
    }
  };

  const handleOpenStats = () => {
    try {
      setServerStats(getRuntimeGameStats());
    } catch {
      // Ignore
    }
    setIsLoadingStats(false);
    setShowStatsModal(true);
    void loadRuntimeStats(true);
  };

  const handleCreatorLogin = async (e?: React.SyntheticEvent) => {
    e?.preventDefault();
    setCreatorAuthError(null);
    const ok = await verifyPublisher();
    if (ok) {
      setShowCreatorAuthModal(false);
    } else {
      setCreatorAuthError('Unable to activate creator mode.');
    }
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundManager.setMuted(next);
    setRandseedMuted(next).catch(() => {});
  };

  const handleCreateRoom = async (e?: React.SyntheticEvent) => {
    e?.preventDefault();
    if (isCreating) return;
    const trimmedName = roomName.trim() || `${currentUser?.name || 'Creator'}'s Table`;
    const trimmedCode = tableCode.trim();
    if (trimmedCode.length > 0 && !/^\d{4}$/.test(trimmedCode)) {
      setCreateError('Table Code must be exactly 4 digits (0-9), or leave blank for a public table.');
      return;
    }
    if (roomMode === 'regular' && maxBet < minBet) {
      setCreateError('Max bet must be greater than or equal to min bet.');
      return;
    }
    if (roomMode === 'tournament' && !isSurvivorCap && !isHardCapRounds) {
      setCreateError('Tournament requires at least one Winning Rule (Survivor Cap or Round Cap).');
      return;
    }
    const hasTableCode = /^\d{4}$/.test(trimmedCode);
    const isPrivateRegularBankroll = roomMode === 'regular' && hasTableCode;
    const minHostDeposit = Math.max(1, minBet) * 10 * Math.max(1, maxSeats);
    const myWallet = Math.floor(currentUser?.balance || 0);
    const roundedDeposit = Math.round(Number(hostBankrollDeposit) || 0);
    if (isPrivateRegularBankroll) {
      if (roundedDeposit < minHostDeposit) {
        setCreateError(
          `Private table host bankroll deposit must be at least ${minHostDeposit.toLocaleString()} Coins (Min Bet ${minBet} × 10 × ${maxSeats} Seats).`
        );
        return;
      }
      if (roundedDeposit > myWallet) {
        setCreateError(
          `Host bankroll deposit (${roundedDeposit.toLocaleString()}) exceeds your wallet balance (${myWallet.toLocaleString()} Coins).`
        );
        return;
      }
    }

    setCreateError(null);
    setIsCreating(true);

    const safeMinSeats = Math.max(2, Math.min(minSeats, maxSeats));
    const safeTargetSurvivors = Math.max(1, Math.min(targetSurvivors, safeMinSeats - 1));

    const defaultTournament: TournamentSettings = {
      ticketPrice: Math.max(1, ticketPrice),
      startingChips: Math.max(100, startingChips),
      hostFeePct: Math.max(0, Math.min(20, hostFeePct)),
      platformFeePct: 2,
      minBetChips: Math.max(1, minBetChips),
      isForcedAnte,
      antePct: Math.max(1, Math.min(5, antePct)),
      isScheduledEscalation,
      escalationRounds: Math.max(2, Math.min(30, escalationRounds)),
      isSurvivorCap,
      targetSurvivors: safeTargetSurvivors,
      isHardCapRounds,
      maxRounds: Math.max(3, Math.min(1000, maxRounds)),
      prizeDistribution,
      minSeats: safeMinSeats,
      autoCloseAndRefundTimeHours: 1
    };

    const newSettings: TableSettings = {
      name: trimmedName,
      description: roomDesc.trim() || (roomMode === 'tournament' ? "Knockout Hold'em Tournament" : "No-Limit Texas Hold'em Table"),
      mode: roomMode,
      minBet: roomMode === 'regular' ? minBet : defaultTournament.minBetChips,
      maxBet: roomMode === 'regular' ? maxBet : defaultTournament.startingChips,
      minBuyIn: roomMode === 'regular' ? minBet * 5 : defaultTournament.ticketPrice,
      secretBets: roomMode === 'tournament',
      actionTimeLimit,
      isPublic: !hasTableCode,
      tableCode: hasTableCode ? trimmedCode : undefined,
      hasTableCode,
      maxSeats,
      winningRule,
      order: 'seat',
      tournament: defaultTournament
    };

    try {
      const requiredLiquidity =
        roomMode === 'tournament'
          ? 0
          : isPrivateRegularBankroll
          ? roundedDeposit
          : Math.max(minHostDeposit, roundedDeposit);
      const newId = await createTable(newSettings, requiredLiquidity);
      setIsCreating(false);
      setShowCreateModal(false);
      setTableCode('');
      if (newId) {
        onSelectTable(newId);
      }
    } catch (err: any) {
      setIsCreating(false);
      setCreateError(err?.message || 'Failed to create custom table.');
    }
  };

  return (
    <div className="w-full h-full max-w-[1280px] mx-auto flex flex-col bg-[#060912] text-slate-100 select-none overflow-hidden relative">
      {/* Ambient Midnight Sapphire & Brass Lighting */}
      <div
        className="absolute inset-0 pointer-events-none z-0"
        style={{
          background:
            'radial-gradient(circle at 20% 18%, rgba(28, 62, 122, 0.32) 0%, transparent 55%), radial-gradient(circle at 82% 14%, rgba(216, 179, 106, 0.14) 0%, transparent 50%)'
        }}
      />

      {/* Iframe Max-Size Container (1280x720) */}
      <div className="relative z-10 w-full h-full flex flex-col overflow-hidden">
        {/* Top Header Bar: Global left/right padding 16px (px-4) */}
        <header className="relative z-40 w-full h-14 sm:h-16 shrink-0 bg-[#0a1020]/95 border-b border-[#d8b36a]/25 px-4 flex items-center justify-between gap-2 sm:gap-4">
          {/* Brand Title */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
            <RoyalBlackjackLogo className="w-8 h-8 sm:w-9 sm:h-9 rounded-full shadow-md shrink-0" />
            <span className="text-sm sm:text-lg md:text-2xl font-extrabold tracking-[0.12em] text-[#f5e6c8] whitespace-nowrap truncate">
              <span className="hidden sm:inline">ROYAL </span>HOLD&apos;EM
            </span>
          </div>

          {/* Right Controls: Interactive Coin Balance Dropdown + My Stats + Creator Report */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 min-w-0">
            {currentUser && (
              <CoinBalanceDropdown
                displayBalance={currentUser.balance}
                showLabel
              />
            )}

            {currentUser && (
              <button
                type="button"
                onClick={() => setShowMyStatsModal(true)}
                title="My Stats"
                className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-semibold text-[#f0d89e] bg-[#d8b36a]/12 hover:bg-[#d8b36a]/20 border border-[#d8b36a]/35 hover:border-[#d8b36a]/55 transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
              >
                <User className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#f0d89e] shrink-0" />
                <span className="hidden sm:inline">My Stats</span>
                <span className="sm:hidden">Stats</span>
              </button>
            )}

            {isCreator && (
              <button
                type="button"
                onClick={handleOpenStats}
                title="Creator Report"
                className="flex items-center gap-1 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-semibold text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/30 transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
              >
                <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400 shrink-0" />
                <span>Report</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Workspace: Poker Club Layout (Top Hero Strip + Left 2-Col Table Floor + Right Hands-First Lounge) */}
        {(() => {
          const activeHand =
            POKER_HAND_RANKINGS.find((h) => h.rank === selectedHandRank) ||
            POKER_HAND_RANKINGS[0];
          const allLiveTables = Object.values(tables).filter(
            (t) => t.status !== 'closed' && t.status !== 'closing'
          );
          const quickSeatTable =
            allLiveTables.find(
              (t) =>
                t.settings.mode !== 'tournament' &&
                !isPrivateTableLockedForUser(t, currentUser?.id, unlockedTableIds) &&
                t.seats.filter((s) => s.userId !== null && !s.userId.startsWith('bot_')).length <
                  t.settings.maxSeats
            ) || allLiveTables[0];

          return (
            <main className="flex-1 min-h-0 w-full p-4 pb-6 lg:pb-4 flex flex-col gap-4 overflow-y-auto overflow-x-hidden lg:overflow-hidden hide-scrollbar-custom">
              {/* TOP HERO BAND: Full-Width Asymmetric Poker Club Banner + Synced Fanned 5-Card Hand Stage */}
              <section className="shrink-0 relative rounded-2xl bg-gradient-to-r from-[#0c1831] via-[#0a1326] to-[#081020] border border-[#d8b36a]/25 px-4 py-3.5 sm:px-6 sm:py-4 overflow-hidden">
                <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  {/* Left Editorial Lead & Quick Actions */}
                  <div className="lg:col-span-6 flex flex-col gap-2.5 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-y-1 sm:gap-x-2.5 text-xs text-slate-400 font-medium tabular-nums">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span className="text-[#f0d89e] font-semibold">Monte Carlo Poker Lounge</span>
                        <span aria-hidden="true">·</span>
                        <span>52-Card VRF</span>
                      </div>
                      <span className="hidden sm:inline" aria-hidden="true">·</span>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span>{realOnlineList.length} Online</span>
                        <span aria-hidden="true">·</span>
                        <span>{allLiveTables.length} Live Tables</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {quickSeatTable && (
                        <button
                          type="button"
                          onClick={() => onSelectTable(quickSeatTable.id)}
                          className="min-h-[40px] px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-bold text-[#060912] bg-gradient-to-b from-[#f0d89e] to-[#c49744] hover:from-[#f6e3b4] hover:to-[#d8b36a] shadow-[0_6px_18px_rgba(216,179,106,0.28)] transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <span>Quick Seat</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setCreateError(null);
                          setShowCreateModal(true);
                        }}
                        className="min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-[#f0d89e] bg-white/[0.04] hover:bg-white/[0.09] border border-[#d8b36a]/35 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Host Table</span>
                      </button>
                    </div>
                  </div>

                  {/* Right Synced Live 5-Card Poker Hand Stage */}
                  <div className="lg:col-span-6">
                    <FeaturedPokerHandStage hand={activeHand} compact />
                  </div>
                </div>
              </section>

              {/* BOTTOM 2-ZONE FLOOR: LEFT (7 Cols) 2-Col Mini-Oval Table Grid | RIGHT (5 Cols) Hands-First Guide */}
              <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 gap-4 lg:overflow-hidden">
                {/* LEFT COLUMN (7 Cols): Poker Room Floor Grid */}
                <div className="w-full lg:col-span-7 rounded-2xl bg-[#0a1122]/95 border border-white/10 p-4 flex flex-col shrink-0 lg:shrink lg:min-h-0 lg:overflow-hidden">
                  {/* Toolbar: Cash Ring / Tournament / Online Segmented Toggle + My Tables */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10 shrink-0">
                    <div className="flex flex-wrap items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10 text-xs sm:text-sm max-w-full">
                      {(
                        [
                          { id: 'regular', label: 'Cash Ring' },
                          { id: 'tournament', label: 'Tournament' },
                          { id: 'online', label: `Online (${realOnlineList.length})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setRoomFilter(tab.id)}
                          className={cn(
                            'px-2.5 sm:px-3.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap',
                            roomFilter === tab.id
                              ? 'bg-[#d8b36a] text-[#060912] font-bold shadow-sm'
                              : 'text-slate-300 hover:text-white'
                          )}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      {roomFilter !== 'online' && filteredRooms.length > 0 && (
                        <div
                          className="flex items-center gap-0.5 bg-black/40 p-1 rounded-xl border border-white/10"
                          title={
                            effectiveTableView === 'list'
                              ? 'Compact Lobby List (Auto for 3+ tables)'
                              : 'Mini-Oval Table Cards'
                          }
                        >
                          <button
                            type="button"
                            onClick={() => setTableViewOverride('cards')}
                            aria-label="Card View"
                            title="Mini-Oval Card View"
                            className={cn(
                              'w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer',
                              effectiveTableView === 'cards'
                                ? 'bg-[#d8b36a] text-[#060912] shadow-sm'
                                : 'text-slate-400 hover:text-white'
                            )}
                          >
                            <LayoutGrid className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setTableViewOverride('list')}
                            aria-label="List View"
                            title="Compact Lobby List View"
                            className={cn(
                              'w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer',
                              effectiveTableView === 'list'
                                ? 'bg-[#d8b36a] text-[#060912] shadow-sm'
                                : 'text-slate-400 hover:text-white'
                            )}
                          >
                            <List className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      {userHostedTables.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onNavigate('manage_tables')}
                          className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-200 bg-white/5 hover:bg-white/10 border border-white/10 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Settings className="w-3.5 h-3.5 text-[#d8b36a]" />
                          <span className="hidden sm:inline">My Tables ({userHostedTables.length})</span>
                          <span className="sm:hidden">Mine ({userHostedTables.length})</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setCreateError(null);
                          setShowCreateModal(true);
                        }}
                        className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold text-[#f0d89e] bg-[#d8b36a]/12 hover:bg-[#d8b36a]/22 border border-[#d8b36a]/35 transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New Table</span>
                      </button>
                    </div>
                  </div>

                  {/* 2-Column Poker Table Cards Grid or Online Players List */}
                  <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto pr-0.5 hide-scrollbar-custom">
                    {roomFilter === 'online' ? (
                      <div className="space-y-2">
                        {realOnlineList.length === 0 ? (
                          <div className="rounded-2xl p-8 border border-white/10 bg-[#0d1528]/80 text-center space-y-2">
                            <Zap className="w-6 h-6 text-[#d8b36a]/70 mx-auto" />
                            <div className="text-slate-300 font-semibold text-sm">
                              No online players found.
                            </div>
                          </div>
                        ) : (
                          realOnlineList.map((player) => {
                            const isMe = player.userId === currentUser?.id;
                            return (
                              <div
                                key={player.userId}
                                className="flex items-center justify-between gap-3 py-2.5 px-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 transition-colors"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="relative shrink-0">
                                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#1d3557] to-[#0f1d33] border border-[#d8b36a]/45 overflow-hidden flex items-center justify-center text-white font-bold text-xs select-none">
                                      {player.avatar ? (
                                        <img
                                          src={player.avatar}
                                          alt={player.name}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        (player.name || 'P').charAt(0).toUpperCase()
                                      )}
                                    </div>
                                    <span
                                      className={cn(
                                        'absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[#0a1122]',
                                        player.tableId
                                          ? 'bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.8)]'
                                          : 'bg-sky-400'
                                      )}
                                      title={player.tableId ? 'At Table' : 'In Lobby'}
                                    />
                                  </div>

                                  <div className="min-w-0">
                                    <div className="text-xs sm:text-sm font-bold text-white truncate flex items-center gap-1.5">
                                      <span className="truncate">{player.name}</span>
                                      {player.isGameCreator && (
                                        <Crown className="w-3 h-3 text-[#d8b36a] shrink-0" />
                                      )}
                                      {isMe && (
                                        <span className="text-[10px] font-mono text-sky-300 shrink-0">
                                          (You)
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-400">
                                      {player.tableId ? 'Seated at Table' : 'In Lobby'}
                                    </div>
                                  </div>
                                </div>

                                <div className="shrink-0">
                                  {player.tableId && player.tableName ? (
                                    <button
                                      type="button"
                                      onClick={() => onSelectTable(player.tableId!)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#d8b36a]/15 hover:bg-[#d8b36a]/25 border border-[#d8b36a]/35 text-[#f0d89e] hover:text-white transition-all cursor-pointer max-w-[150px]"
                                      title={`Join ${player.tableName}`}
                                    >
                                      <span className="truncate">{player.tableName}</span>
                                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                    </button>
                                  ) : (
                                    <span className="text-xs font-mono text-slate-500">Lobby</span>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    ) : Object.keys(tables).length === 0 ? (
                      roomStatus === 'error' || roomStatus === 'closed' ? (
                        <div className="rounded-2xl p-6 sm:p-8 border border-rose-500/35 bg-[#0f172a] text-center space-y-4">
                          <div className="w-11 h-11 rounded-full bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto">
                            <AlertCircle className="w-5 h-5 text-rose-400" />
                          </div>
                          <div className="space-y-1">
                            <h3 className="text-base sm:text-lg font-bold text-white">Room Connection Failed</h3>
                            <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
                              {roomError || 'Disconnected from the online multiplayer room server.'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => reconnectRoom()}
                            className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-[#090d16] bg-[#d8b36a] hover:bg-[#e8c67d] transition-colors inline-flex items-center gap-2 cursor-pointer"
                          >
                            <RefreshCw className="w-4 h-4" />
                            <span>Retry Room Connection</span>
                          </button>
                        </div>
                      ) : (
                        <div className="rounded-2xl p-6 sm:p-8 border border-[#d8b36a]/30 bg-[#0f172a] text-center space-y-3">
                          <Loader2 className="w-7 h-7 animate-spin text-[#d8b36a] mx-auto" />
                          <h3 className="text-base sm:text-lg font-bold text-white">
                            {roomStatus === 'reconnecting'
                              ? 'Reconnecting to Online Room...'
                              : roomStatus === 'matching'
                              ? 'Matching Online Room...'
                              : 'Connecting to Online Room...'}
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-400">
                            Synchronizing live poker room tables...
                          </p>
                        </div>
                      )
                    ) : (
                      <div className="space-y-3">
                        {(roomStatus === 'error' || roomStatus === 'closed') && (
                          <div className="rounded-xl px-4 py-3 border border-rose-500/35 bg-[#1c1018] flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                              <p className="text-xs sm:text-sm text-slate-200 truncate">
                                {roomError || 'Disconnected from the online multiplayer room server.'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => reconnectRoom()}
                              className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-[#090d16] bg-[#d8b36a] hover:bg-[#e8c67d] transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Retry</span>
                            </button>
                          </div>
                        )}

                        {roomStatus === 'reconnecting' && (
                          <div className="rounded-xl px-4 py-2.5 border border-[#d8b36a]/30 bg-[#0f172a] flex items-center gap-2.5">
                            <Loader2 className="w-4 h-4 animate-spin text-[#d8b36a] shrink-0" />
                            <span className="text-xs sm:text-sm text-slate-200 truncate">
                              Reconnecting to Online Room...
                            </span>
                          </div>
                        )}

                        {filteredRooms.length === 0 ? (
                          <div className="rounded-2xl p-6 sm:p-8 border border-white/10 bg-[#0d1629] text-center space-y-2">
                            <h3 className="text-base font-bold text-white">
                              No Active {roomFilter === 'tournament' ? 'Tournament' : 'Cash Ring'} Tables
                            </h3>
                            <p className="text-xs sm:text-sm text-slate-400">
                              Click &ldquo;New Table&rdquo; above to host a Texas Hold&apos;em table.
                            </p>
                          </div>
                        ) : effectiveTableView === 'list' ? (
                          <div className="space-y-1.5">
                            {/* Crisp International Poker Lobby Column Header (Desktop / Tablet) */}
                            <div className="hidden sm:grid sm:grid-cols-12 items-center gap-2 px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                              <span className="col-span-5">Table</span>
                              <span className="col-span-3">Blinds</span>
                              <span className="col-span-2">Seats</span>
                              <span className="col-span-2 text-right">Action</span>
                            </div>

                            {filteredRooms.map((room) => {
                              const isTournament = room.settings.mode === 'tournament';
                              const isSystemTable = room.houseId === 'system';
                              const occupiedSeats = room.seats.filter(
                                (s) => s.userId !== null && !s.userId.startsWith('bot_')
                              ).length;
                              const totalSeats = room.settings.maxSeats;
                              const isFull = occupiedSeats >= totalSeats;
                              const trn = room.settings.tournament;
                              const isLockedForMe = isPrivateTableLockedForUser(
                                room,
                                currentUser?.id,
                                unlockedTableIds
                              );
                              const isPrivate = !room.settings.isPublic || room.settings.hasTableCode;
                              const bigBlind = Math.max(
                                2,
                                isTournament
                                  ? trn?.minBetChips || room.settings.minBet
                                  : room.settings.minBet
                              );
                              const smallBlind = Math.max(1, Math.floor(bigBlind / 2));

                              return (
                                <div
                                  key={room.id}
                                  onClick={() => onSelectTable(room.id)}
                                  className={cn(
                                    'group grid grid-cols-12 items-center gap-2 px-3 sm:px-3.5 py-2.5 rounded-xl border transition-all duration-150 cursor-pointer',
                                    isSystemTable
                                      ? 'bg-gradient-to-r from-[#111e38] via-[#0d172c] to-[#0b1326] border-[#d8b36a]/35 hover:border-[#f0d89e]'
                                      : 'bg-[#0e172b]/95 border-white/10 hover:border-[#d8b36a]/55 hover:bg-[#121e36]'
                                  )}
                                >
                                  {/* Col 1: Table Identity */}
                                  <div className="col-span-6 sm:col-span-5 min-w-0 flex items-center gap-2.5">
                                    <span
                                      className={cn(
                                        'w-1.5 h-7 rounded-full shrink-0',
                                        isSystemTable
                                          ? 'bg-[#d8b36a]'
                                          : isTournament
                                          ? 'bg-amber-400'
                                          : occupiedSeats > 0
                                          ? 'bg-emerald-400'
                                          : 'bg-sky-400/60'
                                      )}
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        {isTournament && (
                                          <Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                        )}
                                        <span className="text-xs sm:text-sm font-bold text-white truncate group-hover:text-[#f0d89e] transition-colors">
                                          {room.name}
                                        </span>
                                        {isPrivate && (
                                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-300 shrink-0">
                                            <Lock className="w-2.5 h-2.5" />
                                            {room.houseId === currentUser?.id &&
                                            room.settings.tableCode &&
                                            room.settings.tableCode !== '****'
                                              ? room.settings.tableCode
                                              : ''}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] sm:text-[11px] text-slate-400 truncate">
                                        {isTournament && trn
                                          ? `Ticket ${trn.ticketPrice.toLocaleString()} · Stack ${(trn.startingChips || 5000).toLocaleString()}`
                                          : isPrivateSessionRegularTable(room)
                                          ? `Bankroll ${Math.floor(room.liquidity || 0).toLocaleString()} · ${room.houseName || 'Private'}`
                                          : isSystemTable
                                          ? 'Official · Solo vs Pro Bot or PvP'
                                          : `Hosted by ${room.houseName || 'Host'}`}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Col 2: Blinds */}
                                  <div className="col-span-3 sm:col-span-3 flex flex-col justify-center min-w-0">
                                    <span className="font-mono font-extrabold text-xs sm:text-sm text-[#f5df9d] tabular-nums leading-tight">
                                      {smallBlind.toLocaleString()}/{bigBlind.toLocaleString()}
                                    </span>
                                    <span className="text-[10px] text-slate-400 leading-tight sm:hidden">
                                      <span className={isFull ? 'text-amber-400' : 'text-emerald-400'}>
                                        {occupiedSeats}/{totalSeats}
                                      </span>{' '}
                                      Seated
                                    </span>
                                    <span className="hidden sm:inline text-[10px] text-slate-500 uppercase tracking-wider leading-tight">
                                      SB / BB
                                    </span>
                                  </div>

                                  {/* Col 3: Visual Seat Dots & Count (sm+) */}
                                  <div className="hidden sm:flex sm:col-span-2 flex-col items-start justify-center gap-1">
                                    <div className="flex items-center gap-1">
                                      {Array.from({ length: totalSeats }).map((_, idx) => {
                                        const seatObj = room.seats[idx];
                                        const taken = Boolean(
                                          seatObj?.userId && !seatObj.userId.startsWith('bot_')
                                        );
                                        return (
                                          <span
                                            key={idx}
                                            className={cn(
                                              'w-2 h-2 rounded-full border',
                                              taken
                                                ? 'bg-[#d8b36a] border-[#fff3d1] shadow-[0_0_5px_rgba(216,179,106,0.75)]'
                                                : 'bg-[#081020] border-white/25'
                                            )}
                                          />
                                        );
                                      })}
                                    </div>
                                    <span
                                      className={cn(
                                        'text-[11px] font-mono font-bold tabular-nums leading-none',
                                        isFull ? 'text-amber-400' : 'text-emerald-400'
                                      )}
                                    >
                                      {occupiedSeats}/{totalSeats}
                                    </span>
                                  </div>

                                  {/* Col 4: Compact Action CTA */}
                                  <div className="col-span-3 sm:col-span-2 flex justify-end">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onSelectTable(room.id);
                                      }}
                                      className="h-8 px-2.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold text-[#060912] bg-gradient-to-b from-[#e8c67d] to-[#b58a3a] group-hover:from-[#f2d490] group-hover:to-[#c49744] transition-all inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
                                    >
                                      {isLockedForMe ? (
                                        <>
                                          <Lock className="w-3 h-3" />
                                          <span>PIN</span>
                                        </>
                                      ) : (
                                        <>
                                          <span>Enter</span>
                                          <ChevronRight className="w-3.5 h-3.5" />
                                        </>
                                      )}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                            {filteredRooms.map((room) => {
                              const isTournament = room.settings.mode === 'tournament';
                              const isSystemTable = room.houseId === 'system';
                              const occupiedSeats = room.seats.filter(
                                (s) => s.userId !== null && !s.userId.startsWith('bot_')
                              ).length;
                              const totalSeats = room.settings.maxSeats;
                              const isFull = occupiedSeats >= totalSeats;
                              const trn = room.settings.tournament;
                              const isLockedForMe = isPrivateTableLockedForUser(
                                room,
                                currentUser?.id,
                                unlockedTableIds
                              );
                              const isPrivate = !room.settings.isPublic || room.settings.hasTableCode;
                              const bigBlind = Math.max(
                                2,
                                isTournament
                                  ? trn?.minBetChips || room.settings.minBet
                                  : room.settings.minBet
                              );
                              const smallBlind = Math.max(1, Math.floor(bigBlind / 2));

                              return (
                                <div
                                  key={room.id}
                                  onClick={() => onSelectTable(room.id)}
                                  className={cn(
                                    'group relative rounded-2xl p-4 border transition-all duration-150 flex flex-col justify-between gap-3.5 cursor-pointer hover:-translate-y-0.5',
                                    isSystemTable
                                      ? 'bg-gradient-to-b from-[#111e38] to-[#0b1326] border-[#d8b36a]/40 hover:border-[#f0d89e]'
                                      : 'bg-[#0e172b] border-white/10 hover:border-[#d8b36a]/55'
                                  )}
                                >
                                  {/* Card Top Header: Title + Unboxed Kicker Metadata */}
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 font-medium">
                                      <span className="flex items-center gap-1.5 truncate">
                                        {isTournament ? (
                                          <>
                                            <Trophy className="w-3 h-3 text-amber-300 shrink-0" />
                                            <span className="text-amber-300 font-semibold">Tournament</span>
                                          </>
                                        ) : (
                                          <span className="text-sky-300 font-semibold">
                                            {isSystemTable ? 'Cash Ring' : 'Hosted Ring'}
                                          </span>
                                        )}
                                        {isPrivate && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="text-amber-300 inline-flex items-center gap-1">
                                              <Lock className="w-2.5 h-2.5" />
                                              Private
                                              {room.houseId === currentUser?.id &&
                                              room.settings.tableCode &&
                                              room.settings.tableCode !== '****'
                                                ? ` ${room.settings.tableCode}`
                                                : ''}
                                            </span>
                                          </>
                                        )}
                                      </span>
                                      <span
                                        className={cn(
                                          'font-mono font-bold tabular-nums shrink-0',
                                          isFull ? 'text-amber-400' : 'text-emerald-400'
                                        )}
                                      >
                                        {occupiedSeats}/{totalSeats} Seated
                                      </span>
                                    </div>

                                    <h3 className="text-base font-bold text-white truncate group-hover:text-[#f0d89e] transition-colors">
                                      {room.name}
                                    </h3>
                                  </div>

                                  {/* Mini Top-Down Oval Poker Felt Preview with Radial Seat Dots */}
                                  <div className="relative h-[88px] flex items-center justify-center my-0.5">
                                    <div className="relative w-[84%] h-[62px] rounded-[999px] bg-gradient-to-b from-[#132952] to-[#0a162f] border-[3px] border-[#2e2217] shadow-[inset_0_0_22px_rgba(0,0,0,0.75),0_6px_16px_rgba(0,0,0,0.45)] flex flex-col items-center justify-center">
                                      <div className="absolute inset-1.5 rounded-[999px] border border-[#d8b36a]/25 pointer-events-none" />
                                      <span className="text-[10px] uppercase tracking-[0.14em] text-slate-400 font-semibold leading-none">
                                        Blinds
                                      </span>
                                      <span className="font-mono font-extrabold text-sm text-[#f5df9d] tabular-nums mt-0.5 leading-none">
                                        {smallBlind.toLocaleString()} / {bigBlind.toLocaleString()}
                                      </span>
                                    </div>

                                    {/* Radial Seat Pucks Around the Mini Oval */}
                                    {Array.from({ length: totalSeats }).map((_, idx) => {
                                      const angle =
                                        Math.PI / 2 + (idx / Math.max(1, totalSeats)) * Math.PI * 2;
                                      const rx = 44; // %
                                      const ry = 39; // %
                                      const left = 50 + rx * Math.cos(angle);
                                      const top = 50 + ry * Math.sin(angle);
                                      const seatObj = room.seats[idx];
                                      const taken = Boolean(
                                        seatObj?.userId && !seatObj.userId.startsWith('bot_')
                                      );
                                      return (
                                        <span
                                          key={idx}
                                          style={{ left: `${left}%`, top: `${top}%` }}
                                          className={cn(
                                            'absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full border transition-colors',
                                            taken
                                              ? 'bg-[#d8b36a] border-[#fff3d1] shadow-[0_0_8px_rgba(216,179,106,0.75)]'
                                              : 'bg-[#081020] border-white/25'
                                          )}
                                        />
                                      );
                                    })}
                                  </div>

                                  {/* Footer Details + Action CTA */}
                                  <div className="space-y-2.5 pt-1 border-t border-white/[0.06]">
                                    <div className="flex items-center justify-between gap-2 text-xs text-slate-300 tabular-nums">
                                      {isTournament && trn ? (
                                        <>
                                          <span className="flex items-center gap-1">
                                            <CurrencyIcon currency="Chip" className="w-3.5 h-3.5 shrink-0" />
                                            <span className="text-slate-400">Ticket</span>
                                            <strong className="font-mono text-[#f0d89e]">
                                              {trn.ticketPrice.toLocaleString()}
                                            </strong>
                                          </span>
                                          <span className="text-slate-400">
                                            Stack{' '}
                                            <strong className="font-mono text-emerald-300">
                                              {(trn.startingChips || 5000).toLocaleString()}
                                            </strong>
                                          </span>
                                        </>
                                      ) : isPrivateSessionRegularTable(room) ? (
                                        <>
                                          <span className="flex items-center gap-1 text-amber-300">
                                            <Landmark className="w-3.5 h-3.5 shrink-0" />
                                            <span>Bankroll</span>
                                            <strong className="font-mono">
                                              {Math.floor(room.liquidity || 0).toLocaleString()}
                                            </strong>
                                          </span>
                                          <span className="text-slate-400 truncate">
                                            {room.houseName || 'Private Host'}
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <span className="text-slate-400">
                                            Pure PvP · Solo vs Pro Bot
                                          </span>
                                          {!isSystemTable && room.houseName && (
                                            <span className="text-slate-400 truncate max-w-[110px]">
                                              {room.houseName}
                                            </span>
                                          )}
                                        </>
                                      )}
                                    </div>

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onSelectTable(room.id);
                                      }}
                                      className="w-full min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-[#060912] bg-gradient-to-b from-[#e8c67d] to-[#b58a3a] group-hover:from-[#f2d490] group-hover:to-[#c49744] transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                                    >
                                      {isLockedForMe ? (
                                        <>
                                          <Lock className="w-3.5 h-3.5" />
                                          <span>Enter PIN</span>
                                        </>
                                      ) : (
                                        <>
                                          <span>Enter Table</span>
                                          <ChevronRight className="w-4 h-4" />
                                        </>
                                      )}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT COLUMN (5 Cols): Hands-First Poker Guide & Club Online Lounge */}
                <div className="w-full lg:col-span-5 rounded-2xl bg-[#0a1122]/95 border border-white/10 p-4 flex flex-col overflow-hidden shrink-0 lg:shrink lg:min-h-0">
                  <div
                    className={cn(
                      'flex flex-wrap items-center justify-between gap-2 shrink-0',
                      isMobileOnlineExpanded
                        ? 'pb-3 border-b border-white/10'
                        : 'lg:pb-3 lg:border-b lg:border-white/10'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setIsMobileOnlineExpanded((prev) => !prev)}
                      className="flex items-center gap-2 text-left cursor-pointer lg:cursor-default"
                    >
                      <h2 className="text-sm sm:text-base font-bold text-white tracking-wide whitespace-nowrap flex items-center gap-2">
                        {activeRulesTab === 'hands' ? (
                          <span>Poker Hand Rankings</span>
                        ) : activeRulesTab === 'core' ? (
                          <span>Texas Hold&apos;em Rules</span>
                        ) : (
                          <span>Table Formats</span>
                        )}
                      </h2>
                      <span className="lg:hidden inline-flex items-center gap-1 text-xs font-semibold text-[#f0d89e] bg-white/5 border border-white/10 px-2 py-0.5 rounded-lg">
                        {isMobileOnlineExpanded ? (
                          <>
                            <span>Hide</span>
                            <ChevronUp className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            <span>Show</span>
                            <ChevronDown className="w-3.5 h-3.5" />
                          </>
                        )}
                      </span>
                    </button>

                    {/* Tabs in exact requested order: Hands BEFORE Rules */}
                    <div
                      className={cn(
                        'flex-wrap items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10 text-xs max-w-full overflow-hidden',
                        isMobileOnlineExpanded ? 'flex' : 'hidden lg:flex'
                      )}
                    >
                      {(
                        [
                          { id: 'hands', label: 'Hands' },
                          { id: 'core', label: 'Rules' },
                          { id: 'modes', label: 'Modes' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setActiveRulesTab(t.id);
                            setIsMobileOnlineExpanded(true);
                          }}
                          className={cn(
                            'px-2.5 py-1 rounded-lg font-semibold transition-colors whitespace-nowrap cursor-pointer',
                            activeRulesTab === t.id
                              ? 'bg-[#d8b36a] text-[#060912] font-bold shadow-sm'
                              : 'text-slate-300 hover:text-white'
                          )}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div
                    className={cn(
                      'lg:flex-1 lg:min-h-0 overflow-y-auto pt-3 pr-1 space-y-2 text-xs sm:text-sm hide-scrollbar-custom',
                      isMobileOnlineExpanded ? 'block max-h-[340px] lg:max-h-none' : 'hidden lg:block'
                    )}
                  >
                    {/* 1. HANDS (FIRST!) — Synced with Top Hero Fanned Stage */}
                    {activeRulesTab === 'hands' && (
                      <PokerHandsShowcase
                        selectedRank={selectedHandRank}
                        onSelectRank={setSelectedHandRank}
                        showFeaturedStage={false}
                        compact
                      />
                    )}

                    {/* 2. RULES (SECOND!) */}
                    {activeRulesTab === 'core' && (
                      <div className="space-y-2.5">
                        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                          <div className="text-xs font-bold text-[#f0d89e]">1. Pure PvP (No House) &amp; Blinds</div>
                          <div className="text-xs text-slate-300 leading-relaxed">
                            Players compete directly for the pot with zero house bank. The Dealer button (<span className="font-bold text-white">D</span>) rotates clockwise; in Heads-Up, the Button posts Small Blind and acts first Pre-Flop.
                          </div>
                        </div>
                        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                          <div className="text-xs font-bold text-[#f0d89e]">2. 1 Standard 52-Card Deck · Fresh Shuffle</div>
                          <div className="text-xs text-slate-300 leading-relaxed">
                            Every single hand deals from 1 standard 52-card deck freshly VRF-shuffled before cards are dealt — 2 hole cards each plus 5 community cards (Flop, Turn, River).
                          </div>
                        </div>
                        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                          <div className="text-xs font-bold text-[#f0d89e]">3. No-Limit Actions &amp; Side Pots</div>
                          <div className="text-xs text-slate-300 leading-relaxed">
                            Fold, Check, Call, Bet/Raise (min raise ≥ previous raise size), or move All-In at any time. Multi-way All-In pots split cleanly into Main and Side Pots.
                          </div>
                        </div>
                        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                          <div className="text-xs font-bold text-[#f0d89e]">4. Showdown &amp; Split Pots</div>
                          <div className="text-xs text-slate-300 leading-relaxed">
                            Best 5-card hand from your 2 hole cards + 5 community cards takes the pot. Tied hands split evenly.
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 3. MODES */}
                    {activeRulesTab === 'modes' && (
                      <div className="space-y-2.5 text-xs text-slate-200 leading-relaxed">
                        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                          <div className="font-bold text-[#f0d89e]">Cash Ring &amp; Solo Pro Bot</div>
                          <p className="text-slate-300">
                            Pure PvP pots with no house. When exactly 1 human sits at a table, a single Pro Bot automatically joins Heads-Up. The moment a second player sits, Pro Bot steps out.
                          </p>
                        </div>
                        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                          <div className="font-bold text-[#f0d89e]">Knockout Tournaments</div>
                          <p className="text-slate-300">
                            Buy in with a ticket for an equal locked tournament stack. Blinds escalate as players are knocked out for the Game Coins prize pool.
                          </p>
                        </div>
                        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                          <div className="font-bold text-[#f0d89e]">Private Host Tables</div>
                          <p className="text-slate-300">
                            Create a 4-digit PIN table with custom blinds, seats, and turn timers to play exclusively with friends.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </main>
          );
        })()}
      </div>

      {/* CREATOR CUSTOM ROOM MODAL */}
      <AnimatePresence>
        {showCreateModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowCreateModal(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.15 }}
              className="w-full max-w-2xl rounded-2xl bg-[#0d1424] border border-[#d8b36a]/35 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            >
              <div className="px-4 sm:px-5 py-3 border-b border-white/10 flex items-center justify-between bg-black/30 shrink-0">
                <div className="flex items-center gap-2.5">
                  <Crown className="w-5 h-5 text-[#d4af37]" />
                  <h3 className="text-base sm:text-lg font-bold text-white">Create Custom Table</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="text-slate-400 hover:text-white p-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto hide-scrollbar-custom [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-black/40 rounded-xl border border-white/10">
                  <button
                    type="button"
                    onClick={() => setRoomMode('regular')}
                    className={cn(
                      'py-2 px-4 rounded-lg text-sm font-bold transition-colors cursor-pointer',
                      roomMode === 'regular' ? 'bg-[#d4af37] text-[#090d0b]' : 'text-slate-300 hover:text-white'
                    )}
                  >
                    Regular Table
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomMode('tournament')}
                    className={cn(
                      'py-2 px-4 rounded-lg text-sm font-bold transition-colors cursor-pointer',
                      roomMode === 'tournament' ? 'bg-[#d4af37] text-[#090d0b]' : 'text-slate-300 hover:text-white'
                    )}
                  >
                    Tournament
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Table Name
                    </label>
                    <input
                      type="text"
                      placeholder={`e.g. ${currentUser?.name || 'Creator'}'s Table`}
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-black/40 border border-white/15 text-white text-sm focus:outline-none focus:border-[#d4af37]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-amber-400" />
                        <span>Code</span>
                      </label>
                      <span
                        className={cn(
                          'text-[11px] font-bold px-2 py-0.5 rounded-md',
                          tableCode.trim().length > 0
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                        )}
                      >
                        {tableCode.trim().length > 0 ? 'Private' : 'Public'}
                      </span>
                    </div>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        placeholder="e.g. 1234"
                        value={tableCode}
                        onChange={(e) => setTableCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        className="w-full pl-3.5 pr-20 py-2 rounded-xl bg-black/40 border border-white/15 text-amber-300 font-mono font-bold tracking-[0.2em] placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-500 text-sm focus:outline-none focus:border-[#d4af37]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (tableCode) {
                            setTableCode('');
                          } else {
                            const randomPin = String(Math.floor(1000 + Math.random() * 9000));
                            setTableCode(randomPin);
                          }
                        }}
                        className="absolute right-2 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
                      >
                        {tableCode ? 'Clear' : 'Random'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Max Seats ({maxSeats})</label>
                    <div className="flex items-center gap-2">
                      {[3, 5, 7].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => {
                            setMaxSeats(num);
                            if (minSeats > num) setMinSeats(num);
                            if (targetSurvivors >= num) setTargetSurvivors(Math.max(1, num - 1));
                          }}
                          className={cn(
                            'flex-1 py-1.5 rounded-xl text-sm font-mono font-bold border transition-colors cursor-pointer',
                            maxSeats === num
                              ? 'bg-[#d4af37]/20 border-[#d4af37] text-[#f5d97e]'
                              : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                          )}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">Turn Timer</label>
                    <div className="flex items-center gap-2">
                      {[
                        { label: '10s', val: 10 },
                        { label: '20s', val: 20 },
                        { label: '30s', val: 30 }
                      ].map((t) => (
                        <button
                          key={t.val}
                          type="button"
                          onClick={() => setActionTimeLimit(t.val)}
                          className={cn(
                            'flex-1 py-1.5 rounded-xl text-sm font-mono font-bold border transition-colors cursor-pointer',
                            actionTimeLimit === t.val
                              ? 'bg-[#d4af37]/20 border-[#d4af37] text-[#f5d97e]'
                              : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                          )}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {roomMode === 'regular' ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Min Bet (Game Coins) <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={minBet}
                          onChange={(e) => setMinBet(Math.max(1, Number(e.target.value)))}
                          className="w-full px-3.5 py-2 rounded-xl bg-black/40 border border-white/15 text-white font-mono text-sm focus:outline-none focus:border-[#d4af37]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-300 mb-1">
                          Max Bet (Game Coins) <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="number"
                          min={minBet}
                          value={maxBet}
                          onChange={(e) => setMaxBet(Math.max(1, Number(e.target.value)))}
                          className="w-full px-3.5 py-2 rounded-xl bg-black/40 border border-white/15 text-white font-mono text-sm focus:outline-none focus:border-[#d4af37]"
                        />
                      </div>
                    </div>

                    {(() => {
                      const isPrivateCodeReady = /^\d{4}$/.test(tableCode.trim());
                      const minDep = minRequiredBankroll;
                      const availWallet = Math.floor(currentUser?.balance || 0);
                      const presets = [
                        { label: 'Min', value: minDep },
                        { label: '25%', value: Math.max(minDep, Math.floor(availWallet * 0.25)) },
                        { label: '50%', value: Math.max(minDep, Math.floor(availWallet * 0.5)) },
                        { label: 'Max', value: Math.max(minDep, availWallet) },
                      ];
                      const insufficientForMin = isPrivateCodeReady && availWallet < minDep;
                      return (
                        <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
                              <Landmark className="w-4 h-4 shrink-0" />
                              <span>Host Bankroll Deposit</span>
                            </span>
                            <span className="text-xs text-slate-300 font-mono">
                              Wallet: <strong className="text-white">{availWallet.toLocaleString()}</strong>
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-3 px-3 py-1.5 rounded-lg bg-black/35 border border-white/10 text-xs">
                            <span className="text-slate-400 whitespace-nowrap truncate">
                              Min Bankroll <span className="font-mono text-slate-300">({minBet} × 10 × {maxSeats} seats)</span>
                            </span>
                            <span className="font-mono font-bold text-amber-300 whitespace-nowrap shrink-0">
                              {minDep.toLocaleString()} Coins
                            </span>
                          </div>

                          <div className="space-y-2">
                            <input
                              type="number"
                              min={minDep}
                              max={isPrivateCodeReady ? Math.max(minDep, availWallet) : undefined}
                              value={hostBankrollDeposit}
                              onChange={(e) => setHostBankrollDeposit(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                              className="w-full px-3.5 py-2 rounded-xl bg-black/50 border border-amber-400/40 text-amber-300 font-mono font-bold text-base focus:outline-none focus:border-[#d4af37]"
                            />
                            <div className="grid grid-cols-4 gap-2">
                              {presets.map((p) => {
                                const disabled = isPrivateCodeReady && p.value > availWallet;
                                const isActive = hostBankrollDeposit === p.value && !disabled;
                                return (
                                  <button
                                    key={p.label}
                                    type="button"
                                    disabled={disabled}
                                    onClick={() => setHostBankrollDeposit(p.value)}
                                    className={cn(
                                      'py-1.5 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                                      isActive
                                        ? 'bg-amber-400/25 border-amber-400 text-amber-200'
                                        : 'bg-black/40 hover:bg-black/60 border-white/10 text-slate-200'
                                    )}
                                  >
                                    {p.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {insufficientForMin ? (
                            <p className="text-[11px] text-rose-300 leading-snug">
                              Wallet balance ({availWallet.toLocaleString()}) is below the minimum required bankroll ({minDep.toLocaleString()}). Lower Min Bet or Max Seats to proceed.
                            </p>
                          ) : (
                            <p className="text-[11px] text-amber-200/85 leading-snug">
                              {isPrivateCodeReady
                                ? 'Private Host Bankroll Mode: deposited from your wallet on creation. Players buy in independent table chips and settle back to their wallet when leaving.'
                                : 'Set your table bankroll (min = Min Bet × 10 × Max Seats). Enter a 4-digit Code above to enable Private Host Bankroll mode with real wallet deposit & leave settlement.'}
                            </p>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="space-y-2.5 rounded-xl bg-black/30 border border-[#d4af37]/25 p-3.5">
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                      <span className="text-xs sm:text-sm font-bold text-[#f5d97e] flex items-center gap-1.5 truncate">
                        <Trophy className="w-4 h-4 shrink-0" />
                        <span className="truncate">Tournament Ticket & Equal Locked Allowance</span>
                      </span>
                      <span className="text-xs text-slate-300 whitespace-nowrap shrink-0">
                        Est. Pool: {Math.round(ticketPrice * maxSeats * (1 - (hostFeePct + 2) / 100))} Coins
                      </span>
                    </div>

                    {/* Ticket Price (Game Coins), Equal Locked Tournament Allowance, Min Bet, Min Seats */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-amber-300 mb-1 whitespace-nowrap">
                          Ticket Price <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={ticketPrice}
                          onChange={(e) => setTicketPrice(Math.max(1, Number(e.target.value)))}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-amber-400/30 text-[#ffc53d] font-mono font-bold text-sm focus:outline-none focus:border-[#d4af37]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-emerald-300 mb-1 whitespace-nowrap">
                          Locked Allowance <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="number"
                          min={100}
                          value={startingChips}
                          onChange={(e) => setStartingChips(Math.max(100, Number(e.target.value)))}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-emerald-400/30 text-emerald-300 font-mono font-bold text-sm focus:outline-none focus:border-[#d4af37]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-300 mb-1 whitespace-nowrap">
                          Min Bet <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={minBetChips}
                          onChange={(e) => setMinBetChips(Math.max(1, Number(e.target.value)))}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white font-mono text-sm focus:outline-none focus:border-[#d4af37]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-300 mb-1 whitespace-nowrap">
                          Min Seats (2–{maxSeats}) <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="number"
                          min={2}
                          max={maxSeats}
                          value={minSeats}
                          onChange={(e) => {
                            const val = Math.max(2, Math.min(maxSeats, Number(e.target.value)));
                            setMinSeats(val);
                            if (targetSurvivors >= val) setTargetSurvivors(Math.max(1, val - 1));
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white font-mono text-sm focus:outline-none focus:border-[#d4af37]"
                        />
                      </div>
                    </div>

                    {/* Win Conditions: Survivor Cap & Round Cap */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div
                        className={cn(
                          'p-2.5 rounded-xl border transition-colors',
                          isSurvivorCap ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-black/20 border-white/10 opacity-60'
                        )}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isSurvivorCap}
                              onChange={(e) => setIsSurvivorCap(e.target.checked)}
                              className="rounded accent-emerald-500"
                            />
                            <span>Survivor Cap</span>
                          </label>
                          <span className="text-[11px] text-emerald-300 font-mono">Knockout</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
                          <span>End at Top N Survivors:</span>
                          <input
                            type="number"
                            disabled={!isSurvivorCap}
                            min={1}
                            max={Math.max(1, minSeats - 1)}
                            value={targetSurvivors}
                            onChange={(e) =>
                              setTargetSurvivors(Math.max(1, Math.min(Math.max(1, minSeats - 1), Number(e.target.value))))
                            }
                            className="w-16 px-2 py-1 rounded bg-black/50 border border-white/15 text-white font-mono text-center text-xs"
                          />
                        </div>
                      </div>

                      <div
                        className={cn(
                          'p-2.5 rounded-xl border transition-colors',
                          isHardCapRounds ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-black/20 border-white/10 opacity-60'
                        )}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isHardCapRounds}
                              onChange={(e) => setIsHardCapRounds(e.target.checked)}
                              className="rounded accent-emerald-500"
                            />
                            <span>Round Cap</span>
                          </label>
                          <span className="text-[11px] text-emerald-300 font-mono">Max Hands</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
                          <span>Max Rounds:</span>
                          <input
                            type="number"
                            disabled={!isHardCapRounds}
                            min={3}
                            max={1000}
                            value={maxRounds}
                            onChange={(e) => setMaxRounds(Math.max(3, Math.min(1000, Number(e.target.value))))}
                            className="w-16 px-2 py-1 rounded bg-black/50 border border-white/15 text-white font-mono text-center text-xs"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Escalation Rules: Forced Ante & Double Blinds */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-2 rounded-xl bg-black/25 border border-white/10 flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isForcedAnte}
                            onChange={(e) => setIsForcedAnte(e.target.checked)}
                            className="rounded accent-[#d4af37]"
                          />
                          <span>Forced Ante (%)</span>
                        </label>
                        <input
                          type="number"
                          disabled={!isForcedAnte}
                          min={1}
                          max={5}
                          value={antePct}
                          onChange={(e) => setAntePct(Math.max(1, Math.min(5, Number(e.target.value))))}
                          className="w-14 px-2 py-1 rounded bg-black/50 border border-white/15 text-white font-mono text-center text-xs"
                        />
                      </div>

                      <div className="p-2 rounded-xl bg-black/25 border border-white/10 flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isScheduledEscalation}
                            onChange={(e) => setIsScheduledEscalation(e.target.checked)}
                            className="rounded accent-[#d4af37]"
                          />
                          <span>2x Blind Every Rds</span>
                        </label>
                        <input
                          type="number"
                          disabled={!isScheduledEscalation}
                          min={2}
                          max={30}
                          value={escalationRounds}
                          onChange={(e) => setEscalationRounds(Math.max(2, Math.min(30, Number(e.target.value))))}
                          className="w-14 px-2 py-1 rounded bg-black/50 border border-white/15 text-white font-mono text-center text-xs"
                        />
                      </div>
                    </div>

                    {/* Prize Distribution Mode & Host Fee */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                          Prize Pool Payout Rule
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setPrizeDistribution('survivorPaytable')}
                            className={cn(
                              'py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer',
                              prizeDistribution === 'survivorPaytable'
                                ? 'bg-[#d4af37]/20 border-[#d4af37] text-[#f5d97e]'
                                : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                            )}
                          >
                            Rank Paytable (1st/2nd/3rd)
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrizeDistribution('splitByChips')}
                            className={cn(
                              'py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer',
                              prizeDistribution === 'splitByChips'
                                ? 'bg-[#d4af37]/20 border-[#d4af37] text-[#f5d97e]'
                                : 'bg-black/30 border-white/10 text-slate-400 hover:text-white'
                            )}
                          >
                            Proportional by Allowance
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                          Host Fee (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={hostFeePct}
                          onChange={(e) => setHostFeePct(Math.max(0, Math.min(20, Number(e.target.value))))}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white font-mono text-sm focus:outline-none focus:border-[#d4af37]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {createError && (
                  <div className="text-xs sm:text-sm text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2">
                    {createError}
                  </div>
                )}
              </div>

              <div className="px-4 sm:px-5 py-3 border-t border-white/10 bg-black/25 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCreateRoom}
                  disabled={isCreating}
                  className="px-6 py-2 rounded-xl text-sm font-bold text-[#090d0b] bg-gradient-to-b from-[#f5d97e] to-[#c69c3a] hover:from-[#fae396] hover:to-[#d4ab46] transition-all cursor-pointer disabled:opacity-50"
                >
                  {isCreating ? 'Creating...' : 'Create & Enter'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CREATOR VERIFICATION MODAL */}
      <AnimatePresence>
        {showCreatorAuthModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowCreatorAuthModal(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.15 }}
              className="w-full max-w-md rounded-2xl bg-[#0d1424] border border-[#d8b36a]/35 shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-black/30">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-[#d4af37]" />
                  <h3 className="text-base font-bold text-white">Creator Identity Verification</h3>
                </div>
                <button
                  onClick={() => setShowCreatorAuthModal(false)}
                  className="text-slate-400 hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-sm">
                <p className="text-slate-300 leading-relaxed">
                  Switch to Creator perspective to view runtime statistics and table management.
                </p>
                {creatorAuthError && (
                  <div className="text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                    {creatorAuthError}
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreatorAuthModal(false)}
                    className="px-4 py-2 rounded-xl text-slate-300 bg-white/5 hover:bg-white/10 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleCreatorLogin}
                    className="px-5 py-2 rounded-xl font-bold text-[#090d0b] bg-[#d4af37] hover:bg-[#f5d97e] cursor-pointer"
                  >
                    Enable Creator View
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* GAME RUNTIME STATISTICS MODAL */}
      <AnimatePresence>
        {showStatsModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowStatsModal(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.15 }}
              className="w-full max-w-2xl rounded-2xl bg-[#0d1424] border border-[#d8b36a]/35 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/10 flex items-center justify-between bg-black/30">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <h3 className="text-sm sm:text-base font-bold text-white truncate">Game Statistics Overview</h3>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <button
                    onClick={loadRuntimeStats}
                    disabled={isLoadingStats}
                    className="px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={cn('w-3.5 h-3.5 sm:w-4 sm:h-4', isLoadingStats && 'animate-spin')} />
                    <span className="hidden sm:inline">Refresh</span>
                  </button>
                  <button
                    onClick={() => setShowStatsModal(false)}
                    className="text-slate-400 hover:text-white p-1.5 rounded-lg transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5 text-sm">
                {statsError ? (
                  <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300">
                    {statsError}
                  </div>
                ) : (
                  <>
                    {/* Primary Highlight: House Tokens Distributed & Total Users */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="rounded-xl bg-gradient-to-br from-[#101c34] to-[#0a1224] border border-[#d8b36a]/35 p-4 shadow-lg">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                            <CurrencyIcon currency="Chip" className="w-4 h-4" />
                            Platform Coins Distributed
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-500/30 font-medium">
                            Cumulative
                          </span>
                        </div>
                        <div className="text-2xl font-mono font-extrabold text-[#f5d97e] mt-2 flex items-baseline gap-2">
                          <span>{(serverStats?.houseDistributedTokens ?? 103400).toLocaleString()}</span>
                          <span className="text-xs font-sans text-slate-400 font-normal">Game Coins</span>
                        </div>
                        <div className="mt-2 pt-2 border-t border-white/10 text-xs text-slate-300 flex justify-between">
                          <span>Grants & Refills: {(serverStats?.tokensIssued ?? 65000).toLocaleString()}</span>
                          <span>Pot Settlements: {(serverStats?.tokensPaidOut ?? 38400).toLocaleString()}</span>
                        </div>
                      </div>

                      <div className="rounded-xl bg-gradient-to-br from-[#242116] to-[#17150e] border border-amber-500/40 p-4 shadow-lg">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                            <Users className="w-4 h-4" />
                            Total Registered Users
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-500/30 font-medium">
                            Platform
                          </span>
                        </div>
                        <div className="text-2xl font-mono font-extrabold text-white mt-2 flex items-baseline gap-2">
                          <span>{serverStats?.totalUsersCount ?? 13}</span>
                          <span className="text-xs font-sans text-slate-400 font-normal">Players</span>
                        </div>
                        <div className="mt-2 pt-2 border-t border-white/10 text-xs text-slate-300 flex justify-between">
                          <span>Active Seated: {serverStats?.seatedPlayersCount ?? 0}</span>
                          <span>Refills Claimed: {serverStats?.totalRefillsCount ?? 6}</span>
                        </div>
                      </div>
                    </div>

                    {/* Room & Platform Statistics */}
                    <div className="rounded-xl bg-black/35 border border-white/10 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold uppercase tracking-wider text-emerald-400">
                          1. Live Room Runtime Statistics
                        </span>
                        <span className="text-xs font-mono text-slate-400">
                          Uptime: {serverStats?.uptimeSeconds ?? 0}s
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="rounded-xl bg-white/5 p-3 border border-white/5">
                          <div className="text-xs text-slate-400">Active Tables</div>
                          <div className="text-lg font-mono font-bold text-white mt-1">
                            {serverStats?.activeRoomsCount ?? Object.values(tables).filter(t => t.status !== 'closed').length}
                          </div>
                        </div>
                        <div className="rounded-xl bg-white/5 p-3 border border-white/5">
                          <div className="text-xs text-slate-400">Seated Players</div>
                          <div className="text-lg font-mono font-bold text-emerald-400 mt-1">
                            {serverStats?.seatedPlayersCount ?? 0}
                          </div>
                        </div>
                        <div className="rounded-xl bg-white/5 p-3 border border-white/5">
                          <div className="text-xs text-slate-400">Total Rounds</div>
                          <div className="text-lg font-mono font-bold text-[#ffc53d] mt-1">
                            {serverStats?.totalRoundsPlayed ?? 0}
                          </div>
                        </div>
                        <div className="rounded-xl bg-white/5 p-3 border border-white/5">
                          <div className="text-xs text-slate-400">Table Visits</div>
                          <div className="text-lg font-mono font-bold text-sky-400 mt-1">
                            {serverStats?.totalVisits ?? 0}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl bg-black/35 border border-white/10 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold uppercase tracking-wider text-[#f5d97e]">
                          2. Active Rooms Breakdown (@randseed/server-sdk)
                        </span>
                        <span className="text-xs font-mono px-2.5 py-0.5 rounded bg-white/5 text-slate-300">
                          Rules: {serverStats?.rulesVersion || 'holdem-v1.0.0'}
                        </span>
                      </div>

                      <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                        {(serverStats?.rooms || []).map((room: any) => (
                          <div
                            key={room.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-white/5 px-3.5 py-2.5 border border-white/5 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-bold text-white truncate">{room.name}</span>
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase shrink-0',
                                  room.mode === 'tournament'
                                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                )}
                              >
                                {room.mode}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 sm:gap-4 font-mono text-slate-300 shrink-0">
                              <span>
                                Seats: <strong className="text-white">{room.seatedPlayers}/{room.maxSeats}</strong>
                              </span>
                              <span>
                                Rounds: <strong className="text-[#ffc53d]">{room.roundsPlayed}</strong>
                              </span>
                              <span>
                                Visits: <strong className="text-sky-400">{room.visits}</strong>
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MY STATS SLIDE-OVER PANEL ON HOME VIEW */}
      <RankWidget
        externalOpen={showMyStatsModal}
        onExternalClose={() => setShowMyStatsModal(false)}
        hideFloatingTrigger
      />
    </div>
  );
}
