import type { JsonValue, RoomClient, RoomSnapshot } from "@randseed/game-sdk";

interface PendingSocketActionEntry {
  reqId: string;
  actionPayload: Record<string, JsonValue>;
  lastSentTick: number;
  resendCount: number;
  resolve: (outcome: { status: "applied" | "rejected"; code?: string } | null) => void;
  retryTimer: ReturnType<typeof setInterval>;
  timeoutTimer: ReturnType<typeof setTimeout>;
}

const pendingSocketActions = new Map<string, PendingSocketActionEntry>();
const monitoredSockets = new WeakSet<WebSocket>();
let refreshStateInFlight: Promise<void> | null = null;

export function extractRecentActionOutcomesFromStateObj(
  stateObj: Record<string, unknown> | null | undefined
): Array<{ reqId: string; status: "applied" | "rejected"; code?: string }> {
  if (!stateObj || typeof stateObj !== "object") return [];
  const selfObj =
    stateObj.self && typeof stateObj.self === "object" && !Array.isArray(stateObj.self)
      ? (stateObj.self as Record<string, unknown>)
      : null;
  const privObj =
    (selfObj?.privateState &&
    typeof selfObj.privateState === "object" &&
    !Array.isArray(selfObj.privateState)
      ? (selfObj.privateState as Record<string, unknown>)
      : null) ||
    (stateObj.privateState &&
    typeof stateObj.privateState === "object" &&
    !Array.isArray(stateObj.privateState)
      ? (stateObj.privateState as Record<string, unknown>)
      : null) ||
    (stateObj._privateState &&
    typeof stateObj._privateState === "object" &&
    !Array.isArray(stateObj._privateState)
      ? (stateObj._privateState as Record<string, unknown>)
      : null);

  const combined: Array<{ reqId: string; status: "applied" | "rejected"; code?: string }> = [];
  if (Array.isArray(privObj?.recentActionOutcomes)) {
    for (const item of privObj!.recentActionOutcomes) {
      if (
        item &&
        typeof item === "object" &&
        typeof (item as any).reqId === "string" &&
        ((item as any).status === "applied" || (item as any).status === "rejected")
      ) {
        combined.push(item as { reqId: string; status: "applied" | "rejected"; code?: string });
      }
    }
  }
  const publicMap = stateObj.recentClientActionOutcomes;
  if (publicMap && typeof publicMap === "object" && !Array.isArray(publicMap)) {
    for (const list of Object.values(publicMap as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (
          item &&
          typeof item === "object" &&
          typeof (item as any).reqId === "string" &&
          ((item as any).status === "applied" || (item as any).status === "rejected")
        ) {
          combined.push(item as { reqId: string; status: "applied" | "rejected"; code?: string });
        }
      }
    }
  }
  return combined;
}

export function isActionEffectVisibleInStateObj(
  stateObj: Record<string, unknown> | null,
  actionPayload?: Record<string, JsonValue>
): { status: "applied" } | null {
  if (!stateObj || !actionPayload) return null;
  if (
    actionPayload.action === "create_table" &&
    typeof actionPayload.tableId === "string" &&
    actionPayload.tableId
  ) {
    const customTables = stateObj.customTables as Record<string, unknown> | undefined;
    if (customTables && typeof customTables === "object" && customTables[actionPayload.tableId]) {
      return { status: "applied" };
    }
  }
  return null;
}

export function findClientReqOutcomeInSnapshot(
  snapshot: RoomSnapshot | undefined,
  reqId: string,
  actionPayload?: Record<string, JsonValue>
): { status: "applied" | "rejected"; code?: string } | null {
  if (
    !snapshot ||
    !snapshot.state ||
    typeof snapshot.state !== "object" ||
    Array.isArray(snapshot.state)
  ) {
    return null;
  }
  const stateObj = snapshot.state as Record<string, unknown>;
  const outcomes = extractRecentActionOutcomesFromStateObj(stateObj);
  const matched = outcomes.find((item) => item.reqId === reqId);
  if (matched) {
    return { status: matched.status, code: matched.code };
  }
  return isActionEffectVisibleInStateObj(stateObj, actionPayload);
}

