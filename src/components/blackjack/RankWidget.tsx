import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { TrendingUp, X, RefreshCw, AlertCircle } from 'lucide-react';
import { useGameStore } from '@/store/gameStore';
import { useNavigate } from '@/lib/router';
import { cn } from '@/lib/utils';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { buildUnifiedPlayerRecords, aggregateCareerStats } from './stats/statsCalc';
import { StatsOverviewCards } from './stats/StatsOverviewCards';
import { HandHistoryList } from './stats/HandHistoryList';

interface RankWidgetProps {
  externalOpen?: boolean;
  onExternalClose?: () => void;
  hideFloatingTrigger?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** When true, expands without a click-blocking backdrop so the player can keep playing live */
  docked?: boolean;
}

export const RankWidget: React.FC<RankWidgetProps> = ({
  externalOpen,
  onExternalClose,
  hideFloatingTrigger = false,
  onOpenChange,
  docked = false,
}) => {
  const {
    personalArchive,
    personalArchiveStatus,
    personalArchiveError,
    fetchPersonalArchive,
    currentUser,
    tables,
    gameRecords,
  } = useGameStore();
  const navigate = useNavigate();
  const [internalOpen, setInternalOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [activeTab, setActiveTab] = useState<'all' | 'regular' | 'tournament'>('all');

  const isOpen = externalOpen !== undefined ? externalOpen : internalOpen;
  const handleOpen = () => {
    setInternalOpen(true);
    onOpenChange?.(true);
  };
  const handleClose = () => {
    setInternalOpen(false);
    onOpenChange?.(false);
    onExternalClose?.();
  };

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)');
    const updateMobileState = (event?: MediaQueryList | MediaQueryListEvent) => {
      setIsMobile(event?.matches ?? mediaQuery.matches);
    };
    updateMobileState(mediaQuery);
    const handleChange = (event: MediaQueryListEvent) => updateMobileState(event);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    if (isOpen) {
      fetchPersonalArchive(true).catch(() => {});
    }
  }, [isOpen, fetchPersonalArchive]);

  const playerRecords = useMemo(
    () => buildUnifiedPlayerRecords(tables, gameRecords, personalArchive.records, currentUser?.id),
    [tables, gameRecords, personalArchive.records, currentUser?.id]
  );

  const stats = useMemo(
    () => aggregateCareerStats(personalArchive, playerRecords, currentUser, tables),
    [personalArchive, playerRecords, currentUser, tables]
  );

  const filteredRecords = useMemo(() => {
    return playerRecords.filter((r) => {
      const isTournament = r.tableMode === 'tournament';
      if (activeTab === 'regular') return !isTournament;
      if (activeTab === 'tournament') return isTournament;
      return true;
    });
  }, [playerRecords, activeTab]);

  const handleJoinTable = (targetTableId: string) => {
    navigate(`/t/${targetTableId}`);
    handleClose();
  };

  return (
    <>
      {!hideFloatingTrigger && (
        <div className="fixed right-0 top-[52%] md:top-[56%] -translate-y-1/2 z-[90] flex flex-col gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={handleOpen}
            title="My Stats"
            className="bg-zinc-950 border-y-2 border-l-2 border-[#d4af37] rounded-l-2xl p-1.5 md:p-2.5 pr-2 md:pr-3.5 shadow-[0_0_15px_rgba(212,175,55,0.35)] transition-all hover:-translate-x-1 cursor-pointer flex flex-col items-center group relative"
          >
            <TrendingUp className="w-4 h-4 md:w-5 md:h-5 text-[#ffd86b] group-hover:scale-110 transition-transform" />
            <span className="text-[8px] md:text-[9px] font-bold uppercase tracking-widest text-[#f5e6c8] mt-0.5">
              Stats
            </span>
          </button>
        </div>
      )}

      <AnimatePresence>
        {isOpen && (
          <>
            {!docked && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={handleClose}
                className="fixed inset-0 z-[250] bg-black/60 backdrop-blur-sm pointer-events-auto"
              />
            )}

            <motion.div
              initial={
                docked ? { x: '100%', opacity: 0.6 } : isMobile ? { y: '100%' } : { x: '100%' }
              }
              animate={docked ? { x: 0, opacity: 1 } : isMobile ? { y: 0 } : { x: 0 }}
              exit={
                docked ? { x: '100%', opacity: 0 } : isMobile ? { y: '100%' } : { x: '100%' }
              }
              transition={{ type: 'spring', damping: 28, stiffness: 260 }}
              className={cn(
                'bg-[#0a1020]/95 backdrop-blur-xl flex flex-col overflow-hidden border-l border-[#d8b36a]/30 pointer-events-auto',
                docked
                  ? 'fixed top-14 sm:top-[60px] bottom-[68px] right-0 w-[316px] max-w-[84vw] z-[95] shadow-[-10px_0_32px_rgba(0,0,0,0.75)] xl:static xl:top-auto xl:bottom-auto xl:h-full xl:w-[340px] xl:shrink-0 xl:z-20 xl:shadow-none'
                  : isMobile
                  ? 'fixed z-[260] bottom-0 left-0 right-0 h-[88vh] rounded-t-2xl shadow-2xl'
                  : 'fixed z-[260] top-0 right-0 bottom-0 w-[380px] shadow-2xl'
              )}
            >
              {/* Header */}
              <div className="p-4 border-b border-white/10 bg-[#070c18] shrink-0 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <button
                    onClick={handleClose}
                    className="p-1 hover:bg-white/10 rounded-full transition-colors cursor-pointer text-slate-400 hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-5 h-5 text-[#f0d89e]" />
                    <h2 className="text-base font-bold text-white tracking-wide">My Poker Stats</h2>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fetchPersonalArchive(true).catch(() => {})}
                    disabled={personalArchiveStatus === 'loading'}
                    title="Refresh Archive"
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={cn(
                        'w-3.5 h-3.5',
                        personalArchiveStatus === 'loading' && 'animate-spin'
                      )}
                    />
                  </button>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#d8b36a]/15 border border-[#d8b36a]/30 text-[#f0d89e]">
                    All-Time Archive
                  </span>
                </div>
              </div>

              {/* Player Identity Card */}
              <div className="p-4 bg-gradient-to-r from-[#0f1a32] to-[#091020] border-b border-white/10 shrink-0 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#060912] border border-[#d8b36a]/60 overflow-hidden shrink-0 shadow-md flex items-center justify-center">
                    {currentUser?.avatar ? (
                      <img
                        src={currentUser.avatar}
                        alt="Player Avatar"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#d4af37] font-bold text-sm bg-black/60 select-none">
                        {(currentUser?.name || 'P').charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {currentUser?.name || 'Player'}
                    </div>
                    <div className="text-xs text-slate-400 font-mono flex items-center gap-1.5 mt-0.5">
                      <CurrencyIcon currency="Chip" className="w-3.5 h-3.5" />
                      <span className="text-[#ffd86b] font-bold">
                        {(currentUser?.balance ?? 0).toLocaleString()}
                      </span>
                      <span>Coins</span>
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-[10px] text-slate-400 uppercase tracking-wider">Net P/L</div>
                  <div
                    className={cn(
                      'text-sm font-mono font-black mt-0.5',
                      stats.totalNet >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    )}
                  >
                    {stats.totalNet >= 0 ? '+' : ''}
                    {stats.totalNet.toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Mode Tabs */}
              <div className="p-3 bg-black/40 border-b border-white/10 shrink-0">
                <div className="grid grid-cols-3 gap-1 bg-[#0c1426] p-1 rounded-xl border border-white/10 text-xs font-semibold">
                  {(
                    [
                      { key: 'all', label: 'All Modes', activeClass: 'bg-[#d8b36a] text-[#060912]' },
                      { key: 'regular', label: 'Cash Ring', activeClass: 'bg-sky-500 text-slate-950' },
                      {
                        key: 'tournament',
                        label: 'Tournament',
                        activeClass: 'bg-amber-400 text-slate-950',
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={cn(
                        'py-1.5 px-2 rounded-lg transition-all cursor-pointer truncate',
                        activeTab === tab.key
                          ? `${tab.activeClass} font-bold shadow`
                          : 'text-slate-300 hover:text-white'
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scrollable Content */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4 hide-scrollbar">
                {personalArchiveStatus === 'error' && personalArchiveError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-2 text-xs text-rose-200">
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span className="truncate">{personalArchiveError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => fetchPersonalArchive(true).catch(() => {})}
                      className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 font-semibold shrink-0 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                <StatsOverviewCards activeTab={activeTab} stats={stats} />

                <HandHistoryList
                  records={filteredRecords}
                  tables={tables}
                  currentUserId={currentUser?.id}
                  archiveStatus={personalArchiveStatus}
                  onJoinTable={handleJoinTable}
                />
              </div>

              {/* Footer */}
              <div className="p-3 bg-[#0c120e] border-t border-white/10 text-center shrink-0">
                <p className="text-[10px] text-slate-400 font-mono">
                  Persistent career archive synced across rooms &amp; releases
                </p>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
};
