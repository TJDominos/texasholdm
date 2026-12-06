import { mapSeatIndexBeforePreparingSettledTable } from "./holdemHelpers";
import {
  getTargetTableId,
  isSubTable,
  resolveTableTarget,
  type BlackjackPlayerInput,
  type RoyalBlackjackRoomState,
  type TableExecutionTarget,
} from "./types";

export const ACTION_PRECONDITION_FAILED_CODE = "ACTION_PRECONDITION_FAILED";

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
  const tableId = getTargetTableId(target);
  return `sit|v1|${tableId}|s${mappedSeatIndex}|m${target.mode}`;
}

export function buildPlaceBetsActionGuard(
  target: TableExecutionTarget,
  playerId: string
): string | null {
  if (!isTableOpenForActions(target)) return null;
  if (target.phase !== "betting" && target.phase !== "settled") return null;
  const seatIndices = getPlayerBaseSeatIndices(target, playerId);
  if (seatIndices.length === 0) return null;
  const tableId = getTargetTableId(target);
  const round = Math.max(0, Math.trunc(Number(target.roundsPlayed) || 0));
  return `deal|v1|${tableId}|r${round}|p${target.phase}|s${seatIndices.join(",")}`;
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
  playerId: string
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
    placeBets: buildPlaceBetsActionGuard(target, playerId),
  };
}

export function buildPlayerRoomActionGuards(
  state: RoyalBlackjackRoomState,
  playerId: string
): Record<string, TableActionGuards> {
  const byTable: Record<string, TableActionGuards> = {
    table_1: buildPlayerTableActionGuards(state, playerId),
  };
  if (state.customTables) {
    for (const [tid, ct] of Object.entries(state.customTables)) {
      if (!ct || ct.status === "closed") continue;
      byTable[tid] = buildPlayerTableActionGuards(ct, playerId);
    }
  }
  return byTable;
}

/**
 * Pure pre-mutation precondition check for guarded human actions (`join_seat`, `place_bets`).
 * MUST execute before ANY mutation to room or table state.
 */
export function validateGuardedActionPrecondition(
  state: RoyalBlackjackRoomState,
  playerId: string,
  data: BlackjackPlayerInput
): { ok: true } | { ok: false; code: typeof ACTION_PRECONDITION_FAILED_CODE } {
  const rawRecord = data as Record<string, unknown>;
  const hasExplicitGuard = rawRecord.actionGuard !== undefined;
  const rawGuard =
    typeof rawRecord.actionGuard === "string" ? rawRecord.actionGuard.trim() : "";

  if (data.action === "join_seat") {
    if (!rawGuard) {
      return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
    }
    const target = resolveTableTarget(state, data.tableId);
    if (!target || !isTableOpenForActions(target)) {
      return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
    }
    const mappedSeatIndex = mapSeatIndexBeforePreparingSettledTable(target, data.seatIndex);
    const expectedGuard = buildJoinSeatActionGuard(target, mappedSeatIndex, playerId);
    if (!expectedGuard || rawGuard !== expectedGuard) {
      return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
    }
    return { ok: true };
  }

  const isPlaceBets = data.action === "place_bets";
  const isGuardedDealVariant =
    isPlaceBets ||
    ((data.action === "place_bet" || data.action === "start_game") && hasExplicitGuard);

  if (isGuardedDealVariant) {
    if (!rawGuard) {
      return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
    }
    const target = resolveTableTarget(state, data.tableId);
    if (!target || !isTableOpenForActions(target)) {
      return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
    }
    if (target.phase !== "betting" && target.phase !== "settled") {
      return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
    }
    const currentSeatIndices = getPlayerBaseSeatIndices(target, playerId);
    if (currentSeatIndices.length === 0) {
      return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
    }

    if ("seatIndices" in data && Array.isArray(data.seatIndices) && data.seatIndices.length > 0) {
      const requested = Array.from(
        new Set(data.seatIndices.map((idx) => mapSeatIndexBeforePreparingSettledTable(target, idx)))
      ).sort((a, b) => a - b);
      if (
        requested.some((idx) => idx < 0) ||
        requested.length !== currentSeatIndices.length ||
        requested.some((idx, i) => idx !== currentSeatIndices[i])
      ) {
        return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
      }
    } else if ("seatIndex" in data && typeof data.seatIndex === "number") {
      const mapped = mapSeatIndexBeforePreparingSettledTable(target, data.seatIndex);
      if (mapped < 0 || !currentSeatIndices.includes(mapped)) {
        return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
      }
    }

    const expectedGuard = buildPlaceBetsActionGuard(target, playerId);
    if (!expectedGuard || rawGuard !== expectedGuard) {
      return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
    }
    return { ok: true };
  }

  return { ok: true };
}
