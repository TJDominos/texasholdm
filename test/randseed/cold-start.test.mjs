import { loadTsModule } from "./_loadTs.mjs";

function createMemoryGameData() {
  const store = new Map();
  let mutateCalls = 0;
  let failOnceAfterWrite = false;
  let failOnceBeforeWrite = false;

  const keyOf = (collection, id) => `${collection}:${id}`;

  return {
    setFailOnceAfterWrite(v) {
      failOnceAfterWrite = v;
    },
    setFailOnceBeforeWrite(v) {
      failOnceBeforeWrite = v;
    },
    getMutateCalls() {
      return mutateCalls;
    },
    peek(collection, id) {
      return store.get(keyOf(collection, id)) ?? null;
    },
    async registerSchema() {
      return { registered: true };
    },
    async get(collection, id) {
      const rec = store.get(keyOf(collection, id));
      return rec ? structuredClone(rec) : null;
    },
    async mutate(request) {
      mutateCalls += 1;
      if (failOnceBeforeWrite) {
        failOnceBeforeWrite = false;
        throw new Error("TRANSIENT_PRE_COMMIT_FAILURE");
      }
      for (const m of request.mutations) {
        const cur = store.get(keyOf(m.collection, m.id));
        const curRev = cur?.revision ?? 0;
        if (curRev !== m.expectedRevision) {
          const err = new Error("DATA_REVISION_CONFLICT");
          err.code = "DATA_REVISION_CONFLICT";
          throw err;
        }
      }
      const items = [];
      for (const m of request.mutations) {
        const nextRec = {
          collection: m.collection,
          id: m.id,
          revision: m.expectedRevision + 1,
          deleted: false,
          value: structuredClone(m.value),
        };
        store.set(keyOf(m.collection, m.id), nextRec);
        items.push({
          collection: m.collection,
          id: m.id,
          revision: nextRec.revision,
          deleted: false,
        });
      }
      if (failOnceAfterWrite) {
        failOnceAfterWrite = false;
        throw new Error("TRANSIENT_POST_COMMIT_TIMEOUT");
      }
      return { idempotencyKey: request.idempotencyKey, items };
    },
  };
}

export default async function coldStartScenario({ assert }) {
  const { createHostedRoomServer } = await loadTsModule("src/backend/room/durableLedger.ts");
  const { computeActionGuardFromNormalizedState } = await loadTsModule("src/backend/room/actionGuardAll.ts");

  const data = createMemoryGameData();
  const server = createHostedRoomServer(data);
  const players = ["p1", "p2"];

  const initRes = await server.init({
    matchId: "m-cold-start-1",
    matchSeq: 1,
    players,
    seed: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  });
  let state = initRes.state;
  assert.ok(state.walletLedger !== undefined, "hosted room initializes strict walletLedger");

  // 1. Load both player wallets cleanly via load_wallet guarded actions.
  const loadInputs = players.map((pid, idx) => ({
    playerId: pid,
    actionId: `load-${idx + 1}`,
    data: {
      action: "load_wallet",
      actionGuard: computeActionGuardFromNormalizedState(state, pid, { action: "load_wallet" }),
    },
  }));
  const loadTick = await server.tick(
    { tick: 1, dt: 0.25, elapsedSeconds: 0.25, inputs: loadInputs, commands: [] },
    state,
    players,
  );
  state = loadTick.state;
  assert.equal(loadTick.actionResults?.length, 2, "both load_wallet receipts recorded");
  assert.ok(loadTick.actionResults.every((r) => r.status === "applied"), "both load_wallet succeeded");
  assert.equal(state.walletCoins.p1, 1000, "p1 starts at 1000 coins");
  assert.equal(state.walletCoins.p2, 1000, "p2 starts at 1000 coins");

  // 2. Seat both players and start a hand.
  const joinInputs = [
    {
      playerId: "p1",
      actionId: "join-1",
      data: {
        action: "join_seat",
        tableId: "table_1",
        seatIndex: 0,
        actionGuard: computeActionGuardFromNormalizedState(state, "p1", {
          action: "join_seat",
          tableId: "table_1",
          seatIndex: 0,
        }),
      },
    },
    {
      playerId: "p2",
      actionId: "join-2",
      data: {
        action: "join_seat",
        tableId: "table_1",
        seatIndex: 1,
        actionGuard: computeActionGuardFromNormalizedState(state, "p2", {
          action: "join_seat",
          tableId: "table_1",
          seatIndex: 1,
        }),
      },
    },
  ];
  state = (
    await server.tick(
      { tick: 2, dt: 0.25, elapsedSeconds: 0.5, inputs: joinInputs, commands: [] },
      state,
      players,
    )
  ).state;

  const dealGuard = computeActionGuardFromNormalizedState(state, "p1", {
    action: "place_bets",
    tableId: "table_1",
  });
  state = (
    await server.tick(
      {
        tick: 3,
        dt: 0.25,
        elapsedSeconds: 0.75,
        inputs: [
          {
            playerId: "p1",
            actionId: "deal-1",
            data: { action: "place_bets", tableId: "table_1", actionGuard: dealGuard },
          },
        ],
        commands: [],
      },
      state,
      players,
    )
  ).state;
  assert.equal(state.phase, "playing", "hand entered playing phase");

  // 3. Settle hand with a simulated post-commit timeout and verify restart replay is idempotent (no inflation).
  const activeSeat = state.seats[state.currentTurnSeatIndex];
  const actorId = activeSeat.playerId;
  const foldGuard = computeActionGuardFromNormalizedState(state, actorId, {
    action: "fold",
    tableId: "table_1",
    seatIndex: activeSeat.seatIndex,
  });
  const preSettleCheckpoint = structuredClone(state);
  const settleStep = {
    tick: 4,
    dt: 0.25,
    elapsedSeconds: 1.0,
    inputs: [
      {
        playerId: actorId,
        actionId: "fold-settle-1",
        data: {
          action: "fold",
          tableId: "table_1",
          seatIndex: activeSeat.seatIndex,
          actionGuard: foldGuard,
        },
      },
    ],
    commands: [],
  };

  data.setFailOnceAfterWrite(true);
  const firstSettle = await server.tick(settleStep, preSettleCheckpoint, players);
  assert.equal(firstSettle.state.phase, "settled", "settlement succeeded after post-write readback confirmation");
  const totalAfterFirst = firstSettle.state.walletCoins.p1 + firstSettle.state.walletCoins.p2;
  assert.equal(totalAfterFirst, 2000, "zero-sum chip conservation holds on settlement");

  // Simulate cold restart replaying the exact same settlement tick from preSettleCheckpoint.
  const callsBeforeReplay = data.getMutateCalls();
  const restartedServer = createHostedRoomServer(data);
  const replayed = await restartedServer.tick(settleStep, preSettleCheckpoint, players);
  assert.equal(replayed.state.phase, "settled", "restarted server settles cleanly from durable commit marker");
  assert.equal(
    data.getMutateCalls(),
    callsBeforeReplay,
    "restarted replay detects durable commit marker and skips duplicate write",
  );
  assert.equal(
    replayed.state.walletCoins.p1 + replayed.state.walletCoins.p2,
    2000,
    "cold-start replay causes zero coin inflation",
  );
}
