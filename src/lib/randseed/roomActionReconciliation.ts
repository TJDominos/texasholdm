import type { JsonValue, RoomMatch, RoomSnapshot } from "@randseed/game-sdk";
import { TURN_ACTION_SET } from "../../backend/room/actionGuardAll";
import { readPrivateActionOutcomes, type RoomActionOutcome } from "./actionReceipts";

type Outcome = Pick<RoomActionOutcome, "status" | "code">;
type PendingAction = {
  actionId: string;
  allocation: Pick<RoomMatch, "roomId" | "playerId" | "scope">;
  matchId: string;
  createdAtMs?: number;
  outcome?: Outcome;
};

const MAX_TRACKED_ACTIONS = 64;
const PENDING_TTL_MS = 120_000;
const STORAGE_KEY = "royal-holdem:pending-room-actions:v1";
const NON_RECONCILED_ACTIONS = new Set([
  "load_wallet",
  "sync_profile",
  "record_visit",
  "verify_table_code",
]);
const ACCOUNT_ACTIONS = new Set([
  "create_table", "close_table", "table_buy_in", "join_seat", "leave_seat",
  "deposit_liquidity", "withdraw_liquidity", "tip_player", "claim_refill", "unlock_table_balance",
]);

export function isReconciledAction(actionName: string): boolean {
  return !NON_RECONCILED_ACTIONS.has(actionName);
}

export function roomActionScope(
  allocation: RoomMatch,
  snapshot: RoomSnapshot,
  payload: Record<string, JsonValue>,
): string {
  const name = String(payload.action);
  const { gameId, environment, versionId } = allocation.scope;
  const identity = [gameId, environment, allocation.playerId];
  if (name === "buy_coins") {
    return JSON.stringify([...identity, "account", name, typeof payload.requestId === "string" ? payload.requestId : ""]);
  }
  if (ACCOUNT_ACTIONS.has(name)) return JSON.stringify([...identity, "account", name]);
  const step = TURN_ACTION_SET.has(name) ? "turn" : name;
  return JSON.stringify([...identity, versionId, allocation.roomId, snapshot.matchId, payload.tableId || "table_1", step]);
}

function sameScope(first: RoomMatch["scope"], second: RoomMatch["scope"]): boolean {
  return first.gameId === second.gameId && first.environment === second.environment &&
    first.versionId === second.versionId;
}

function readSnapshotWalletStatus(state: unknown): string | undefined {
  if (!state || typeof state !== "object" || Array.isArray(state)) return undefined;
  const selfRec = (state as Record<string, unknown>).self;
  if (!selfRec || typeof selfRec !== "object" || Array.isArray(selfRec)) return undefined;
  const priv = (selfRec as Record<string, unknown>).privateState;
  if (!priv || typeof priv !== "object" || Array.isArray(priv)) return undefined;
  const ws = (priv as Record<string, unknown>).walletStatus;
  return typeof ws === "string" ? ws : undefined;
}

export function createRoomActionReconciler(storage?: Pick<Storage, "getItem" | "setItem">) {
  const pending = new Map<string, PendingAction>();
  const getStorage = () => storage ?? globalThis.sessionStorage;
  try {
    const saved: unknown = JSON.parse(getStorage().getItem(STORAGE_KEY) ?? "[]");
    if (Array.isArray(saved)) {
      const now = Date.now();
      for (const pair of saved.slice(-MAX_TRACKED_ACTIONS)) {
        if (!Array.isArray(pair) || typeof pair[0] !== "string") continue;
        const entry = pair[1];
        if (typeof entry?.createdAtMs === "number" && now - entry.createdAtMs > PENDING_TTL_MS) {
          continue;
        }
        if (typeof entry?.actionId === "string" && typeof entry.matchId === "string" &&
            typeof entry.allocation?.roomId === "string" && typeof entry.allocation.playerId === "string" &&
            typeof entry.allocation.scope?.gameId === "string" &&
            typeof entry.allocation.scope.environment === "string" &&
            typeof entry.allocation.scope.versionId === "string") pending.set(pair[0], entry);
      }
    }
  } catch {
    // Some embedded browsers deny session storage. Track this page in memory.
  }

  function persist() {
    try {
      getStorage().setItem(STORAGE_KEY, JSON.stringify([...pending]));
    } catch {
      // The current page still has the pending action.
    }
  }

  function observe(allocation: RoomMatch, snapshot: RoomSnapshot) {
    if (!pending.size || !sameScope(allocation.scope, snapshot.scope)) return;
    const privateOutcomes = readPrivateActionOutcomes(snapshot.state, allocation.playerId);
    const walletStatus = readSnapshotWalletStatus(snapshot.state);
    const walletAuthoritative = walletStatus === undefined || walletStatus === "ready";
    const now = Date.now();
    let changed = false;
    for (const [key, action] of pending.entries()) {
      if (typeof action.createdAtMs === "number" && now - action.createdAtMs > PENDING_TTL_MS) {
        pending.delete(key);
        changed = true;
        continue;
      }
      const sameIdentity =
        action.allocation.playerId === allocation.playerId &&
        sameScope(action.allocation.scope, allocation.scope);
      const differentRoomOrMatch =
        action.allocation.roomId !== allocation.roomId || action.matchId !== snapshot.matchId;
      if (!action.outcome && sameIdentity && differentRoomOrMatch) {
        if (walletAuthoritative) {
          pending.delete(key);
          changed = true;
        }
        continue;
      }
      if (action.outcome || !sameIdentity || differentRoomOrMatch) continue;
      const receipt = snapshot.actionReceipts?.find((item) =>
        item.actionId === action.actionId && item.playerId === allocation.playerId &&
        (item.status === "applied" || item.status === "rejected"));
      const outcome = receipt ?? privateOutcomes.find((item) => item.reqId === action.actionId);
      if (outcome?.status === "applied" || outcome?.status === "rejected") {
        action.outcome = { status: outcome.status, code: outcome.code };
        changed = true;
      }
    }
    if (changed) persist();
  }

  return {
    observe,
    begin(key: string, actionId: string, allocation: RoomMatch, matchId: string): boolean {
      if (pending.size >= MAX_TRACKED_ACTIONS || pending.has(key)) return false;
      const { scope, roomId, playerId } = allocation;
      pending.set(key, {
        actionId,
        allocation: { scope, roomId, playerId },
        matchId,
        createdAtMs: Date.now(),
      });
      persist();
      return true;
    },
    finish(key: string) {
      if (pending.delete(key)) persist();
    },
    check(key: string, allocation: RoomMatch, snapshot: RoomSnapshot): Outcome | "pending" | null {
      observe(allocation, snapshot);
      const action = pending.get(key);
      return action ? action.outcome ?? "pending" : null;
    },
  };
}
