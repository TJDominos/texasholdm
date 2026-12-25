import type { TickContext } from "../serverSdk/core";
import { isAuthoritativeEpochMs } from "../platform/coinPackCatalog";
import { decideHoldemBotAction } from "../texasHoldemEngine";
import { resolveStateRootSeed, restoreTargetRng } from "./deckAndVrf";
import {
  applyHoldemPlayerAction,
  dealInitialCards,
  stepHoldemRunoutOrSettle,
} from "./holdemRound";
import {
  settleAndCashOutPrivatePlayer,
  syncPlayerRegularBalanceAcrossTables,
} from "./walletAndPrivate";
import {
  DEFAULT_PLAYER_LAG_DISCONNECT_WAIT_SEC,
  getTargetTableId,
  isPrivateBankrollRegularTable,
  isSubTable,
  type BlackjackHostCommand,
  type BlackjackPlayerInput,
  type RoomSeatState,
  type RoyalBlackjackRoomState,
  type TableExecutionTarget,
} from "./types";

export function isHumanTurnExpired(
  state: RoyalBlackjackRoomState,
  target: TableExecutionTarget,
  activePid: string,
  elapsedSeconds: number,
  serverTimeMs: number | undefined,
  disconnectGraceSec: number,
  lagGraceSec: number
): boolean {
  const disconnectedAt = state.disconnectedAtElapsedSec?.[activePid];
  const disconnectedAtMs = state.disconnectedAtServerTimeMs?.[activePid];
  const alreadyEvicted = !state.players.includes(activePid) && disconnectedAt === undefined;
  if (alreadyEvicted) return true;
  if (disconnectedAt !== undefined) {
    if (elapsedSeconds - disconnectedAt > disconnectGraceSec) return true;
    if (
      serverTimeMs !== undefined &&
      typeof disconnectedAtMs === "number" &&
      serverTimeMs - disconnectedAtMs > disconnectGraceSec * 1000
    ) {
      return true;
    }
    return false;
  }
  if (elapsedSeconds - target.phaseStartElapsedSec > target.actionTimeLimitSec + lagGraceSec) {
    return true;
  }
  if (
    serverTimeMs !== undefined &&
    typeof target.turnDeadlineMs === "number" &&
    serverTimeMs >= target.turnDeadlineMs
  ) {
    return true;
  }
  return false;
}

export function isBettingSeatExpired(
  state: RoyalBlackjackRoomState,
  target: TableExecutionTarget,
  seat: RoomSeatState,
  elapsedSeconds: number,
  serverTimeMs: number | undefined,
  disconnectGraceSec: number
): boolean {
  if (!seat.playerId || seat.playerId.startsWith("bot_") || seat.isReady) return false;
  const disconnectedAt = state.disconnectedAtElapsedSec?.[seat.playerId];
  const disconnectedAtMs = state.disconnectedAtServerTimeMs?.[seat.playerId];
  if (disconnectedAt !== undefined) {
    const expiredByElapsed = elapsedSeconds - disconnectedAt > disconnectGraceSec;
    const expiredByWall =
      serverTimeMs !== undefined &&
      typeof disconnectedAtMs === "number" &&
      serverTimeMs - disconnectedAtMs > disconnectGraceSec * 1000;
    return expiredByElapsed || expiredByWall;
  }
  if (typeof seat.seatedAtElapsedSec === "number") {
    if (elapsedSeconds - seat.seatedAtElapsedSec > target.actionTimeLimitSec + 2) return true;
  }
  if (
    serverTimeMs !== undefined &&
    typeof seat.betDeadlineMs === "number" &&
    serverTimeMs >= seat.betDeadlineMs
  ) {
    return true;
  }
  return false;
}

