import { mapSeatIndexBeforePreparingSettledTable } from "./holdemHelpers";
import {
  ACTION_GUARD_PATTERN,
  ACTION_PRECONDITION_FAILED_CODE,
  ALL_GUARDED_HUMAN_ACTIONS,
  GUARDED_HUMAN_ACTION_SET,
  TURN_ACTION_SET,
  computeActionGuardFromNormalizedState,
  isValidActionGuardFormat,
  normalizeActionResultCode,
  sanitizeGuardSegment,
  type GuardedHumanActionName,
} from "./actionGuardAll";
import {
  getTargetTableId,
  isSubTable,
  type BlackjackPlayerInput,
  type RoyalBlackjackRoomState,
  type TableExecutionTarget,
} from "./types";

export {
  ACTION_GUARD_PATTERN,
  ACTION_PRECONDITION_FAILED_CODE,
  ALL_GUARDED_HUMAN_ACTIONS,
  GUARDED_HUMAN_ACTION_SET,
  TURN_ACTION_SET,
  computeActionGuardFromNormalizedState,
  isValidActionGuardFormat,
  normalizeActionResultCode,
  type GuardedHumanActionName,
};

export type TableActionGuards = {
  joinSeatBySeat: Record<string, string>;
  placeBets: string | null;
};

export function isTableOpenForActions(target: TableExecutionTarget): boolean {
  if (isSubTable(target)) {
    return target.status !== "closed" && target.status !== "paused";
  }
  return !target.forceClose;
}

export function isPhaseSittable(target: TableExecutionTarget): boolean {
  if (target.phase === "betting" || target.phase === "settled") return true;
  return (
    target.mode === "regular" &&
    (target.phase === "playing" || target.phase === "dealer_turn")
  );
}

export function getPlayerBaseSeatIndices(
  target: TableExecutionTarget,
  playerId: string
): number[] {
  const result: number[] = [];
  for (let i = 0; i < target.seats.length; i++) {
    const seat = target.seats[i];
    if (!seat || seat.isSplitHand) continue;
    if (seat.playerId === playerId) {
      const baseIdx = mapSeatIndexBeforePreparingSettledTable(target, i);
      if (baseIdx >= 0 && !result.includes(baseIdx)) {
        result.push(baseIdx);
      }
    }
  }
  result.sort((a, b) => a - b);
  return result;
}

export function isSeatSittableNow(
  target: TableExecutionTarget,
  mappedSeatIndex: number,
  playerId?: string
): boolean {
  if (!isTableOpenForActions(target)) return false;
  if (!isPhaseSittable(target)) return false;
  if (!Number.isSafeInteger(mappedSeatIndex) || mappedSeatIndex < 0) return false;

  const baseSeats = target.seats.filter((s) => !s.isSplitHand);
  const seat = baseSeats[mappedSeatIndex];
  if (!seat || seat.playerId !== null) return false;

  if (playerId && target.seats.some((s) => s.playerId === playerId)) {
    return false;
  }
  return true;
}

export function buildJoinSeatActionGuard(
  target: TableExecutionTarget,
  mappedSeatIndex: number,
  playerId?: string
): string | null {
  if (!isSeatSittableNow(target, mappedSeatIndex, playerId)) return null;
  const tableId = sanitizeGuardSegment(getTargetTableId(target), 48);
  const mode = sanitizeGuardSegment(String(target.mode || "regular"), 16);
  const minBet = Math.max(0, Math.round(Number(target.minBet) || 0));
  const token = `sit:v1:${tableId}:s${mappedSeatIndex}:m${mode}:mb${minBet}`;
  return isValidActionGuardFormat(token) ? token : null;
}

