import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useGameStore } from '@/store/gameStore';
import { soundManager } from '@/lib/sounds';
import { cn } from '@/lib/utils';

interface ActiveTurnHUDProps {
  tableId: string;
  activeSeatIndex: number;
  canBuyInsurance?: boolean;
  canSplit?: boolean;
  canDouble?: boolean;
}

export function ActiveTurnHUD({ tableId, activeSeatIndex }: ActiveTurnHUDProps) {
  const { fold, check, call, raise, allIn, tables, currentUser } = useGameStore();
  const table = tables[tableId];
  const holdem = table?.holdem;
  const activeSeat = table?.seats?.[activeSeatIndex];
  const activeHand = activeSeat?.hand;

  const currentStreetBet = activeHand?.streetBet || 0;
  const tableCurrentBet = holdem?.currentBet || 0;
  const bigBlind = Math.max(2, holdem?.bigBlind || table?.settings?.minBet || 10);
  const minRaiseDelta = Math.max(bigBlind, holdem?.minRaise || bigBlind);
  const pot = holdem?.pot || 0;
  const toCall = Math.max(0, tableCurrentBet - currentStreetBet);

  const playerStack = useMemo(() => {
    const pid = currentUser?.id;
    if (!pid || !table) return 0;
    const isPrivate = Boolean(
      table.settings.mode === 'regular' &&
        table.houseId !== 'system' &&
        table.settings.hasTableCode
    );
    if (table.settings.mode === 'regular' && !isPrivate) {
      return Math.max(0, Math.floor(currentUser.balance ?? table.userBalances?.[pid]?.balance ?? 0));
    }
    return Math.max(0, Math.floor(table.userBalances?.[pid]?.balance ?? 0));
  }, [currentUser, table]);

  const maxStreetTotal = currentStreetBet + playerStack;
  const rawMinRaiseTotal =
    tableCurrentBet === 0 ? bigBlind : tableCurrentBet + minRaiseDelta;
  const minRaiseTotal = Math.min(maxStreetTotal, rawMinRaiseTotal);
  const canRaise = playerStack > toCall && maxStreetTotal > tableCurrentBet;
  const callAmount = Math.min(toCall, playerStack);
  const isCallAllIn = toCall > 0 && callAmount >= playerStack;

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

  const isStepLocked =
    lockedStepKeyRef.current === currentStepKey || lockedStep?.key === currentStepKey;
  const pendingAction = lockedStep?.key === currentStepKey ? lockedStep.action : null;

  const runAction = async (label: string, fn: () => Promise<{ ok?: boolean } | unknown>) => {
    if (lockedStepKeyRef.current === currentStepKey) return;
    lockedStepKeyRef.current = currentStepKey;
    setLockedStep({ key: currentStepKey, action: label });
    soundManager.playClick();

    const fallbackTimer = setTimeout(() => {
      if (lockedStepKeyRef.current === currentStepKey) {
        lockedStepKeyRef.current = null;
        setLockedStep((cur) => (cur?.key === currentStepKey ? null : cur));
      }
    }, 5000);

    try {
      const res = await fn();
      const explicitlyFailed =
        res && typeof res === 'object' && 'ok' in res && (res as { ok?: boolean }).ok === false;
      if (explicitlyFailed) {
        clearTimeout(fallbackTimer);
        if (lockedStepKeyRef.current === currentStepKey) {
          lockedStepKeyRef.current = null;
        }
        setLockedStep((cur) => (cur?.key === currentStepKey ? null : cur));
      }
    } catch {
      clearTimeout(fallbackTimer);
      if (lockedStepKeyRef.current === currentStepKey) {
        lockedStepKeyRef.current = null;
      }
      setLockedStep((cur) => (cur?.key === currentStepKey ? null : cur));
    }
  };

  const clampRaise = (val: number) =>
    Math.max(minRaiseTotal, Math.min(maxStreetTotal, Math.round(val)));

  const halfPotTotal = clampRaise(tableCurrentBet + Math.max(minRaiseDelta, Math.round((pot + toCall) * 0.5)));
  const fullPotTotal = clampRaise(tableCurrentBet + Math.max(minRaiseDelta, pot + toCall));

  const isRaiseAllIn = raiseTarget >= maxStreetTotal;
  const raiseVerb = isRaiseAllIn
    ? 'All-In'
    : tableCurrentBet === 0
    ? 'Bet'
    : 'Raise';

  return (
    <div className="pointer-events-auto w-full max-w-[600px] mx-auto px-3 pb-1 flex flex-col gap-2">
      {/* Bet / Raise Sizing Bar (shown when player can bet/raise) */}
      {canRaise && (
        <div className="bg-[#0b1121]/92 backdrop-blur-md border border-[#d8b36a]/25 rounded-2xl px-3 py-2 shadow-[0_12px_28px_rgba(0,0,0,0.65)] flex flex-col gap-2">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              {[
                { label: 'Min', value: minRaiseTotal },
                { label: '1/2 Pot', value: halfPotTotal },
                { label: 'Pot', value: fullPotTotal },
                { label: 'All-In', value: maxStreetTotal },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={isStepLocked}
                  onClick={() => {
                    soundManager.playClick();
                    setRaiseTarget(preset.value);
                  }}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-semibold tracking-wide whitespace-nowrap shrink-0 transition-colors cursor-pointer border',
                    raiseTarget === preset.value
                      ? 'bg-[#d8b36a]/20 text-[#f5df9d] border-[#d8b36a]/60'
                      : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10 hover:text-white'
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <span className="font-mono tabular-nums text-xs sm:text-sm font-bold text-[#f5df9d] whitespace-nowrap">
              {raiseTarget.toLocaleString()}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isStepLocked || raiseTarget <= minRaiseTotal}
              onClick={() => setRaiseTarget((v) => clampRaise(v - bigBlind))}
              className="w-7 h-7 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 flex items-center justify-center text-slate-200 disabled:opacity-40 cursor-pointer shrink-0"
              aria-label="Decrease bet"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>

            <input
              type="range"
              min={minRaiseTotal}
              max={maxStreetTotal}
              step={Math.max(1, Math.floor(bigBlind / 2))}
              value={raiseTarget}
              disabled={isStepLocked}
              onChange={(e) => setRaiseTarget(clampRaise(Number(e.target.value)))}
              className="holdem-slider flex-1 cursor-pointer"
            />

            <button
              type="button"
              disabled={isStepLocked || raiseTarget >= maxStreetTotal}
              onClick={() => setRaiseTarget((v) => clampRaise(v + bigBlind))}
              className="w-7 h-7 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 flex items-center justify-center text-slate-200 disabled:opacity-40 cursor-pointer shrink-0"
              aria-label="Increase bet"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Primary Hold'em Action Buttons */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <button
          type="button"
          disabled={isStepLocked}
          onClick={() => void runAction('fold', () => fold(tableId, activeSeatIndex))}
          className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#2a1218] hover:bg-[#3c1922] border border-[#e11d48]/45 text-[#fda4af] font-bold uppercase tracking-wider text-xs sm:text-sm whitespace-nowrap shrink-0 shadow-[0_8px_20px_rgba(0,0,0,0.45)] transition-transform active:scale-95 disabled:opacity-50 cursor-pointer"
        >
          {pendingAction === 'fold' ? 'Folding...' : 'Fold'}
        </button>

        {toCall === 0 ? (
          <button
            type="button"
            disabled={isStepLocked}
            onClick={() => void runAction('check', () => check(tableId, activeSeatIndex))}
            className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#0f2922] hover:bg-[#163a30] border border-[#34d399]/45 text-[#6ee7b7] font-bold uppercase tracking-wider text-xs sm:text-sm whitespace-nowrap shrink-0 shadow-[0_8px_20px_rgba(0,0,0,0.45)] transition-transform active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            {pendingAction === 'check' ? 'Checking...' : 'Check'}
          </button>
        ) : (
          <button
            type="button"
            disabled={isStepLocked}
            onClick={() =>
              void runAction('call', () =>
                isCallAllIn
                  ? allIn(tableId, activeSeatIndex)
                  : call(tableId, activeSeatIndex)
              )
            }
            className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#10263f] hover:bg-[#173658] border border-[#38bdf8]/45 text-[#bae6fd] font-bold uppercase tracking-wider text-xs sm:text-sm whitespace-nowrap shrink-0 shadow-[0_8px_20px_rgba(0,0,0,0.45)] transition-transform active:scale-95 disabled:opacity-50 cursor-pointer tabular-nums"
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
            onClick={() =>
              void runAction('raise', () =>
                isRaiseAllIn
                  ? allIn(tableId, activeSeatIndex)
                  : raise(tableId, activeSeatIndex, raiseTarget)
              )
            }
            className="min-h-[44px] px-3 py-2.5 rounded-xl bg-gradient-to-b from-[#e8c67d] to-[#b58a3a] hover:from-[#f2d490] hover:to-[#c49744] text-[#090d16] font-extrabold uppercase tracking-wider text-xs sm:text-sm whitespace-nowrap shrink-0 shadow-[0_8px_22px_rgba(216,179,106,0.28)] transition-transform active:scale-95 disabled:opacity-50 cursor-pointer tabular-nums"
          >
            {pendingAction === 'raise'
              ? 'Betting...'
              : `${raiseVerb} ${raiseTarget.toLocaleString()}`}
          </button>
        ) : (
          <button
            type="button"
            disabled={isStepLocked || playerStack <= 0}
            onClick={() => void runAction('all_in', () => allIn(tableId, activeSeatIndex))}
            className="min-h-[44px] px-3 py-2.5 rounded-xl bg-gradient-to-b from-[#e8c67d] to-[#b58a3a] hover:from-[#f2d490] hover:to-[#c49744] text-[#090d16] font-extrabold uppercase tracking-wider text-xs sm:text-sm whitespace-nowrap shrink-0 shadow-[0_8px_22px_rgba(216,179,106,0.28)] transition-transform active:scale-95 disabled:opacity-45 cursor-pointer tabular-nums"
          >
            {pendingAction === 'all_in' ? 'All-In...' : `All-In ${playerStack.toLocaleString()}`}
          </button>
        )}
      </div>
    </div>
  );
}