export function canFastPathIdleTick(
  ctx: TickContext<BlackjackPlayerInput, BlackjackHostCommand>,
  prevState: RoyalBlackjackRoomState,
  players?: readonly string[]
): boolean {
  const disconnectGraceSecPrev =
    typeof prevState.disconnectGraceSec === "number"
      ? prevState.disconnectGraceSec
      : DEFAULT_PLAYER_LAG_DISCONNECT_WAIT_SEC;
  const lagGraceSecPrev =
    typeof prevState.lagGraceSec === "number"
      ? prevState.lagGraceSec
      : DEFAULT_PLAYER_LAG_DISCONNECT_WAIT_SEC;
  const serverTimeMs = isAuthoritativeEpochMs(ctx.serverTimeMs) ? ctx.serverTimeMs : undefined;

  if (ctx.inputs.length > 0 || (ctx.commands?.length ?? 0) > 0) return false;
  if (typeof prevState.viewRev !== "number" || prevState.viewRev <= 0) return false;
  if (serverTimeMs !== undefined) {
    if (
      typeof prevState.lastServerTimeMs !== "number" ||
      serverTimeMs - prevState.lastServerTimeMs >= 30_000
    ) {
      return false;
    }
  }
  if (players !== undefined) {
    if (prevState.players.length !== players.length) return false;
    for (let i = 0; i < players.length; i++) {
      if (prevState.players[i] !== players[i]) return false;
    }
  }
  const prevDisconnected = prevState.disconnectedAtElapsedSec || {};
  const prevDisconnectedMs = prevState.disconnectedAtServerTimeMs || {};
  for (const [pid, disconnectedAt] of Object.entries(prevDisconnected)) {
    if (ctx.elapsedSeconds - disconnectedAt > disconnectGraceSecPrev) return false;
    if (serverTimeMs !== undefined) {
      const discMs = prevDisconnectedMs[pid];
      if (typeof discMs !== "number" || serverTimeMs - discMs > disconnectGraceSecPrev * 1000) {
        return false;
      }
    }
  }

  const checkDealerTurnReady = (target: TableExecutionTarget): boolean => {
    if (target.phase !== "dealer_turn") return false;
    return ctx.elapsedSeconds >= (target.holdem?.nextRunoutAtElapsedSec ?? 0);
  };

  const checkActiveTurnReadyOrExpired = (target: TableExecutionTarget): boolean => {
    if (target.phase !== "playing") return false;
    const activeSeat = target.seats[target.currentTurnSeatIndex];
    if (!activeSeat || !activeSeat.hand || activeSeat.hand.status !== "playing") return false;
    const activePid = activeSeat.playerId;
    if (!activePid) return false;
    if (activePid.startsWith("bot_")) {
      const readyAt = Math.max(
        target.phaseStartElapsedSec + 1.65,
        target.holdem?.dealReadyAtElapsedSec ?? 0
      );
      return ctx.elapsedSeconds >= readyAt;
    }
    if (serverTimeMs !== undefined && typeof target.turnDeadlineMs !== "number") return true;
    return isHumanTurnExpired(
      prevState,
      target,
      activePid,
      ctx.elapsedSeconds,
      serverTimeMs,
      disconnectGraceSecPrev,
      lagGraceSecPrev
    );
  };

  const checkBettingSeatNeedsWork = (target: TableExecutionTarget): boolean => {
    if (target.phase !== "betting" || target.mode === "tournament") return false;
    for (const seat of target.seats) {
      if (!seat.playerId || seat.playerId.startsWith("bot_") || seat.isReady) continue;
      if (typeof seat.seatedAtElapsedSec !== "number") return true;
      if (serverTimeMs !== undefined && typeof seat.betDeadlineMs !== "number") return true;
      if (
        isBettingSeatExpired(
          prevState,
          target,
          seat,
          ctx.elapsedSeconds,
          serverTimeMs,
          disconnectGraceSecPrev
        )
      ) {
        return true;
      }
    }
    return false;
  };

  if (checkDealerTurnReady(prevState)) return false;
  if (checkActiveTurnReadyOrExpired(prevState)) return false;
  if (checkBettingSeatNeedsWork(prevState)) return false;

  const nowMs = Math.max(1000, Math.round(ctx.elapsedSeconds * 1000));
  let extraHasOpenSeat = false;
  for (const ct of Object.values(prevState.customTables || {})) {
    if (!ct || ct.status === "closed") continue;
    if (checkDealerTurnReady(ct)) return false;
    if (checkActiveTurnReadyOrExpired(ct)) return false;
    if (checkBettingSeatNeedsWork(ct)) return false;
    if (ct.houseId === "system") {
      if (ct.seats.some((s) => !s.playerId)) extraHasOpenSeat = true;
      continue;
    }
    const hasSeated = ct.seats.some((s) => s.playerId !== null);
    if (!hasSeated && ct.phase !== "playing" && ct.phase !== "dealer_turn") {
      if (ct.emptySince === null || ct.emptySince === undefined) return false;
      if (typeof ct.expiresAt === "number" && nowMs >= ct.expiresAt) return false;
    } else if (ct.emptySince !== null && ct.emptySince !== undefined) {
      return false;
    }
  }

  const primaryHasOpenSeat = prevState.seats.some((s) => !s.playerId);
  if (!primaryHasOpenSeat && !extraHasOpenSeat) return false;
  return true;
}