export function inspectSnapshotForSocketActionReceipts(
  stateObj: Record<string, unknown> | null,
  snapshotTick: number,
  getRoomClient: () => RoomClient | null
): void {
  if (!stateObj || pendingSocketActions.size === 0) return;
  const rawOutcomes = extractRecentActionOutcomesFromStateObj(stateObj);
  const roomClient = getRoomClient();

  for (const [reqId, waiter] of Array.from(pendingSocketActions.entries())) {
    const matched =
      rawOutcomes.find((item) => item.reqId === reqId) ||
      isActionEffectVisibleInStateObj(stateObj, waiter.actionPayload);

    if (matched) {
      clearInterval(waiter.retryTimer);
      clearTimeout(waiter.timeoutTimer);
      pendingSocketActions.delete(reqId);
      waiter.resolve({ status: matched.status, code: (matched as any).code });
      continue;
    }

    if (
      snapshotTick > waiter.lastSentTick &&
      waiter.resendCount < 5 &&
      roomClient &&
      roomClient.status === "connected"
    ) {
      const sent = roomClient.sendSocketInput(waiter.actionPayload, {
        allowSameTick: true,
        force: true,
      });
      if (sent) {
        waiter.lastSentTick = snapshotTick;
        waiter.resendCount += 1;
      }
    }
  }
}

export async function refreshRoomClientState(
  getRoomClient: () => RoomClient | null
): Promise<void> {
  const client = getRoomClient();
  if (!client || client.status !== "connected") return;
  if (refreshStateInFlight) return refreshStateInFlight;
  refreshStateInFlight = (async () => {
    try {
      const clientAny = getRoomClient() as unknown as {
        refresh?: (signal?: AbortSignal) => Promise<void>;
        controller?: AbortController;
      } | null;
      if (clientAny && typeof clientAny.refresh === "function") {
        const sig = clientAny.controller?.signal ?? AbortSignal.timeout(4000);
        await clientAny.refresh(sig);
      }
    } catch {
      // Ignore transient refresh failures
    } finally {
      refreshStateInFlight = null;
    }
  })();
  return refreshStateInFlight;
}

export function attachSocketFrameMonitor(
  client: RoomClient | null,
  getRoomClient: () => RoomClient | null,
  getLatestSnapshot: () => RoomSnapshot | undefined
): void {
  if (!client) return;
  const rawSocket = (client as unknown as { socket?: WebSocket }).socket;
  if (!rawSocket || typeof rawSocket.addEventListener !== "function") return;
  if (monitoredSockets.has(rawSocket)) return;
  monitoredSockets.add(rawSocket);

  rawSocket.addEventListener("message", (event) => {
    if (typeof event.data !== "string" || pendingSocketActions.size === 0) return;
    try {
      const parsed = JSON.parse(event.data);
      if (parsed && parsed.type === "error" && parsed.code === "ROOM_CONFLICT") {
        void (async () => {
          await refreshRoomClientState(getRoomClient);
          const activeClient = getRoomClient();
          if (!activeClient || activeClient.status !== "connected") return;
          attachSocketFrameMonitor(activeClient, getRoomClient, getLatestSnapshot);
          const freshSnap = activeClient.snapshot ?? getLatestSnapshot();
          const freshTick = freshSnap?.tick ?? 0;
          const stateObj =
            freshSnap?.state &&
            typeof freshSnap.state === "object" &&
            !Array.isArray(freshSnap.state)
              ? (freshSnap.state as Record<string, unknown>)
              : null;
          inspectSnapshotForSocketActionReceipts(stateObj, freshTick, getRoomClient);
          for (const waiter of Array.from(pendingSocketActions.values())) {
            if (waiter.resendCount >= 8) continue;
            const sent = activeClient.sendSocketInput(waiter.actionPayload, {
              allowSameTick: true,
              force: true,
            });
            if (sent) {
              waiter.lastSentTick = freshTick;
              waiter.resendCount += 1;
            }
          }
        })();
      }
    } catch {
      // Ignore non-JSON frame
    }
  });
}

