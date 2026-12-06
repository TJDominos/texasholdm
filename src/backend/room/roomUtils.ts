import type {
  OnlineSubTableState,
  RoyalBlackjackRoomState,
  TableExecutionTarget,
} from "./types";

export const DEFAULT_ROOM_MAX_PLAYERS = 50;
const DETERMINISTIC_EPOCH_BASE_MS = 1_700_000_000_000;

export function deterministicTimestampMs(state: RoyalBlackjackRoomState, seqOffset = 0): number {
  const matchPart = Math.max(1, Math.trunc(Number(state.matchSeq) || 1)) * 10_000_000;
  const elapsedPart = Math.max(0, Math.round((Number(state.elapsedSeconds) || 0) * 1000));
  const roundPart = Math.max(0, Math.trunc(Number(state.roundsPlayed) || 0)) * 10;
  return DETERMINISTIC_EPOCH_BASE_MS + matchPart + elapsedPart + roundPart + seqOffset;
}

export function resolveRoomMaxPlayers(): number {
  const envMax =
    typeof process !== "undefined" && process.env
      ? Number(process.env.RANDSEED_MAX_PLAYERS || process.env.MAX_PLAYERS)
      : NaN;
  if (Number.isFinite(envMax) && envMax >= 1) {
    return Math.min(100, Math.trunc(envMax));
  }
  return DEFAULT_ROOM_MAX_PLAYERS;
}

export function formatDefaultOpaquePlayerName(playerId: string): string {
  const trimmed = (playerId || "").trim();
  if (!trimmed) return "Player";
  if (trimmed.startsWith("bot_")) return trimmed;
  if (trimmed.length <= 12 && !/^[0-9a-f-]{10,}$/i.test(trimmed)) {
    return trimmed;
  }
  return `Player #${trimmed.slice(-4).toUpperCase()}`;
}

export function computeRoomJoinable(
  state: RoyalBlackjackRoomState,
  rosterPlayers?: readonly string[]
): boolean {
  const activeCount = (rosterPlayers ?? state.players ?? []).length;
  return !state.forceClose && activeCount < resolveRoomMaxPlayers();
}

export function isSubTable(target: TableExecutionTarget): target is OnlineSubTableState {
  return "id" in target && typeof (target as OnlineSubTableState).id === "string";
}

export function getTargetTableId(target: TableExecutionTarget): string {
  return isSubTable(target) ? target.id : "table_1";
}

export function resolveTableTarget(
  state: RoyalBlackjackRoomState,
  tableId?: string
): TableExecutionTarget | null {
  if (!tableId || tableId === "table_1" || tableId === state.matchId) {
    return state;
  }
  if (!state.customTables) {
    state.customTables = {};
  }
  return state.customTables[tableId] || null;
}

export function isPrivateBankrollRegularTable(target: TableExecutionTarget): boolean {
  return (
    isSubTable(target) &&
    target.mode === "regular" &&
    target.houseId !== "system" &&
    Boolean(target.hasTableCode || target.tableCode)
  );
}

export function countActiveCustomTables(
  state: RoyalBlackjackRoomState,
  hostPlayerId?: string
): number {
  let count = 0;
  for (const ct of Object.values(state.customTables || {})) {
    if (!ct || ct.houseId === "system" || ct.status === "closed") continue;
    if (hostPlayerId && ct.houseId !== hostPlayerId) continue;
    count++;
  }
  return count;
}

export function resolveConfiguredOwnerPlayerIds(
  opts?: Record<string, unknown>,
  carryoverOwners?: string[]
): string[] {
  const set = new Set<string>();
  const addRaw = (raw: unknown) => {
    if (typeof raw === "string") {
      for (const part of raw.split(",")) {
        const trimmed = part.trim();
        if (trimmed && trimmed.length <= 256) set.add(trimmed);
      }
    } else if (Array.isArray(raw)) {
      for (const item of raw) {
        if (typeof item === "string" && item.trim() && item.trim().length <= 256) {
          set.add(item.trim());
        }
      }
    }
  };

  if (typeof process !== "undefined" && process.env) {
    addRaw(process.env.RANDSEED_GAME_OWNER_ID);
    addRaw(process.env.GAME_OWNER_PLAYER_IDS);
    addRaw(process.env.CREATOR_PLAYER_IDS);
    addRaw(process.env.PUBLISHER_PLAYER_IDS);
  }
  if (opts) {
    addRaw(opts.gameOwnerId);
    addRaw(opts.gameOwnerIds);
    addRaw(opts.ownerPlayerId);
    addRaw(opts.ownerPlayerIds);
    addRaw(opts.creatorPlayerId);
  }
  addRaw(carryoverOwners);
  return Array.from(set);
}

function cleanJsonInPlace(value: unknown, seen?: Set<object>): unknown {
  if (value === null) return null;
  const t = typeof value;
  if (t === "string" || t === "boolean") return value;
  if (t === "number") {
    const n = value as number;
    if (!Number.isFinite(n)) return null;
    return Object.is(n, -0) ? 0 : n;
  }
  if (t !== "object") return null;

  const tracker = seen || new Set<object>();
  const obj = value as object;
  if (tracker.has(obj)) return null;
  tracker.add(obj);

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      obj[i] = obj[i] === undefined ? null : cleanJsonInPlace(obj[i], tracker);
    }
    tracker.delete(obj);
    return obj;
  }

  const rec = obj as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    const v = rec[key];
    if (v === undefined || typeof v === "function" || typeof v === "symbol") {
      delete rec[key];
    } else {
      rec[key] = cleanJsonInPlace(v, tracker);
    }
  }
  tracker.delete(obj);
  return rec;
}

export function sanitizeJson<T>(value: T): T {
  return cleanJsonInPlace(value) as T;
}

export function sanitizeAvatarForState(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4096 || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export function sanitizeDailyClaimDay(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : undefined;
}