/**
 * MUST run BEFORE evaluating `ctx.inputs` so any expired human turn, unready betting seat,
 * or expired disconnect grace closes and invalidates its actionGuard before late actions run.
 */
export function processPreInputTimeoutsAndExpirations(
  state: RoyalBlackjackRoomState,
  elapsedSeconds: number,
  serverTimeMs: number | undefined,
  disconnectGraceSec: number,
  lagGraceSec: number,
  broadcasts: unknown[]
): void {
  if (serverTimeMs !== undefined) {
    if (!state.disconnectedAtServerTimeMs) state.disconnectedAtServerTimeMs = {};
    for (const pid of Object.keys(state.disconnectedAtElapsedSec || {})) {
      if (typeof state.disconnectedAtServerTimeMs[pid] !== "number") {
        state.disconnectedAtServerTimeMs[pid] = serverTimeMs;
      }
    }
  }

  const allTargets: TableExecutionTarget[] = [
    state,
    ...Object.values(state.customTables || {}).filter((ct) => ct && ct.status !== "closed"),
  ];

  for (const target of allTargets) {
    let safetyGuard = 0;
    while (target.phase === "playing" && safetyGuard < target.seats.length + 2) {
      safetyGuard++;
      const activeSeat = target.seats[target.currentTurnSeatIndex];
      if (!activeSeat || !activeSeat.hand || activeSeat.hand.status !== "playing") break;
      const activePid = activeSeat.playerId;
      if (!activePid || activePid.startsWith("bot_")) break;

      if (serverTimeMs !== undefined && typeof target.turnDeadlineMs !== "number") {
        const remainingSec = Math.max(
          0,
          target.actionTimeLimitSec + lagGraceSec - Math.max(0, elapsedSeconds - target.phaseStartElapsedSec)
        );
        target.turnDeadlineMs = serverTimeMs + Math.round(remainingSec * 1000);
      }

      if (
        !isHumanTurnExpired(
          state,
          target,
          activePid,
          elapsedSeconds,
          serverTimeMs,
          disconnectGraceSec,
          lagGraceSec
        )
      ) {
        break;
      }

      const toCallTimeout = Math.max(
        0,
        (target.holdem?.currentBet || 0) - (activeSeat.hand.streetBet || 0)
      );
      applyHoldemPlayerAction(
        state,
        target,
        activeSeat.seatIndex,
        activePid,
        toCallTimeout === 0 ? "check" : "fold",
        undefined,
        broadcasts
      );
    }

    if (target.phase === "betting" && target.mode !== "tournament") {
      let removedUnreadySeat = false;
      for (const seat of target.seats) {
        if (!seat.playerId || seat.playerId.startsWith("bot_") || seat.isReady) continue;
        if (typeof seat.seatedAtElapsedSec !== "number") {
          seat.seatedAtElapsedSec = elapsedSeconds;
        }
        if (serverTimeMs !== undefined && typeof seat.betDeadlineMs !== "number") {
          const remainingSec = Math.max(
            0,
            target.actionTimeLimitSec + 2 - Math.max(0, elapsedSeconds - seat.seatedAtElapsedSec)
          );
          seat.betDeadlineMs = serverTimeMs + Math.round(remainingSec * 1000);
        }
        if (
          !isBettingSeatExpired(state, target, seat, elapsedSeconds, serverTimeMs, disconnectGraceSec)
        ) {
          continue;
        }
        const evictedPid = seat.playerId;
        if (seat.hand && seat.hand.bet > 0) {
          const refund =
            seat.hand.bet +
            (seat.hand.sideBets?.pair || 0) +
            (seat.hand.sideBets?.twentyOnePlusThree || 0);
          target.balances[evictedPid] = (target.balances[evictedPid] || 0) + refund;
          if (isSubTable(target) && target.houseId !== "system" && target.mode === "regular") {
            target.liquidity = Math.max(0, target.liquidity - refund);
          }
          if (!isPrivateBankrollRegularTable(target)) {
            syncPlayerRegularBalanceAcrossTables(state, evictedPid, target.balances[evictedPid]);
          }
        }
        seat.playerId = null;
        seat.isReady = false;
        seat.hand = null;
        delete seat.seatedAtElapsedSec;
        delete seat.betDeadlineMs;
        if (isSubTable(target) && isPrivateBankrollRegularTable(target)) {
          settleAndCashOutPrivatePlayer(state, target, evictedPid, "timeout");
        }
        removedUnreadySeat = true;
        broadcasts.push({
          type: "seat:bet_timeout",
          tableId: getTargetTableId(target),
          seatIndex: seat.seatIndex,
          playerId: evictedPid,
        });
      }
      if (removedUnreadySeat) {
        const seatedAfter = target.seats.filter((s) => s.playerId !== null);
        if (seatedAfter.length > 0 && seatedAfter.every((s) => s.isReady)) {
          dealInitialCards(state, target, broadcasts);
        }
      }
    }
  }

  processExpiredDisconnectedPlayers(state, elapsedSeconds, serverTimeMs, disconnectGraceSec, broadcasts);
}

