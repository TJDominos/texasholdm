import test from "node:test";
import assert from "node:assert/strict";
import { DAILY_CLAIM_COOLDOWN_MS } from "../backend/platform/coinPackCatalog";
import {
  createDailyClaimClockAnchor,
  formatDailyClaimCountdown,
  getRemainingDailyClaimMs,
  isDailyClaimCoolingDown,
} from "./dailyClaimCountdown";

test("daily claim countdown anchors to serverTimeMs delta and counts down via performance.now()", () => {
  const serverNow = Date.UTC(2026, 11, 25, 15, 50, 0); // e.g., 23:50 UTC+8
  const nextEligible = serverNow + DAILY_CLAIM_COOLDOWN_MS; // exact +24h rolling window

  const anchor = createDailyClaimClockAnchor(
    { serverTimeMs: serverNow, nextEligibleAtMs: nextEligible },
    1_000
  );
  assert.ok(anchor);
  assert.equal(getRemainingDailyClaimMs(anchor, 1_000), DAILY_CLAIM_COOLDOWN_MS);
  assert.equal(formatDailyClaimCountdown(getRemainingDailyClaimMs(anchor, 1_000)), "24:00:00");
  assert.equal(isDailyClaimCoolingDown(anchor, 1_000), true);

  // 10 seconds later on monotonic clock -> 23:59:50 (never collapses to 10 minutes before midnight!)
  const after10s = getRemainingDailyClaimMs(anchor, 11_000);
  assert.equal(after10s, DAILY_CLAIM_COOLDOWN_MS - 10_000);
  assert.equal(formatDailyClaimCountdown(after10s), "23:59:50");

  // 1ms before expiry -> still cooling down and displays 00:00:01
  const beforeEnd = getRemainingDailyClaimMs(anchor, 1_000 + DAILY_CLAIM_COOLDOWN_MS - 1);
  assert.equal(beforeEnd, 1);
  assert.equal(formatDailyClaimCountdown(beforeEnd), "00:00:01");
  assert.equal(isDailyClaimCoolingDown(anchor, 1_000 + DAILY_CLAIM_COOLDOWN_MS - 1), true);

  // Exact expiry -> 0ms and 00:00:00 (eligible for server confirmation)
  const atEnd = getRemainingDailyClaimMs(anchor, 1_000 + DAILY_CLAIM_COOLDOWN_MS);
  assert.equal(atEnd, 0);
  assert.equal(formatDailyClaimCountdown(atEnd), "00:00:00");
  assert.equal(isDailyClaimCoolingDown(anchor, 1_000 + DAILY_CLAIM_COOLDOWN_MS), false);
});

test("re-anchoring on page resume adopts fresh authoritative serverTimeMs without clock drift", () => {
  const claimedAt = Date.UTC(2026, 11, 25, 10, 0, 0);
  const nextEligible = claimedAt + DAILY_CLAIM_COOLDOWN_MS;

  // After background sleep (perfNow jumped only a bit, serverTimeMs jumped 23h59m)
  const resumedServerNow = nextEligible - 60_000;
  const resumedAnchor = createDailyClaimClockAnchor(
    { serverTimeMs: resumedServerNow, nextEligibleAtMs: nextEligible },
    50_000
  );
  assert.ok(resumedAnchor);
  assert.equal(formatDailyClaimCountdown(getRemainingDailyClaimMs(resumedAnchor, 50_000)), "00:01:00");

  // Missing serverTimeMs or nextEligibleAtMs returns null anchor (no local clock guesswork)
  assert.equal(createDailyClaimClockAnchor({ serverTimeMs: null, nextEligibleAtMs: nextEligible }, 100), null);
  assert.equal(createDailyClaimClockAnchor({ serverTimeMs: resumedServerNow, nextEligibleAtMs: null }, 100), null);
});
