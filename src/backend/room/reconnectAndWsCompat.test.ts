import test from "node:test";
import assert from "node:assert/strict";
import { ensureWebSocketUrlCompat } from "../../lib/randseed/wsCompat";
import { royalBlackjackGameServer } from "./roomServer";
import { computeActionGuardFromNormalizedState } from "./actionGuard";
import { mapAllRoomTablesFromSnapshot, unwrapOnlineRoomState } from "../../store/game/snapshotMapper";

test("wsCompat installs non-enumerable URL.prototype.startsWith and normalizes WebSocket args", () => {
  const originalWindow = (globalThis as any).window;
  const fakeWin: Record<string, any> = {};
  (globalThis as any).window = fakeWin;

  try {
    // 1. Non-configurable writable data property (must assign directly, not defineProperty configurable:true)
    let capturedWritable: unknown[] = [];
    class WritableWS {
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSING = 2;
      static CLOSED = 3;
      constructor(...args: unknown[]) {
        capturedWritable = args;
      }
    }
    Object.defineProperty(fakeWin, "WebSocket", {
      value: WritableWS,
      writable: true,
      configurable: false,
      enumerable: true,
    });

    ensureWebSocketUrlCompat();

    const desc = Object.getOwnPropertyDescriptor(URL.prototype, "startsWith");
    assert.ok(desc, "URL.prototype.startsWith should be defined");
    assert.equal(desc.enumerable, false, "URL.prototype.startsWith must be non-enumerable");

    const wsUrl = new URL("wss://preview.example.com/ws/room/table_1");
    assert.equal((wsUrl as any).startsWith("wss://"), true);
    assert.equal((wsUrl as any).startsWith("http://"), false);

    new fakeWin.WebSocket(wsUrl, undefined);
    assert.deepEqual(capturedWritable, ["wss://preview.example.com/ws/room/table_1"]);

    new fakeWin.WebSocket(wsUrl, "randseed-v1");
    assert.deepEqual(capturedWritable, ["wss://preview.example.com/ws/room/table_1", "randseed-v1"]);

    // 2. Locked non-configurable read-only getter proxy invoking url.startsWith(...)
    const lockedWin: Record<string, any> = {};
    (globalThis as any).window = lockedWin;
    let proxySeenUrl: unknown = null;
    class LockedProxyWS {
      constructor(url: any) {
        assert.equal(url.startsWith("wss://"), true);
        proxySeenUrl = url;
      }
    }
    Object.defineProperty(lockedWin, "WebSocket", {
      get() {
        return LockedProxyWS;
      },
      configurable: false,
      enumerable: true,
    });

    ensureWebSocketUrlCompat();
    new lockedWin.WebSocket(wsUrl);
    assert.equal(proxySeenUrl, wsUrl);
  } finally {
    if (originalWindow === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = originalWindow;
    }
  }
});