/**
 * Runs AFTER `ctx.inputs` so bots and dealer runout cards advance smoothly on the same tick.
 */
export function processPostInputBotsAndRunouts(
  state: RoyalBlackjackRoomState,
  elapsedSeconds: number,
  broadcasts: unknown[]
): void {
  const allTargets: TableExecutionTarget[] = [
    state,
    ...Object.values(state.customTables || {}).filter((ct) => ct && ct.status !== "closed"),
  ];
  for (const target of allTargets) {
    if (target.phase === "dealer_turn" && target.holdem) {
      const nextRunoutAt = target.holdem.nextRunoutAtElapsedSec ?? 0;
      if (elapsedSeconds >= nextRunoutAt) {
        stepHoldemRunoutOrSettle(state, target, elapsedSeconds, broadcasts);
      }
      continue;
    }

    if (target.phase !== "playing") continue;
    const activeSeat = target.seats[target.currentTurnSeatIndex];
    if (!activeSeat || !activeSeat.hand || activeSeat.hand.status !== "playing") continue;
    const activePid = activeSeat.playerId;
    if (!activePid || !activePid.startsWith("bot_")) continue;

    const botReadyAt = Math.max(
      target.phaseStartElapsedSec + 1.65,
      target.holdem?.dealReadyAtElapsedSec ?? 0
    );
    if (elapsedSeconds < botReadyAt) continue;
    const holdem = target.holdem;
    if (!holdem) continue;

    const botRng = restoreTargetRng(target, resolveStateRootSeed(state));
    const roll = botRng.nextBounded(10000) / 10000;
    target.rngState = botRng.getState();
    const toCall = Math.max(0, holdem.currentBet - (activeSeat.hand.streetBet || 0));
    const decision = decideHoldemBotAction({
      holeCards: activeSeat.hand.cards || [],
      communityCards: holdem.communityCards || [],
      street: holdem.street,
      toCall,
      currentBet: holdem.currentBet,
      minRaise: holdem.minRaise,
      pot: holdem.pot,
      botStack: Math.max(0, Math.floor(target.balances[activePid] || 0)),
      bigBlind: holdem.bigBlind,
      roll,
    });
    applyHoldemPlayerAction(
      state,
      target,
      activeSeat.seatIndex,
      activePid,
      decision.type,
      decision.amount,
      broadcasts
    );
  }
}

