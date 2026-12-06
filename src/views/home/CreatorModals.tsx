import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BarChart3, KeyRound, RefreshCw, Users, X } from 'lucide-react';
import type { Table } from '@/store/gameStore';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { cn } from '@/lib/utils';

interface CreatorModalsProps {
  showCreatorAuthModal: boolean;
  creatorAuthError: string | null;
  onCloseCreatorAuth: () => void;
  onConfirmCreatorLogin: (e?: React.SyntheticEvent) => void;
  showStatsModal: boolean;
  serverStats: any;
  statsError: string | null;
  isLoadingStats: boolean;
  tables: Record<string, Table>;
  onRefreshStats: () => void;
  onCloseStats: () => void;
}

export function CreatorModals({
  showCreatorAuthModal,
  creatorAuthError,
  onCloseCreatorAuth,
  onConfirmCreatorLogin,
  showStatsModal,
  serverStats,
  statsError,
  isLoadingStats,
  tables,
  onRefreshStats,
  onCloseStats,
}: CreatorModalsProps) {
  return (
    <>
      <AnimatePresence>
        {showCreatorAuthModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) onCloseCreatorAuth();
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
                  onClick={onCloseCreatorAuth}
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
                    onClick={onCloseCreatorAuth}
                    className="px-4 py-2 rounded-xl text-slate-300 bg-white/5 hover:bg-white/10 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={onConfirmCreatorLogin}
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

      <AnimatePresence>
        {showStatsModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) onCloseStats();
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
                  <h3 className="text-sm sm:text-base font-bold text-white truncate">
                    Game Statistics Overview
                  </h3>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <button
                    onClick={onRefreshStats}
                    disabled={isLoadingStats}
                    className="px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RefreshCw
                      className={cn('w-3.5 h-3.5 sm:w-4 sm:h-4', isLoadingStats && 'animate-spin')}
                    />
                    <span className="hidden sm:inline">Refresh</span>
                  </button>
                  <button
                    onClick={onCloseStats}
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
                          <span>{(serverStats?.houseDistributedTokens ?? 0).toLocaleString()}</span>
                          <span className="text-xs font-sans text-slate-400 font-normal">
                            Game Coins
                          </span>
                        </div>
                        <div className="mt-2 pt-2 border-t border-white/10 text-xs text-slate-300 flex justify-between">
                          <span>
                            Grants &amp; Refills: {(serverStats?.tokensIssued ?? 0).toLocaleString()}
                          </span>
                          <span>
                            Pot Settlements: {(serverStats?.tokensPaidOut ?? 0).toLocaleString()}
                          </span>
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
                          <span>{serverStats?.totalUsersCount ?? 0}</span>
                          <span className="text-xs font-sans text-slate-400 font-normal">
                            Players
                          </span>
                        </div>
                        <div className="mt-2 pt-2 border-t border-white/10 text-xs text-slate-300 flex justify-between">
                          <span>Active Seated: {serverStats?.seatedPlayersCount ?? 0}</span>
                          <span>Refills Claimed: {serverStats?.totalRefillsCount ?? 0}</span>
                        </div>
                      </div>
                    </div>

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
                            {serverStats?.activeRoomsCount ??
                              Object.values(tables).filter((t) => t.status !== 'closed').length}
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
                                Seats:{' '}
                                <strong className="text-white">
                                  {room.seatedPlayers}/{room.maxSeats}
                                </strong>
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
    </>
  );
}
