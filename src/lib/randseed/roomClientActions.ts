import {
  RoomClientError,
  type JsonValue,
  type RoomClient,
  type RoomConnectionStatus,
  type RoomSnapshot,
} from "@randseed/game-sdk";
import { isPreviewSandboxAllowed } from "./env";
import { formatActionRejectionCode, formatRoomErrorMessage } from "./errorFormat";
import {
  createRoomActionReconciler,
  isReconciledAction,
  roomActionScope,
} from "./roomActionReconciliation";
import {
  attachFreshActionGuardFromSnapshot,
  isIntentStillValidOnNewerSnapshot,
} from "./staleTickGuard";

/**
 * Only when the SDK explicitly confirms a pre-enqueue
 * 409 ROOM_CONFLICT with inputConflict === "stale_tick" (not enqueued),
 * and the synced newer snapshot confirms the exact same player intent,
 * may the client automatically resubmit at most TWICE with a freshly
 * generated actionGuard from the latest snapshot.
 */
const MAX_STALE_TICK_RETRIES = 2;
const LOCAL_INPUT_REJECTIONS = new Set([
  "NOT_CONNECTED",
  "INPUT_PENDING",
  "INVALID_INPUT",
  "INVALID_ACTION_ID",
  "ROOM_SCOPE_CHANGED",
  "GAME_SCOPE_MISMATCH",
  "CAPABILITY_UNAVAILABLE",
  "ROOM_SDK_UPGRADE_REQUIRED",
  "SECURE_RANDOM_UNAVAILABLE",
]);
const PENDING_MESSAGE = "The previous action is awaiting confirmation. Check its result before retrying.";

export interface LocalSimActionHost {
  sendAction(action: Record<string, JsonValue>): Promise<{ ok: boolean; code?: string; error?: string }>;
}

export interface ConfirmedActionContext {
  getRoomClient: () => RoomClient | null;
  getLatestSnapshot: () => RoomSnapshot | undefined;
  getLocalSimHost: () => LocalSimActionHost | null;
  getRoomStatus: () => RoomConnectionStatus;
  getRoomError: () => string | null;
  activateLocalSimFallback: () => Promise<unknown>;
  actionReconciler: ReturnType<typeof createRoomActionReconciler>;
}

export function isSnapshotGameOver(snapshot?: RoomSnapshot): boolean {
  const res = snapshot?.gameResult;
  return Boolean(
    res &&
      typeof res === "object" &&
      !Array.isArray(res) &&
      (res as Record<string, JsonValue>).over === true
  );
}

async function waitForConnected(ctx: ConfirmedActionContext, maxWaitMs = 15000): Promise<boolean> {
  if (ctx.getLocalSimHost()) return true;
  if (ctx.getRoomClient()?.status === "connected") return true;
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    if (ctx.getLocalSimHost()) return true;
    const status = ctx.getRoomClient()?.status;
    if (status === "connected") return true;
    if (status === "error" || status === "closed") return false;
    await new Promise((r) => setTimeout(r, 60));
  }
  return Boolean(ctx.getLocalSimHost()) || ctx.getRoomClient()?.status === "connected";
}

async function waitForMatchRolloverIfOver(
  ctx: ConfirmedActionContext,
  maxWaitMs = 3000
): Promise<boolean> {
  const client = ctx.getRoomClient();
  if (!client) return false;
  if (!isSnapshotGameOver(client.snapshot ?? ctx.getLatestSnapshot())) {
    return client.status === "connected";
  }
  await client.readyForNextMatch().catch(() => {});
  const waitStart = Date.now();
  while (Date.now() - waitStart < maxWaitMs) {
    const cur = ctx.getRoomClient();
    if (!cur || cur.status !== "connected") return false;
    if (!isSnapshotGameOver(cur.snapshot ?? ctx.getLatestSnapshot())) return true;
    await new Promise((r) => setTimeout(r, 30));
  }
  const cur = ctx.getRoomClient();
  return !isSnapshotGameOver(cur?.snapshot ?? ctx.getLatestSnapshot());
}