export function processExpiredDisconnectedPlayers(
  state: RoyalBlackjackRoomState,
  elapsedSeconds: number,
  serverTimeMs: number | undefined,
  disconnectGraceSec: number,
  broadcasts: unknown[]
): void {
  const expiredDisconnectedPlayers: string[] = [];
  for (const [pid, disconnectedAt] of Object.entries(state.disconnectedAtElapsedSec || {})) {
    const discMs = state.disconnectedAtServerTimeMs?.[pid];
    const expiredByElapsed = elapsedSeconds - disconnectedAt > disconnectGraceSec;
    const expiredByWall =
      serverTimeMs !== undefined &&
      typeof discMs === "number" &&
      serverTimeMs - discMs > disconnectGraceSec * 1000;
    if (expiredByElapsed || expiredByWall) {
      expiredDisconnectedPlayers.push(pid);
    }
  }

  for (const pid of expiredDisconnectedPlayers) {
    delete state.disconnectedAtElapsedSec![pid];
    if (state.disconnectedAtServerTimeMs) delete state.disconnectedAtServerTimeMs[pid];
    state.players = state.players.filter((p) => p !== pid);

    if (state.mode !== "tournament") {
      for (const seat of state.seats) {
        const canFreeSeat =
          state.phase === "betting" || state.phase === "settled" || seat.hand === null;
        if (seat.playerId === pid && canFreeSeat) {
          if (seat.hand && seat.hand.bet > 0 && state.phase === "betting") {
            const refund =
              seat.hand.bet +
              (seat.hand.sideBets?.pair || 0) +
              (seat.hand.sideBets?.twentyOnePlusThree || 0);
            state.balances[pid] = (state.balances[pid] || 0) + refund;
            syncPlayerRegularBalanceAcrossTables(state, pid, state.balances[pid]);
          }
          seat.playerId = null;
          seat.isReady = false;
          seat.hand = null;
          delete seat.seatedAtElapsedSec;
          delete seat.betDeadlineMs;
        }
      }
    }

    if (state.customTables) {
      for (const ct of Object.values(state.customTables)) {
        if (ct.mode !== "tournament") {
          const isPriv = isPrivateBankrollRegularTable(ct);
          for (const seat of ct.seats) {
            const canFreeSeat =
              ct.phase === "betting" || ct.phase === "settled" || seat.hand === null;
            if (seat.playerId === pid && canFreeSeat) {
              if (seat.hand && seat.hand.bet > 0 && ct.phase === "betting") {
                const refund =
                  seat.hand.bet +
                  (seat.hand.sideBets?.pair || 0) +
                  (seat.hand.sideBets?.twentyOnePlusThree || 0);
                ct.balances[pid] = (ct.balances[pid] || 0) + refund;
                if (ct.houseId !== "system") ct.liquidity = Math.max(0, ct.liquidity - refund);
                if (!isPriv) syncPlayerRegularBalanceAcrossTables(state, pid, ct.balances[pid]);
              }
              seat.playerId = null;
              seat.isReady = false;
              seat.hand = null;
              delete seat.seatedAtElapsedSec;
              delete seat.betDeadlineMs;
            }
          }
          if (isPriv) {
            settleAndCashOutPrivatePlayer(state, ct, pid, "disconnect_timeout");
          }
        }
      }
    }

    broadcasts.push({ type: "player:left", playerId: pid, reason: "disconnect_timeout" });
  }
}
