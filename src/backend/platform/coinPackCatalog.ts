export const COINS_PER_USD = 10_000;
export const GCOIN_PER_USD = 10;
export const GCOIN_ATOMIC_SCALE = 1_000_000;
export const DAILY_FREE_CLAIM_COINS = 1_000;

export interface CoinPackDef {
  usd: number;
  gcoin: number;
  amountAtomic: string;
  coins: number;
  itemId: string;
  name: string;
  tag: string;
}

export const COIN_PACK_CATALOG: Record<number, CoinPackDef> = {
  1: {
    usd: 1,
    gcoin: 10,
    amountAtomic: "10000000",
    coins: 10_000,
    itemId: "coins_pack_1",
    name: "Starter Pack - 10,000 Coins",
    tag: "Starter",
  },
  5: {
    usd: 5,
    gcoin: 50,
    amountAtomic: "50000000",
    coins: 50_000,
    itemId: "coins_pack_5",
    name: "Popular Pack - 50,000 Coins",
    tag: "Popular",
  },
  10: {
    usd: 10,
    gcoin: 100,
    amountAtomic: "100000000",
    coins: 100_000,
    itemId: "coins_pack_10",
    name: "Pro Pack - 100,000 Coins",
    tag: "Pro",
  },
  50: {
    usd: 50,
    gcoin: 500,
    amountAtomic: "500000000",
    coins: 500_000,
    itemId: "coins_pack_50",
    name: "VIP Pack - 500,000 Coins",
    tag: "VIP",
  },
};

export const COIN_PACK_LIST: readonly CoinPackDef[] = [
  COIN_PACK_CATALOG[1],
  COIN_PACK_CATALOG[5],
  COIN_PACK_CATALOG[10],
  COIN_PACK_CATALOG[50],
];

const PACK_BY_ITEM_ID: Record<string, CoinPackDef> = Object.fromEntries(
  COIN_PACK_LIST.map((pack) => [pack.itemId, pack])
);

export function getCoinPackByItemId(itemId: unknown): CoinPackDef | null {
  if (typeof itemId !== "string") return null;
  const trimmed = itemId.trim();
  return Object.prototype.hasOwnProperty.call(PACK_BY_ITEM_ID, trimmed)
    ? PACK_BY_ITEM_ID[trimmed]
    : null;
}

export function getCoinPackByUsd(usd: unknown): CoinPackDef | null {
  const num = Number(usd);
  if (!Number.isFinite(num)) return null;
  return Object.prototype.hasOwnProperty.call(COIN_PACK_CATALOG, num)
    ? COIN_PACK_CATALOG[num]
    : null;
}

const UUID_REQUEST_ID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidPurchaseRequestId(value: unknown): value is string {
  return typeof value === "string" && UUID_REQUEST_ID_REGEX.test(value.trim());
}

export const PURCHASE_FULFILLMENT_COMMAND_TYPES = new Set<string>([
  "purchase.fulfilled",
  "purchase_fulfilled",
  "payment.fulfilled",
  "payment_fulfilled",
  "in_game_purchase.fulfilled",
  "fulfill_purchase",
]);

export function isPurchaseFulfillmentCommand(cmdType: unknown, cmdData: unknown): boolean {
  if (typeof cmdType === "string" && PURCHASE_FULFILLMENT_COMMAND_TYPES.has(cmdType.trim())) {
    return true;
  }
  if (cmdData && typeof cmdData === "object" && !Array.isArray(cmdData)) {
    const rec = cmdData as Record<string, unknown>;
    const nestedType =
      typeof rec.type === "string"
        ? rec.type.trim()
        : typeof rec.action === "string"
        ? rec.action.trim()
        : "";
    if (nestedType && PURCHASE_FULFILLMENT_COMMAND_TYPES.has(nestedType)) {
      return true;
    }
  }
  return false;
}

const DAY_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ONE_DAY_MS = 86_400_000;

export function isAuthoritativeEpochMs(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value < Date.UTC(10000, 0, 1)
  );
}

/**
 * Resolves the authoritative YYYY-MM-DD claim day from a host-supplied UTC epoch
 * timestamp. Allows a valid client local calendar day within +/- 1 day of UTC
 * today so local midnight resets align with user expectations without allowing
 * future/past spoofing.
 */
export function normalizeClaimDayKey(rawClaimDay: unknown, authoritativeTimeMs: number): string {
  const utcToday = new Date(authoritativeTimeMs).toISOString().slice(0, 10);
  if (typeof rawClaimDay !== "string") return utcToday;
  const candidate = rawClaimDay.trim();
  if (!DAY_KEY_REGEX.test(candidate)) return utcToday;

  const [y, m, d] = candidate.split("-").map(Number);
  const candidateUtcMs = Date.UTC(y, m - 1, d);
  if (!Number.isFinite(candidateUtcMs)) return utcToday;
  if (new Date(candidateUtcMs).toISOString().slice(0, 10) !== candidate) return utcToday;

  const [uy, um, ud] = utcToday.split("-").map(Number);
  const utcTodayMs = Date.UTC(uy, um - 1, ud);
  if (Math.abs(candidateUtcMs - utcTodayMs) <= ONE_DAY_MS) {
    return candidate;
  }
  return utcToday;
}
