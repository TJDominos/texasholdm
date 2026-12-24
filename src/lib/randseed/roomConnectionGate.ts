import type { RoomConnectionStatus, RoomSnapshot } from "@randseed/game-sdk";

export interface RoomConnectionGateState {
  epoch: number;
  status: RoomConnectionStatus;
  hasFreshSnapshot: boolean;
  closed: boolean;
  lastSnapshot?: RoomSnapshot;
}

export interface RoomConnectionGate {
  beginEpoch(): number;
  getEpoch(): number;
  getState(): Readonly<RoomConnectionGateState>;
  isInputReady(): boolean;
  applyStatus(epoch: number, status: RoomConnectionStatus): boolean;
  applySnapshot(epoch: number, snapshot: RoomSnapshot): { accepted: boolean; inputReady: boolean };
  close(epoch?: number): void;
}

function isTerminalSnapshot(snapshot?: RoomSnapshot): boolean {
  const res = snapshot?.gameResult;
  return Boolean(
    res &&
      typeof res === "object" &&
      !Array.isArray(res) &&
      (res as Record<string, unknown>).over === true
  );
}

/**
 * Pure generation-scoped lifecycle gate for RoomClient connections:
 * - Input stays locked until BOTH status === "connected" AND a fresh snapshot
 *   for the active epoch have arrived (in either order).
 * - Late status or snapshot events from older epochs are discarded.
 * - After close, an authoritative terminal snapshot for the closing epoch may
 *   still be rendered while input remains locked.
 */
export function createRoomConnectionGate(): RoomConnectionGate {
  let state: RoomConnectionGateState = {
    epoch: 0,
    status: "idle",
    hasFreshSnapshot: false,
    closed: false,
    lastSnapshot: undefined,
  };

  function isInputReady(): boolean {
    return (
      !state.closed &&
      state.status === "connected" &&
      state.hasFreshSnapshot &&
      !isTerminalSnapshot(state.lastSnapshot)
    );
  }

  return {
    beginEpoch(): number {
      const nextEpoch = state.epoch + 1;
      state = {
        epoch: nextEpoch,
        status: "connecting",
        hasFreshSnapshot: false,
        closed: false,
        lastSnapshot: undefined,
      };
      return nextEpoch;
    },

    getEpoch(): number {
      return state.epoch;
    },

    getState(): Readonly<RoomConnectionGateState> {
      return state;
    },

    isInputReady,

    applyStatus(epoch: number, status: RoomConnectionStatus): boolean {
      if (epoch !== state.epoch) return false;
      if (state.closed && status !== "closed") return false;
      const resetsFreshness =
        status === "idle" ||
        status === "matching" ||
        status === "connecting" ||
        status === "reconnecting" ||
        status === "error";
      state = {
        ...state,
        status,
        closed: state.closed || status === "closed",
        hasFreshSnapshot: resetsFreshness ? false : state.hasFreshSnapshot,
      };
      return true;
    },

    applySnapshot(
      epoch: number,
      snapshot: RoomSnapshot
    ): { accepted: boolean; inputReady: boolean } {
      if (epoch !== state.epoch) {
        return { accepted: false, inputReady: isInputReady() };
      }
      if (state.closed) {
        if (!isTerminalSnapshot(snapshot)) {
          return { accepted: false, inputReady: false };
        }
        state = {
          ...state,
          lastSnapshot: snapshot,
        };
        return { accepted: true, inputReady: false };
      }
      state = {
        ...state,
        hasFreshSnapshot: true,
        lastSnapshot: snapshot,
      };
      return { accepted: true, inputReady: isInputReady() };
    },

    close(epoch?: number): void {
      if (epoch !== undefined && epoch !== state.epoch) return;
      state = {
        ...state,
        status: "closed",
        closed: true,
      };
    },
  };
}
