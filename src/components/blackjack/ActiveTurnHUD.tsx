import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Minus, Plus } from 'lucide-react';
import { useGameStore } from '@/store/gameStore';
import { soundManager } from '@/lib/sounds';
import { cn } from '@/lib/utils';
import { AutoDealButton } from './AutoDealButton';
import { computeHoldemTurnCapabilities } from '@/lib/turnCapabilities';

interface ActiveTurnHUDProps {
  tableId: string;
  activeSeatIndex: number;
  actionCountdown?: number | null;
  actionTimeLimit?: number;
  canBuyInsurance?: boolean;
  canSplit?: boolean;
  canDouble?: boolean;
  autoDeal?: boolean;
  onAutoDealToggle?: () => void;
}

const SLIDER_TICKS = [
  { pct: 0, label: 'Min' },
  { pct: 25, label: '25%' },
  { pct: 50, label: '50%' },
  { pct: 75, label: '75%' },
  { pct: 100, label: 'Max' },
] as const;

export function ActiveTurnHUD({
  tableId,
  activeSeatIndex,
  actionCountdown = null,
  actionTimeLimit = 20,
  autoDeal = false,
  onAutoDealToggle,
}: ActiveTurnHUDProps) {
  const {
    fold,
    check,
    call,
    raise,
    allIn,
    tables,
    currentUser,
    roomStatus,
    isMatchTransitioning,
    isActionPending,
  } = useGameStore();
  const table = tables[tableId];
  const holdem = table?.holdem;

  const caps = useMemo(
    () => computeHoldemTurnCapabilities(table, activeSeatIndex, currentUser),
    [table, activeSeatIndex, currentUser]
  );
  const {
    bigBlind,
    pot,
    currentStreetBet,
    tableCurrentBet,
    toCall,
    callAmount,
    isCallAllIn,
    playerStack,
    minRaiseTotal,
    maxStreetTotal,
    canRaise,
    halfPotTotal,
    fullPotTotal,
  } = caps;

  const [raiseTarget, setRaiseTarget] = useState<number>(minRaiseTotal);

  const currentStepKey = `${tableId}:${table?.roundsPlayed ?? 0}:${activeSeatIndex}:${holdem?.street ?? ''}:${pot}:${tableCurrentBet}:${holdem?.actedThisStreet?.length ?? 0}:${currentStreetBet}`;

  useEffect(() => {
    setRaiseTarget(minRaiseTotal);
  }, [currentStepKey, minRaiseTotal]);

  const lockedStepKeyRef = useRef<string | null>(null);
  const [lockedStep, setLockedStep] = useState<{ key: string; action: string } | null>(null);

  useEffect(() => {
    if (lockedStep && lockedStep.key !== currentStepKey) {
      lockedStepKeyRef.current = null;
      setLockedStep(null);
    }
  }, [currentStepKey, lockedStep]);

  const isRoomLocked =
    roomStatus !== 'connected' || isMatchTransitioning || isActionPending;
  const isStepLocked =
    isRoomLocked ||
    lockedStepKeyRef.current === currentStepKey ||
    lockedStep?.key === currentStepKey;
  const pendingAction = lockedStep?.key === currentStepKey ? lockedStep.action : null;

  const handlePressClick = (e: React.PointerEvent, disabled?: boolean) => {
    if (!disabled && e.button === 0) {
      soundManager.playPress();
    }
  };

  const runAction = async (label: string, fn: () => Promise<{ ok?: boolean } | unknown>) => {
    if (isRoomLocked || lockedStepKeyRef.current === currentStepKey) return;
    lockedStepKeyRef.current = currentStepKey;
    setLockedStep({ key: currentStepKey, action: label });
    soundManager.playClick();

    try {
      const res = await fn();
      const explicitlyFailed =
        res && typeof res === 'object' && 'ok' in res && (res as { ok?: boolean }).ok === false;
      if (explicitlyFailed) {
        if (lockedStepKeyRef.current === currentStepKey) {
          lockedStepKeyRef.current = null;
        }
        setLockedStep((cur) => (cur?.key === currentStepKey ? null : cur));
      }
    } catch {
      if (lockedStepKeyRef.current === currentStepKey) {
        lockedStepKeyRef.current = null;
      }
      setLockedStep((cur) => (cur?.key === currentStepKey ? null : cur));
    }
  };

  const clampRaise = (val: number) =>
    Math.max(minRaiseTotal, Math.min(maxStreetTotal, Math.round(val)));

  const rangeSpan = Math.max(0, maxStreetTotal - minRaiseTotal);
  const sliderProgressPct =
    rangeSpan > 0
      ? Math.max(0, Math.min(100, ((raiseTarget - minRaiseTotal) / rangeSpan) * 100))
      : 100;

  const getTickValue = (pct: number) => {
    if (pct <= 0) return minRaiseTotal;
    if (pct >= 100) return maxStreetTotal;
    const raw = minRaiseTotal + (rangeSpan * pct) / 100;
    const stepUnit = Math.max(1, Math.floor(bigBlind / 2));
    return clampRaise(Math.round(raw / stepUnit) * stepUnit);
  };

  const isRaiseAllIn = raiseTarget >= maxStreetTotal;
  const raiseVerb = isRaiseAllIn
    ? 'All-In'
    : tableCurrentBet === 0
    ? 'Bet'
    : 'Raise';

  const safeLimit = Math.max(5, actionTimeLimit || table?.settings?.actionTimeLimit || 20);
  const timerPct =
    actionCountdown !== null
      ? Math.max(0, Math.min(100, (actionCountdown / safeLimit) * 100))
      : null;
  const isUrgent = actionCountdown !== null && actionCountdown <= 5;

  return (
    <div className="pointer-events-auto w-full max-w-[504px] mx-auto flex items-center gap-2">
      <div className="flex-1 min-w-0 relative overflow-hidden rounded-xl bg-[#0a1020]/90 backdrop-blur-md border border-[#d8b36a]/25 shadow-[0_10px_24px_rgba(0,0,0,0.6)]">
        {/* Crisp Turn Countdown Bar across top edge of Deal/Action Zone */}
        {timerPct !== null && (
          <div className="w-full h-[3px] bg-white/10 overflow-hidden">
            <div
              className={cn(
                'h-full transition-[width] duration-700 ease-linear',
                isUrgent ? 'bg-rose-500' : 'bg-gradient-to-r from-[#b58a3a] to-[#f5df9d]'
              )}
              style={{ width: `${timerPct}%` }}
            />
          </div>
        )}

      <div className="px-2.5 py-1.5 flex flex-col gap-1.5">
        {/* Compact Top Strip: Clear Turn Countdown + Quick Pot Sizing + Readout */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 whitespace-nowrap">
              Your Turn
            </span>
            {actionCountdown !== null && (
              <span
                className={cn(
                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono tabular-nums text-xs font-extrabold leading-none border',
                  isUrgent
                    ? 'bg-rose-500/20 border-rose-400/60 text-rose-300 animate-pulse'
                    : 'bg-[#d8b36a]/15 border-[#d8b36a]/45 text-[#f5df9d]'
                )}
              >
                <Clock className="w-3 h-3 shrink-0" />
                <span>{actionCountdown}s</span>
              </span>
            )}
          </div>

          {canRaise && (
            <div className="flex items-center gap-1 shrink-0">
              {[
                { label: '½ Pot', value: halfPotTotal },
                { label: 'Pot', value: fullPotTotal },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={isStepLocked}
                  onPointerDown={(e) => handlePressClick(e, isStepLocked)}
                  onClick={() => {
                    soundManager.playClick();
                    setRaiseTarget(preset.value);
                  }}
                  className={cn(
                    'px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer border',
                    raiseTarget === preset.value
                      ? 'bg-[#d8b36a]/25 text-[#f5df9d] border-[#d8b36a]/60'
                      : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10 hover:text-white'
                  )}
                >
                  {preset.label}
                </button>
              ))}
              <span className="ml-1 font-mono tabular-nums text-xs font-bold text-[#f5df9d] whitespace-nowrap">
                {raiseTarget.toLocaleString()}
              </span>
            </div>
          )}
        </div>

        {/* Bet Slider with Clickable Scale Ticks (刻度) */}
        {canRaise && rangeSpan > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isStepLocked || raiseTarget <= minRaiseTotal}
              onPointerDown={(e) =>
                handlePressClick(e, isStepLocked || raiseTarget <= minRaiseTotal)
              }
              onClick={() => {
                soundManager.playClick();
                setRaiseTarget((v) => clampRaise(v - bigBlind));
              }}
              className="w-6 h-6 rounded-md bg-white/8 hover:bg-white/15 border border-white/10 flex items-center justify-center text-slate-200 disabled:opacity-35 cursor-pointer shrink-0"
              aria-label="Decrease bet"
            >
              <Minus className="w-3 h-3" />
            </button>

            <div className="flex-1 flex flex-col pt-0.5">
              {/* Track + Fill + Clickable Tick Pips + Range Input */}
              <div className="relative h-5 flex items-center">
                {/* Base Track */}
                <div className="absolute left-0 right-0 h-[4px] rounded-full bg-white/15 pointer-events-none" />
                {/* Active Champagne Gold Fill */}
                <div
                  className="absolute left-0 h-[4px] rounded-full bg-gradient-to-r from-[#b58a3a] to-[#f5df9d] pointer-events-none"
                  style={{ width: `${sliderProgressPct}%` }}
                />

                {/* Visual Scale Notches on Track */}
                {SLIDER_TICKS.map((tick) => {
                  const isPassed = sliderProgressPct >= tick.pct - 1;
                  return (
                    <span
                      key={`pip-${tick.pct}`}
                      style={{ left: `${tick.pct}%` }}
                      className={cn(
                        'absolute -translate-x-1/2 w-[2px] h-2.5 rounded-full pointer-events-none transition-colors',
                        isPassed ? 'bg-[#f5df9d]' : 'bg-white/35'
                      )}
                    />
                  );
                })}

                <input
                  type="range"
                  min={minRaiseTotal}
                  max={maxStreetTotal}
                  step={Math.max(1, Math.floor(bigBlind / 2))}
                  value={raiseTarget}
                  disabled={isStepLocked}
                  onChange={(e) => setRaiseTarget(clampRaise(Number(e.target.value)))}
                  aria-label="Bet amount"
                  className="holdem-slider relative z-10 w-full cursor-pointer"
                />
              </div>

              {/* Clickable Tick Labels (jump straight to each notch) */}
              <div className="relative h-4 mt-0.5 select-none">
                {SLIDER_TICKS.map((tick, i) => {
                  const tickVal = getTickValue(tick.pct);
                  const isActive = Math.abs(raiseTarget - tickVal) <= Math.max(1, Math.floor(bigBlind / 2));
                  return (
                    <button
                      key={`tick-btn-${tick.pct}`}
                      type="button"
                      disabled={isStepLocked}
                      onPointerDown={(e) => handlePressClick(e, isStepLocked)}
                      onClick={() => {
                        soundManager.playClick();
                        setRaiseTarget(tickVal);
                      }}
                      title={`${tick.label}: ${tickVal.toLocaleString()}`}
                      style={{ left: `${tick.pct}%` }}
                      className={cn(
                        'absolute top-0 text-[9px] font-mono tabular-nums leading-none py-0.5 px-1 rounded transition-colors cursor-pointer whitespace-nowrap',
                        i === 0
                          ? 'translate-x-0'
                          : i === SLIDER_TICKS.length - 1
                          ? '-translate-x-full'
                          : '-translate-x-1/2',
                        isActive
                          ? 'text-[#f5df9d] font-bold bg-[#d8b36a]/15'
                          : 'text-slate-400 hover:text-white'
                      )}
                    >
                      {tick.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={isStepLocked || raiseTarget >= maxStreetTotal}
              onPointerDown={(e) =>
                handlePressClick(e, isStepLocked || raiseTarget >= maxStreetTotal)
              }
              onClick={() => {
                soundManager.playClick();
                setRaiseTarget((v) => clampRaise(v + bigBlind));
              }}
              className="w-6 h-6 rounded-md bg-white/8 hover:bg-white/15 border border-white/10 flex items-center justify-center text-slate-200 disabled:opacity-35 cursor-pointer shrink-0"
              aria-label="Increase bet"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Compact Primary Hold'em Action Buttons */}
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={isStepLocked}
            onPointerDown={(e) => handlePressClick(e, isStepLocked)}
            onClick={() => void runAction('fold', () => fold(tableId, activeSeatIndex))}
            className="h-9 sm:h-[36px] px-2.5 rounded-lg bg-[#261217] hover:bg-[#381820] border border-[#e11d48]/40 text-[#fda4af] font-bold uppercase tracking-wider text-[11px] sm:text-xs whitespace-nowrap shrink-0 shadow-sm transition-transform active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            {pendingAction === 'fold' ? 'Folding...' : 'Fold'}
          </button>

          {toCall === 0 ? (
            <button
              type="button"
              disabled={isStepLocked}
              onPointerDown={(e) => handlePressClick(e, isStepLocked)}
              onClick={() => void runAction('check', () => check(tableId, activeSeatIndex))}
              className="h-9 sm:h-[36px] px-2.5 rounded-lg bg-[#0e2620] hover:bg-[#15362d] border border-[#34d399]/40 text-[#6ee7b7] font-bold uppercase tracking-wider text-[11px] sm:text-xs whitespace-nowrap shrink-0 shadow-sm transition-transform active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {pendingAction === 'check' ? 'Checking...' : 'Check'}
            </button>
          ) : (
            <button
              type="button"
              disabled={isStepLocked}
              onPointerDown={(e) => handlePressClick(e, isStepLocked)}
              onClick={() =>
                void runAction('call', () =>
                  isCallAllIn
                    ? allIn(tableId, activeSeatIndex)
                    : call(tableId, activeSeatIndex)
                )
              }
              className="h-9 sm:h-[36px] px-2.5 rounded-lg bg-[#0f243b] hover:bg-[#163352] border border-[#38bdf8]/40 text-[#bae6fd] font-bold uppercase tracking-wider text-[11px] sm:text-xs whitespace-nowrap shrink-0 shadow-sm transition-transform active:scale-95 disabled:opacity-50 cursor-pointer tabular-nums"
            >
              {pendingAction === 'call'
                ? 'Calling...'
                : isCallAllIn
                ? `All-In ${callAmount.toLocaleString()}`
                : `Call ${callAmount.toLocaleString()}`}
            </button>
          )}

          {canRaise ? (
            <button
              type="button"
              disabled={isStepLocked}
              onPointerDown={(e) => handlePressClick(e, isStepLocked)}
              onClick={() =>
                void runAction('raise', () =>
                  isRaiseAllIn
                    ? allIn(tableId, activeSeatIndex)
                    : raise(tableId, activeSeatIndex, raiseTarget)
                )
              }
              className="h-9 sm:h-[36px] px-2.5 rounded-lg bg-gradient-to-b from-[#e8c67d] to-[#b58a3a] hover:from-[#f2d490] hover:to-[#c49744] text-[#090d16] font-extrabold uppercase tracking-wider text-[11px] sm:text-xs whitespace-nowrap shrink-0 shadow-sm transition-transform active:scale-95 disabled:opacity-50 cursor-pointer tabular-nums"
            >
              {pendingAction === 'raise'
                ? 'Betting...'
                : `${raiseVerb} ${raiseTarget.toLocaleString()}`}
            </button>
          ) : (
            <button
              type="button"
              disabled={isStepLocked || playerStack <= 0}
              onPointerDown={(e) => handlePressClick(e, isStepLocked || playerStack <= 0)}
              onClick={() => void runAction('all_in', () => allIn(tableId, activeSeatIndex))}
              className="h-9 sm:h-[36px] px-2.5 rounded-lg bg-gradient-to-b from-[#e8c67d] to-[#b58a3a] hover:from-[#f2d490] hover:to-[#c49744] text-[#090d16] font-extrabold uppercase tracking-wider text-[11px] sm:text-xs whitespace-nowrap shrink-0 shadow-sm transition-transform active:scale-95 disabled:opacity-45 cursor-pointer tabular-nums"
            >
              {pendingAction === 'all_in' ? 'All-In...' : `All-In ${playerStack.toLocaleString()}`}
            </button>
          )}
        </div>
      </div>
      </div>

      {onAutoDealToggle && (
        <AutoDealButton
          autoDeal={autoDeal}
          onToggle={onAutoDealToggle}
          size="md"
        />
      )}
    </div>
  );
}
