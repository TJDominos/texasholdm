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
  findClientReqOutcomeInSnapshot,
  refreshRoomClientState,
  submitActionViaSocketWithReceipt,
} from "./actionReceipts";
import { isIntentStillValidOnNewerSnapshot } from "./staleTickGuard";

const MAX_STALE_TICK_RETRIES = 6;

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
  if (!isSnapshotGameOver(ctx.getLatestSnapshot() ?? client.snapshot)) {
    return client.status === "connected";
  }
  await client.readyForNextMatch().catch(() => {});
  const waitStart = Date.now();
  while (Date.now() - waitStart < maxWaitMs) {
    const cur = ctx.getRoomClient();
    if (!cur || cur.status !== "connected") return false;
    if (!isSnapshotGameOver(ctx.getLatestSnapshot() ?? cur.snapshot)) return true;
    await new Promise((r) => setTimeout(r, 30));
  }
  const cur = ctx.getRoomClient();
  return !isSnapshotGameOver(ctx.getLatestSnapshot() ?? cur?.snapshot);
}

async function fallbackSubmitViaSocket(
  ctx: ConfirmedActionContext,
  action: Record<string, JsonValue>
): Promise<{ ok: boolean; code?: string; error?: string }> {
  const clientReqId = `rq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const actionPayload: Record<string, JsonValue> = { ...action, clientReqId };
  const wsOutcome = await submitActionViaSocketWithReceipt(
    actionPayload,
    clientReqId,
    ctx.getRoomClient,
    ctx.getLatestSnapshot,
    3500
  );
  if (wsOutcome) {
    return wsOutcome.status === "applied"
      ? { ok: true }
      : { ok: false, code: wsOutcome.code, error: formatActionRejectionCode(wsOutcome.code) };
  }
  await refreshRoomClientState(ctx.getRoomClient);
  const finalCheck = findClientReqOutcomeInSnapshot(
    ctx.getLatestSnapshot() ?? ctx.getRoomClient()?.snapshot,
    clientReqId
  );
  if (finalCheck) {
    return finalCheck.status === "applied"
      ? { ok: true }
      : { ok: false, code: finalCheck.code, error: formatActionRejectionCode(finalCheck.code) };
  }
  return {
    ok: false,
    code: "ACTION_RECEIPT_TIMEOUT",
    error: "The room did not confirm the action in time. Please try again.",
  };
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
      return fallbackSubmitViaSocket(ctx, action);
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

      try {
        // @randseed/game-sdk 0.14.0 sendAction generates a fresh cryptographic actionId per attempt
        const receipt = await activeClient.sendAction(action);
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
        if (err instanceof RoomClientError && err.code === "CAPABILITY_UNAVAILABLE") {
          return fallbackSubmitViaSocket(ctx, action);
        }

        // Only retry when SDK 0.14.0 explicitly confirms a pre-enqueue stale_tick 409 conflict.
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
