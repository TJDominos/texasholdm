import { loadTsModule } from "./_loadTs.mjs";

export default async function clockScenario({ assert }) {
  const { royalBlackjackGameServer } = await loadTsModule("src/backend/room/roomServer.ts");
  const { computeActionGuardFromNormalizedState } = await loadTsModule("src/backend/room/actionGuardAll.ts");

  const manifest =
    typeof royalBlackjackGameServer.manifest === "function"
      ? royalBlackjackGameServer.manifest()
      : royalBlackjackGameServer.manifest;
  assert.equal(manifest.playerViewMode, "private", "manifest enforces private player views");
  assert.ok(Array.isArray(manifest.guardedHumanActions), "manifest declares guardedHumanActions");
  assert.ok(manifest.guardedHumanActions.includes("join_seat"), "join_seat is guarded");
  assert.ok(manifest.guardedHumanActions.includes("place_bets"), "place_bets is guarded");
  assert.ok(manifest.guardedHumanActions.includes("fold"), "fold is guarded");

  const players = ["p1", "p2"];
  let state = (
    await royalBlackjackGameServer.init({
      matchId: "m-clock-1",
      matchSeq: 1,
      players,
      seed: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
    })
  ).state;

  // Reject missing actionGuard without mutating state.
  const badRes = await royalBlackjackGameServer.tick(
    {
      tick: 1,
      dt: 0.25,
      elapsedSeconds: 0.25,
      inputs: [{ playerId: "p1", actionId: "bad-sit", data: { action: "join_seat", tableId: "table_1", seatIndex: 0 } }],
      commands: [],
    },
    state,
    players,
  );
  assert.equal(badRes.actionResults?.[0]?.status, "rejected", "missing guard is rejected");
  assert.equal(badRes.actionResults?.[0]?.code, "ACTION_PRECONDITION_FAILED", "missing guard uses ACTION_PRECONDITION_FAILED");
  assert.equal(badRes.state.seats[0].playerId, null, "rejected guarded action does not mutate seat");

  // Sit both players and deal with fresh guards.
  state = badRes.state;
  state = (
    await royalBlackjackGameServer.tick(
      {
        tick: 2,
        dt: 0.25,
        elapsedSeconds: 0.5,
        inputs: [
          {
            playerId: "p1",
            actionId: "sit-1",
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
            actionId: "sit-2",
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
        ],
        commands: [],
      },
      state,
      players,
    )
  ).state;

  state = (
    await royalBlackjackGameServer.tick(
      {
        tick: 3,
        dt: 0.25,
        elapsedSeconds: 0.75,
        inputs: [
          {
            playerId: "p1",
            actionId: "deal-1",
            data: {
              action: "place_bets",
              tableId: "table_1",
              actionGuard: computeActionGuardFromNormalizedState(state, "p1", {
                action: "place_bets",
                tableId: "table_1",
              }),
            },
          },
        ],
        commands: [],
      },
      state,
      players,
    )
  ).state;
  assert.equal(state.phase, "playing", "hand started via valid guarded place_bets");

  // Advance deterministic server elapsedSeconds past turn deadline -> auto-timeout advances state.
  const beforeTurnSeat = state.currentTurnSeatIndex;
  const timeoutElapsed = state.phaseStartElapsedSec + (state.actionTimeLimitSec || 20) + 12;
  const timedOut = await royalBlackjackGameServer.tick(
    { tick: 4, dt: 1, elapsedSeconds: timeoutElapsed, inputs: [], commands: [] },
    state,
    players,
  );
  assert.ok(
    timedOut.state.phase !== "playing" || timedOut.state.currentTurnSeatIndex !== beforeTurnSeat,
    "deterministic elapsedSeconds timeout resolves stalled turn",
  );
}
