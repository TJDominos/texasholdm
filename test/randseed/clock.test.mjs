import { loadTsModule } from "./_loadTs.mjs";

export default async function clockScenario({ assert, gameplay }) {
  const { royalBlackjackGameServer } = await loadTsModule("src/backend/room/roomServer.ts");
  const { computeActionGuardFromNormalizedState } = await loadTsModule("src/backend/room/actionGuardAll.ts");
  const { attachFreshActionGuardFromSnapshot } = await loadTsModule("src/lib/randseed/staleTickGuard.ts");

  const manifest =
    typeof royalBlackjackGameServer.manifest === "function"
      ? await royalBlackjackGameServer.manifest()
      : royalBlackjackGameServer.manifest;
  assert.equal(manifest.playerViewMode, "private", "manifest enforces private player views");
  assert.equal(manifest.guardedHumanActionsVersion, 2, "manifest opts into Guard V2");
  assert.ok(Array.isArray(manifest.guardedHumanActions), "manifest declares guardedHumanActions");
  assert.ok(manifest.guardedHumanActions.includes("join_seat"), "join_seat is guarded");
  assert.ok(manifest.guardedHumanActions.includes("place_bets"), "place_bets is guarded");
  assert.ok(manifest.guardedHumanActions.includes("raise"), "raise is guarded");
  assert.ok(manifest.guardedHumanActions.includes("fold"), "fold is guarded");
  if (gameplay) {
    assert.equal(gameplay.checkManifest(manifest), true, "served manifest matches randseed.gameplay.json");
  }

  const players = ["p1", "p2"];
  const baseWallMs = 1_760_000_000_000;
  let state = (
    await royalBlackjackGameServer.init({
      matchId: "m-clock-1",
      gameId: "royal-holdem",
      matchSeq: 1,
      players,
      options: {
        randomSeed: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
      },
    })
  ).state;
  state = (await royalBlackjackGameServer.onPlayerJoin("p1", state, players)).state;
  const join2 = await royalBlackjackGameServer.onPlayerJoin("p2", state, players);
  state = join2.state;

  // Reject missing actionGuard without mutating state.
  const badRes = await royalBlackjackGameServer.tick(
    {
      tick: 1,
      elapsedSeconds: 0.5,
      serverTimeMs: baseWallMs,
      inputs: [{ playerId: "p1", actionId: "bad-sit", data: { action: "join_seat", tableId: "table_1", seatIndex: 0 } }],
      commands: [],
    },
    state,
    players,
  );
  assert.equal(badRes.actionResults?.[0]?.status, "rejected", "missing guard is rejected");
  assert.equal(badRes.actionResults?.[0]?.code, "ACTION_PRECONDITION_FAILED", "missing guard uses ACTION_PRECONDITION_FAILED");
  assert.equal(badRes.state.seats[0].playerId, null, "rejected guarded action does not mutate seat");
  state = badRes.state;

  // Helper to capture real client-side guarded payloads and validate against Gameplay Profile evidence.
  const captureAction = (view, playerId, actionPayload, currentState) => {
    const snap = {
      type: "snapshot",
      scope: { gameId: "royal-holdem", environment: "test", versionId: "1.2.0" },
      matchId: currentState.matchId,
      matchSeq: currentState.matchSeq,
      tick: 1,
      state: view,
      broadcasts: [],
      gameResult: { over: false },
    };
    const attached = attachFreshActionGuardFromSnapshot(snap, playerId, actionPayload);
    assert.equal(attached.ok, true, `client attaches fresh guard for ${actionPayload.action}`);
    const expectedGuard = computeActionGuardFromNormalizedState(currentState, playerId, actionPayload);
    assert.equal(attached.actionGuard, expectedGuard, `client and server guards match for ${actionPayload.action}`);
    if (gameplay) {
      assert.equal(
        gameplay.checkAction(actionPayload.action, attached.payload, expectedGuard),
        true,
        `gameplay profile accepts ${actionPayload.action}`,
      );
    }
    return attached.payload;
  };

  // Capture room-level & pre-seat actions.
  const viewsBeforeSit = badRes.playerViews;
  captureAction(viewsBeforeSit.p1, "p1", { action: "load_wallet" }, state);
  captureAction(viewsBeforeSit.p1, "p1", { action: "sync_profile", name: "P1" }, state);
  captureAction(viewsBeforeSit.p1, "p1", { action: "buy_coins", itemId: "pack_small" }, state);
  captureAction(viewsBeforeSit.p1, "p1", { action: "claim_refill", tableId: "table_1" }, state);
  captureAction(viewsBeforeSit.p1, "p1", { action: "record_visit", tableId: "table_1" }, state);
  captureAction(viewsBeforeSit.p1, "p1", { action: "ready_next", tableId: "table_1" }, state);
  captureAction(viewsBeforeSit.p1, "p1", { action: "unlock_table_balance", tableId: "table_1" }, state);

  // Create a private custom table so host + table_buy_in + verify_table_code guards are all exercised.
  const privTableId = "table_priv_clock";
  const createPayload = captureAction(
    viewsBeforeSit.p1,
    "p1",
    {
      action: "create_table",
      tableId: privTableId,
      liquidity: 500,
      settings: { name: "Private Clock", mode: "regular", minBet: 10, maxBet: 100, maxSeats: 5, tableCode: "1234" },
    },
    state,
  );
  const sitP1 = captureAction(viewsBeforeSit.p1, "p1", { action: "join_seat", tableId: "table_1", seatIndex: 0 }, state);
  const sitP2 = captureAction(viewsBeforeSit.p2, "p2", { action: "join_seat", tableId: "table_1", seatIndex: 1 }, state);

  const sitRes = await royalBlackjackGameServer.tick(
    {
      tick: 2,
      elapsedSeconds: 1.0,
      serverTimeMs: baseWallMs + 500,
      inputs: [
        { playerId: "p1", actionId: "create-priv", data: createPayload },
        { playerId: "p1", actionId: "sit-1", data: sitP1 },
        { playerId: "p2", actionId: "sit-2", data: sitP2 },
      ],
      commands: [],
    },
    state,
    players,
  );
  state = sitRes.state;
  const viewsSeated = sitRes.playerViews;

  // Capture private-table, host, leave_seat, tip_player, and deal/betting actions.
  captureAction(viewsSeated.p2, "p2", { action: "verify_table_code", tableId: privTableId, tableCode: "1234" }, state);
  captureAction(viewsSeated.p1, "p1", { action: "table_buy_in", tableId: privTableId, amount: 50 }, state);
  captureAction(viewsSeated.p1, "p1", { action: "update_table_settings", tableId: privTableId, settings: {} }, state);
  captureAction(viewsSeated.p1, "p1", { action: "deposit_liquidity", tableId: privTableId, amount: 50 }, state);
  captureAction(viewsSeated.p1, "p1", { action: "withdraw_liquidity", tableId: privTableId, amount: 50 }, state);
  captureAction(viewsSeated.p1, "p1", { action: "pause_table", tableId: privTableId }, state);
  captureAction(viewsSeated.p1, "p1", { action: "resume_table", tableId: privTableId }, state);
  captureAction(viewsSeated.p1, "p1", { action: "close_table", tableId: privTableId }, state);
  captureAction(viewsSeated.p1, "p1", { action: "leave_seat", tableId: "table_1", seatIndex: 0 }, state);
  captureAction(viewsSeated.p1, "p1", { action: "tip_player", tableId: "table_1", toPlayerId: "p2", seatIndex: 1, amount: 5 }, state);
  captureAction(viewsSeated.p1, "p1", { action: "place_bet", tableId: "table_1", seatIndex: 0, amount: 10 }, state);
  captureAction(viewsSeated.p1, "p1", { action: "start_game", tableId: "table_1" }, state);
  const dealPayload = captureAction(
    viewsSeated.p1,
    "p1",
    { action: "place_bets", tableId: "table_1", seatIndices: [0], amount: 10 },
    state,
  );

  // Deal with valid Guard V2 token (ticks advanced without invalidating unchanged betting state).
  const dealRes = await royalBlackjackGameServer.tick(
    {
      tick: 5,
      elapsedSeconds: 2.5,
      serverTimeMs: baseWallMs + 2000,
      inputs: [{ playerId: "p1", actionId: "deal-1", data: dealPayload }],
      commands: [],
    },
    state,
    players,
  );
  state = dealRes.state;
  assert.equal(state.phase, "playing", "hand started via valid Guard V2 place_bets");

  // Capture all turn actions for the active player.
  const turnSeatIdx = state.currentTurnSeatIndex;
  const activePid = state.seats[turnSeatIdx].playerId;
  const activeView = dealRes.playerViews[activePid];
  for (const act of ["fold", "check", "call", "raise", "all_in", "hit", "stand", "double_down", "split", "buy_insurance"]) {
    const extra = act === "raise" ? { amount: (state.holdem?.currentBet || 10) + (state.holdem?.minRaise || 10) } : {};
    captureAction(activeView, activePid, { action: act, tableId: "table_1", seatIndex: turnSeatIdx, ...extra }, state);
  }

  // Test Guard V2 wall-clock timeout BEFORE queued input:
  // Advance ctx.serverTimeMs past turnDeadlineMs while keeping elapsedSeconds tiny (room woke from sleep),
  // and submit a previously valid `call` in the SAME tick -> timeout MUST run first and reject the late action!
  const staleCallPayload = captureAction(
    activeView,
    activePid,
    { action: "call", tableId: "table_1", seatIndex: turnSeatIdx },
    state,
  );
  const expiredWallMs = (state.turnDeadlineMs ?? baseWallMs + 35_000) + 1_000;
  const wallTimedOut = await royalBlackjackGameServer.tick(
    {
      tick: 6,
      elapsedSeconds: 3.0,
      serverTimeMs: expiredWallMs,
      inputs: [{ playerId: activePid, actionId: "late-call-after-sleep", data: staleCallPayload }],
      commands: [],
    },
    state,
    players,
  );
  assert.equal(
    wallTimedOut.actionResults?.[0]?.status,
    "rejected",
    "late action submitted on expired wall deadline tick is rejected",
  );
  assert.equal(
    wallTimedOut.actionResults?.[0]?.code,
    "ACTION_PRECONDITION_FAILED",
    "expired turn invalidates stale actionGuard before input evaluation",
  );
  assert.ok(
    wallTimedOut.state.phase !== "playing" || wallTimedOut.state.currentTurnSeatIndex !== turnSeatIdx,
    "wall-clock timeout advances stalled turn before late input",
  );
}
