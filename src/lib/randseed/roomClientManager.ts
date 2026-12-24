import {
  RoomClient,
  RoomClientError,
  type JsonValue,
  type RoomConnectionStatus,
  type RoomMatch,
  type RoomPlayer,
  type RoomSnapshot,
  type RoomWarmReceipt,
} from "@randseed/game-sdk";
import {
  isAiStudioHostedPreview,
  isPreviewSandboxAllowed,
  resolveRoomBaseUrl,
} from "./env";
import { formatRoomErrorMessage } from "./errorFormat";
import { getRuntimeClientInstance } from "./runtimeClient";
import { extractRoomSnapshotState, getRoomSnapshotKey } from "./roomSnapshotKey";
import {
  markAgentPlayerViewUnavailable,
  processSnapshotAgentPlayerView,
  resetAgentPlayerViewStore,
} from "./agentPlayerViewStore";
import {
  executeConfirmedRoomAction,
  isSnapshotGameOver,
} from "./roomClientActions";
import { attachFreshActionGuardFromSnapshot } from "./staleTickGuard";
import { createRoomActionReconciler } from "./roomActionReconciliation";
import { createRoomConnectionGate } from "./roomConnectionGate";
import { ensureWebSocketUrlCompat } from "./wsCompat";

export {
  getLatestRandseedAgentPlayerView,
  getRandseedAgentPlayerViewStatus,
  onRandseedAgentPlayerViewUpdate,
  type AgentPlayerViewStatus,
  type RoomAgentProof,
} from "./agentPlayerViewStore";

type LocalSimHostInstance = Awaited<ReturnType<typeof loadLocalSimRoomHost>>;

let roomClientInstance: RoomClient | null = null;
let roomConnectionStatus: RoomConnectionStatus = "idle";
let roomConnectionError: string | null = null;
let cachedRoomPlayers: RoomPlayer[] = [];
let cachedRoomAllocation: RoomMatch | undefined = undefined;
let latestRawSnapshot: RoomSnapshot | undefined = undefined;
let lastDeliveredSnapshotKey: string | null = null;
let activeLocalSimHost: LocalSimHostInstance | null = null;

let snapshotListener:
  | ((
      state: Record<string, unknown>,
      allocation?: RoomMatch,
      snapshot?: RoomSnapshot,
      players?: RoomPlayer[]
    ) => void)
  | null = null;
let playersChangedListener: ((players: RoomPlayer[]) => void) | null = null;
let statusListeners: Array<(status: RoomConnectionStatus, error: string | null) => void> = [];
let matchInFlightPromise: Promise<{
  allocation?: RoomMatch;
  snapshot?: RoomSnapshot;
  players?: RoomPlayer[];
} | null> | null = null;
let confirmedActionChain: Promise<unknown> = Promise.resolve();
const actionReconciler = createRoomActionReconciler();
const connectionGate = createRoomConnectionGate();

async function loadLocalSimRoomHost() {
  const mod = await import("../localSimRoomHost");
  return mod.getLocalSimRoomHost();
}

export function getActiveLocalSimHost(): LocalSimHostInstance | null {
  return activeLocalSimHost;
}

function notifyRoomStatusChange(
  nextStatus: RoomConnectionStatus,
  errorMessage: string | null = null
) {
  roomConnectionStatus = nextStatus;
  if (nextStatus === "connected" || nextStatus === "matching" || nextStatus === "connecting") {
    roomConnectionError = null;
  } else if (errorMessage !== null) {
    roomConnectionError = errorMessage;
  }
  for (const listener of statusListeners) {
    listener(roomConnectionStatus, roomConnectionError);
  }
}

export function onRandseedRoomStatusChange(
  listener: (status: RoomConnectionStatus, error: string | null) => void
): () => void {
  statusListeners.push(listener);
  listener(getRandseedRoomStatus(), roomConnectionError);
  return () => {
    statusListeners = statusListeners.filter((l) => l !== listener);
  };
}

function readSafeRoomPlayers(room: RoomClient | null, snapshot?: RoomSnapshot): RoomPlayer[] {
  if (room) {
    try {
      const list = room.getPlayers();
      if (Array.isArray(list)) {
        cachedRoomPlayers = list;
        return list;
      }
    } catch {
      // Ignore CAPABILITY_UNAVAILABLE
    }
  }
  const snapPlayers = (snapshot ?? latestRawSnapshot)?.players;
  if (Array.isArray(snapPlayers)) {
    cachedRoomPlayers = snapPlayers;
    return snapPlayers;
  }
  return cachedRoomPlayers;
}

