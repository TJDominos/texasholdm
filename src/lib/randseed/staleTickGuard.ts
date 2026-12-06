import type { JsonValue, RoomSnapshot } from "@randseed/game-sdk";

export interface IntentValidationResult {
  valid: boolean;
  reasonCode?: string;
}

const TURN_ACTIONS = new Set([
  "fold",
  "check",
  "call",
  "raise",
  "all_in",
  "hit",
  "stand",
  "double_down",
  "split",
  "buy_insurance",
]);

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function resolveSnapshotTableAndGuards(
  snapshot: RoomSnapshot,
  tableId: string
): {
  table: Record<string, unknown> | null;
  guards: { joinSeatBySeat?: Record<string, string>; placeBets?: string | null } | null;
} {
  const stateObj = asRecord(snapshot.state);
  if (!stateObj) return { table: null, guards: null };

  const selfObj = asRecord(stateObj.self);
  const privObj =
    asRecord(selfObj?.privateState) ??
    asRecord(stateObj.privateState) ??
    asRecord(stateObj._privateState);
  const guardsByTable = asRecord(privObj?.actionGuardsByTable);
  const privateTableGuards = asRecord(guardsByTable?.[tableId]);

  let tableObj: Record<string, unknown> | null = null;
  if (tableId === "table_1") {
    tableObj = stateObj;
  } else {
    const customTables = asRecord(stateObj.customTables);
    tableObj = asRecord(customTables?.[tableId]);
  }
  const publicTableGuards = asRecord(tableObj?.actionGuards);

  const joinSeatBySeat =
    (asRecord(privateTableGuards?.joinSeatBySeat) as Record<string, string> | null) ??
    (asRecord(publicTableGuards?.joinSeatBySeat) as Record<string, string> | null) ??
    undefined;
  const placeBets =
    typeof privateTableGuards?.placeBets === "string"
      ? privateTableGuards.placeBets
      : privateTableGuards?.placeBets === null
      ? null
      : undefined;

  return {
    table: tableObj,
    guards: joinSeatBySeat || placeBets !== undefined ? { joinSeatBySeat, placeBets } : null,
  };
}

function getBaseSeats(tableObj: Record<string, unknown>): Array<Record<string, unknown>> {
  const rawSeats = Array.isArray(tableObj.seats) ? tableObj.seats : [];
  return rawSeats
    .map((s) => asRecord(s))
    .filter((s): s is Record<string, unknown> => Boolean(s && !s.isSplitHand));
}

function isTableOpen(tableObj: Record<string, unknown>): boolean {
  if (tableObj.forceClose === true) return false;
  if (tableObj.status === "closed" || tableObj.status === "paused") return false;
  return true;
}

/**
 * Verifies on a newer authoritative snapshot (after a 409 `stale_tick` conflict)
 * that the player's original action intent and actionGuard preconditions are still valid
 * before issuing a bounded new `RoomClient.sendAction` attempt.
 */
export function isIntentStillValidOnNewerSnapshot(
  snapshot: RoomSnapshot | undefined,
  playerId: string | undefined,
  action: Record<string, JsonValue>
): IntentValidationResult {
  if (!snapshot || !playerId) {
    return { valid: false, reasonCode: "ROOM_CONFLICT" };
  }

  const gameRes = asRecord(snapshot.gameResult);
  if (gameRes?.over === true) {
    return { valid: false, reasonCode: "MATCH_TRANSITIONING" };
  }

  const actionName = typeof action.action === "string" ? action.action : "";
  if (!actionName) return { valid: false, reasonCode: "INVALID_INPUT" };

  if (actionName === "create_table" || actionName === "sync_profile" || actionName === "buy_coins") {
    return { valid: true };
  }

  const tableId =
    typeof action.tableId === "string" && action.tableId.trim() ? action.tableId.trim() : "table_1";
  const { table, guards } = resolveSnapshotTableAndGuards(snapshot, tableId);
  if (!table || !isTableOpen(table)) {
    return { valid: false, reasonCode: "ACTION_PRECONDITION_FAILED" };
  }

  const phase = typeof table.phase === "string" ? table.phase : "betting";
  const mode = table.mode === "tournament" ? "tournament" : "regular";
  const baseSeats = getBaseSeats(table);

  if (actionName === "join_seat") {
    const phaseSittable =
      phase === "betting" ||
      phase === "settled" ||
      (mode === "regular" && (phase === "playing" || phase === "dealer_turn"));
    if (!phaseSittable) {
      return { valid: false, reasonCode: "ACTION_PRECONDITION_FAILED" };
    }
    const seatIndex = typeof action.seatIndex === "number" ? action.seatIndex : -1;
    const seat = seatIndex >= 0 ? baseSeats[seatIndex] : null;
    if (!seat || seat.playerId !== null) {
      return { valid: false, reasonCode: "ACTION_PRECONDITION_FAILED" };
    }
    if (baseSeats.some((s) => s.playerId === playerId)) {
      return { valid: false, reasonCode: "ACTION_PRECONDITION_FAILED" };
    }
    if (typeof action.actionGuard === "string" && action.actionGuard.trim()) {
      const currentGuard = guards?.joinSeatBySeat?.[String(seatIndex)];
      if (!currentGuard || currentGuard !== action.actionGuard.trim()) {
        return { valid: false, reasonCode: "ACTION_PRECONDITION_FAILED" };
      }
    }
    return { valid: true };
  }

  if (
    actionName === "place_bets" ||
    ((actionName === "place_bet" || actionName === "start_game") &&
      typeof action.actionGuard === "string")
  ) {
    if (phase !== "betting" && phase !== "settled") {
      return { valid: false, reasonCode: "ACTION_PRECONDITION_FAILED" };
    }
    if (!baseSeats.some((s) => s.playerId === playerId)) {
      return { valid: false, reasonCode: "ACTION_PRECONDITION_FAILED" };
    }
    if (typeof action.actionGuard === "string" && action.actionGuard.trim()) {
      const currentGuard = guards?.placeBets;
      if (!currentGuard || currentGuard !== action.actionGuard.trim()) {
        return { valid: false, reasonCode: "ACTION_PRECONDITION_FAILED" };
      }
    }
    return { valid: true };
  }

  if (TURN_ACTIONS.has(actionName)) {
    if (phase !== "playing") {
      return { valid: false, reasonCode: "INVALID_PHASE" };
    }
    const turnIdx =
      typeof table.currentTurnSeatIndex === "number" ? table.currentTurnSeatIndex : -1;
    const reqSeatIdx = typeof action.seatIndex === "number" ? action.seatIndex : turnIdx;
    if (turnIdx < 0 || reqSeatIdx !== turnIdx) {
      return { valid: false, reasonCode: "NOT_YOUR_TURN" };
    }
    const rawSeats = Array.isArray(table.seats) ? table.seats : [];
    const activeSeat = asRecord(rawSeats[turnIdx]);
    const activeHand = asRecord(activeSeat?.hand);
    if (!activeSeat || activeSeat.playerId !== playerId || activeHand?.status !== "playing") {
      return { valid: false, reasonCode: "NOT_YOUR_TURN" };
    }
    return { valid: true };
  }

  return { valid: true };
}
