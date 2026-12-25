import { isAuthoritativeEpochMs } from "../backend/platform/coinPackCatalog";

export interface DailyClaimOutcomeInfo {
  reqId?: string;
  status: "applied" | "rejected";
  code?: string;
  atMs?: number;
  nextEligibleAtMs?: number | null;
}

export interface DailyClaimServerClockSnapshot {
  serverTimeMs: number | null;
  nextEligibleAtMs: number | null;
}

export interface DailyClaimClockAnchor {
  serverTimeMs: number;
  nextEligibleAtMs: number;
  syncedAtPerfMs: number;
  deadlinePerfMs: number;
}

export function readMonotonicNowMs(): number {
  if (typeof globalThis.performance !== "undefined" && typeof globalThis.performance.now === "function") {
    return globalThis.performance.now();
  }
  return 0;
}

/**
 * Anchors the server-provided (nextEligibleAtMs - serverTimeMs) delta onto the
 * browser's monotonic `performance.now()` clock so local device clock/timezone
 * changes never affect the displayed countdown.
 */
export function createDailyClaimClockAnchor(
  snapshot: DailyClaimServerClockSnapshot,
  perfNowMs: number
): DailyClaimClockAnchor | null {
  if (
    !isAuthoritativeEpochMs(snapshot.serverTimeMs) ||
    !isAuthoritativeEpochMs(snapshot.nextEligibleAtMs) ||
    !Number.isFinite(perfNowMs)
  ) {
    return null;
  }
  const remainingAtSyncMs = Math.max(0, snapshot.nextEligibleAtMs - snapshot.serverTimeMs);
  return {
    serverTimeMs: snapshot.serverTimeMs,
    nextEligibleAtMs: snapshot.nextEligibleAtMs,
    syncedAtPerfMs: perfNowMs,
    deadlinePerfMs: perfNowMs + remainingAtSyncMs,
  };
}

export function getRemainingDailyClaimMs(
  anchor: DailyClaimClockAnchor | null,
  perfNowMs: number
): number {
  if (!anchor || !Number.isFinite(perfNowMs)) return 0;
  return Math.max(0, Math.ceil(anchor.deadlinePerfMs - perfNowMs));
}

export function isDailyClaimCoolingDown(
  anchor: DailyClaimClockAnchor | null,
  perfNowMs: number
): boolean {
  return getRemainingDailyClaimMs(anchor, perfNowMs) > 0;
}

/**
 * Formats remaining cooldown milliseconds as HH:MM:SS.
 * Rounds up to the nearest second so 1..999ms remaining still renders 00:00:01
 * and only displays 00:00:00 once the full 24-hour window has elapsed.
 */
export function formatDailyClaimCountdown(remainingMs: number): string {
  const safeMs = Number.isFinite(remainingMs) && remainingMs > 0 ? remainingMs : 0;
  const totalSec = Math.ceil(safeMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
