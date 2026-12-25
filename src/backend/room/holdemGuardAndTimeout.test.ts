import test from "node:test";
import assert from "node:assert/strict";
import { royalBlackjackGameServer } from "./roomServer";
import {
  ACTION_PRECONDITION_FAILED_CODE,
  computeActionGuardFromNormalizedState,
} from "./actionGuard";
import { DEFAULT_PLAYER_LAG_DISCONNECT_WAIT_SEC, type RoyalBlackjackRoomState } from "./types";

const clone = <T>(val: T): T => JSON.parse(JSON.stringify(val));

function runTick(
  state: RoyalBlackjackRoomState,
  tickNum: number,
  players: string[],
  inputs: Array<{ playerId: string; actionId: string; data: Record<string, unknown> }>,
  opts?: { elapsedSeconds?: number; serverTimeMs?: number }
) {
  return royalBlackjackGameServer.tick(
    {
      tick: tickNum,
      elapsedSeconds: opts?.elapsedSeconds ?? tickNum,
      serverTimeMs: opts?.serverTimeMs,
      inputs: inputs as any,
      commands: [],
    },
    state,
    players
  );
}

async function setupSeatedPlayingHand(seed: number, serverTimeMs?: number) {
  const players = ["p_alice", "p_bob"];
  const initRes = await royalBlackjackGameServer.init({
    matchId: `match_guard_timeout_${seed}`,
    gameId: "royal-blackjack-test",
    matchSeq: 1,
    players,
    options: { seed },
  });
  let state = initRes.state;
  for (const pid of players) {
    state = (await royalBlackjackGameServer.onPlayerJoin(pid, state, players)).state;
  }

  const sit0 = computeActionGuardFromNormalizedState(state, "p_alice", {
    action: "join_seat",
    tableId: "table_1",
    seatIndex: 0,
  });
  const sit1 = computeActionGuardFromNormalizedState(state, "p_bob", {
    action: "join_seat",
    tableId: "table_1",
    seatIndex: 1,
  });
  let res = await runTick(
    state,
    1,
    players,
    [
      { playerId: "p_alice", actionId: "sit_a", data: { action: "join_seat", tableId: "table_1", seatIndex: 0, playerName: "Alice", actionGuard: sit0 } },
      { playerId: "p_bob", actionId: "sit_b", data: { action: "join_seat", tableId: "table_1", seatIndex: 1, playerName: "Bob", actionGuard: sit1 } },
    ],
    { elapsedSeconds: 1, serverTimeMs }
  );
  state = res.state;
  assert.equal(res.actionResults?.[0]?.status, "applied");
  assert.equal(res.actionResults?.[1]?.status, "applied");

  const dealGuard = computeActionGuardFromNormalizedState(state, "p_alice", {
    action: "place_bets",
    tableId: "table_1",
    seatIndices: [0],
  });
  res = await runTick(
    state,
    2,
    players,
    [
      { playerId: "p_alice", actionId: "deal_1", data: { action: "place_bets", tableId: "table_1", seatIndices: [0], amount: 10, actionGuard: dealGuard } },
    ],
    { elapsedSeconds: 2, serverTimeMs: serverTimeMs !== undefined ? serverTimeMs + 1000 : undefined }
  );
  state = res.state;
  assert.equal(res.actionResults?.[0]?.status, "applied");
  assert.equal(state.phase, "playing");

  const turnSeatIdx = state.currentTurnSeatIndex;
  assert.ok(turnSeatIdx !== null && turnSeatIdx >= 0);
  const actorId = state.seats[turnSeatIdx].playerId!;
  assert.ok(actorId === "p_alice" || actorId === "p_bob");
  return { state, players, turnSeatIdx, actorId };
}

