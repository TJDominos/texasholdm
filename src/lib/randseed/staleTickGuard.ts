import type { JsonValue, RoomSnapshot } from "@randseed/game-sdk";
import {
  ACTION_PRECONDITION_FAILED_CODE,
  GUARDED_HUMAN_ACTION_SET,
  TURN_ACTION_SET,
  computeActionGuardFromNormalizedState,
  isValidActionGuardFormat,
  type GuardableRoomStateLike,
  type GuardableTableLike,
} from "../../backend/room/actionGuardAll";
import { unwrapOnlineRoomState } from "../../store/game/snapshotMapper";

export interface IntentValidationResult {
  valid: boolean;
  reasonCode?: string;
}

export type AttachedGuardResult =
  | { ok: true; payload: Record<string, JsonValue>; actionGuard?: string }
  | { ok: false; code: string };

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

export function normalizeSnapshotForGuard(
  snapshot: RoomSnapshot | undefined
): GuardableRoomStateLike | null {
  if (!snapshot) return null;
  const rawState = asRecord(snapshot.state);
  if (!rawState) return null;
  const unwrapped = unwrapOnlineRoomState(rawState);
  const normalized: Record<string, unknown> = {
    ...unwrapped,
    matchId:
      typeof unwrapped.matchId === "string" && unwrapped.matchId
        ? unwrapped.matchId
        : snapshot.matchId,
    matchSeq:
      typeof unwrapped.matchSeq === "number" && Number.isFinite(unwrapped.matchSeq)
        ? unwrapped.matchSeq
        : snapshot.matchSeq,
  };
  return normalized as unknown as GuardableRoomStateLike;
}

function resolveNormalizedTable(
  roomState: GuardableRoomStateLike | null,
  action: Record<string, JsonValue>
): { tableId: string; table: GuardableTableLike | null } {
  if (!roomState) return { tableId: "table_1", table: null };
  const rawTid = typeof action.tableId === "string" ? action.tableId.trim() : "";
  if (!rawTid || rawTid === "table_1" || (roomState.matchId && rawTid === roomState.matchId)) {
    return { tableId: "table_1", table: roomState };
  }
  return { tableId: rawTid, table: roomState.customTables?.[rawTid] ?? null };
}

function readSeatPlayerId(seat: { playerId?: string | null; userId?: string | null } | undefined): string | null {
  if (!seat) return null;
  if (typeof seat.playerId === "string" && seat.playerId) return seat.playerId;
  if (typeof seat.userId === "string" && seat.userId) return seat.userId;
  return null;
}

function getBaseSeatIndicesForPlayer(table: GuardableTableLike | null, playerId: string): number[] {
  const seats = Array.isArray(table?.seats) ? table!.seats : [];
  const baseSeats = seats.filter((s) => !s?.isSplitHand);
  const result: number[] = [];
  for (let i = 0; i < baseSeats.length; i++) {
    if (readSeatPlayerId(baseSeats[i]) === playerId) result.push(i);
  }
  return result;
}

function countActiveCustomTablesInState(roomState: GuardableRoomStateLike | null): number {
  let count = 0;
  for (const ct of Object.values(roomState?.customTables || {})) {
    if (!ct || ct.houseId === "system" || ct.status === "closed") continue;
    count += 1;
  }
  return count;
}

/**
 * Synchronously generates a fresh actionGuard from the latest SDK snapshot at the exact
 * send instant. Returns `{ ok: false, code: "ACTION_PRECONDITION_FAILED" }` if the
 * action's preconditions do not hold on the current snapshot.
 */
export function attachFreshActionGuardFromSnapshot(
  snapshot: RoomSnapshot | undefined,
  playerId: string | undefined,
  action: Record<string, JsonValue>
): AttachedGuardResult {
  const actionName = typeof action.action === "string" ? action.action : "";
  if (!actionName || !GUARDED_HUMAN_ACTION_SET.has(actionName)) {
    return { ok: true, payload: action };
  }

  const normalized = normalizeSnapshotForGuard(snapshot);
  const freshGuard = computeActionGuardFromNormalizedState(
    normalized,
    playerId,
    action as Record<string, unknown>
  );

  if (!freshGuard || !isValidActionGuardFormat(freshGuard)) {
    return { ok: false, code: ACTION_PRECONDITION_FAILED_CODE };
  }

  return {
    ok: true,
    actionGuard: freshGuard,
    payload: {
      ...action,
      actionGuard: freshGuard,
    },
  };
}

