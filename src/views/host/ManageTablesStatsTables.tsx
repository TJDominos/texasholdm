import React from 'react';
import { Activity, Users } from 'lucide-react';
import type { GameRecord, Table } from '@/store/gameStore';
import { cn } from '@/lib/utils';

export type ManageSortField = 'time' | 'rounds' | 'tournaments' | 'wager' | 'win' | 'profit';

export interface ManagePlayerStat {
  userId: string;
  name: string;
  firstSeen: number;
  totalRounds: number;
  wager: number;
  win: number;
  profit: number;
  tournaments: Set<string>;
}

interface ManageTablesStatsTablesProps {
  selectedTableId: string | 'all';
  selectedTable: Table | undefined;
  activeTab: 'players' | 'rounds';
  onChangeTab: (tab: 'players' | 'rounds') => void;
  sortedPlayerStats: ManagePlayerStat[];
  relevantRecords: GameRecord[];
  sortField: ManageSortField;
  sortAsc: boolean;
  onToggleSort: (field: ManageSortField) => void;
  page: number;
  roundsPage: number;
  rowsPerPage: number;
  onChangePage: (page: number) => void;
  onChangeRoundsPage: (page: number) => void;
}

const COIN_DOT = (
  <div className="w-3 h-3 rounded-full bg-[#ffc53d] border-[1px] border-[#eaaa08] shadow-[0_0_2px_rgba(255,197,61,0.4)] relative overflow-hidden flex-shrink-0">
    <div className="absolute top-0 right-0 w-1 h-1 bg-white/40 rounded-full blur-[1px]" />
  </div>
);