function getSnapshotKey(snapshot: RoomSnapshot, players?: RoomPlayer[]): string {
  const allocPlayerId =
    cachedRoomAllocation?.playerId ?? roomClientInstance?.allocation?.playerId ?? "";
  return getRoomSnapshotKey(snapshot, allocPlayerId, players);
}

function extractSnapshotState(snapshot: RoomSnapshot): Record<string, unknown> | null {
  return extractRoomSnapshotState(snapshot);
}

async function activateLocalSimFallback(): Promise<{
  allocation?: RoomMatch;
  snapshot?: RoomSnapshot;
  players?: RoomPlayer[];
} | null> {
  if (!isPreviewSandboxAllowed()) return null;

  if (roomClientInstance) {
    try {
      roomClientInstance.disconnect();
    } catch {
      // Ignore cleanup error
    }
    roomClientInstance = null;
  }

  const simHost = activeLocalSimHost ?? (await loadLocalSimRoomHost());
  activeLocalSimHost = simHost;

  const res = await simHost.connect({
    onSnapshot: (stateObj, allocation, snapshot, players) => {
      latestRawSnapshot = snapshot;
      cachedRoomAllocation = allocation;
      cachedRoomPlayers = players;
      if (snapshotListener) {
        lastDeliveredSnapshotKey = getSnapshotKey(snapshot, players);
        snapshotListener(stateObj, allocation, snapshot, players);
      } else if (playersChangedListener) {
        playersChangedListener(players);
      }
    },
    onPlayersChanged: (players) => {
      cachedRoomPlayers = players;
      playersChangedListener?.(players);
    },
  });

  latestRawSnapshot = res.snapshot;
  cachedRoomAllocation = res.allocation;
  cachedRoomPlayers = res.players;
  notifyRoomStatusChange("connected", null);
  return res;
}

export function getRandseedOnlinePlayers(): RoomPlayer[] {
  if (activeLocalSimHost) return activeLocalSimHost.getPlayers();
  return readSafeRoomPlayers(roomClientInstance);
}

export function getRandseedCurrentPlayerProfile(playerIdOverride?: string): RoomPlayer | null {
  const targetId =
    playerIdOverride ||
    cachedRoomAllocation?.playerId ||
    roomClientInstance?.allocation?.playerId ||
    "";
  if (!targetId) return null;
  return readSafeRoomPlayers(roomClientInstance).find((p) => p.playerId === targetId) || null;
}

export function isRandseedRoomConnected(): boolean {
  if (activeLocalSimHost) return true;
  return Boolean(
    roomClientInstance &&
      roomClientInstance.status === "connected" &&
      connectionGate.isInputReady()
  );
}

export function getRandseedRoomStatus(): RoomConnectionStatus {
  if (activeLocalSimHost) return "connected";
  return roomClientInstance?.status ?? roomConnectionStatus;
}

export function getRandseedRoomError(): string | null {
  if (activeLocalSimHost) return null;
  return roomConnectionError;
}

export function getRandseedRoomAllocation(): RoomMatch | undefined {
  if (activeLocalSimHost) {
    cachedRoomAllocation = activeLocalSimHost.getAllocation();
    return cachedRoomAllocation;
  }
  if (roomClientInstance?.allocation) {
    cachedRoomAllocation = roomClientInstance.allocation;
  }
  return cachedRoomAllocation;
}

export function getRandseedRoomSnapshot(): RoomSnapshot | undefined {
  if (activeLocalSimHost) {
    return activeLocalSimHost.getSnapshot() ?? latestRawSnapshot;
  }
  return roomClientInstance?.snapshot ?? latestRawSnapshot;
}

export function disconnectRandseedRoom(): void {
  connectionGate.close();
  if (activeLocalSimHost) {
    activeLocalSimHost.disconnect();
    activeLocalSimHost = null;
  }
  if (roomClientInstance) {
    roomClientInstance.disconnect();
    roomClientInstance = null;
  }
  cachedRoomAllocation = undefined;
  latestRawSnapshot = undefined;
  cachedRoomPlayers = [];
  lastDeliveredSnapshotKey = null;
  resetAgentPlayerViewStore();
}