export async function submitActionViaSocketWithReceipt(
  actionPayload: Record<string, JsonValue>,
  reqId: string,
  getRoomClient: () => RoomClient | null,
  getLatestSnapshot: () => RoomSnapshot | undefined,
  timeoutMs = 3600
): Promise<{ status: "applied" | "rejected"; code?: string } | null> {
  const client = getRoomClient();
  if (!client || client.status !== "connected") {
    return null;
  }

  attachSocketFrameMonitor(client, getRoomClient, getLatestSnapshot);

  if (!client.snapshot && !getLatestSnapshot()) {
    await refreshRoomClientState(getRoomClient);
  }

  const activeClient = getRoomClient();
  if (!activeClient || activeClient.status !== "connected") {
    return null;
  }

  attachSocketFrameMonitor(activeClient, getRoomClient, getLatestSnapshot);

  const initialTick = activeClient.snapshot?.tick ?? getLatestSnapshot()?.tick ?? 0;
  const sent = activeClient.sendSocketInput(actionPayload, {
    allowSameTick: true,
    force: true,
  });
  if (!sent) {
    void activeClient.sendInput(actionPayload).catch(() => {});
  }

  return new Promise((resolve) => {
    const retryTimer = setInterval(() => {
      const waiter = pendingSocketActions.get(reqId);
      const rc = getRoomClient();
      if (!waiter || !rc || rc.status !== "connected") return;

      const existing = findClientReqOutcomeInSnapshot(
        getLatestSnapshot() ?? rc.snapshot,
        reqId,
        waiter.actionPayload
      );
      if (existing) {
        clearInterval(waiter.retryTimer);
        clearTimeout(waiter.timeoutTimer);
        pendingSocketActions.delete(reqId);
        waiter.resolve(existing);
        return;
      }

      if (waiter.resendCount >= 8) return;

      void (async () => {
        if (!pendingSocketActions.has(reqId) || !getRoomClient()) return;
        await refreshRoomClientState(getRoomClient);
        const curClient = getRoomClient();
        const currentTick =
          curClient?.snapshot?.tick ?? getLatestSnapshot()?.tick ?? waiter.lastSentTick;
        const activeWaiter = pendingSocketActions.get(reqId);
        if (!activeWaiter || !curClient || curClient.status !== "connected") return;

        const postRefreshCheck = findClientReqOutcomeInSnapshot(
          getLatestSnapshot() ?? curClient.snapshot,
          reqId,
          activeWaiter.actionPayload
        );
        if (postRefreshCheck) {
          clearInterval(activeWaiter.retryTimer);
          clearTimeout(activeWaiter.timeoutTimer);
          pendingSocketActions.delete(reqId);
          activeWaiter.resolve(postRefreshCheck);
          return;
        }
        attachSocketFrameMonitor(curClient, getRoomClient, getLatestSnapshot);
        const ok = curClient.sendSocketInput(activeWaiter.actionPayload, {
          allowSameTick: true,
          force: true,
        });
        activeWaiter.lastSentTick = currentTick;
        activeWaiter.resendCount += 1;
        if (!ok || activeWaiter.resendCount === 1 || activeWaiter.resendCount === 3) {
          void curClient.sendInput(activeWaiter.actionPayload).catch(() => {});
        }
      })();
    }, 320);

    const timeoutTimer = setTimeout(() => {
      const waiter = pendingSocketActions.get(reqId);
      if (waiter) {
        clearInterval(waiter.retryTimer);
        pendingSocketActions.delete(reqId);
      }
      resolve(null);
    }, timeoutMs);

    pendingSocketActions.set(reqId, {
      reqId,
      actionPayload,
      lastSentTick: initialTick,
      resendCount: 0,
      resolve,
      retryTimer,
      timeoutTimer,
    });
  });
}