export function ManageTablesStatsTables({
  selectedTableId,
  selectedTable,
  activeTab,
  onChangeTab,
  sortedPlayerStats,
  relevantRecords,
  sortField,
  sortAsc,
  onToggleSort,
  page,
  roundsPage,
  rowsPerPage,
  onChangePage,
  onChangeRoundsPage,
}: ManageTablesStatsTablesProps) {
  const isSingleTournament =
    selectedTableId !== 'all' && selectedTable?.settings.mode === 'tournament';
  const flatRoundRows = relevantRecords.flatMap((r, rIndex) =>
    r.seatResults.map((sr) => ({
      ...sr,
      recordId: r.id,
      time: r.timestamp,
      roundNum: relevantRecords.length - rIndex,
    }))
  );

  return (
    <div className="bg-[#1a1c23] border border-white/5 rounded-2xl overflow-hidden flex flex-col">
      {selectedTableId === 'all' ? (
        <div className="flex border-b border-white/5">
          <div className="flex-1 py-4 flex items-center justify-center gap-2 font-bold uppercase tracking-wider text-xs text-emerald-400 border-b-2 border-emerald-400">
            <Users className="w-4 h-4" /> Player List
          </div>
        </div>
      ) : (
        <div className="flex border-b border-white/5">
          <button
            onClick={() => onChangeTab('players')}
            className={cn(
              'flex-1 py-4 flex items-center justify-center gap-2 font-bold uppercase tracking-wider text-xs transition-colors',
              activeTab === 'players'
                ? 'bg-white/5 text-emerald-400 border-b-2 border-emerald-400'
                : 'text-white/50 hover:text-white/80 hover:bg-white/5'
            )}
          >
            <Users className="w-4 h-4" /> Player List
          </button>
          <button
            onClick={() => onChangeTab('rounds')}
            className={cn(
              'flex-1 py-4 flex items-center justify-center gap-2 font-bold uppercase tracking-wider text-xs transition-colors',
              activeTab === 'rounds'
                ? 'bg-white/5 text-emerald-400 border-b-2 border-emerald-400'
                : 'text-white/50 hover:text-white/80 hover:bg-white/5'
            )}
          >
            <Activity className="w-4 h-4" />{' '}
            {isSingleTournament ? 'Tournament Data' : 'Round Data'}
          </button>
        </div>
      )}

      <div className="p-4">
        {selectedTableId === 'all' || activeTab === 'players' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-white/80">
              <thead className="text-xs uppercase text-white/40 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-semibold">Avatar</th>
                  <th className="px-4 py-3 font-semibold">Name</th>
                  <th
                    className="px-4 py-3 font-semibold cursor-pointer hover:text-white"
                    onClick={() => onToggleSort('time')}
                  >
                    Time {sortField === 'time' && (sortAsc ? '↑' : '↓')}
                  </th>
                  {isSingleTournament ? (
                    <th
                      className="px-4 py-3 font-semibold text-right cursor-pointer hover:text-white"
                      onClick={() => onToggleSort('tournaments')}
                    >
                      Tournament X {sortField === 'tournaments' && (sortAsc ? '↑' : '↓')}
                    </th>
                  ) : (
                    <th
                      className="px-4 py-3 font-semibold text-right cursor-pointer hover:text-white"
                      onClick={() => onToggleSort('rounds')}
                    >
                      Total Rounds {sortField === 'rounds' && (sortAsc ? '↑' : '↓')}
                    </th>
                  )}
                  <th
                    className="px-4 py-3 font-semibold text-right cursor-pointer hover:text-white"
                    onClick={() => onToggleSort('wager')}
                  >
                    <div className="flex items-center justify-end gap-1">
                      Wager {COIN_DOT} {sortField === 'wager' && (sortAsc ? ' ↑' : ' ↓')}
                    </div>
                  </th>
                  <th
                    className="px-4 py-3 font-semibold text-right cursor-pointer hover:text-white"
                    onClick={() => onToggleSort('win')}
                  >
                    <div className="flex items-center justify-end gap-1">
                      Win {COIN_DOT} {sortField === 'win' && (sortAsc ? ' ↑' : ' ↓')}
                    </div>
                  </th>
                  {!isSingleTournament && (
                    <th
                      className="px-4 py-3 font-semibold text-right cursor-pointer hover:text-white"
                      onClick={() => onToggleSort('profit')}
                    >
                      <div className="flex items-center justify-end gap-1">
                        Profit {COIN_DOT} {sortField === 'profit' && (sortAsc ? ' ↑' : ' ↓')}
                      </div>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {sortedPlayerStats.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-white/40">
                      No players have joined yet.
                    </td>
                  </tr>
                )}
                {sortedPlayerStats
                  .slice(page * rowsPerPage, (page + 1) * rowsPerPage)
                  .map((p) => (
                    <tr
                      key={p.userId}
                      className="border-b border-white/5 hover:bg-white/5 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#126b6f] to-[#0d4f52] flex items-center justify-center font-bold text-white shadow-inner text-xs">
                          {p.name.substring(0, 2).toUpperCase()}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-white">{p.name}</td>
                      <td className="px-4 py-3 text-white/60">
                        {new Date(p.firstSeen).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {isSingleTournament ? p.tournaments.size : p.totalRounds}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-yellow-400/80">
                        <div className="flex items-center justify-end gap-1">
                          {p.wager.toLocaleString()} {COIN_DOT}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-400/80">
                        <div className="flex items-center justify-end gap-1">
                          {p.win.toLocaleString()} {COIN_DOT}
                        </div>
                      </td>
                      {!isSingleTournament && (
                        <td
                          className={cn(
                            'px-4 py-3 text-right font-mono font-bold',
                            p.profit > 0
                              ? 'text-emerald-400'
                              : p.profit < 0
                              ? 'text-red-400'
                              : 'text-white/60'
                          )}
                        >
                          <div className="flex items-center justify-end gap-1">
                            {p.profit > 0 ? '+' : ''}
                            {p.profit.toLocaleString()} {COIN_DOT}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
              </tbody>
            </table>
            {sortedPlayerStats.length > rowsPerPage && (
              <div className="flex justify-between items-center p-4 text-white/50 text-xs">
                <span>
                  Showing {page * rowsPerPage + 1} to{' '}
                  {Math.min((page + 1) * rowsPerPage, sortedPlayerStats.length)} of{' '}
                  {sortedPlayerStats.length}
                </span>
                <div className="flex gap-2">
                  <button
                    disabled={page === 0}
                    onClick={() => onChangePage(page - 1)}
                    className="px-3 py-1 bg-white/5 disabled:opacity-30 rounded"
                  >
                    Prev
                  </button>
                  <button
                    disabled={(page + 1) * rowsPerPage >= sortedPlayerStats.length}
                    onClick={() => onChangePage(page + 1)}
                    className="px-3 py-1 bg-white/5 disabled:opacity-30 rounded"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : isSingleTournament && selectedTable ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-white/80">
              <thead className="text-xs uppercase text-white/40 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-semibold">Start Time</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Seats</th>
                  <th className="px-4 py-3 font-semibold">Duration (min)</th>
                  <th className="px-4 py-3 font-semibold">Rounds Played</th>
                  <th className="px-4 py-3 font-semibold">Prize / Winners</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-white/5 hover:bg-white/5 transition-colors">
                  <td className="px-4 py-3 text-white/60 whitespace-nowrap">
                    {new Date(selectedTable.createdAt || Date.now()).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-white/80 font-mono uppercase">
                    {selectedTable.status}
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {selectedTable.seats.filter((s) => s.userId).length} /{' '}
                    {selectedTable.settings.maxSeats}
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {selectedTable.status === 'waiting'
                      ? 0
                      : Math.floor((Date.now() - (selectedTable.createdAt || Date.now())) / 60000)}
                  </td>
                  <td className="px-4 py-3 font-mono">{relevantRecords.length}</td>
                  <td className="px-4 py-3 text-emerald-400 font-mono text-xs">
                    {selectedTable.status === 'closed'
                      ? [...sortedPlayerStats]
                          .sort((a, b) => b.win - a.win)
                          .slice(0, 3)
                          .map((w, idx) => (
                            <div key={w.userId}>
                              {idx + 1}. {w.name} ({w.win.toLocaleString()})
                            </div>
                          ))
                      : 'TBD'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-white/80">
              <thead className="text-xs uppercase text-white/40 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 font-semibold">Round</th>
                  <th className="px-4 py-3 font-semibold">Time</th>
                  <th className="px-4 py-3 font-semibold">Seat</th>
                  <th className="px-4 py-3 font-semibold">Avatar</th>
                  <th className="px-4 py-3 font-semibold">User Name</th>
                  <th className="px-4 py-3 font-semibold text-right">Bet</th>
                  <th className="px-4 py-3 font-semibold text-right">Side Bet</th>
                  <th className="px-4 py-3 font-semibold text-right">Win</th>
                  <th className="px-4 py-3 font-semibold text-right">Profit</th>
                </tr>
              </thead>
              <tbody>
                {flatRoundRows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="text-center py-8 text-white/40">
                      No rounds played yet.
                    </td>
                  </tr>
                )}
                {flatRoundRows
                  .slice(roundsPage * rowsPerPage, (roundsPage + 1) * rowsPerPage)
                  .map((sr, i) => (
                    <tr
                      key={`${sr.recordId}-${i}`}
                      className="border-b border-white/5 hover:bg-white/5 transition-colors"
                    >
                      <td className="px-4 py-3 text-white/60 font-mono">#{sr.roundNum}</td>
                      <td className="px-4 py-3 text-white/60 whitespace-nowrap">
                        {new Date(sr.time).toLocaleTimeString()}
                      </td>
                      <td className="px-4 py-3 text-white/60 font-mono">Seat {sr.seatIndex + 1}</td>
                      <td className="px-4 py-3">
                        <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-white font-bold text-[10px] select-none">
                          {(sr.userId || 'P').charAt(0).toUpperCase()}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-white">
                        {sr.userId?.startsWith('bot_')
                          ? `Bot ${sr.userId.split('_')[1]}`
                          : sr.userId || 'Empty'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-white/80">
                        ${sr.bet.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-white/60">
                        ${(sr.sideBet || 0).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-400">
                        ${(sr.win || 0).toLocaleString()}
                      </td>
                      <td
                        className={cn(
                          'px-4 py-3 text-right font-mono font-bold',
                          sr.net > 0
                            ? 'text-emerald-400'
                            : sr.net < 0
                            ? 'text-red-400'
                            : 'text-white/60'
                        )}
                      >
                        {sr.net > 0 ? '+' : ''}
                        {sr.net.toLocaleString()}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {flatRoundRows.length > rowsPerPage && (
              <div className="flex justify-between items-center p-4 text-white/50 text-xs">
                <span>
                  Showing {roundsPage * rowsPerPage + 1} to{' '}
                  {Math.min((roundsPage + 1) * rowsPerPage, flatRoundRows.length)} of{' '}
                  {flatRoundRows.length}
                </span>
                <div className="flex gap-2">
                  <button
                    disabled={roundsPage === 0}
                    onClick={() => onChangeRoundsPage(roundsPage - 1)}
                    className="px-3 py-1 bg-white/5 disabled:opacity-30 rounded"
                  >
                    Prev
                  </button>
                  <button
                    disabled={(roundsPage + 1) * rowsPerPage >= flatRoundRows.length}
                    onClick={() => onChangeRoundsPage(roundsPage + 1)}
                    className="px-3 py-1 bg-white/5 disabled:opacity-30 rounded"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