export async function matchRandseedRoom(
  onSnapshotUpdate?: (
    state: Record<string, unknown>,
    allocation?: RoomMatch,
    snapshot?: RoomSnapshot,
    players?: RoomPlayer[]
  ) => void,
  onPlayersUpdate?: (players: RoomPlayer[]) => void
): Promise<{
  allocation?: RoomMatch;
  snapshot?: RoomSnapshot;
  players?: RoomPlayer[];
} | null> {
  if (typeof window === "undefined") return null;
  if (onSnapshotUpdate) snapshotListener = onSnapshotUpdate;
  if (onPlayersUpdate) playersChangedListener = onPlayersUpdate;
  if (matchInFlightPromise) return matchInFlightPromise;

  const runConnect = async () => {
    if (activeLocalSimHost) return activateLocalSimFallback();

    try {
      ensureWebSocketUrlCompat();
      let clientEpoch = connectionGate.getEpoch();
      if (!roomClientInstance) {
        lastDeliveredSnapshotKey = null;
        clientEpoch = connectionGate.beginEpoch();
        const client = new RoomClient({
          baseUrl: resolveRoomBaseUrl(),
          observationProtocol: 2,
          cloneSnapshots: false,
          refreshSession: async () => {
            const rt = getRuntimeClientInstance();
            if (!rt) return false;
            const caps = rt.getCapabilities();
            if (caps.length > 0 && !caps.includes("room.refreshSession")) return false;
            try {
              const res = await rt.refreshRoomSession();
              return Boolean(res?.renewed);
            } catch {
              return false;
            }
          },
          onStatusChange: (nextStatus) => {
            if (activeLocalSimHost || roomClientInstance !== client) return;
            if (!connectionGate.applyStatus(clientEpoch, nextStatus)) return;
            if (
              isAiStudioHostedPreview() &&
              (nextStatus === "error" || nextStatus === "closed")
            ) {
              void activateLocalSimFallback();
              return;
            }
            notifyRoomStatusChange(nextStatus);
          },
          onError: (err) => {
            if (activeLocalSimHost || roomClientInstance !== client) return;
            const currentStatus = client.status;
            const isReconnecting =
              (err instanceof RoomClientError && err.code === "RECONNECTING") ||
              currentStatus === "reconnecting";
            const nextStatus: RoomConnectionStatus = isReconnecting ? "reconnecting" : "error";
            if (!connectionGate.applyStatus(clientEpoch, nextStatus)) return;
            if (isAiStudioHostedPreview() && !isReconnecting) {
              void activateLocalSimFallback();
              return;
            }
            notifyRoomStatusChange(
              nextStatus,
              formatRoomErrorMessage(err, "Failed to connect to the online room.")
            );
          },
          onAgentPlayerViewUnavailable: () => {
            if (roomClientInstance === client) markAgentPlayerViewUnavailable();
          },
          onPlayersChanged: (players) => {
            if (activeLocalSimHost || roomClientInstance !== client) return;
            if (client.allocation) cachedRoomAllocation = client.allocation;
            if (Array.isArray(players)) {
              cachedRoomPlayers = players;
              playersChangedListener?.(players);
            }
          },
          onSnapshot: (snapshot) => {
            if (activeLocalSimHost || roomClientInstance !== client) return;
            const gate = connectionGate.applySnapshot(clientEpoch, snapshot);
            if (!gate.accepted) return;
            try {
              latestRawSnapshot = snapshot;
              if (client.allocation) {
                cachedRoomAllocation = client.allocation;
              }
              if (cachedRoomAllocation) actionReconciler.observe(cachedRoomAllocation, snapshot);
              processSnapshotAgentPlayerView(snapshot, cachedRoomAllocation);
              const players = readSafeRoomPlayers(client, snapshot);
              const nextState = extractSnapshotState(snapshot);
              if (nextState && snapshotListener) {
                lastDeliveredSnapshotKey = getSnapshotKey(snapshot, players);
                snapshotListener(nextState, cachedRoomAllocation, snapshot, players);
              } else if (playersChangedListener && Array.isArray(players)) {
                playersChangedListener(players);
              }
            } catch {
              // Ignore malformed snapshot frame
            }
          },
        });
        roomClientInstance = client;
      }

      const activeClient = roomClientInstance;
      const previewTimeoutMs = isPreviewSandboxAllowed() ? 2200 : 0;

      const connectPromise = activeClient.connect();
      const snapshot =
        previewTimeoutMs > 0
          ? await new Promise<RoomSnapshot>((resolve, reject) => {
              const timer = setTimeout(
                () => reject(new Error("PREVIEW_WS_CONNECT_TIMEOUT")),
                previewTimeoutMs
              );
              connectPromise.then(
                (snap) => {
                  clearTimeout(timer);
                  resolve(snap);
                },
                (err) => {
                  clearTimeout(timer);
                  reject(err);
                }
              );
            })
          : await connectPromise;

      if (activeLocalSimHost) return activateLocalSimFallback();
      if (roomClientInstance !== activeClient || clientEpoch !== connectionGate.getEpoch()) {
        return null;
      }

      connectionGate.applyStatus(clientEpoch, activeClient.status === "closed" ? "closed" : "connected");
      const gate = connectionGate.applySnapshot(clientEpoch, snapshot);
      if (!gate.accepted) return null;
      latestRawSnapshot = snapshot;
      cachedRoomAllocation = activeClient.allocation;
      if (cachedRoomAllocation) actionReconciler.observe(cachedRoomAllocation, snapshot);
      processSnapshotAgentPlayerView(snapshot, cachedRoomAllocation);
      notifyRoomStatusChange(activeClient.status === "closed" ? "closed" : "connected", null);
      const players = readSafeRoomPlayers(activeClient, snapshot);
      const snapKey = getSnapshotKey(snapshot, players);
      if (snapKey !== lastDeliveredSnapshotKey) {
        const nextState = extractSnapshotState(snapshot);
        if (nextState && snapshotListener) {
          lastDeliveredSnapshotKey = snapKey;
          snapshotListener(nextState, cachedRoomAllocation, snapshot, players);
        }
      } else if (playersChangedListener && Array.isArray(players)) {
        playersChangedListener(players);
      }
      return { allocation: cachedRoomAllocation, snapshot, players };
    } catch (err: unknown) {
      if (isPreviewSandboxAllowed()) {
        try {
          return await activateLocalSimFallback();
        } catch {
          // Fall through to error reporting
        }
      }
      const currentStatus = roomClientInstance?.status;
      const isReconnecting =
        (err instanceof RoomClientError && err.code === "RECONNECTING") ||
        currentStatus === "reconnecting";
      notifyRoomStatusChange(
        isReconnecting ? "reconnecting" : currentStatus === "closed" ? "closed" : "error",
        formatRoomErrorMessage(err, "Unable to connect to the online room.")
      );
      return null;
    } finally {
      matchInFlightPromise = null;
    }
  };

  matchInFlightPromise = runConnect();
  return matchInFlightPromise;
}