test("pre-input elapsedSeconds turn timeout rejects late queued betting input with ACTION_PRECONDITION_FAILED", async () => {
  const { state, players, turnSeatIdx, actorId } = await setupSeatedPlayingHand(501);
  const turnGuard = computeActionGuardFromNormalizedState(state, actorId, {
    action: "call",
    tableId: "table_1",
    seatIndex: turnSeatIdx,
  });
  assert.ok(turnGuard);
  const potBefore = state.holdem!.pot;
  const actorBalBefore = state.balances[actorId];

  // Jump past actionTimeLimitSec + lagGrace while actor submits a late call on the exact expiry tick
  const expiredElapsed = 2 + state.actionTimeLimitSec + DEFAULT_PLAYER_LAG_DISCONNECT_WAIT_SEC + 1;
  const res = await runTick(
    state,
    3,
    players,
    [
      {
        playerId: actorId,
        actionId: "late_call_elapsed",
        data: { action: "call", tableId: "table_1", seatIndex: turnSeatIdx, actionGuard: turnGuard },
      },
    ],
    { elapsedSeconds: expiredElapsed }
  );

  assert.equal(res.actionResults?.[0]?.status, "rejected");
  assert.equal(res.actionResults?.[0]?.code, ACTION_PRECONDITION_FAILED_CODE);
  assert.equal(res.state.balances[actorId], actorBalBefore, "Timed-out player must not spend chips on late call");
  assert.equal(res.state.holdem?.pot, potBefore, "Pot must not grow from rejected late call");
});

test("pre-input serverTimeMs wall-clock timeout expires turn and unready betting seat even with tiny elapsedSeconds delta", async () => {
  const t0 = 1_760_000_000_000;
  const { state, players, turnSeatIdx, actorId } = await setupSeatedPlayingHand(502, t0);
  assert.ok(typeof state.turnDeadlineMs === "number" && state.turnDeadlineMs > t0);

  const turnGuard = computeActionGuardFromNormalizedState(state, actorId, {
    action: "call",
    tableId: "table_1",
    seatIndex: turnSeatIdx,
  });
  assert.ok(turnGuard);
  const actorBalBefore = state.balances[actorId];

  // Simulate waking from idle sleep: elapsedSeconds barely moved (+0.5s), but wall-clock jumped past turn timeout
  const wallExpiredMs = (state.turnDeadlineMs ?? t0) + 2000;
  const turnRes = await runTick(
    state,
    3,
    players,
    [
      {
        playerId: actorId,
        actionId: "late_call_wall",
        data: { action: "call", tableId: "table_1", seatIndex: turnSeatIdx, actionGuard: turnGuard },
      },
    ],
    { elapsedSeconds: 2.5, serverTimeMs: wallExpiredMs }
  );
  assert.equal(turnRes.actionResults?.[0]?.status, "rejected");
  assert.equal(turnRes.actionResults?.[0]?.code, ACTION_PRECONDITION_FAILED_CODE);
  assert.equal(turnRes.state.balances[actorId], actorBalBefore);

  // Now verify betting-seat timeout via wall-clock serverTimeMs removes unready seat before late place_bets
  const initRes = await royalBlackjackGameServer.init({
    matchId: "match_bet_wall_timeout",
    gameId: "royal-blackjack-test",
    matchSeq: 1,
    players: ["p_slow"],
    options: { seed: 503 },
  });
  let betState = (await royalBlackjackGameServer.onPlayerJoin("p_slow", initRes.state, ["p_slow"])).state;
  const sitGuard = computeActionGuardFromNormalizedState(betState, "p_slow", {
    action: "join_seat",
    tableId: "table_1",
    seatIndex: 0,
  });
  const sitRes = await runTick(
    betState,
    1,
    ["p_slow"],
    [{ playerId: "p_slow", actionId: "sit_slow", data: { action: "join_seat", tableId: "table_1", seatIndex: 0, playerName: "Slow", actionGuard: sitGuard } }],
    { elapsedSeconds: 1, serverTimeMs: t0 }
  );
  betState = sitRes.state;
  assert.ok(typeof betState.seats[0].betDeadlineMs === "number");
  const dealGuard = computeActionGuardFromNormalizedState(betState, "p_slow", {
    action: "place_bets",
    tableId: "table_1",
    seatIndices: [0],
  });
  assert.ok(dealGuard);

  const expiredBetWallMs = (betState.seats[0].betDeadlineMs ?? t0) + 2000;
  const dealRes = await runTick(
    betState,
    2,
    ["p_slow"],
    [{ playerId: "p_slow", actionId: "late_deal_wall", data: { action: "place_bets", tableId: "table_1", seatIndices: [0], amount: 10, actionGuard: dealGuard } }],
    { elapsedSeconds: 1.5, serverTimeMs: expiredBetWallMs }
  );
  assert.equal(dealRes.actionResults?.[0]?.status, "rejected");
  assert.equal(dealRes.actionResults?.[0]?.code, ACTION_PRECONDITION_FAILED_CODE);
  assert.equal(dealRes.state.seats[0].playerId, null, "Expired unready seat must be cleared before late place_bets");
  assert.equal(dealRes.state.phase, "betting");
});

