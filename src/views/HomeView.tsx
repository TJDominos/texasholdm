import React, { useMemo, useState } from 'react';
import { BarChart3, ChevronRight, Plus, TrendingUp } from 'lucide-react';
import {
  useGameStore,
  isPrivateTableLockedForUser,
  getRuntimeGameStats,
} from '@/store/gameStore';
import { RankWidget } from '@/components/blackjack/RankWidget';
import { RoyalBlackjackLogo } from '@/components/blackjack/DealerAreaUI';
import { CoinBalanceDropdown } from '@/components/blackjack/CoinBalanceDropdown';
import {
  POKER_HAND_RANKINGS,
  FeaturedPokerHandStage,
} from '@/components/blackjack/PokerHandsShowcase';
import {
  LobbyTableFloor,
  type OnlinePlayerEntry,
  type RoomFilter,
} from './home/LobbyTableFloor';
import { LobbyGuidePanel, type LobbyGuideTab } from './home/LobbyGuidePanel';
import { CreateCustomTableModal } from './home/CreateCustomTableModal';
import { CreatorModals } from './home/CreatorModals';

interface HomeViewProps {
  onSelectTable: (tableId: string) => void;
  onNavigate: (
    view: 'lobby' | 'table' | 'host_table' | 'manage_tables',
    tableId?: string
  ) => void;
}

