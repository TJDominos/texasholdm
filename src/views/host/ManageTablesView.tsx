import React, { useMemo, useState } from 'react';
import { useGameStore } from '@/store/gameStore';
import { Loader2, Play, Plus, Settings, Share2, XCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { HeaderUI } from '@/components/blackjack/HeaderUI';
import { ConfirmModal } from '@/components/blackjack/ConfirmModal';
import {
  ManageTablesStatsTables,
  type ManagePlayerStat,
  type ManageSortField,
} from './ManageTablesStatsTables';

export function ManageTablesView({
  onNavigate,
  onToggleSidebar,
  initialTableId,
}: {
  onNavigate: (
    view: 'lobby' | 'create' | 'table' | 'host_table' | 'manage_tables',
    editId?: string
  ) => boolean | void;
  onToggleSidebar?: () => void;
  initialTableId?: string | null;
}) {
  const { tables, currentUser, gameRecords, closeTable } = useGameStore();
  const [selectedTableId, setSelectedTableId] = useState<string | 'all'>(
    initialTableId || 'all'
  );
  const [activeTab, setActiveTab] = useState<'players' | 'rounds'>('players');
  const [sortField, setSortField] = useState<ManageSortField>('profit');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [page, setPage] = useState<number>(0);
  const [roundsPage, setRoundsPage] = useState<number>(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title?: string;
    message: string | React.ReactNode;
    confirmText?: string;
    cancelText?: string;
    onConfirm: () => void;
    onCancel?: () => void;
  } | null>(null);
  const [showWithdrawPopup, setShowWithdrawPopup] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [isWithdrawing, setIsWithdrawing] = useState(false);

  const rowsPerPage = 50;

  const myTables = Object.values(tables)
    .filter((t) => t.houseId === currentUser?.id)
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  const selectedTables = useMemo(() => {
    if (selectedTableId === 'all') return myTables;
    return myTables.filter((t) => t.id === selectedTableId);
  }, [myTables, selectedTableId]);

  const selectedTableIds = useMemo(() => selectedTables.map((t) => t.id), [selectedTables]);

  const relevantRecords = useMemo(
    () =>
      gameRecords
        .filter((r) => selectedTableIds.includes(r.tableId))
        .sort((a, b) => b.timestamp - a.timestamp),
    [gameRecords, selectedTableIds]
  );

  const playerStats = useMemo<ManagePlayerStat[]>(() => {
    const stats: Record<string, ManagePlayerStat> = {};
    relevantRecords.forEach((record) => {
      const isTournament = tables[record.tableId]?.settings.mode === 'tournament';
      const usersInRecord = new Set<string>();
      record.seatResults.forEach((sr) => {
        if (sr.userId && !sr.userId.startsWith('bot_')) {
          if (!stats[sr.userId]) {
            stats[sr.userId] = {
              userId: sr.userId,
              name: sr.userId,
              firstSeen: record.timestamp,
              totalRounds: 0,
              wager: 0,
              win: 0,
              profit: 0,
              tournaments: new Set<string>(),
            };
          }
          const p = stats[sr.userId];
          if (!usersInRecord.has(sr.userId)) {
            p.totalRounds++;
            usersInRecord.add(sr.userId);
          }
          p.wager += sr.bet;
          const winAmount = sr.bet + sr.net;
          p.win += winAmount > 0 ? winAmount : 0;
          if (!isTournament) p.profit -= sr.net;
          else p.tournaments.add(record.tableId);
          if (record.timestamp < p.firstSeen) p.firstSeen = record.timestamp;
        }
      });
    });
    return Object.values(stats);
  }, [relevantRecords, tables]);

  const sortedPlayerStats = useMemo(() => {
    const getters: Record<ManageSortField, (p: ManagePlayerStat) => number> = {
      time: (p) => p.firstSeen,
      rounds: (p) => p.totalRounds,
      tournaments: (p) => p.tournaments.size,
      wager: (p) => p.wager,
      win: (p) => p.win,
      profit: (p) => p.profit,
    };
    const getVal = getters[sortField];
    return [...playerStats].sort((a, b) => (sortAsc ? getVal(a) - getVal(b) : getVal(b) - getVal(a)));
  }, [playerStats, sortField, sortAsc]);

  const handleCloseTable = (tableId: string) => {
    setConfirmAction({
      title: 'Close Table',
      message:
        "Are you sure you want to close this table? Remaining liquidity will be available for withdrawal, and players' locked funds will be returned.",
      confirmText: 'Close Table',
      onConfirm: async () => {
        setConfirmAction(null);
        await closeTable(tableId);
        if (myTables.length === 1) onNavigate('table');
      },
      onCancel: () => setConfirmAction(null),
    });
  };

  const singleTable = selectedTableId !== 'all' ? selectedTables[0] : undefined;
  const totalProfitAll = playerStats.reduce((sum, p) => sum + p.profit, 0);

  return (
    <div className="w-full h-full flex flex-col bg-[#0f1118]">
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -50 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 bg-[#1a1c23] border border-red-500/50 shadow-[0_0_20px_rgba(239,68,68,0.2)] text-white px-6 py-3 rounded-full z-[100] font-bold"
          >
            {toastMessage}
          </motion.div>
        )}

        {showWithdrawPopup && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-[#1a1c23] border border-white/10 rounded-3xl p-6 w-full max-w-md shadow-2xl flex flex-col gap-4"
            >
              <h2 className="text-xl font-bold text-white uppercase tracking-wider">
                Return Liquidity to Balance
              </h2>
              <div className="bg-white/5 rounded-xl p-4 text-center">
                <div className="text-white/50 text-xs uppercase font-bold tracking-wider mb-1">
                  Available Liquidity
                </div>
                <div className="text-2xl font-mono text-[#2ebaba]">
                  {Number(withdrawAmount).toLocaleString()} Gcoin
                </div>
              </div>

              <div className="flex gap-3 mt-2">
                <button
                  className="flex-1 bg-white/5 py-3 rounded-xl text-white font-bold hover:bg-white/10 transition-colors"
                  onClick={() => setShowWithdrawPopup(false)}
                >
                  CANCEL
                </button>
                <button
                  className="flex-1 bg-[#20a37c] py-3 rounded-xl text-white font-bold hover:bg-[#1b8c6a] transition-colors flex items-center justify-center gap-2"
                  onClick={() => {
                    setIsWithdrawing(true);
                    setTimeout(() => {
                      useGameStore
                        .getState()
                        .withdrawLiquidity(selectedTableId, Number(withdrawAmount));
                      setIsWithdrawing(false);
                      setShowWithdrawPopup(false);
                      setToastMessage('Liquidity returned to your Game Coins balance.');
                      setTimeout(() => setToastMessage(null), 3000);
                    }, 500);
                  }}
                >
                  {isWithdrawing ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    'CONFIRM RETURN'
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <HeaderUI
        onLeave={() =>
          onNavigate(
            'table',
            selectedTableId !== 'all' ? selectedTableId : initialTableId || undefined
          )
        }
        onToggleSidebar={onToggleSidebar}
        isMuted={false}
        setIsMuted={() => {}}
      />

      <main className="flex-1 overflow-y-auto px-4 py-8 hide-scrollbar">
        <div className="max-w-[1024px] mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black uppercase text-white drop-shadow-md">
                Manage Tables
              </h1>
              <p className="text-emerald-400 text-sm mt-1">
                Manage your tables and view player statistics
              </p>
            </div>
            <div className="flex flex-wrap gap-2 w-full sm:w-auto">
              <button
                onClick={() => onToggleSidebar && onToggleSidebar()}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-purple-500/20 text-purple-400 hover:bg-purple-500/30 rounded-lg font-bold uppercase text-xs tracking-wider transition-colors border border-purple-500/30"
              >
                View Lobby
              </button>
              <button
                onClick={() => onNavigate('host_table')}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 rounded-lg font-bold uppercase text-xs tracking-wider transition-colors border border-emerald-500/30"
              >
                <Plus className="w-4 h-4" /> Host New Table
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pb-2">
            <button
              onClick={() => setSelectedTableId('all')}
              className={cn(
                'px-5 py-2.5 rounded-full text-sm font-bold whitespace-nowrap transition-all border border-white/10 shrink-0',
                selectedTableId === 'all'
                  ? 'bg-[#126b6f] text-white shadow-lg border-[#28a19b]/50'
                  : 'bg-white/5 text-white/60 hover:bg-white/10 hover:text-white'
              )}
            >
              All My Tables
            </button>
            {myTables.map((table) => (
              <button
                key={table.id}
                onClick={() => setSelectedTableId(table.id)}
                className={cn(
                  'px-5 py-2.5 rounded-full text-sm font-bold whitespace-nowrap transition-all border border-white/10 shrink-0 flex items-center gap-2',
                  selectedTableId === table.id
                    ? 'bg-[#126b6f] text-white shadow-lg border-[#28a19b]/50'
                    : 'bg-white/5 text-white/60 hover:bg-white/10 hover:text-white'
                )}
              >
                {table.settings.mode === 'tournament' && (
                  <span className="text-yellow-400 text-xs px-1.5 py-0.5 rounded border border-yellow-400/30 bg-yellow-400/10 mr-1">
                    T
                  </span>
                )}
                {table.name}
                <div
                  className={cn(
                    'w-2 h-2 rounded-full',
                    table.status === 'playing'
                      ? 'bg-emerald-400'
                      : table.status === 'closed' || table.status === 'closing'
                      ? 'bg-red-500'
                      : 'bg-yellow-400'
                  )}
                />
              </button>
            ))}
          </div>

          {selectedTableId === 'all' && myTables.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-[#1a1c23] border border-white/5 rounded-xl p-4 flex flex-col items-center">
                <span className="text-white/40 text-xs font-bold uppercase mb-1">Total Visits</span>
                <span className="text-white font-mono font-bold text-lg">
                  {myTables.reduce((sum, t) => sum + (t.visits || 0), 0)}
                </span>
              </div>
              <div className="bg-[#1a1c23] border border-white/5 rounded-xl p-4 flex flex-col items-center">
                <span className="text-white/40 text-xs font-bold uppercase mb-1">Total Players</span>
                <span className="text-white font-mono font-bold text-lg">{playerStats.length}</span>
              </div>
              <div className="bg-[#1a1c23] border border-white/5 rounded-xl p-4 flex flex-col items-center">
                <span className="text-white/40 text-xs font-bold uppercase mb-1">Total Profit</span>
                <span
                  className={cn(
                    'font-mono font-bold text-lg',
                    totalProfitAll > 0
                      ? 'text-emerald-400'
                      : totalProfitAll < 0
                      ? 'text-red-400'
                      : 'text-white'
                  )}
                >
                  {totalProfitAll < 0 ? '-' : ''}
                  {Math.abs(totalProfitAll).toLocaleString()}
                </span>
              </div>
              <div className="bg-[#1a1c23] border border-white/5 rounded-xl p-4 flex flex-col items-center">
                <span className="text-white/40 text-xs font-bold uppercase mb-1">Total Fees</span>
                <span className="text-yellow-400 font-mono font-bold text-lg">
                  {myTables
                    .filter((t) => t.settings.mode === 'tournament')
                    .reduce((sum, t) => sum + (t.liquidity || 0), 0)
                    .toLocaleString()}
                </span>
              </div>
            </div>
          )}

          {singleTable && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
                <div className="bg-[#1a1c23] border border-white/5 rounded-xl p-4 flex flex-col items-center">
                  <span className="text-white/40 text-xs font-bold uppercase mb-1">Mode</span>
                  <span
                    className={cn(
                      'font-mono text-sm uppercase',
                      singleTable.settings.mode === 'tournament'
                        ? 'text-yellow-400'
                        : 'text-blue-400'
                    )}
                  >
                    {singleTable.settings.mode || 'REGULAR'}
                  </span>
                </div>
                <div className="bg-[#1a1c23] border border-white/5 rounded-xl p-4 flex flex-col items-center">
                  <span className="text-white/40 text-xs font-bold uppercase mb-1">Status</span>
                  <span className="text-white font-mono">{singleTable.status.toUpperCase()}</span>
                </div>
                <div className="bg-[#1a1c23] border border-white/5 rounded-xl p-4 flex flex-col items-center">
                  <span className="text-white/40 text-xs font-bold uppercase mb-1">
                    {singleTable.settings.mode === 'tournament' ? 'Fees' : 'Liquidity'}
                  </span>
                  <span className="text-yellow-400 font-mono font-bold">
                    ${singleTable.liquidity.toLocaleString()}
                  </span>
                </div>
                <div className="bg-[#1a1c23] border border-white/5 rounded-xl p-4 flex flex-col items-center">
                  <span className="text-white/40 text-[10px] sm:text-xs font-bold uppercase mb-1 truncate">
                    {singleTable.settings.mode === 'tournament'
                      ? 'Ticket Rev/Chips'
                      : 'Min/Max Bet'}
                  </span>
                  <span className="text-white font-mono text-sm text-center">
                    {singleTable.settings.mode === 'tournament'
                      ? `$${(singleTable.settings.tournament?.ticketPrice || 0) * playerStats.length} / ${Object.values(
                          singleTable.userBalances
                        ).reduce((sum: number, ub: any) => sum + ub.balance, 0)}`
                      : `$${singleTable.settings.minBet} / $${singleTable.settings.maxBet}`}
                  </span>
                </div>
                <div className="bg-[#1a1c23] border border-white/5 rounded-xl p-4 flex flex-col items-center">
                  <span className="text-white/40 text-xs font-bold uppercase mb-1">Players</span>
                  <span className="text-white font-mono">
                    {singleTable.seats.filter((s) => s.userId).length} /{' '}
                    {singleTable.settings.maxSeats}
                  </span>
                </div>
                <div className="bg-[#1a1c23] border border-white/5 rounded-xl p-4 flex flex-col items-center">
                  <span className="text-white/40 text-[10px] sm:text-xs font-bold uppercase mb-1">
                    Total Visits
                  </span>
                  <span className="text-white font-mono">{singleTable.visits || 0}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 w-full">
                <button
                  onClick={() => onNavigate('host_table', selectedTableId)}
                  disabled={
                    singleTable.settings.mode === 'tournament' && singleTable.status !== 'waiting'
                  }
                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-bold uppercase text-xs border bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 border-blue-500/30 disabled:opacity-40"
                >
                  <Settings className="w-4 h-4" /> Edit
                </button>

                {singleTable.status === 'closed' && singleTable.settings.mode !== 'tournament' ? (
                  <button
                    onClick={() => useGameStore.getState().resumeTable(selectedTableId)}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 rounded-lg font-bold uppercase text-xs border border-emerald-500/30"
                  >
                    <Play className="w-4 h-4" /> Start
                  </button>
                ) : (
                  <button
                    onClick={() => handleCloseTable(selectedTableId)}
                    disabled={singleTable.status === 'closed' || singleTable.status === 'closing'}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-bold uppercase text-xs border bg-red-500/20 text-red-400 hover:bg-red-500/30 border-red-500/30 disabled:opacity-40"
                  >
                    <XCircle className="w-4 h-4" />{' '}
                    {singleTable.status === 'closed'
                      ? 'Closed'
                      : singleTable.status === 'closing'
                      ? 'Closing...'
                      : 'Close'}
                  </button>
                )}

                <button
                  onClick={() => {
                    setToastMessage(`Table route: /t/${selectedTableId}`);
                    setTimeout(() => setToastMessage(null), 3000);
                  }}
                  disabled={singleTable.status === 'closed' || singleTable.status === 'closing'}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-bold uppercase text-xs border bg-orange-500/20 text-orange-400 hover:bg-orange-500/30 border-orange-500/30 disabled:opacity-40"
                >
                  <Share2 className="w-4 h-4" /> Copy Link
                </button>

                <button
                  onClick={() => onNavigate('table', selectedTableId)}
                  disabled={singleTable.status === 'closed' || singleTable.status === 'closing'}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-bold uppercase text-xs border bg-purple-500/20 text-purple-400 hover:bg-purple-500/30 border-purple-500/30 disabled:opacity-40"
                >
                  <Play className="w-4 h-4" /> Enter Table
                </button>

                <button
                  onClick={() => {
                    if (singleTable.status !== 'closed') {
                      setToastMessage('Close the table before withdrawing.');
                      setTimeout(() => setToastMessage(null), 3000);
                      return;
                    }
                    setWithdrawAmount(singleTable.liquidity.toString());
                    setShowWithdrawPopup(true);
                  }}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-indigo-500/20 text-indigo-400 hover:bg-indigo-500/30 rounded-lg font-bold uppercase text-xs border border-indigo-500/30"
                >
                  {singleTable.settings.mode === 'tournament'
                    ? 'Withdraw Fees'
                    : 'Withdraw Liquidity'}
                </button>
              </div>
            </div>
          )}

          <ManageTablesStatsTables
            selectedTableId={selectedTableId}
            selectedTable={singleTable}
            activeTab={activeTab}
            onChangeTab={setActiveTab}
            sortedPlayerStats={sortedPlayerStats}
            relevantRecords={relevantRecords}
            sortField={sortField}
            sortAsc={sortAsc}
            onToggleSort={(field) => {
              setSortField(field);
              setSortAsc(field === sortField ? !sortAsc : false);
            }}
            page={page}
            roundsPage={roundsPage}
            rowsPerPage={rowsPerPage}
            onChangePage={setPage}
            onChangeRoundsPage={setRoundsPage}
          />
        </div>
      </main>

      {confirmAction && (
        <ConfirmModal action={confirmAction} onClose={() => setConfirmAction(null)} />
      )}
    </div>
  );
}
