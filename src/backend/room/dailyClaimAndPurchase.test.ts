import assert from "node:assert/strict";
import test from "node:test";
import {
  PlatformDataError,
  PlatformPurchaseError,
  type GameDataRecord,
  type GameDataWriteRequest,
  type InGamePurchaseRequest,
  type InGamePurchaseResponse,
} from "@randseed/server-sdk";
import type { PurchasePlatformClient } from "../platform/coinPurchaseService";
import { computeActionGuardFromNormalizedState } from "./actionGuardAll";
import { createHostedRoomServer } from "./durableLedger";
import type { BlackjackPlayerInput, RoyalBlackjackRoomState, WalletStanding } from "./types";

const alice = "player-alice";
const bob = "player-bob";
const REQ_1 = "11111111-1111-4111-8111-111111111111";
const REQ_2 = "22222222-2222-4222-8222-222222222222";
const REQ_3 = "33333333-3333-4333-8333-333333333333";
const REQ_4 = "44444444-4444-4444-8444-444444444444";

class MockWalletData {
  readonly rows = new Map<string, GameDataRecord<unknown>>();
  async registerSchema() {}
  async get<T>(collection: string, id: string): Promise<GameDataRecord<T> | null> {
    return structuredClone(this.rows.get(`${collection}:${id}`) ?? null) as GameDataRecord<T> | null;
  }
  async mutate<T>(request: GameDataWriteRequest<T>) {
    for (const m of request.mutations) {
      const rev = this.rows.get(`${m.collection}:${m.id}`)?.revision ?? 0;
      if (rev !== m.expectedRevision) throw new PlatformDataError(409, "DATA_REVISION_CONFLICT");
    }
    const items = request.mutations.map((m) => {
      if (m.op !== "put") throw new Error("unexpected op");
      const rec = { id: m.id, value: m.value, revision: m.expectedRevision + 1, deleted: false };
      this.rows.set(`${m.collection}:${m.id}`, structuredClone(rec));
      return { id: m.id, collection: m.collection, revision: rec.revision, deleted: false };
    });
    return { idempotencyKey: request.idempotencyKey, items };
  }
  standing(id: string): GameDataRecord<WalletStanding> | null {
    return structuredClone(this.rows.get(`playerStandings:${id}`) ?? null) as GameDataRecord<WalletStanding> | null;
  }
}

class MockPayments implements PurchasePlatformClient {
  readonly calls: InGamePurchaseRequest[] = [];
  readonly sent: Array<{ playerId: string; message: unknown }> = [];
  handler: (input: InGamePurchaseRequest) => Promise<InGamePurchaseResponse> = async (input) => ({
    requestId: input.requestId,
    status: "POSTED",
    transactionId: "tx-default",
  });
  async purchase(input: InGamePurchaseRequest): Promise<InGamePurchaseResponse> {
    this.calls.push(structuredClone(input));
    return this.handler(input);
  }
  async send(playerId: string, message: unknown) {
    this.sent.push({ playerId, message: structuredClone(message) });
    return { success: true, delivered: true };
  }
}

function guardedInput(
  state: RoyalBlackjackRoomState,
  playerId: string,
  actionId: string,
  data: BlackjackPlayerInput,
  timestamp?: number
) {
  const actionGuard = computeActionGuardFromNormalizedState(state, playerId, data as Record<string, unknown>);
  assert.ok(actionGuard, `expected valid guard for ${data.action}`);
  return {
    playerId,
    actionId,
    ...(timestamp !== undefined ? { timestamp } : {}),
    data: { ...data, actionGuard },
  };
}

async function setupLoadedRoom(data: MockWalletData, payments: MockPayments, players = [alice, bob]) {
  const server = createHostedRoomServer(data, payments);
  const init = await server.init({
    matchId: "match-daily-buy",
    gameId: "royal-holdem",
    players,
    matchSeq: 1,
    options: { seed: 42 },
  });
  let state = init.state;
  for (const pid of players) {
    state = (await server.onPlayerJoin(pid, state, players)).state;
  }
  const load = await server.tick(
    {
      tick: 1,
      elapsedSeconds: 0.5,
      inputs: players.map((pid) => guardedInput(state, pid, `load-${pid}`, { action: "load_wallet" })),
    },
    state,
    players
  );
  return { server, state: load.state, players };
}

