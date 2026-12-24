import React from 'react';
import { motion } from 'motion/react';
import { Clock, Coins, Hourglass, Loader2, LogOut, Play, Trophy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useGameStore, type PlayerSeat, type Table } from '@/store/gameStore';
import type { ShowdownDwellState } from '@/hooks/useTableLifecycle';
import { getTableBotPersona } from '@/utils/tablePersonas';
import { soundManager } from '@/lib/sounds';
import { ActiveTurnHUD } from './ActiveTurnHUD';
import { AutoDealButton } from './AutoDealButton';
import { DealControlHUD } from './DealControlHUD';

interface TableBottomDockProps {
  table: Table;
  mySeats: number[];
  isTournament: boolean;
  isMyTurn: boolean;
  activeSeatIndex: number;
  activeTurnSeat: PlayerSeat | undefined;
  turnKey: string;
  isDealing: boolean;
  isDealingAnim: boolean;
  dealingLabel: string;
  actionCountdown: number | null;
  dealCountdown: number | null;
  isShowdownDwellActive: boolean;
  showdownDwell: ShowdownDwellState | null;
  myWaitingSeatIndex: number | null;
  personaComboOffset: number;
  autoDeal?: boolean;
  onAutoDealToggle?: () => void;
  onDeal: () => void;
  onSkipShowdownDwell: () => void;
  onStandUpWaiting?: (seatIndex: number) => void;
}

