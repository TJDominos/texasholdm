import test from "node:test";
import assert from "node:assert/strict";
import { RoomClientError, type JsonValue, type RoomActionReceipt, type RoomSnapshot } from "@randseed/game-sdk";
import { executeConfirmedRoomAction, type ConfirmedActionContext } from "./roomClientActions";

function makeSnapshot(tick: number, state: Record<string, JsonValue>): RoomSnapshot {
  return {
    type: "snapshot",
    scope: { gameId: "royal-blackjack-test", environment: "test", versionId: "1.2.0" },
    matchId: "room_1_m1",
    matchSeq: 1,
    tick,
    state,
    broadcasts: [],
    gameResult: { over: false },
  };
}

function createHarness(
  initialSnapshot: RoomSnapshot,
  onSendAction: (
    data: JsonValue,
    attempt: number,
    setSnapshot: (next: RoomSnapshot) => void
  ) => Promise<RoomActionReceipt>
) {
  let snapshot = initialSnapshot;
  let attempts = 0;

  const client = {
    status: "connected" as const,
    allocation: {
      roomId: "room_1",
      playerId: "p_human",
      ready: true,
      scope: initialSnapshot.scope,
    },
    get snapshot() {
      return snapshot;
    },
    async sendAction(data: JsonValue): Promise<RoomActionReceipt> {
      attempts += 1;
      return onSendAction(data, attempts, (next) => {
        snapshot = next;
      });
    },
    async readyForNextMatch() {
      return { ready: true as const, readyCount: 1, totalCount: 1, allReady: true };
    },
  };

  const ctx: ConfirmedActionContext = {
    getRoomClient: () => client as any,
    getLatestSnapshot: () => snapshot,
    getLocalSimHost: () => null,
    getRoomStatus: () => "connected",
    getRoomError: () => null,
    activateLocalSimFallback: async () => null,
  };

  return { ctx, getAttempts: () => attempts };
}

test("SDK 0.14.0 stale_tick 409 retries mid-hand regular join_seat when seat stays empty and guard matches", async () => {
  const guard = "sit|v1|table_1|s1|mregular";
  const makeState = () => ({
    mode: "regular",
    phase: "playing",
    roundsPlayed: 3,
    seats: [{ playerId: "p_other" }, { playerId: null }],
    self: {
      playerId: "p_human",
      privateState: {
        actionGuardsByTable: {
          table_1: { joinSeatBySeat: { "1": guard }, placeBets: null },
        },
      },
    },
  });

  const harness = createHarness(makeSnapshot(10, makeState()), async (_data, attempt, setSnap) => {
    if (attempt <= 2) {
      setSnap(makeSnapshot(10 + attempt, makeState()));
      throw new RoomClientError("ROOM_CONFLICT", "Stale tick", 409, undefined, undefined, "stale_tick");
    }
    return {
      actionId: `act_${attempt}`,
      playerId: "p_human",
      expectedTick: 12,
      committedTick: 13,
      status: "applied",
    };
  });

  const res = await executeConfirmedRoomAction(harness.ctx, {
    action: "join_seat",
    tableId: "table_1",
    seatIndex: 1,
    actionGuard: guard,
  });

  assert.equal(res.ok, true);
  assert.equal(harness.getAttempts(), 3);
});

test("SDK 0.14.0 stale_tick 409 aborts join_seat retry immediately if seat was taken on newer snapshot", async () => {
  const guard = "sit|v1|table_1|s1|mregular";
  const openState = {
    mode: "regular",
    phase: "betting",
    roundsPlayed: 0,
    seats: [{ playerId: null }, { playerId: null }],
    self: {
      playerId: "p_human",
      privateState: {
        actionGuardsByTable: { table_1: { joinSeatBySeat: { "1": guard }, placeBets: null } },
      },
    },
  };
  const takenState = {
    mode: "regular",
    phase: "betting",
    roundsPlayed: 0,
    seats: [{ playerId: null }, { playerId: "p_rival" }],
    self: {
      playerId: "p_human",
      privateState: {
        actionGuardsByTable: { table_1: { joinSeatBySeat: {}, placeBets: null } },
      },
    },
  };

  const harness = createHarness(makeSnapshot(20, openState), async (_data, _attempt, setSnap) => {
    setSnap(makeSnapshot(21, takenState));
    throw new RoomClientError("ROOM_CONFLICT", "Stale tick", 409, undefined, undefined, "stale_tick");
  });

  const res = await executeConfirmedRoomAction(harness.ctx, {
    action: "join_seat",
    tableId: "table_1",
    seatIndex: 1,
    actionGuard: guard,
  });

  assert.equal(res.ok, false);
  assert.equal(res.code, "ACTION_PRECONDITION_FAILED");
  assert.equal(harness.getAttempts(), 1, "Must not resend after seat is taken");
});