/**
 * Verifies on a newer authoritative snapshot (after an explicit 409 `stale_tick` conflict)
 * that the player's original intent from `initialSnapshot` is STILL valid on `newerSnapshot`
 * before regenerating a fresh `actionGuard` and issuing a bounded retry.
 */
export function isIntentStillValidOnNewerSnapshot(
  initialSnapshot: RoomSnapshot | undefined,
  newerSnapshot: RoomSnapshot | undefined,
  playerId: string | undefined,
  action: Record<string, JsonValue>
): IntentValidationResult {
  if (!newerSnapshot || !playerId) {
    return { valid: false, reasonCode: "ROOM_CONFLICT" };
  }

  const gameRes = asRecord(newerSnapshot.gameResult);
  if (gameRes?.over === true) {
    return { valid: false, reasonCode: "MATCH_TRANSITIONING" };
  }

  const actionName = typeof action.action === "string" ? action.action : "";
  if (!actionName) return { valid: false, reasonCode: "INVALID_INPUT" };

  const initialState = normalizeSnapshotForGuard(initialSnapshot);
  const newerState = normalizeSnapshotForGuard(newerSnapshot);
  if (!newerState) {
    return { valid: false, reasonCode: "ROOM_CONFLICT" };
  }

  // First verify a valid fresh guard exists on the newer snapshot at all.
  const newerGuard = computeActionGuardFromNormalizedState(
    newerState,
    playerId,
    action as Record<string, unknown>
  );
  if (GUARDED_HUMAN_ACTION_SET.has(actionName) && !newerGuard) {
    if (TURN_ACTION_SET.has(actionName)) {
      const { table: newerTable } = resolveNormalizedTable(newerState, action);
      return {
        valid: false,
        reasonCode: newerTable?.phase !== "playing" ? "INVALID_PHASE" : "NOT_YOUR_TURN",
      };
    }
    return { valid: false, reasonCode: ACTION_PRECONDITION_FAILED_CODE };
  }

  if (!initialState) {
    return { valid: true };
  }

  const { table: initTable } = resolveNormalizedTable(initialState, action);
  const { table: nextTable } = resolveNormalizedTable(newerState, action);

  if (actionName === "join_seat") {
    const initMinBet = Math.max(0, Math.round(Number(initTable?.minBet) || 0));
    const nextMinBet = Math.max(0, Math.round(Number(nextTable?.minBet) || 0));
    if (initMinBet !== nextMinBet) {
      return { valid: false, reasonCode: ACTION_PRECONDITION_FAILED_CODE };
    }
    return { valid: true };
  }

  if (actionName === "place_bets" || actionName === "place_bet" || actionName === "start_game") {
    const initRound = Math.max(0, Math.trunc(Number(initTable?.roundsPlayed) || 0));
    const nextRound = Math.max(0, Math.trunc(Number(nextTable?.roundsPlayed) || 0));
    const initMinBet = Math.max(0, Math.round(Number(initTable?.minBet) || 0));
    const nextMinBet = Math.max(0, Math.round(Number(nextTable?.minBet) || 0));
    if (initRound !== nextRound || initMinBet !== nextMinBet) {
      return { valid: false, reasonCode: ACTION_PRECONDITION_FAILED_CODE };
    }
    const initSeats = getBaseSeatIndicesForPlayer(initTable, playerId);
    const nextSeats = getBaseSeatIndicesForPlayer(nextTable, playerId);
    if (
      initSeats.length === 0 ||
      initSeats.length !== nextSeats.length ||
      initSeats.some((s, i) => s !== nextSeats[i])
    ) {
      return { valid: false, reasonCode: ACTION_PRECONDITION_FAILED_CODE };
    }
    return { valid: true };
  }

  if (TURN_ACTION_SET.has(actionName)) {
    const initGuard = computeActionGuardFromNormalizedState(
      initialState,
      playerId,
      action as Record<string, unknown>
    );
    if (!initGuard || initGuard !== newerGuard) {
      return {
        valid: false,
        reasonCode:
          nextTable?.phase !== "playing"
            ? "INVALID_PHASE"
            : nextTable?.currentTurnSeatIndex !== initTable?.currentTurnSeatIndex
              ? "NOT_YOUR_TURN"
              : ACTION_PRECONDITION_FAILED_CODE,
      };
    }
    return { valid: true };
  }

  if (actionName === "buy_coins") {
    const initWallet = Math.floor(
      Number(initialState.walletCoins?.[playerId] ?? initialState.balances?.[playerId] ?? 0)
    );
    const nextWallet = Math.floor(
      Number(newerState.walletCoins?.[playerId] ?? newerState.balances?.[playerId] ?? 0)
    );
    if (initWallet !== nextWallet) {
      return { valid: false, reasonCode: ACTION_PRECONDITION_FAILED_CODE };
    }
    return { valid: true };
  }

  if (actionName === "claim_refill") {
    const initDay = initialState.lastDailyClaimDayByPlayer?.[playerId] || "";
    const nextDay = newerState.lastDailyClaimDayByPlayer?.[playerId] || "";
    if (initDay !== nextDay) {
      return { valid: false, reasonCode: ACTION_PRECONDITION_FAILED_CODE };
    }
    return { valid: true };
  }

  if (actionName === "table_buy_in") {
    const initRound = Math.max(0, Math.trunc(Number(initTable?.roundsPlayed) || 0));
    const nextRound = Math.max(0, Math.trunc(Number(nextTable?.roundsPlayed) || 0));
    const initMinBet = Math.max(0, Math.round(Number(initTable?.minBet) || 0));
    const nextMinBet = Math.max(0, Math.round(Number(nextTable?.minBet) || 0));
    const initBal = Math.floor(Number(initTable?.balances?.[playerId] ?? 0));
    const nextBal = Math.floor(Number(nextTable?.balances?.[playerId] ?? 0));
    const initWallet = Math.floor(
      Number(initialState.walletCoins?.[playerId] ?? initialState.balances?.[playerId] ?? 0)
    );
    const nextWallet = Math.floor(
      Number(newerState.walletCoins?.[playerId] ?? newerState.balances?.[playerId] ?? 0)
    );
    if (
      initRound !== nextRound ||
      initMinBet !== nextMinBet ||
      initBal !== nextBal ||
      initWallet !== nextWallet
    ) {
      return { valid: false, reasonCode: ACTION_PRECONDITION_FAILED_CODE };
    }
    return { valid: true };
  }

  if (actionName === "tip_player") {
    const initGuard = computeActionGuardFromNormalizedState(
      initialState,
      playerId,
      action as Record<string, unknown>
    );
    if (!initGuard || initGuard !== newerGuard) {
      return { valid: false, reasonCode: ACTION_PRECONDITION_FAILED_CODE };
    }
    return { valid: true };
  }

  if (actionName === "deposit_liquidity" || actionName === "withdraw_liquidity") {
    const initLiq = Math.round(Number(initTable?.liquidity) || 0);
    const nextLiq = Math.round(Number(nextTable?.liquidity) || 0);
    if (initLiq !== nextLiq) {
      return { valid: false, reasonCode: ACTION_PRECONDITION_FAILED_CODE };
    }
    return { valid: true };
  }

  if (actionName === "create_table") {
    const reqTid = typeof action.tableId === "string" ? action.tableId.trim() : "";
    if (reqTid && newerState.customTables?.[reqTid]) {
      return { valid: false, reasonCode: ACTION_PRECONDITION_FAILED_CODE };
    }
    if (countActiveCustomTablesInState(initialState) !== countActiveCustomTablesInState(newerState)) {
      return { valid: false, reasonCode: ACTION_PRECONDITION_FAILED_CODE };
    }
    return { valid: true };
  }

  return { valid: true };
}
