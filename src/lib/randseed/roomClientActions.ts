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
  attachFreshActionGuardFromSnapshot,
  isIntentStillValidOnNewerSnapshot,
} from "./staleTickGuard";

/**
 * Only when @randseed/game-sdk 0.14.0 explicitly confirms a pre-enqueue
 * 409 ROOM_CONFLICT with inputConflict === "stale_tick" (not enqueued),
 * and the synced newer snapshot confirms the exact same player intent,
 * may the client automatically resubmit at most TWICE with a freshly
 * generated actionGuard from the latest snapshot.
 */
const MAX_STALE_TICK_RETRIES = 2;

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
      const activePlayerId = activeClient.allocation?.playerId ?? pinnedPlayerId;

      // Synchronously compute fresh actionGuard from the latest SDK snapshot at send instant.
      const guarded = attachFreshActionGuardFromSnapshot(submittedSnap, activePlayerId, action);
      if (!guarded.ok) {
        const failCode = "code" in guarded ? guarded.code : "ACTION_PRECONDITION_FAILED";
        return {
          ok: false,
          code: failCode,
          error: formatActionRejectionCode(failCode),
        };
      }

      try {
        // Always delegate expectedTick + actionId to RoomClient.sendAction() using the SDK's active snapshot.
        // HTTP 202 is only enqueued; only receipt.status === "applied" confirms execution.
        const receipt = await activeClient.sendAction(guarded.payload);
        if (receipt.status === "applied") {
          return { ok: true };
        }
        const rejectionCode =
          receipt.code || (receipt.status === "unresolved" ? "ACTION_UNRESOLVED" : undefined);
        return {
          ok: false,
          code: rejectionCode,
          error: formatActionRejectionCode(rejectionCode),
        };
      } catch (err: unknown) {
        // Only auto-resubmit (up to MAX_STALE_TICK_RETRIES = 2) when SDK 0.14.0 explicitly confirms
        // a pre-enqueue stale_tick 409. Ordinary 409, timeouts, or indeterminate receipts NEVER retry.
        const isStaleTickConflict =
          err instanceof RoomClientError &&
          err.status === 409 &&
          err.code === "ROOM_CONFLICT" &&
          err.inputConflict === "stale_tick";

        if (!isStaleTickConflict || attempt >= MAX_STALE_TICK_RETRIES) {
          return {
            ok: false,
            code: err instanceof RoomClientError ? err.code : undefined,
            error: formatRoomErrorMessage(err, "Failed to send action to the room server."),
          };
        }

        const nextClient = ctx.getRoomClient();
        const nextAlloc = nextClient?.allocation;
        const nextSnap = nextClient?.snapshot ?? ctx.getLatestSnapshot();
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
