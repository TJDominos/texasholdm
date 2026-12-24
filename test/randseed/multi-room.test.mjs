import { loadTsModule } from "./_loadTs.mjs";

function makeSnapshot(matchId, tick, over = false) {
  return {
    scope: { gameId: "royal-blackjack", environment: "test", versionId: "v1" },
    matchId,
    matchSeq: 1,
    tick,
    state: { matchId, viewRev: tick, phase: "betting", seats: [{ seatIndex: 0, playerId: null }] },
    ...(over ? { gameResult: { over: true } } : {}),
  };
}

export default async function multiRoomScenario({ assert }) {
  const { createRoomConnectionGate } = await loadTsModule("src/lib/randseed/roomConnectionGate.ts");

  // 1. Order A: connected arrives BEFORE fresh snapshot -> input stays locked until snapshot arrives.
  const gateA = createRoomConnectionGate();
  const epochA = gateA.beginEpoch();
  assert.equal(gateA.isInputReady(), false, "input starts locked while connecting");
  assert.equal(gateA.applyStatus(epochA, "connected"), true, "status connected accepted");
  assert.equal(gateA.isInputReady(), false, "input remains locked before fresh snapshot arrives");
  const snapA = gateA.applySnapshot(epochA, makeSnapshot("match-a", 1));
  assert.equal(snapA.accepted, true, "fresh snapshot accepted in order A");
  assert.equal(snapA.inputReady, true, "input unlocks once both ready and fresh snapshot arrive");

  // 2. Order B: fresh snapshot arrives BEFORE connected -> input stays locked until connected arrives.
  const gateB = createRoomConnectionGate();
  const epochB = gateB.beginEpoch();
  const snapB = gateB.applySnapshot(epochB, makeSnapshot("match-b", 1));
  assert.equal(snapB.accepted, true, "snapshot accepted while connecting in order B");
  assert.equal(snapB.inputReady, false, "input stays locked until connected status arrives");
  assert.equal(gateB.applyStatus(epochB, "connected"), true, "connected status accepted in order B");
  assert.equal(gateB.isInputReady(), true, "input unlocks once connected follows snapshot");

  // 3. Room switch / reconnect: late events from old room epoch are discarded and cannot unlock input.
  const nextEpoch = gateB.beginEpoch();
  assert.equal(gateB.isInputReady(), false, "new room epoch resets input lock");
  assert.equal(gateB.applyStatus(epochB, "connected"), false, "stale epoch status is ignored");
  const staleSnap = gateB.applySnapshot(epochB, makeSnapshot("match-b", 99));
  assert.equal(staleSnap.accepted, false, "stale epoch snapshot is discarded");
  assert.equal(gateB.isInputReady(), false, "stale events cannot unlock input");

  // 4. Close: non-terminal snapshots are dropped, authoritative terminal snapshot is visible while input stays locked.
  gateB.applyStatus(nextEpoch, "connected");
  gateB.applySnapshot(nextEpoch, makeSnapshot("match-c", 2));
  assert.equal(gateB.isInputReady(), true, "new epoch input is ready");

  gateB.close(nextEpoch);
  assert.equal(gateB.isInputReady(), false, "closing locks input immediately");
  const nonTerminalAfterClose = gateB.applySnapshot(nextEpoch, makeSnapshot("match-c", 3, false));
  assert.equal(nonTerminalAfterClose.accepted, false, "non-terminal snapshot after close is rejected");
  const terminalAfterClose = gateB.applySnapshot(nextEpoch, makeSnapshot("match-c", 4, true));
  assert.equal(terminalAfterClose.accepted, true, "authoritative terminal snapshot after close is visible");
  assert.equal(terminalAfterClose.inputReady, false, "input stays locked on terminal snapshot after close");
  assert.equal(gateB.getState().lastSnapshot?.tick, 4, "terminal snapshot is retained for UI display");
}