test("host stakes change invalidates prior join_seat and place_bets guards with zero mutation", async () => {
  const players = ["p_host", "p_guest"];
  const initRes = await royalBlackjackGameServer.init({
    matchId: "match_stakes_guard",
    gameId: "royal-blackjack-test",
    matchSeq: 1,
    players,
    options: { seed: 504 },
  });
  let state = initRes.state;
  for (const pid of players) {
    state = (await royalBlackjackGameServer.onPlayerJoin(pid, state, players)).state;
  }

  // Host creates a custom regular table so host owns it and can update stakes
  const tableId = "table_stakes_custom";
  const createPayload = {
    action: "create_table" as const,
    tableId,
    liquidity: 0,
    playerName: "Host",
    settings: {
      name: "Stakes Guard Table",
      mode: "regular" as const,
      minBet: 10,
      maxBet: 200,
      seatsCount: 5,
      currency: "Gcoin",
      isPrivate: false,
    },
  };
  const createGuard = computeActionGuardFromNormalizedState(state, "p_host", createPayload);
  let res = await runTick(state, 1, players, [
    { playerId: "p_host", actionId: "create_custom", data: { ...createPayload, actionGuard: createGuard } },
  ]);
  state = res.state;
  assert.equal(res.actionResults?.[0]?.status, "applied");

  const hostSitGuard = computeActionGuardFromNormalizedState(state, "p_host", {
    action: "join_seat",
    tableId,
    seatIndex: 0,
  });
  res = await runTick(state, 2, players, [
    { playerId: "p_host", actionId: "sit_host", data: { action: "join_seat", tableId, seatIndex: 0, playerName: "Host", actionGuard: hostSitGuard } },
  ]);
  state = res.state;
  assert.equal(res.actionResults?.[0]?.status, "applied");

  // Capture guards BEFORE stakes change
  const oldGuestSitGuard = computeActionGuardFromNormalizedState(state, "p_guest", {
    action: "join_seat",
    tableId,
    seatIndex: 1,
  });
  const oldDealGuard = computeActionGuardFromNormalizedState(state, "p_host", {
    action: "place_bets",
    tableId,
    seatIndices: [0],
  });
  assert.ok(oldGuestSitGuard && oldDealGuard);
  assert.match(oldGuestSitGuard, /:mb10$/);
  assert.match(oldDealGuard, /:mb10:/);

  // Host raises minBet from 10 to 50
  const updateGuard = computeActionGuardFromNormalizedState(state, "p_host", {
    action: "update_table_settings",
    tableId,
  });
  res = await runTick(state, 3, players, [
    {
      playerId: "p_host",
      actionId: "raise_stakes",
      data: {
        action: "update_table_settings",
        tableId,
        settings: { minBet: 50, maxBet: 500 },
        actionGuard: updateGuard,
      },
    },
  ]);
  state = res.state;
  assert.equal(res.actionResults?.[0]?.status, "applied");
  assert.equal(state.customTables?.[tableId]?.minBet, 50);

  // Both old sit guard and old deal guard MUST now be rejected with zero mutation
  const snapshotBefore = clone(state);
  res = await runTick(state, 4, players, [
    { playerId: "p_guest", actionId: "stale_sit_stakes", data: { action: "join_seat", tableId, seatIndex: 1, playerName: "Guest", actionGuard: oldGuestSitGuard } },
    { playerId: "p_host", actionId: "stale_deal_stakes", data: { action: "place_bets", tableId, seatIndices: [0], amount: 10, actionGuard: oldDealGuard } },
  ]);
  assert.equal(res.actionResults?.[0]?.status, "rejected");
  assert.equal(res.actionResults?.[0]?.code, ACTION_PRECONDITION_FAILED_CODE);
  assert.equal(res.actionResults?.[1]?.status, "rejected");
  assert.equal(res.actionResults?.[1]?.code, ACTION_PRECONDITION_FAILED_CODE);
  assert.deepEqual(res.state.customTables?.[tableId]?.seats, snapshotBefore.customTables?.[tableId]?.seats);
  assert.equal(res.state.customTables?.[tableId]?.phase, "betting");
});

