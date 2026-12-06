import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Crown, Coins, User, Trophy } from 'lucide-react';
import { Table, GameRecord, useGameStore } from '@/store/gameStore';
import { useUIStore, selectPersonaComboOffset } from '@/store/uiStore';
import { cn } from '@/lib/utils';
import {
  mergeTableRounds,
  computeMyTableStats,
  computeTableLeaderboard,
} from './playBoard/playBoardStats';

interface TablePlayersSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  table: Table;
  gameRecords: GameRecord[];
  /** When true, expands without a click-blocking backdrop so the player can keep playing live */
  docked?: boolean;
}

export function TablePlayersSidebar({
  isOpen,
  onClose,
  table,
  gameRecords,
  docked = false,
}: TablePlayersSidebarProps) {
  const { currentUser, isGameOwner, onlinePlayers, tables } = useGameStore();
  const personaComboOffset = useUIStore(selectPersonaComboOffset);

  const mergedTableRounds = useMemo(
    () => mergeTableRounds(table, gameRecords),
    [table, gameRecords]
  );

  const myTableStats = useMemo(
    () => computeMyTableStats(mergedTableRounds, currentUser),
    [mergedTableRounds, currentUser]
  );

  const tableLeaderboard = useMemo(
    () =>
      computeTableLeaderboard(mergedTableRounds, {
        table,
        tables,
        currentUser,
        isGameOwner,
        onlinePlayers,
        personaComboOffset,
      }),
    [mergedTableRounds, table, tables, currentUser, isGameOwner, onlinePlayers, personaComboOffset]
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {!docked && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 z-[250] bg-black/60 backdrop-blur-sm pointer-events-auto"
            />
          )}
          <motion.div
            initial={{ x: '-100%', opacity: docked ? 0.6 : 1 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '-100%', opacity: docked ? 0 : 1 }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            className={cn(
              'bg-[#0a1020]/95 backdrop-blur-xl border-r border-[#d8b36a]/30 flex flex-col pointer-events-auto overflow-hidden',
              docked
                ? 'fixed top-14 sm:top-[60px] bottom-[68px] left-0 w-[304px] max-w-[82vw] z-[95] shadow-[10px_0_32px_rgba(0,0,0,0.75)] xl:static xl:top-auto xl:bottom-auto xl:h-full xl:w-[324px] xl:shrink-0 xl:z-20 xl:shadow-none'
                : 'fixed inset-y-0 left-0 w-[88vw] max-w-[384px] sm:w-96 z-[260] shadow-[10px_0_30px_rgba(0,0,0,0.85)]'
            )}
          >
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-white/10 bg-[#080d18] shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  onClick={onClose}
                  className="p-1 hover:bg-white/10 rounded-full transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5 text-slate-400" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <Coins className="w-5 h-5 text-[#f0d89e] shrink-0" />
                    <span className="truncate">Play Board</span>
                  </h2>
                  <p className="text-[11px] text-slate-400 truncate">{table.name}</p>
                </div>
              </div>
              <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-md bg-[#d8b36a]/15 border border-[#d8b36a]/30 text-[#f0d89e] shrink-0 tabular-nums">
                {mergedTableRounds.length} Hands
              </span>
            </div>

            {/* Content Area: My Record (This Table) + Table Record */}
            <div className="flex-1 overflow-y-auto p-4 space-y-5 hide-scrollbar">
              {/* Section 1: My Record on This Table */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#f0d89e] flex items-center gap-1.5 min-w-0">
                    {currentUser?.avatar ? (
                      <img
                        src={currentUser.avatar}
                        alt={currentUser.name}
                        className="w-4 h-4 rounded-full object-cover border border-[#f0d89e]/50 shrink-0"
                      />
                    ) : (
                      <User className="w-3.5 h-3.5 text-[#f0d89e] shrink-0" />
                    )}
                    <span className="truncate">{currentUser?.name || 'My Record'}</span>
                    {isGameOwner && (
                      <span className="inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded bg-[#d8b36a]/20 border border-[#d8b36a]/40 text-[#f0d89e] font-mono shrink-0">
                        <Crown className="w-2.5 h-2.5" />
                        OWNER
                      </span>
                    )}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">This Table</span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 tabular-nums">
                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                      Hands Played
                    </div>
                    <div className="text-xl font-mono font-bold text-white mt-1">
                      {myTableStats.rounds}
                    </div>
                    <div className="text-[10px] text-emerald-400 font-mono mt-0.5">
                      {myTableStats.wins} pots won
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wider">Win %</div>
                    <div className="text-xl font-mono font-bold text-[#f0d89e] mt-1">
                      {myTableStats.rounds > 0 ? `${myTableStats.winRate}%` : '—'}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                      {myTableStats.wins}/{myTableStats.rounds} hands
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                      Table Net
                    </div>
                    <div
                      className={cn(
                        'text-xl font-mono font-bold mt-1',
                        myTableStats.net >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      )}
                    >
                      {myTableStats.net >= 0 ? '+' : ''}
                      {myTableStats.net.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">Chips</div>
                  </div>

                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                      Best Pot
                    </div>
                    <div className="text-xl font-mono font-bold text-emerald-400 mt-1">
                      +{myTableStats.bestSingleWin.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">Top Hand Net</div>
                  </div>
                </div>
              </div>

              {/* Section 2: Table Record (Ranked by Cumulative Net on This Table, Including Bots) */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5 text-emerald-400" />
                    Table Record
                  </span>
                  <span className="text-[10px] font-mono text-zinc-400">Sorted by Net Won</span>
                </div>

                <div className="rounded-xl bg-white/[0.02] border border-white/10 overflow-hidden">
                  <div className="grid grid-cols-12 py-2 px-3 bg-white/[0.03] border-b border-white/10 text-[10px] font-bold text-white/50 uppercase tracking-wider">
                    <span className="col-span-5">Player</span>
                    <span className="col-span-2 text-center">Hands</span>
                    <span className="col-span-2 text-center">Win%</span>
                    <span className="col-span-3 text-right">Net</span>
                  </div>

                  <div className="divide-y divide-white/5">
                    {tableLeaderboard.length === 0 ? (
                      <div className="text-center py-8 px-4 text-white/35 text-xs">
                        No players seated or hands completed on this table yet.
                      </div>
                    ) : (
                      tableLeaderboard.map((user, idx) => {
                        const isMe = user.userId === currentUser?.id;
                        return (
                          <div
                            key={user.userId}
                            className={cn(
                              'grid grid-cols-12 items-center py-2.5 px-3 hover:bg-white/[0.04] transition-colors tabular-nums',
                              idx === 0 && user.rounds > 0 ? 'bg-yellow-500/5' : '',
                              isMe ? 'bg-emerald-500/5' : ''
                            )}
                          >
                            <div className="col-span-5 flex items-center gap-2 min-w-0 pr-1">
                              <span
                                className={cn(
                                  'w-3.5 text-[11px] font-mono font-bold text-center shrink-0',
                                  idx === 0 && user.rounds > 0
                                    ? 'text-yellow-400'
                                    : idx === 1 && user.rounds > 0
                                    ? 'text-slate-300'
                                    : idx === 2 && user.rounds > 0
                                    ? 'text-amber-500'
                                    : 'text-zinc-500'
                                )}
                              >
                                {idx + 1}
                              </span>
                              <div className="relative shrink-0">
                                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#1b2e4d] to-[#0b1324] border border-white/15 overflow-hidden flex items-center justify-center text-white font-bold text-[11px] select-none">
                                  {user.avatar ? (
                                    <img
                                      src={user.avatar}
                                      alt={user.name}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    (user.name || 'P').charAt(0).toUpperCase()
                                  )}
                                </div>
                                {idx === 0 && user.rounds > 0 && (
                                  <div className="absolute -top-1 -right-1 bg-yellow-500 rounded-full p-[2px] shadow-lg">
                                    <Crown className="w-2 h-2 text-zinc-950" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div
                                  className={cn(
                                    'text-xs font-bold truncate flex items-center gap-1',
                                    idx === 0 && user.rounds > 0 ? 'text-yellow-400' : 'text-white'
                                  )}
                                >
                                  <span className="truncate">{user.name}</span>
                                  {user.isBot && (
                                    <span className="text-[8px] px-1 py-[1px] rounded bg-[#d8b36a]/20 border border-[#d8b36a]/40 text-[#f5df9d] font-mono uppercase leading-none shrink-0">
                                      AI
                                    </span>
                                  )}
                                  {user.isGameCreator && (
                                    <span className="text-[8px] px-1 py-[1px] rounded bg-[#d4af37]/20 border border-[#d4af37]/35 text-[#ffd86b] font-mono leading-none shrink-0">
                                      Owner
                                    </span>
                                  )}
                                  {isMe && (
                                    <span className="text-[8px] px-1 py-[1px] rounded bg-emerald-500/20 text-emerald-300 font-mono leading-none shrink-0">
                                      You
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-zinc-400 font-mono flex items-center gap-1">
                                  <span>{user.wins} wins</span>
                                </div>
                              </div>
                            </div>

                            <div className="col-span-2 text-center font-mono text-xs text-zinc-300">
                              {user.rounds}
                            </div>

                            <div className="col-span-2 text-center font-mono text-xs font-semibold">
                              <span
                                className={cn(
                                  user.rounds === 0
                                    ? 'text-zinc-500'
                                    : user.winRate >= 50
                                    ? 'text-emerald-400'
                                    : user.winRate > 0
                                    ? 'text-[#f0d89e]'
                                    : 'text-zinc-400'
                                )}
                              >
                                {user.rounds > 0 ? `${user.winRate}%` : '—'}
                              </span>
                            </div>

                            <div className="col-span-3 text-right">
                              <span
                                className={cn(
                                  'text-xs font-mono font-bold whitespace-nowrap',
                                  user.amountWon > 0
                                    ? 'text-emerald-400'
                                    : user.amountWon < 0
                                    ? 'text-rose-400'
                                    : 'text-slate-300'
                                )}
                              >
                                {user.amountWon > 0 ? '+' : ''}
                                {user.amountWon.toLocaleString()}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-3 bg-zinc-900 border-t border-zinc-800 text-center shrink-0">
              <p className="text-[10px] text-zinc-400 font-mono">
                Real-time cumulative standings for {table.name}
              </p>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