async function waitForNewerTick(
  ctx: ConfirmedActionContext,
  submittedTick: number,
  maxWaitMs = 1200
): Promise<RoomSnapshot | undefined> {
  const readSnap = () => ctx.getRoomClient()?.snapshot ?? ctx.getLatestSnapshot();
  let snap = readSnap();
  if (typeof snap?.tick === "number" && snap.tick > submittedTick) return snap;
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    await new Promise((r) => setTimeout(r, 25));
    const client = ctx.getRoomClient();
    if (!client || client.status !== "connected") return undefined;
    snap = client.snapshot ?? ctx.getLatestSnapshot();
    if (typeof snap?.tick === "number" && snap.tick > submittedTick) return snap;
  }
  return snap;
}

export async function executeConfirmedRoomAction(
  ctx: ConfirmedActionContext,
  action: Record<string, JsonValue>
): Promise<{ ok: boolean; code?: string; error?: string }> {
  const sendViaSim = async () => {
    const res = await ctx.getLocalSimHost()!.sendAction(action);
    return res.ok
      ? { ok: true }
      : {
          ok: false,
          code: res.code,
          error: res.code ? formatActionRejectionCode(res.code) : res.error,
        };
  };

  if (ctx.getLocalSimHost()) return sendViaSim();
  const connected = await waitForConnected(ctx, 15000);
  if (ctx.getLocalSimHost()) return sendViaSim();

  if (!connected || !ctx.getRoomClient()) {
    if (isPreviewSandboxAllowed()) {
      const activated = await ctx.activateLocalSimFallback();
      if (activated && ctx.getLocalSimHost()) return sendViaSim();
    }
    const status = ctx.getRoomClient()?.status ?? ctx.getRoomStatus();
    return {
      ok: false,
      code: status === "reconnecting" ? "RECONNECTING" : "NOT_CONNECTED",
      error:
        status === "reconnecting"
          ? "Reconnecting to the online room. Please try again in a moment."
          : ctx.getRoomError() ||
            "Online room is still starting up. Please try again in a moment.",
    };
  }

  try {
    if (!(await waitForMatchRolloverIfOver(ctx, 3000))) {
      return {
        ok: false,
        code: "MATCH_TRANSITIONING",
        error: "The room is transitioning between rounds. Please try again in a moment.",
      };
    }

    const client = ctx.getRoomClient();
    if (!client || client.status !== "connected") {
      return {
        ok: false,
        code: "NOT_CONNECTED",
        error: "Not connected to the online room. Please try again.",
      };
    }

    if (typeof client.sendAction !== "function") {
      return {
        ok: false,
        code: "SEND_ACTION_UNAVAILABLE",
        error: "Room client does not support receipt-confirmed actions.",
      };
    }

    const initialAlloc = client.allocation;
    const initialSnap = client.snapshot ?? ctx.getLatestSnapshot();
    const pinnedRoomId = initialAlloc?.roomId;
    const pinnedPlayerId = initialAlloc?.playerId;
    const pinnedMatchId = initialSnap?.matchId;

    for (let attempt = 0; attempt <= MAX_STALE_TICK_RETRIES; attempt++) {
      const activeClient = ctx.getRoomClient();
      if (!activeClient || activeClient.status !== "connected") {
        return {
          ok: false,
          code: "NOT_CONNECTED",
          error: "Connection to the online room was interrupted. Please try again.",
        };
      }

      const submittedSnap = activeClient.snapshot ?? ctx.getLatestSnapshot();
      const submittedTick = submittedSnap?.tick ?? -1;
      const allocation = activeClient.allocation;
      if (!submittedSnap || !allocation) {
        return { ok: false, code: "NOT_CONNECTED", error: "Waiting for the current room state." };
      }
      const activePlayerId = allocation.playerId;

      const actionName = String(action.action ?? "");
      const useReconciler = isReconciledAction(actionName);
      const key = useReconciler ? roomActionScope(allocation, submittedSnap, action) : "";
      if (useReconciler) {
        const previous = ctx.actionReconciler.check(key, allocation, submittedSnap);
        if (previous === "pending") {
          return { ok: false, code: "ACTION_UNRESOLVED", error: PENDING_MESSAGE };
        }
        if (previous) {
          ctx.actionReconciler.finish(key);
          return previous.status === "applied"
            ? { ok: false, code: "PRIOR_ACTION_CONFIRMED", error: "Your previous action was confirmed. Review the updated game before starting a new action." }
            : { ok: false, code: previous.code, error: formatActionRejectionCode(previous.code) };
        }
      }

      // Compute the guard from the current snapshot after resolving any earlier intent.
      const guarded = attachFreshActionGuardFromSnapshot(submittedSnap, activePlayerId, action);
      if (guarded.ok === false) {
        return { ok: false, code: guarded.code, error: formatActionRejectionCode(guarded.code) };
      }

      const actionId = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, "0")).join("");
      if (useReconciler && !ctx.actionReconciler.begin(key, actionId, allocation, submittedSnap.matchId)) {
        return { ok: false, code: "ACTION_UNRESOLVED", error: PENDING_MESSAGE };
      }
      try {
        const receipt = await activeClient.sendAction(guarded.payload, actionId);
        if (receipt.actionId !== actionId || receipt.playerId !== activePlayerId ||
            (receipt.status !== "applied" && receipt.status !== "rejected")) {
          return { ok: false, code: "ACTION_UNRESOLVED", error: PENDING_MESSAGE };
        }
        if (useReconciler) ctx.actionReconciler.finish(key);
        if (receipt.status === "applied") {
          return { ok: true };
        }
        return {
          ok: false,
          code: receipt.code,
          error: formatActionRejectionCode(receipt.code),
        };
      } catch (err: unknown) {
        const errorCode = err instanceof RoomClientError ? err.code : undefined;
        const isStaleTickConflict =
          err instanceof RoomClientError &&
          err.status === 409 &&
          err.code === "ROOM_CONFLICT" &&
          err.inputConflict === "stale_tick";
        const isDefinitiveClient4xx =
          err instanceof RoomClientError &&
          typeof err.status === "number" &&
          err.status >= 400 &&
          err.status < 500 &&
          err.status !== 409;
        const definitive =
          !useReconciler ||
          isStaleTickConflict ||
          isDefinitiveClient4xx ||
          (errorCode !== undefined && LOCAL_INPUT_REJECTIONS.has(errorCode));
        if (useReconciler && definitive) ctx.actionReconciler.finish(key);

        if (!isStaleTickConflict || attempt >= MAX_STALE_TICK_RETRIES) {
          return {
            ok: false,
            code: errorCode ?? "ACTION_UNRESOLVED",
            error: definitive ? formatRoomErrorMessage(err, "Failed to send action to the room server.") : PENDING_MESSAGE,
          };
        }

        const nextSnap = await waitForNewerTick(ctx, submittedTick);
        const nextClient = ctx.getRoomClient();
        const nextAlloc = nextClient?.allocation;
        const sameContext =
          Boolean(nextClient && nextClient.status === "connected") &&
          (!pinnedRoomId || nextAlloc?.roomId === pinnedRoomId) &&
          (!pinnedPlayerId || nextAlloc?.playerId === pinnedPlayerId) &&
          (!pinnedMatchId || nextSnap?.matchId === pinnedMatchId) &&
          typeof nextSnap?.tick === "number" &&
          nextSnap.tick > submittedTick;

        if (!sameContext) {
          return {
            ok: false,
            code: err.code,
            error: formatRoomErrorMessage(err, "Room state changed. Please try again."),
          };
        }

        const intentCheck = isIntentStillValidOnNewerSnapshot(
          initialSnap,
          nextSnap,
          nextAlloc?.playerId ?? pinnedPlayerId,
          action
        );
        if (!intentCheck.valid) {
          const code = intentCheck.reasonCode || "ACTION_PRECONDITION_FAILED";
          return {
            ok: false,
            code,
            error: formatActionRejectionCode(code),
          };
        }
      }
    }

    return {
      ok: false,
      code: "ROOM_CONFLICT",
      error: "Room state updated simultaneously. Please try again.",
    };
  } catch (err: unknown) {
    return {
      ok: false,
      code: err instanceof RoomClientError ? err.code : undefined,
      error: formatRoomErrorMessage(err, "Failed to send action to the room server."),
    };
  }
}