test("hosted daily claim enforces rolling 24h cooldown on ctx.serverTimeMs, idempotency, and non-extending rejection", async () => {
  const data = new MockWalletData();
  const payments = new MockPayments();
  const { server, state: initial, players } = await setupLoadedRoom(data, payments);
  const DAY_MS = 24 * 60 * 60 * 1000;

  // 1. Missing ctx.serverTimeMs rejects even if input.timestamp is present (never trusts unverified input.timestamp)
  const noTime = await server.tick(
    {
      tick: 2,
      elapsedSeconds: 1,
      inputs: [guardedInput(initial, alice, "claim-no-time", { action: "claim_refill" }, Date.UTC(2026, 11, 24, 15, 50, 0))],
    },
    initial,
    players
  );
  assert.deepEqual(noTime.actionResults, [{ actionId: "claim-no-time", status: "rejected", code: "DAILY_CLAIM_TIME_UNAVAILABLE" }]);
  assert.equal(noTime.state.walletCoins[alice], 1000);
  assert.equal(noTime.state.lastDailyClaimAtMsByPlayer?.[alice], undefined);

  // 2. First claim at 23:50 UTC+8 (15:50 UTC) succeeds, credits +1000, persists atomically, projects serverTimeMs & nextEligibleAtMs
  const t0 = Date.UTC(2026, 11, 24, 15, 50, 0);
  const first = await server.tick(
    {
      tick: 3,
      elapsedSeconds: 1.5,
      serverTimeMs: t0,
      inputs: [guardedInput(noTime.state, alice, "claim-1", { action: "claim_refill" })],
    },
    noTime.state,
    players
  );
  assert.deepEqual(first.actionResults, [{ actionId: "claim-1", status: "applied" }]);
  assert.equal(first.state.walletCoins[alice], 2000);
  assert.equal(first.state.lastDailyClaimAtMsByPlayer?.[alice], t0);
  const standing = data.standing(alice);
  assert.equal(standing?.value.walletCoins, 2000);
  assert.equal(standing?.value.lastDailyClaimAtMs, t0);

  const alicePriv = (first.playerViews?.[alice] as any)?.self?.privateState;
  assert.equal(alicePriv?.serverTimeMs, t0);
  assert.equal(alicePriv?.nextDailyClaimAtMs, t0 + DAY_MS);
  assert.equal(alicePriv?.dailyClaim?.serverTimeMs, t0);
  assert.equal(alicePriv?.dailyClaim?.nextEligibleAtMs, t0 + DAY_MS);
  assert.equal(alicePriv?.dailyClaim?.result?.status, "applied");
  assert.equal(alicePriv?.dailyClaim?.result?.reqId, "claim-1");

  // 3. Re-submitting the SAME actionId ("claim-1") returns original applied outcome idempotently without re-crediting
  const replay = await server.tick(
    {
      tick: 4,
      elapsedSeconds: 2,
      serverTimeMs: t0 + 10_000,
      inputs: [guardedInput(first.state, alice, "claim-1", { action: "claim_refill" })],
    },
    first.state,
    players
  );
  assert.deepEqual(replay.actionResults, [{ actionId: "claim-1", status: "applied" }]);
  assert.equal(replay.state.walletCoins[alice], 2000);
  assert.equal(replay.state.lastDailyClaimAtMsByPlayer?.[alice], t0);

  // 4. New actionId at t0 + 24h - 1ms (even across midnight!) is rejected and does NOT extend cooldown
  const almostReady = await server.tick(
    {
      tick: 5,
      elapsedSeconds: 3,
      serverTimeMs: t0 + DAY_MS - 1,
      inputs: [guardedInput(replay.state, alice, "claim-early", { action: "claim_refill" })],
    },
    replay.state,
    players
  );
  assert.deepEqual(almostReady.actionResults, [{ actionId: "claim-early", status: "rejected", code: "DAILY_ALREADY_CLAIMED" }]);
  assert.equal(almostReady.state.walletCoins[alice], 2000);
  assert.equal(almostReady.state.lastDailyClaimAtMsByPlayer?.[alice], t0, "Rejection must not extend cooldown");
  const earlyPriv = (almostReady.playerViews?.[alice] as any)?.self?.privateState;
  assert.equal(earlyPriv?.dailyClaim?.nextEligibleAtMs, t0 + DAY_MS);
  assert.equal(earlyPriv?.dailyClaim?.result?.code, "DAILY_ALREADY_CLAIMED");

  // 5. Exact 24 hours later (t0 + 86_400_000 ms) succeeds and advances rolling cooldown
  const nextWindow = await server.tick(
    {
      tick: 6,
      elapsedSeconds: 4,
      serverTimeMs: t0 + DAY_MS,
      inputs: [guardedInput(almostReady.state, alice, "claim-2", { action: "claim_refill" })],
    },
    almostReady.state,
    players
  );
  assert.deepEqual(nextWindow.actionResults, [{ actionId: "claim-2", status: "applied" }]);
  assert.equal(nextWindow.state.walletCoins[alice], 3000);
  assert.equal(nextWindow.state.lastDailyClaimAtMsByPlayer?.[alice], t0 + DAY_MS);
  assert.equal(data.standing(alice)?.value.lastDailyClaimAtMs, t0 + DAY_MS);
  const nextPriv = (nextWindow.playerViews?.[alice] as any)?.self?.privateState;
  assert.equal(nextPriv?.dailyClaim?.nextEligibleAtMs, t0 + 2 * DAY_MS);
});