test("strict human raise validation rejects invalid, under-min, and over-stack raises without mutating chips or pot", async () => {
  const { state: initialState, players, turnSeatIdx, actorId } = await setupSeatedPlayingHand(505);
  let state = initialState;
  const h = state.holdem!;
  const myStreetBet = state.seats[turnSeatIdx]?.hand?.streetBet ?? 0;
  const myBal = state.balances[actorId] ?? 0;
  const maxStreetBet = myStreetBet + myBal;
  const minRaiseTarget = h.currentBet + Math.max(h.minRaise, state.minBet);

  const getRaiseGuard = (s: RoyalBlackjackRoomState) =>
    computeActionGuardFromNormalizedState(s, actorId, {
      action: "raise",
      tableId: "table_1",
      seatIndex: turnSeatIdx,
    });

  // 1. Negative / non-finite / under-minRaise -> INVALID_RAISE_AMOUNT, zero chip/pot mutation
  for (const [idx, badAmount] of [[-10, "neg"], [0, "zero"], [minRaiseTarget - 1, "under_min"]].entries()) {
    const before = clone(state);
    const res = await runTick(state, 10 + idx, players, [
      {
        playerId: actorId,
        actionId: `bad_raise_${badAmount[1]}`,
        data: { action: "raise", tableId: "table_1", seatIndex: turnSeatIdx, amount: badAmount[0], actionGuard: getRaiseGuard(state) },
      },
    ]);
    assert.equal(res.actionResults?.[0]?.status, "rejected");
    assert.equal(res.actionResults?.[0]?.code, "INVALID_RAISE_AMOUNT");
    assert.equal(res.state.balances[actorId], before.balances[actorId]);
    assert.equal(res.state.holdem?.pot, before.holdem?.pot);
    state = res.state;
  }

  // 2. Over-stack raise -> INSUFFICIENT_FUNDS, zero chip/pot mutation
  const beforeOver = clone(state);
  let res = await runTick(state, 20, players, [
    {
      playerId: actorId,
      actionId: "over_stack_raise",
      data: { action: "raise", tableId: "table_1", seatIndex: turnSeatIdx, amount: maxStreetBet + 100, actionGuard: getRaiseGuard(state) },
    },
  ]);
  assert.equal(res.actionResults?.[0]?.status, "rejected");
  assert.equal(res.actionResults?.[0]?.code, "INSUFFICIENT_FUNDS");
  assert.equal(res.state.balances[actorId], beforeOver.balances[actorId]);
  assert.equal(res.state.holdem?.pot, beforeOver.holdem?.pot);
  state = res.state;

  // 3. Valid min-raise succeeds and advances turn/pot cleanly
  const potBefore = state.holdem!.pot;
  res = await runTick(state, 21, players, [
    {
      playerId: actorId,
      actionId: "valid_min_raise",
      data: { action: "raise", tableId: "table_1", seatIndex: turnSeatIdx, amount: minRaiseTarget, actionGuard: getRaiseGuard(state) },
    },
  ]);
  assert.equal(res.actionResults?.[0]?.status, "applied");
  assert.equal(res.state.holdem?.currentBet, minRaiseTarget);
  assert.equal(res.state.holdem?.pot, potBefore + (minRaiseTarget - myStreetBet));
});