export function HomeView({ onSelectTable, onNavigate }: HomeViewProps) {
  const {
    tables,
    currentUser,
    isGameOwner,
    onlinePlayers,
    unlockedTableIds,
    createTable,
    verifyPublisher,
    roomStatus,
    roomError,
    reconnectRoom,
  } = useGameStore();

  const [roomFilter, setRoomFilter] = useState<RoomFilter>('regular');
  const [tableViewOverride, setTableViewOverride] = useState<'auto' | 'cards' | 'list'>('auto');
  const [activeRulesTab, setActiveRulesTab] = useState<LobbyGuideTab>('hands');
  const [selectedHandRank, setSelectedHandRank] = useState<number>(1);
  const [isMobileOnlineExpanded, setIsMobileOnlineExpanded] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showMyStatsModal, setShowMyStatsModal] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [showCreatorAuthModal, setShowCreatorAuthModal] = useState(false);
  const [creatorAuthError, setCreatorAuthError] = useState<string | null>(null);
  const [serverStats, setServerStats] = useState<any>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(false);

  const userHostedTables = useMemo(
    () =>
      Object.values(tables).filter(
        (t) => t.houseId === currentUser?.id && t.status !== 'closed'
      ),
    [tables, currentUser?.id]
  );

  const realOnlineList = useMemo<OnlinePlayerEntry[]>(() => {
    const map = new Map<string, OnlinePlayerEntry>();

    for (const p of onlinePlayers) {
      if (!p.userId || p.userId === 'connecting_player') continue;
      const isMe = p.userId === currentUser?.id;
      map.set(p.userId, {
        userId: p.userId,
        name: isMe ? currentUser.name || p.name : p.name,
        avatar: isMe ? currentUser.avatar || p.avatar : p.avatar,
        isGameCreator: isMe
          ? Boolean(isGameOwner || p.isGameCreator)
          : Boolean(p.isGameCreator),
        tableId: p.tableId,
        tableName: p.tableName,
        isPlaying: p.isPlaying,
      });
    }

    for (const t of Object.values(tables)) {
      if (t.status === 'closed' || t.status === 'closing') continue;
      for (const s of t.seats) {
        if (!s.userId || s.userId.startsWith('bot_') || s.userId === 'connecting_player') {
          continue;
        }
        const existing = map.get(s.userId);
        if (!existing && onlinePlayers.length > 0) continue;
        const isMe = s.userId === currentUser?.id;
        map.set(s.userId, {
          userId: s.userId,
          name: isMe
            ? currentUser?.name || s.name || 'Player'
            : existing?.name || s.name || s.userId.substring(0, 12),
          avatar: isMe ? currentUser?.avatar || s.avatar : existing?.avatar || s.avatar,
          isGameCreator: isMe
            ? Boolean(isGameOwner || existing?.isGameCreator)
            : Boolean(existing?.isGameCreator),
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

  const filteredRooms = useMemo(() => {
    let list = Object.values(tables).filter(
      (t) => t.status !== 'closed' && t.status !== 'closing'
    );
    if (roomFilter === 'regular') {
      list = list.filter((t) => t.settings.mode !== 'tournament');
    } else if (roomFilter === 'tournament') {
      list = list.filter((t) => t.settings.mode === 'tournament');
    }
    list.sort((a, b) => {
      if (a.houseId === 'system' && b.houseId !== 'system') return -1;
      if (b.houseId === 'system' && a.houseId !== 'system') return 1;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
    return list;
  }, [tables, roomFilter]);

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
        setServerStats(await res.json());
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

  const activeHand =
    POKER_HAND_RANKINGS.find((h) => h.rank === selectedHandRank) || POKER_HAND_RANKINGS[0];
  const allLiveTables = Object.values(tables).filter(
    (t) => t.status !== 'closed' && t.status !== 'closing'
  );
  const mySeatedLiveTable =
    currentUser && currentUser.id !== 'connecting_player'
      ? allLiveTables.find(
          (t) =>
            t.status === 'playing' &&
            t.seats.some((s) => s.userId === currentUser.id && s.hand !== null)
        ) ||
        allLiveTables.find((t) =>
          t.seats.some((s) => s.userId === currentUser.id)
        )
      : undefined;
  const quickSeatTable =
    allLiveTables.find(
      (t) =>
        t.settings.mode !== 'tournament' &&
        !isPrivateTableLockedForUser(t, currentUser?.id, unlockedTableIds) &&
        t.seats.filter((s) => s.userId !== null && !s.userId.startsWith('bot_')).length <
          t.settings.maxSeats
    ) || allLiveTables[0];

  return (
    <div className="w-full h-full max-w-[1280px] mx-auto flex flex-col bg-[#060912] text-slate-100 select-none overflow-hidden relative">
      <div
        className="absolute inset-0 pointer-events-none z-0"
        style={{
          background:
            'radial-gradient(circle at 20% 18%, rgba(28, 62, 122, 0.32) 0%, transparent 55%), radial-gradient(circle at 82% 14%, rgba(216, 179, 106, 0.14) 0%, transparent 50%)',
        }}
      />

      <div className="relative z-10 w-full h-full flex flex-col overflow-hidden">
        <header className="relative z-40 w-full h-14 sm:h-16 shrink-0 bg-[#0a1020]/95 border-b border-[#d8b36a]/25 px-4 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
            <RoyalBlackjackLogo className="w-8 h-8 sm:w-9 sm:h-9 rounded-full shadow-md shrink-0" />
            <span className="text-sm sm:text-lg md:text-2xl font-extrabold tracking-[0.12em] text-[#f5e6c8] whitespace-nowrap truncate">
              <span className="hidden sm:inline">ROYAL </span>HOLD&apos;EM
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 min-w-0">
            {currentUser && (
              <CoinBalanceDropdown displayBalance={currentUser.balance} showLabel />
            )}

            {currentUser && (
              <button
                type="button"
                onClick={() => setShowMyStatsModal(true)}
                title="My Stats"
                className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-semibold text-[#f0d89e] bg-[#d8b36a]/12 hover:bg-[#d8b36a]/20 border border-[#d8b36a]/35 hover:border-[#d8b36a]/55 transition-colors whitespace-nowrap cursor-pointer min-h-[40px]"
              >
                <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#f0d89e] shrink-0" />
                <span className="hidden sm:inline">My Stats</span>
                <span className="sm:hidden">Stats</span>
              </button>
            )}

            {Boolean(isGameOwner) && (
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

        <main className="flex-1 min-h-0 w-full p-4 pb-6 lg:pb-4 flex flex-col gap-4 overflow-y-auto overflow-x-hidden lg:overflow-hidden hide-scrollbar-custom">
          {/* TOP HERO BAND */}
          <section className="shrink-0 relative rounded-2xl bg-gradient-to-r from-[#0c1831] via-[#0a1326] to-[#081020] border border-[#d8b36a]/25 px-4 py-3.5 sm:px-6 sm:py-4 overflow-hidden">
            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              <div className="lg:col-span-6 flex flex-col gap-2.5 min-w-0">
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-y-1 sm:gap-x-2.5 text-xs text-slate-400 font-medium tabular-nums">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span className="text-[#f0d89e] font-semibold">
                      Monte Carlo Poker Lounge
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>52-Card VRF</span>
                  </div>
                  <span className="hidden sm:inline" aria-hidden="true">
                    ·
                  </span>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span>{realOnlineList.length} Online</span>
                    <span aria-hidden="true">·</span>
                    <span>{allLiveTables.length} Live Tables</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {mySeatedLiveTable ? (
                    <button
                      type="button"
                      onClick={() => onSelectTable(mySeatedLiveTable.id)}
                      className="min-h-[40px] px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-bold text-[#060912] bg-gradient-to-b from-[#34d399] to-[#10b981] hover:from-[#6ee7b7] hover:to-[#34d399] shadow-[0_6px_18px_rgba(16,185,129,0.32)] transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <span>
                        {mySeatedLiveTable.status === 'playing'
                          ? `Resume ${mySeatedLiveTable.name}`
                          : `Return to ${mySeatedLiveTable.name}`}
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  ) : (
                    quickSeatTable && (
                      <button
                        type="button"
                        onClick={() => onSelectTable(quickSeatTable.id)}
                        className="min-h-[40px] px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-bold text-[#060912] bg-gradient-to-b from-[#f0d89e] to-[#c49744] hover:from-[#f6e3b4] hover:to-[#d8b36a] shadow-[0_6px_18px_rgba(216,179,106,0.28)] transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <span>Quick Seat</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-[#f0d89e] bg-white/[0.04] hover:bg-white/[0.09] border border-[#d8b36a]/35 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Host Table</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <FeaturedPokerHandStage hand={activeHand} compact />
              </div>
            </div>
          </section>

          {/* BOTTOM 2-ZONE FLOOR */}
          <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 gap-4 lg:overflow-hidden">
            <LobbyTableFloor
              tables={tables}
              filteredRooms={filteredRooms}
              userHostedTablesCount={userHostedTables.length}
              realOnlineList={realOnlineList}
              currentUser={currentUser}
              unlockedTableIds={unlockedTableIds}
              roomFilter={roomFilter}
              effectiveTableView={effectiveTableView}
              roomStatus={roomStatus}
              roomError={roomError}
              onChangeRoomFilter={setRoomFilter}
              onChangeTableView={(v) => setTableViewOverride(v)}
              onSelectTable={onSelectTable}
              onManageTables={() => onNavigate('manage_tables')}
              onOpenCreateModal={() => setShowCreateModal(true)}
              onReconnectRoom={() => reconnectRoom()}
            />

            <LobbyGuidePanel
              activeRulesTab={activeRulesTab}
              selectedHandRank={selectedHandRank}
              isMobileExpanded={isMobileOnlineExpanded}
              onToggleMobileExpanded={() => setIsMobileOnlineExpanded((prev) => !prev)}
              onSelectTab={(tab) => {
                setActiveRulesTab(tab);
                setIsMobileOnlineExpanded(true);
              }}
              onSelectHandRank={setSelectedHandRank}
            />
          </div>
        </main>
      </div>

      <CreateCustomTableModal
        isOpen={showCreateModal}
        currentUser={currentUser}
        onCreateTable={createTable}
        onCreated={onSelectTable}
        onClose={() => setShowCreateModal(false)}
      />

      <CreatorModals
        showCreatorAuthModal={showCreatorAuthModal}
        creatorAuthError={creatorAuthError}
        onCloseCreatorAuth={() => setShowCreatorAuthModal(false)}
        onConfirmCreatorLogin={handleCreatorLogin}
        showStatsModal={showStatsModal}
        serverStats={serverStats}
        statsError={statsError}
        isLoadingStats={isLoadingStats}
        tables={tables}
        onRefreshStats={() => void loadRuntimeStats(false)}
        onCloseStats={() => setShowStatsModal(false)}
      />

      <RankWidget
        externalOpen={showMyStatsModal}
        onExternalClose={() => setShowMyStatsModal(false)}
        hideFloatingTrigger
      />
    </div>
  );
}
