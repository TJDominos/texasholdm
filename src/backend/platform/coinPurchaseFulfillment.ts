import {
  deterministicTimestampMs,
  type PurchaseFeedbackEntry,
  type RoyalBlackjackRoomState,
} from "../room/types";
import { syncPlayerRegularBalanceAcrossTables, walletBlockReason } from "../room/walletAndPrivate";
import { getCoinPackByItemId, type CoinPackDef } from "./coinPackCatalog";

const MAX_FEEDBACK_PER_PLAYER = 16;
const MAX_FULFILLED_IDS = 128;

export function recordPurchaseFeedback(
  state: RoyalBlackjackRoomState,
  playerId: string,
  entry: PurchaseFeedbackEntry
): PurchaseFeedbackEntry {
  const map = (state.recentPurchaseFeedback ??= {});
  const prev = map[playerId] ?? [];
  const filtered = prev.filter((item) => item.requestId !== entry.requestId);
  map[playerId] = [entry, ...filtered].slice(0, MAX_FEEDBACK_PER_PLAYER);
  return entry;
}

export interface ParsedFulfillmentPayload {
  requestId: string;
  eventId?: string;
  playerId?: string;
  itemId?: string;
  transactionId?: string;
}

export function extractFulfillmentPayload(raw: unknown): ParsedFulfillmentPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const top = raw as Record<string, unknown>;
  const nested =
    top.data && typeof top.data === "object" && !Array.isArray(top.data)
      ? (top.data as Record<string, unknown>)
      : top.payload && typeof top.payload === "object" && !Array.isArray(top.payload)
      ? (top.payload as Record<string, unknown>)
      : null;

  const readStr = (keys: string[]): string | undefined => {
    for (const src of [top, nested]) {
      if (!src) continue;
      for (const k of keys) {
        const val = src[k];
        if (typeof val === "string" && val.trim().length > 0) {
          return val.trim();
        }
      }
    }
    return undefined;
  };

  const requestId = readStr(["requestId", "request_id", "orderId", "order_id"]);
  if (!requestId) return null;

  return {
    requestId,
    eventId: readStr(["eventId", "event_id"]),
    playerId: readStr(["playerId", "player_id", "userId", "user_id"]),
    itemId: readStr(["itemId", "item_id"]),
    transactionId: readStr(["transactionId", "transaction_id"]),
  };
}

export interface FulfillmentApplyResult {
  applied: boolean;
  duplicate?: boolean;
  code?: string;
  playerId?: string;
  feedback?: PurchaseFeedbackEntry;
  pack?: CoinPackDef;
}

function pruneFulfilledIds(map: Record<string, true>): void {
  const keys = Object.keys(map);
  if (keys.length <= MAX_FULFILLED_IDS) return;
  for (const key of keys.slice(0, keys.length - MAX_FULFILLED_IDS)) {
    delete map[key];
  }
}

/**
 * Authoritative purchase fulfillment handler (browser-safe & deterministic).
 * Credits Game Coins ONLY here (never on POSTED/PROCESSING), strictly from the
 * server-side catalog by itemId, and deduplicates by both requestId and eventId.
 */
export function applyAuthoritativePurchaseFulfillment(
  state: RoyalBlackjackRoomState,
  rawPayload: unknown,
  broadcasts: unknown[]
): FulfillmentApplyResult {
  const parsed = extractFulfillmentPayload(rawPayload);
  if (!parsed) return { applied: false, code: "INVALID_FULFILLMENT_PAYLOAD" };

  const fulfilled = (state.fulfilledPurchaseRequestIds ??= {});
  const eventKey = parsed.eventId ? `evt:${parsed.eventId}` : "";
  if (fulfilled[parsed.requestId] || (eventKey && fulfilled[eventKey])) {
    return { applied: false, duplicate: true };
  }

  const pending = state.pendingPurchases?.[parsed.requestId];
  const playerId = parsed.playerId || pending?.playerId || "";
  const itemId = parsed.itemId || pending?.itemId || "";
  if (!playerId || !itemId) {
    return { applied: false, code: "INVALID_FULFILLMENT_PAYLOAD" };
  }

  if (
    pending &&
    ((parsed.playerId && parsed.playerId !== pending.playerId) ||
      (parsed.itemId && parsed.itemId !== pending.itemId))
  ) {
    return { applied: false, code: "FULFILLMENT_MISMATCH" };
  }

  const pack = getCoinPackByItemId(itemId);
  if (!pack) {
    return { applied: false, code: "INVALID_ITEM_ID" };
  }

  const walletBlock = walletBlockReason(state, playerId);
  if (walletBlock) {
    return { applied: false, code: walletBlock, playerId };
  }

  const currentCoins = Math.max(
    0,
    Math.floor(state.walletCoins[playerId] ?? state.balances[playerId] ?? 0)
  );
  const nextCoins = Math.min(100_000_000, currentCoins + pack.coins);
  syncPlayerRegularBalanceAcrossTables(state, playerId, nextCoins);

  state.totalTokensIssued = (state.totalTokensIssued || 0) + pack.coins;
  state.totalTokensPurchased = (state.totalTokensPurchased || 0) + pack.coins;
  fulfilled[parsed.requestId] = true;
  if (eventKey) fulfilled[eventKey] = true;
  pruneFulfilledIds(fulfilled);

  if (
    state.pendingPurchases &&
    Object.prototype.hasOwnProperty.call(state.pendingPurchases, parsed.requestId)
  ) {
    delete state.pendingPurchases[parsed.requestId];
  }

  const feedback = recordPurchaseFeedback(state, playerId, {
    requestId: parsed.requestId,
    itemId: pack.itemId,
    packName: pack.name,
    status: "FULFILLED",
    coinsAdded: pack.coins,
    ...(parsed.transactionId ? { transactionId: parsed.transactionId } : {}),
    userMessage: `Added ${pack.coins.toLocaleString()} Game Coins to your wallet.`,
    retryable: false,
    timestamp: deterministicTimestampMs(state),
  });

  broadcasts.push({
    type: "player:coins_purchased",
    playerId,
    itemId: pack.itemId,
    coinsAdded: pack.coins,
    requestId: parsed.requestId,
  });

  return { applied: true, playerId, feedback, pack };
}