test("hosted coin purchase never credits on POSTED/PROCESSING and credits once idempotently on purchase.fulfilled", async () => {
  const data = new MockWalletData();
  const payments = new MockPayments();
  const { server, state: initial, players } = await setupLoadedRoom(data, payments);

  // 1. POSTED must NOT credit Coins, only record pending + private feedback for Alice (not Bob).
  const buyRes = await server.tick(
    {
      tick: 2,
      elapsedSeconds: 1,
      inputs: [
        guardedInput(initial, alice, "buy-1", {
          action: "buy_coins",
          itemId: "coins_pack_5",
          requestId: REQ_1,
        }),
      ],
    },
    initial,
    players
  );
  assert.deepEqual(buyRes.actionResults, [{ actionId: "buy-1", status: "applied" }]);
  assert.equal(payments.calls.length, 1);
  assert.equal(payments.calls[0].amountAtomic, "50000000"); // server-authoritative $5 / 50 GCoin
  assert.equal(payments.calls[0].itemId, "coins_pack_5");
  assert.equal(buyRes.state.walletCoins[alice], 1000, "POSTED must not credit Coins");

  const alicePriv = (buyRes.playerViews?.[alice] as Record<string, any>)?.self?.privateState;
  const bobPriv = (buyRes.playerViews?.[bob] as Record<string, any>)?.self?.privateState;
  assert.equal(alicePriv?.recentPurchaseFeedback?.[0]?.status, "POSTED");
  assert.equal(alicePriv?.recentPurchaseFeedback?.[0]?.requestId, REQ_1);
  assert.deepEqual(bobPriv?.recentPurchaseFeedback, [], "Purchase feedback must stay private");

  // 2. Authoritative fulfillment command arrives via onCommand + tick -> credits +50,000 and persists.
  const cmdQueued = await server.onCommand!(
    {
      type: "purchase.fulfilled",
      data: {
        requestId: REQ_1,
        eventId: "evt-fulfill-1",
        playerId: alice,
        itemId: "coins_pack_5",
        transactionId: "tx-default",
      },
    },
    buyRes.state,
    players
  );
  const fulfilledTick = await server.tick(
    { tick: 3, elapsedSeconds: 2, inputs: [] },
    cmdQueued.state,
    players
  );
  assert.equal(fulfilledTick.state.walletCoins[alice], 51_000);
  assert.equal(data.standing(alice)?.value.walletCoins, 51_000);
  const aliceFulfilledPriv = (fulfilledTick.playerViews?.[alice] as Record<string, any>)?.self?.privateState;
  assert.equal(aliceFulfilledPriv?.recentPurchaseFeedback?.[0]?.status, "FULFILLED");
  assert.equal(aliceFulfilledPriv?.recentPurchaseFeedback?.[0]?.coinsAdded, 50_000);

  // 3. Replaying the same fulfillment command (same requestId or eventId) is idempotent.
  const replayCmd = await server.onCommand!(
    {
      type: "purchase.fulfilled",
      data: { requestId: REQ_1, eventId: "evt-fulfill-1", playerId: alice, itemId: "coins_pack_5" },
    },
    fulfilledTick.state,
    players
  );
  const replayTick = await server.tick(
    { tick: 4, elapsedSeconds: 3, inputs: [] },
    replayCmd.state,
    players
  );
  assert.equal(replayTick.state.walletCoins[alice], 51_000);
  assert.equal(data.standing(alice)?.value.walletCoins, 51_000);
});