test("SDK 0.14.0 stale_tick 409 aborts place_bets retry when phase moved to playing", async () => {
  const dealGuard = "deal|v1|table_1|r0|pbetting|s0";
  const bettingState = {
    mode: "regular",
    phase: "betting",
    roundsPlayed: 0,
    seats: [{ playerId: "p_human" }],
    self: {
      playerId: "p_human",
      privateState: {
        actionGuardsByTable: { table_1: { joinSeatBySeat: {}, placeBets: dealGuard } },
      },
    },
  };
  const playingState = {
    mode: "regular",
    phase: "playing",
    roundsPlayed: 0,
    seats: [{ playerId: "p_human" }],
    self: {
      playerId: "p_human",
      privateState: {
        actionGuardsByTable: { table_1: { joinSeatBySeat: {}, placeBets: null } },
      },
    },
  };

  const harness = createHarness(makeSnapshot(30, bettingState), async (_data, _attempt, setSnap) => {
    setSnap(makeSnapshot(31, playingState));
    throw new RoomClientError("ROOM_CONFLICT", "Stale tick", 409, undefined, undefined, "stale_tick");
  });

  const res = await executeConfirmedRoomAction(harness.ctx, {
    action: "place_bets",
    tableId: "table_1",
    seatIndices: [0],
    amount: 10,
    actionGuard: dealGuard,
  });

  assert.equal(res.ok, false);
  assert.equal(res.code, "ACTION_PRECONDITION_FAILED");
  assert.equal(harness.getAttempts(), 1);
});

test("SDK 0.14.0 never retries 409 without inputConflict='stale_tick' or ACTION_RECEIPT_TIMEOUT", async () => {
  const baseState = {
    mode: "regular",
    phase: "betting",
    roundsPlayed: 0,
    seats: [{ playerId: null }],
    self: {
      playerId: "p_human",
      privateState: {
        actionGuardsByTable: { table_1: { joinSeatBySeat: { "0": "sit|v1|table_1|s0|mregular" }, placeBets: null } },
      },
    },
  };

  const conflictNoMarker = createHarness(makeSnapshot(40, baseState), async (_data, _attempt, setSnap) => {
    setSnap(makeSnapshot(41, baseState));
    throw new RoomClientError("ROOM_CONFLICT", "Generic conflict", 409);
  });
  const res1 = await executeConfirmedRoomAction(conflictNoMarker.ctx, {
    action: "join_seat",
    tableId: "table_1",
    seatIndex: 0,
    actionGuard: "sit|v1|table_1|s0|mregular",
  });
  assert.equal(res1.ok, false);
  assert.equal(res1.code, "ROOM_CONFLICT");
  assert.equal(conflictNoMarker.getAttempts(), 1);

  const timeoutHarness = createHarness(makeSnapshot(50, baseState), async () => {
    throw new RoomClientError("ACTION_RECEIPT_TIMEOUT", "Timed out", 0);
  });
  const res2 = await executeConfirmedRoomAction(timeoutHarness.ctx, {
    action: "join_seat",
    tableId: "table_1",
    seatIndex: 0,
    actionGuard: "sit|v1|table_1|s0|mregular",
  });
  assert.equal(res2.ok, false);
  assert.equal(res2.code, "ACTION_RECEIPT_TIMEOUT");
  assert.equal(timeoutHarness.getAttempts(), 1);
});