export function buildPlaceBetsActionGuard(
  target: TableExecutionTarget,
  playerId: string,
  rootState?: RoyalBlackjackRoomState
): string | null {
  if (!isTableOpenForActions(target)) return null;
  if (target.phase !== "betting" && target.phase !== "settled") return null;
  const seatIndices = getPlayerBaseSeatIndices(target, playerId);
  if (seatIndices.length === 0) return null;
  const isPrivateSub =
    isSubTable(target) &&
    target.mode === "regular" &&
    target.houseId !== "system" &&
    Boolean(target.hasTableCode || target.tableCode);
  const effectiveBal =
    target.mode === "tournament" || isPrivateSub
      ? target.balances?.[playerId]
      : rootState?.walletCoins?.[playerId] ?? target.balances?.[playerId];
  if (typeof effectiveBal === "number" && effectiveBal <= 0) return null;
  const tableId = sanitizeGuardSegment(getTargetTableId(target), 48);
  const round = Math.max(0, Math.trunc(Number(target.roundsPlayed) || 0));
  const phase = sanitizeGuardSegment(String(target.phase), 16);
  const minBet = Math.max(0, Math.round(Number(target.minBet) || 0));
  const token = `deal:v1:${tableId}:r${round}:p${phase}:mb${minBet}:s${seatIndices.join(".")}`;
  return isValidActionGuardFormat(token) ? token : null;
}

export function buildPublicTableActionGuards(
  target: TableExecutionTarget
): Pick<TableActionGuards, "joinSeatBySeat"> {
  const joinSeatBySeat: Record<string, string> = {};
  if (!isTableOpenForActions(target) || !isPhaseSittable(target)) {
    return { joinSeatBySeat };
  }
  const baseSeats = target.seats.filter((s) => !s.isSplitHand);
  for (let i = 0; i < baseSeats.length; i++) {
    const token = buildJoinSeatActionGuard(target, i);
    if (token) joinSeatBySeat[String(i)] = token;
  }
  return { joinSeatBySeat };
}

export function buildPlayerTableActionGuards(
  target: TableExecutionTarget,
  playerId: string,
  rootState?: RoyalBlackjackRoomState
): TableActionGuards {
  const joinSeatBySeat: Record<string, string> = {};
  if (isTableOpenForActions(target) && isPhaseSittable(target)) {
    const baseSeats = target.seats.filter((s) => !s.isSplitHand);
    for (let i = 0; i < baseSeats.length; i++) {
      const token = buildJoinSeatActionGuard(target, i, playerId);
      if (token) joinSeatBySeat[String(i)] = token;
    }
  }
  return {
    joinSeatBySeat,
    placeBets: buildPlaceBetsActionGuard(target, playerId, rootState),
  };
}

export function buildPlayerRoomActionGuards(
  state: RoyalBlackjackRoomState,
  playerId: string
): Record<string, TableActionGuards> {
  const byTable: Record<string, TableActionGuards> = {
    table_1: buildPlayerTableActionGuards(state, playerId, state),
  };
  if (state.customTables) {
    for (const [tid, ct] of Object.entries(state.customTables)) {
      if (!ct || ct.status === "closed") continue;
      byTable[tid] = buildPlayerTableActionGuards(ct, playerId, state);
    }
  }
  return byTable;
}

/**
 * Pure pre-mutation precondition check for ALL guarded human actions.
 * MUST execute before ANY mutation to room or table state.
 * Server-side agents (inputs with actionSchemaId) bypass mandatory human guards unless
 * they explicitly supply an actionGuard.
 */
export function validateGuardedActionPrecondition(
  state: RoyalBlackjackRoomState,
  playerId: string,
  data: BlackjackPlayerInput,
  isServerAgent = false
): { ok: true } | { ok: false; code: typeof ACTION_PRECONDITION_FAILED_CODE } {
  const rawRecord = data as unknown as Record<string, unknown>;
  const actionName = typeof rawRecord.action === "string" ? rawRecord.action : "";
  if (!GUARDED_HUMAN_ACTION_SET.has(actionName)) {
    return { ok: true };
  }

  const hasExplicitGuard = rawRecord.actionGuard !== undefined;
  if (isServerAgent && !hasExplicitGuard) {
    return { ok: true };
  }

  const rawGuard =
    typeof rawRecord.actionGuard === "string" ? rawRecord.actionGuard.trim() : "";
  if (!isValidActionGuardFormat(rawGuard)) {
    return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
  }

  const expectedGuard = computeActionGuardFromNormalizedState(state, playerId, rawRecord);
  if (!expectedGuard || rawGuard !== expectedGuard) {
    return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
  }

  return { ok: true };
}