test("offline disconnect & page-refresh reconnect restores active hand, private hole cards, and live turn actions", async () => {
  const playerId = "player_reconnect_test";
  const initRes = await royalBlackjackGameServer.init({
    matchId: "match_reconnect_1",
    gameId: "royal-blackjack-test",
    matchSeq: 1,
    players: [playerId],
    options: { seed: 42, disconnectGraceSec: 10, actionTimeLimitSec: 20 },
  });

  let state = initRes.state;
  const joinRes = await royalBlackjackGameServer.onPlayerJoin(playerId, state, [playerId]);
  state = joinRes.state;

  const joinView = (joinRes.playerViews as Record<string, any>)[playerId];
  const initialTable = mapAllRoomTablesFromSnapshot(unwrapOnlineRoomState(joinView), {})["table_1"];
  const sitGuard = initialTable.actionGuards?.joinSeatBySeat?.["0"];
  assert.ok(sitGuard, "Initial snapshot must include join_seat actionGuard for seat 0");

  // Sit down at seat 0
  let tickRes = await royalBlackjackGameServer.tick(
    {
      tick: 1,
      elapsedSeconds: 1,
      inputs: [
        {
          playerId,
          actionId: "a_join",
          data: {
            action: "join_seat",
            tableId: "table_1",
            seatIndex: 0,
            playerName: "Alice",
            actionGuard: sitGuard,
          } as any,
        },
      ],
      commands: [],
    },
    state,
    [playerId]
  );
  state = tickRes.state;
  assert.equal(tickRes.actionResults?.[0]?.status, "applied");

  const seatedView = (tickRes.playerViews as Record<string, any>)[playerId];
  const seatedTable = mapAllRoomTablesFromSnapshot(unwrapOnlineRoomState(seatedView), {})["table_1"];
  const dealGuard = seatedTable.actionGuards?.placeBets;
  assert.ok(dealGuard, "Seated snapshot must include place_bets actionGuard");

  // Deal / place_bets
  tickRes = await royalBlackjackGameServer.tick(
    {
      tick: 2,
      elapsedSeconds: 2,
      inputs: [
        {
          playerId,
          actionId: "a_start",
          data: {
            action: "place_bets",
            tableId: "table_1",
            seatIndices: [0],
            amount: 10,
            actionGuard: dealGuard,
          } as any,
        },
      ],
      commands: [],
    },
    state,
    [playerId]
  );
  state = tickRes.state;
  assert.equal(tickRes.actionResults?.[0]?.status, "applied");
  assert.equal(state.phase, "playing");
  assert.equal(state.seats[0].playerId, playerId);
  assert.equal(state.seats[0].hand?.cards.length, 2);

  // Advance ticks until it is player's turn (in case bot acts first preflop)
  let t = 3;
  for (let i = 0; i < 12; i++) {
    const activeSeat = state.seats[state.currentTurnSeatIndex];
    if (activeSeat?.playerId === playerId) break;
    tickRes = await royalBlackjackGameServer.tick(
      { tick: t, elapsedSeconds: t, inputs: [], commands: [] },
      state,
      [playerId]
    );
    state = tickRes.state;
    t += 1;
  }
  assert.equal(state.phase, "playing", "Hand should still be playing");
  assert.equal(
    state.seats[state.currentTurnSeatIndex]?.playerId,
    playerId,
    "Should reach human player's active turn"
  );

  // Simulate page refresh / network drop (onPlayerLeave)
  const leaveRes = await royalBlackjackGameServer.onPlayerLeave(playerId, state, []);
  state = leaveRes.state;
  assert.ok(
    state.disconnectedAtElapsedSec?.[playerId] !== undefined,
    "Disconnected timestamp must be tracked"
  );

  // Advance 4 seconds (within 10s grace window) — hand & seat must remain intact
  tickRes = await royalBlackjackGameServer.tick(
    { tick: t, elapsedSeconds: t + 4, inputs: [], commands: [] },
    state,
    []
  );
  state = tickRes.state;
  assert.equal(state.phase, "playing");
  assert.equal(state.seats[0].playerId, playerId);
  assert.equal(state.seats[0].hand?.status, "playing");

  // Simulate page reload / reconnect even if host runtime omits playerId from raw players param
  const rejoinRes = await royalBlackjackGameServer.onPlayerJoin(playerId, state, []);
  state = rejoinRes.state;
  assert.equal(state.disconnectedAtElapsedSec?.[playerId], undefined, "Disconnect mark must clear");
  assert.ok(state.players.includes(playerId), "Player must be restored in roster");

  const myView = (rejoinRes.playerViews as Record<string, any>)[playerId];
  assert.ok(myView, "Reconnecting player must receive private playerView immediately on join");
  const unwrapped = unwrapOnlineRoomState(myView);
  const mappedTables = mapAllRoomTablesFromSnapshot(unwrapped, {});
  const resumedTable = mappedTables["table_1"];
  assert.equal(resumedTable.status, "playing");
  assert.equal(resumedTable.currentTurnIndex, 0);
  assert.equal(resumedTable.seats[0].userId, playerId);
  assert.equal(resumedTable.seats[0].hand?.cards.length, 2);
  assert.equal(
    resumedTable.seats[0].hand?.cards.every((c) => !c.isHidden),
    true,
    "Reconnecting player's own hole cards must be unmasked"
  );

  // Perform a live Hold'em action right after reconnecting using a guard derived synchronously from the reconnected snapshot
  const toCall = Math.max(0, (state.holdem?.currentBet || 0) - (state.seats[0].hand?.streetBet || 0));
  const actionType = toCall > 0 ? "call" : "check";
  const turnAction = { action: actionType, tableId: "table_1", seatIndex: 0 };
  const turnGuard = computeActionGuardFromNormalizedState(unwrapped, playerId, turnAction);
  assert.ok(turnGuard, `Reconnected snapshot must synchronously generate a valid turn guard for ${actionType}`);
  const actRes = await royalBlackjackGameServer.tick(
    {
      tick: t + 1,
      elapsedSeconds: t + 5,
      inputs: [
        {
          playerId,
          actionId: "a_resume_act",
          data: { ...turnAction, actionGuard: turnGuard } as any,
        },
      ],
      commands: [],
    },
    state,
    [playerId]
  );
  assert.equal(
    actRes.actionResults?.[0]?.status,
    "applied",
    `Post-reconnect action (${actionType}) must apply cleanly`
  );
});
