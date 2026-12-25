import type { ArchiveHistoryEntry } from "@randseed/game-sdk";
import { getCoinPackByItemId, isValidPurchaseRequestId } from "@/backend/platform/coinPackCatalog";
import { isRandseedPlatformHosted } from "./randseed/env";

const SIM_WALLET_STORAGE_KEY = "rs_preview_sim_wallet_v1";
const SIM_ARCHIVE_STORAGE_KEY = "rs_preview_sim_archive_v1";
const SIM_DAILY_CLAIM_STORAGE_KEY = "rs_preview_sim_daily_claim_v1";

export function generateRandomHex(bytesLength = 32): string {
  const bytes = new Uint8Array(bytesLength);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function readPersistedSimWallet(): number | null {
  if (typeof window === "undefined" || !window.localStorage || isRandseedPlatformHosted()) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(SIM_WALLET_STORAGE_KEY);
    if (!raw) return null;
    const val = Number(raw);
    if (Number.isFinite(val) && val >= 0) {
      return Math.round(val);
    }
  } catch {
    // Ignore storage read errors in restricted iframes
  }
  return null;
}

export function writePersistedSimWallet(balance: number): void {
  if (typeof window === "undefined" || !window.localStorage || isRandseedPlatformHosted()) {
    return;
  }
  try {
    if (Number.isFinite(balance) && balance >= 0) {
      window.localStorage.setItem(SIM_WALLET_STORAGE_KEY, String(Math.round(balance)));
    }
  } catch {
    // Ignore storage write errors in restricted iframes
  }
}

export function readPersistedSimArchive(): ArchiveHistoryEntry[] {
  if (typeof window === "undefined" || !window.localStorage || isRandseedPlatformHosted()) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(SIM_ARCHIVE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as ArchiveHistoryEntry[];
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

export function writePersistedSimArchive(entries: ArchiveHistoryEntry[]): void {
  if (typeof window === "undefined" || !window.localStorage || isRandseedPlatformHosted()) {
    return;
  }
  try {
    window.localStorage.setItem(SIM_ARCHIVE_STORAGE_KEY, JSON.stringify(entries.slice(0, 100)));
  } catch {
    // Ignore storage write errors
  }
}

export function readPersistedDailyClaimAtMs(): number | null {
  if (typeof window === "undefined" || !window.localStorage || isRandseedPlatformHosted()) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(SIM_DAILY_CLAIM_STORAGE_KEY);
    if (!raw) return null;
    const val = Number(raw);
    if (Number.isSafeInteger(val) && val > 0) {
      return val;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function writePersistedDailyClaimAtMs(atMs: number): void {
  if (typeof window === "undefined" || !window.localStorage || isRandseedPlatformHosted()) {
    return;
  }
  try {
    if (Number.isSafeInteger(atMs) && atMs > 0) {
      window.localStorage.setItem(SIM_DAILY_CLAIM_STORAGE_KEY, String(atMs));
    }
  } catch {
    // Ignore storage write errors
  }
}

export function buildLocalSimPurchaseCommand(
  playerId: string,
  action: Record<string, unknown>
):
  | { ok: true; command: { type: string; data: Record<string, unknown> } }
  | { ok: false; code: string; error: string } {
  const reqId = typeof action.requestId === "string" ? action.requestId.trim() : "";
  const pack = getCoinPackByItemId(action.itemId);
  if (!isValidPurchaseRequestId(reqId)) {
    return { ok: false, code: "INVALID_REQUEST_ID", error: "Invalid purchase request ID." };
  }
  if (!pack) {
    return { ok: false, code: "INVALID_ITEM_ID", error: "Selected coin pack is invalid." };
  }
  return {
    ok: true,
    command: {
      type: "purchase.fulfilled",
      data: {
        requestId: reqId,
        eventId: `sim_evt_${reqId}`,
        playerId,
        itemId: pack.itemId,
        transactionId: `sim_tx_${reqId.slice(0, 8)}`,
      },
    },
  };
}