export function TableBottomDock({
  table,
  mySeats,
  isTournament,
  isMyTurn,
  activeSeatIndex,
  activeTurnSeat,
  turnKey,
  isDealing,
  isDealingAnim,
  dealingLabel,
  actionCountdown,
  dealCountdown,
  isShowdownDwellActive,
  showdownDwell,
  myWaitingSeatIndex,
  personaComboOffset,
  autoDeal = false,
  onAutoDealToggle,
  onDeal,
  onSkipShowdownDwell,
  onStandUpWaiting,
}: TableBottomDockProps) {
  const { roomStatus, hasReceivedRoomSnapshot, isMatchTransitioning, isActionPending } =
    useGameStore();
  const isRoomBusy =
    roomStatus !== 'connected' ||
    !hasReceivedRoomSnapshot ||
    isMatchTransitioning ||
    isActionPending;
  const actionTimeLimit = table.settings.actionTimeLimit || 20;
  const maxWidthClass = isTournament ? 'max-w-[440px]' : 'max-w-[490px]';

  const resolveActiveTurnName = () => {
    if (!activeTurnSeat) return 'Player';
    if (activeTurnSeat.userId?.startsWith('bot_')) {
      return getTableBotPersona(
        table.id,
        activeSeatIndex,
        personaComboOffset,
        activeTurnSeat.userId
      ).name;
    }
    return activeTurnSeat.name || 'Player';
  };

  return (
    <div className="w-full shrink-0 bg-[#080d1a]/92 backdrop-blur-md border-t border-[#d8b36a]/20 px-2.5 sm:px-3 py-1.5 sm:py-2 z-30">
      {table.status === 'playing' ? (
        isMyTurn && !isDealingAnim ? (
          <motion.div
            key={`${isTournament ? 'trn-' : ''}turn-hud-${turnKey}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="w-full"
          >
            <ActiveTurnHUD
              tableId={table.id}
              activeSeatIndex={activeSeatIndex}
              actionCountdown={actionCountdown}
              actionTimeLimit={actionTimeLimit}
              autoDeal={onAutoDealToggle ? autoDeal : undefined}
              onAutoDealToggle={onAutoDealToggle}
            />
          </motion.div>
        ) : myWaitingSeatIndex !== null && !isTournament ? (
          <div className={cn(maxWidthClass, 'mx-auto flex items-center gap-2')}>
            <div className="flex-1 min-w-0 relative overflow-hidden rounded-xl bg-[#0b182e]/95 border border-sky-400/40 shadow-[0_8px_22px_rgba(0,0,0,0.5)]">
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Hourglass className="w-3.5 h-3.5 text-sky-300 animate-pulse shrink-0" />
                  <span className="text-xs font-semibold text-sky-100 truncate">
                    Seated · Waiting for next round
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="hidden sm:flex items-center gap-1 text-[11px] font-mono text-[#f0d89e] tabular-nums">
                    <Coins className="w-3 h-3 text-[#d8b36a]" />
                    <span>Pot {(table.holdem?.pot || 0).toLocaleString()}</span>
                  </div>
                  {onStandUpWaiting && (
                    <button
                      type="button"
                      disabled={isRoomBusy}
                      onPointerDown={(e) => {
                        if (!isRoomBusy && e.button === 0) soundManager.playPress();
                      }}
                      onClick={() => onStandUpWaiting(myWaitingSeatIndex)}
                      className="h-7 px-2.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/15 text-slate-200 hover:text-white text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <LogOut className="w-3 h-3" />
                      <span>Stand Up</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {onAutoDealToggle && (
              <AutoDealButton autoDeal={autoDeal} onToggle={onAutoDealToggle} size="sm" />
            )}
          </div>
        ) : (
          <div className={cn(maxWidthClass, 'mx-auto flex items-center gap-2')}>
            <div className="flex-1 min-w-0 relative overflow-hidden rounded-xl bg-[#0d1629]/90 border border-white/10">
              {!isDealingAnim && actionCountdown !== null && (
                <div className="w-full h-[2.5px] bg-white/10 overflow-hidden">
                  <div
                    className={cn(
                      'h-full transition-[width] duration-700 ease-linear',
                      actionCountdown <= 5 ? 'bg-rose-500' : 'bg-[#d8b36a]'
                    )}
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, (actionCountdown / Math.max(5, actionTimeLimit)) * 100)
                      )}%`,
                    }}
                  />
                </div>
              )}
              <div className="flex items-center justify-between gap-2.5 px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  {(isDealingAnim || !activeTurnSeat) && (
                    <Loader2 className="w-3.5 h-3.5 text-[#f5df9d] animate-spin shrink-0" />
                  )}
                  <span className="text-xs font-semibold text-slate-200 truncate">
                    {isDealingAnim
                      ? dealingLabel
                      : activeTurnSeat
                      ? `Waiting on ${resolveActiveTurnName()}...`
                      : table.holdem?.isAllInRunout
                      ? 'All-In Showdown · Dealing Board...'
                      : 'Showdown · Revealing Hands...'}
                  </span>
                  {!isDealingAnim && actionCountdown !== null && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono tabular-nums text-[11px] font-extrabold leading-none border shrink-0',
                        actionCountdown <= 5
                          ? 'bg-rose-500/20 border-rose-400/60 text-rose-300 animate-pulse'
                          : 'bg-[#d8b36a]/15 border-[#d8b36a]/45 text-[#f5df9d]'
                      )}
                    >
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>{Math.max(0, actionCountdown)}s</span>
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-xs font-mono text-[#f0d89e] tabular-nums shrink-0">
                  <Coins className="w-3.5 h-3.5 text-[#d8b36a]" />
                  <span>Pot {(table.holdem?.pot || 0).toLocaleString()}</span>
                </div>
              </div>
            </div>

            {onAutoDealToggle && (
              <AutoDealButton autoDeal={autoDeal} onToggle={onAutoDealToggle} size="sm" />
            )}
          </div>
        )
      ) : isShowdownDwellActive && showdownDwell ? (
        <div className={cn(maxWidthClass, 'mx-auto flex items-center gap-2')}>
          <div className="flex-1 min-w-0 relative overflow-hidden rounded-xl bg-[#0d1629]/92 border border-[#d8b36a]/35 shadow-[0_8px_22px_rgba(0,0,0,0.55)]">
            <motion.div
              key={showdownDwell.key}
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{
                duration: showdownDwell.durationMs / 1000,
                ease: 'linear',
              }}
              style={{ transformOrigin: 'left center' }}
              className="w-full h-[2.5px] bg-gradient-to-r from-[#b58a3a] via-[#f5df9d] to-[#d8b36a]"
            />
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <Trophy
                  className={cn(
                    'w-3.5 h-3.5 shrink-0',
                    showdownDwell.isMyWin ? 'text-emerald-400' : 'text-[#f0d89e]'
                  )}
                />
                <span className="text-xs font-semibold text-[#f5e6c8] truncate">
                  {showdownDwell.winnerSummary}
                </span>
              </div>
              {showdownDwell.canSkip && mySeats.length > 0 ? (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    if (!(isDealing || isRoomBusy || !table.actionGuards?.placeBets) && e.button === 0) {
                      soundManager.playPress();
                    }
                  }}
                  onClick={onSkipShowdownDwell}
                  disabled={isDealing || isRoomBusy || !table.actionGuards?.placeBets}
                  className="h-7 px-2.5 rounded-lg bg-gradient-to-b from-[#e8c67d] to-[#b58a3a] hover:from-[#f2d490] hover:to-[#c49744] text-[#090d16] text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1 shrink-0 cursor-pointer shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Play className="w-2.5 h-2.5 fill-current" />
                  <span>Next Hand</span>
                </button>
              ) : (
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 shrink-0">
                  Settling Pot...
                </span>
              )}
            </div>
          </div>

          {onAutoDealToggle && (
            <AutoDealButton autoDeal={autoDeal} onToggle={onAutoDealToggle} size="sm" />
          )}
        </div>
      ) : (
        <DealControlHUD
          table={table}
          mySeats={mySeats}
          onDeal={onDeal}
          isDealing={isDealing}
          dealCountdown={dealCountdown}
          isTournament={isTournament}
          autoDeal={onAutoDealToggle ? autoDeal : undefined}
          onAutoDealToggle={onAutoDealToggle}
          className="w-full flex flex-col items-center"
        />
      )}
    </div>
  );
}