const actionCtx = {
  actionReconciler,
  getRoomClient: () => roomClientInstance,
  getLatestSnapshot: () => roomClientInstance?.snapshot ?? latestRawSnapshot,
  getLocalSimHost: () => activeLocalSimHost,
  getRoomStatus: () => roomConnectionStatus,
  getRoomError: () => roomConnectionError,
  activateLocalSimFallback,
};

export async function sendRandseedRoomActionConfirmed(
  action: Record<string, JsonValue>
): Promise<{ ok: boolean; code?: string; error?: string }> {
  const run = confirmedActionChain.then(
    () => executeConfirmedRoomAction(actionCtx, action),
    () => executeConfirmedRoomAction(actionCtx, action)
  );
  confirmedActionChain = run.catch(() => {});
  return run;
}

export async function sendRandseedRoomAction(action: Record<string, JsonValue>): Promise<boolean> {
  if (activeLocalSimHost) return (await activeLocalSimHost.sendAction(action)).ok;
  if (!roomClientInstance || roomClientInstance.status !== "connected") return false;
  try {
    const snap = roomClientInstance.snapshot ?? latestRawSnapshot;
    if (isSnapshotGameOver(snap)) return false;
    const playerId = roomClientInstance.allocation?.playerId ?? cachedRoomAllocation?.playerId;
    const guarded = attachFreshActionGuardFromSnapshot(snap, playerId, action);
    if (!guarded.ok) return false;
    return roomClientInstance.sendSocketInput(guarded.payload, { allowSameTick: true, force: true });
  } catch {
    return false;
  }
}

export async function readyRandseedRoom(): Promise<void> {
  if (activeLocalSimHost || !roomClientInstance || roomClientInstance.status !== "connected") return;
  if (!isSnapshotGameOver(roomClientInstance.snapshot ?? latestRawSnapshot)) return;
  try { await roomClientInstance.readyForNextMatch(); } catch { /* not complete */ }
}

export async function warmRandseedRoom(): Promise<RoomWarmReceipt | null> {
  if (activeLocalSimHost || !roomClientInstance) return null;
  try { return await roomClientInstance.warm(); } catch { return null; }
}

export async function measureRandseedRoomRtt(timeoutMs?: number): Promise<number | null> {
  if (activeLocalSimHost || !roomClientInstance || roomClientInstance.status !== "connected") return null;
  try { return await roomClientInstance.measureRoundTripTime(timeoutMs); } catch { return null; }
}

export async function refreshRandseedRoomState(): Promise<void> {
  // Interactive state is strictly driven by RoomClient's own snapshot stream; never mutate via bare /state fetches.
}