test("hosted coin purchase handles DECLINED_NO_DEBIT, PlatformPurchaseError, invalid itemId, and unloaded-wallet fulfillment", async () => {
  const data = new MockWalletData();
  const payments = new MockPayments();
  const { server, state: initial, players } = await setupLoadedRoom(data, payments, [alice]);

  // Invalid itemId rejected before hitting payments platform.
  const badItem = await server.tick(
    {
      tick: 2,
      elapsedSeconds: 1,
      inputs: [
        guardedInput(initial, alice, "buy-bad-item", {
          action: "buy_coins",
          itemId: "coins_pack_999",
          requestId: REQ_2,
        }),
      ],
    },
    initial,
    players
  );
  assert.deepEqual(badItem.actionResults, [{ actionId: "buy-bad-item", status: "rejected", code: "INVALID_ITEM_ID" }]);
  assert.equal(payments.calls.length, 0);

  // DECLINED_NO_DEBIT returns normalized code and does not credit Coins.
  payments.handler = async (input) => ({
    requestId: input.requestId,
    status: "DECLINED_NO_DEBIT",
    code: "INSUFFICIENT_BALANCE",
  });
  const declined = await server.tick(
    {
      tick: 3,
      elapsedSeconds: 2,
      inputs: [
        guardedInput(badItem.state, alice, "buy-declined", {
          action: "buy_coins",
          itemId: "coins_pack_1",
          requestId: REQ_2,
        }),
      ],
    },
    badItem.state,
    players
  );
  assert.deepEqual(declined.actionResults, [{ actionId: "buy-declined", status: "rejected", code: "INSUFFICIENT_BALANCE" }]);
  assert.equal(declined.state.walletCoins[alice], 1000);

  // PlatformPurchaseError (503 retryable) records retryable feedback and rejects cleanly.
  payments.handler = async () => {
    throw new PlatformPurchaseError(503, "CREATOR_API_UNAVAILABLE");
  };
  const errTick = await server.tick(
    {
      tick: 4,
      elapsedSeconds: 3,
      inputs: [
        guardedInput(declined.state, alice, "buy-err", {
          action: "buy_coins",
          itemId: "coins_pack_1",
          requestId: REQ_3,
        }),
      ],
    },
    declined.state,
    players
  );
  assert.deepEqual(errTick.actionResults, [{ actionId: "buy-err", status: "rejected", code: "CREATOR_API_UNAVAILABLE" }]);
  const errPriv = (errTick.playerViews?.[alice] as Record<string, any>)?.self?.privateState;
  assert.equal(errPriv?.recentPurchaseFeedback?.[0]?.retryable, true);

  // Mismatched playerId on Alice's pending REQ_3 is rejected (cannot credit Bob).
  const mismatchTick = await server.tick(
    {
      tick: 5,
      elapsedSeconds: 4,
      inputs: [],
      commands: [
        {
          type: "purchase.fulfilled",
          data: { requestId: REQ_3, eventId: "evt-mismatch", playerId: bob, itemId: "coins_pack_1" },
        },
      ],
    },
    errTick.state,
    players
  );
  assert.equal(mismatchTick.state.walletCoins[bob], 1000);
  assert.equal(data.standing(bob), null);

  // Fulfillment for a player (bob) whose wallet has not yet been loaded in the room pre-loads and commits cleanly.
  const fulfillBob = await server.tick(
    {
      tick: 6,
      elapsedSeconds: 5,
      inputs: [],
      commands: [
        {
          type: "purchase.fulfilled",
          data: { requestId: REQ_4, eventId: "evt-bob-1", playerId: bob, itemId: "coins_pack_1" },
        },
      ],
    },
    mismatchTick.state,
    players
  );
  assert.equal(fulfillBob.state.walletCoins[bob], 11_000);
  assert.equal(data.standing(bob)?.value.walletCoins, 11_000);
});
