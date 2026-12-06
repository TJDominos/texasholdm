import { PlatformDataError } from "../serverSdk/core";
import {
  PLAYER_STANDINGS_COLLECTION,
  ROYAL_BLACKJACK_GAME_DATA_SCHEMA,
  doesGameDataSupportDailyClaimField,
  ensureBlackjackGameDataSchema,
  isGameDataDisabled,
  randseedPlatformClient,
  syncPlatformPlayerProfilesIntoState,
  type BlackjackDurablePlayerStanding,
} from "./platformSync";
import {
  DEFAULT_GAME_COINS,
  isPrivateBankrollRegularTable,
  sanitizeDailyClaimDay,
  type ArchivedRoundPayload,
  type RoomRoundSummary,
  type RoyalBlackjackRoomState,
} from "./types";

export {
  PLAYER_STANDINGS_COLLECTION,
  ROYAL_BLACKJACK_GAME_DATA_SCHEMA,
  ensureBlackjackGameDataSchema,
  randseedPlatformClient,
  syncPlatformPlayerProfilesIntoState,
  type BlackjackDurablePlayerStanding,
};

interface DurableAccountSnapshot {
  walletCoins: number;
  liquidWalletCoins: number;
  activeMatchId?: string;
  netProfit: number;
  handsPlayed: number;
  handsWon: number;
  blackjacks: number;
  lastDailyClaimDay?: string;
  revision: number;
  updatedAtMs: number;
}

const inMemoryPlayerAccountLedger = new Map<string, DurableAccountSnapshot>();
let persistedPrimaryRoundHistory: RoomRoundSummary[] = [];
let persistedRecentSettledRounds: ArchivedRoundPayload[] = [];

export function getPersistedPrimaryRoundHistory(): RoomRoundSummary[] {
  return persistedPrimaryRoundHistory;
}

export function getPersistedRecentSettledRounds(): ArchivedRoundPayload[] {
  return persistedRecentSettledRounds;
}

export function computePlayerTotalAccountCoinsInRoom(
  state: RoyalBlackjackRoomState,
  playerId: string
): number {
  const liquid =
    typeof state.walletCoins?.[playerId] === "number"
      ? state.walletCoins[playerId]
      : typeof state.balances?.[playerId] === "number"
      ? state.balances[playerId]
      : DEFAULT_GAME_COINS;

  let locked = 0;
  if (state.mode === "regular" && state.phase === "betting" && Array.isArray(state.seats)) {
    for (const s of state.seats) {
      if (s && s.playerId === playerId && s.hand) {
        locked +=
          (Number(s.hand.bet) || 0) +
          (Number(s.hand.sideBets?.pair) || 0) +
          (Number(s.hand.sideBets?.twentyOnePlusThree) || 0);
      }
    }
  }

  if (state.customTables && typeof state.customTables === "object") {
    for (const ct of Object.values(state.customTables)) {
      if (!ct || ct.status === "closed") continue;
      if (isPrivateBankrollRegularTable(ct)) {
        const stack = Number(ct.balances?.[playerId]) || 0;
        if (stack > 0) locked += stack;
      }
      if (ct.mode === "regular" && ct.phase === "betting" && Array.isArray(ct.seats)) {
        for (const s of ct.seats) {
          if (s && s.playerId === playerId && s.hand) {
            locked +=
              (Number(s.hand.bet) || 0) +
              (Number(s.hand.sideBets?.pair) || 0) +
              (Number(s.hand.sideBets?.twentyOnePlusThree) || 0);
          }
        }
      }
      if (ct.houseId === playerId && ct.liquidity > 0) {
        const unbackedBase = Math.max(0, ct.initialLiquidity - (ct.stakedFromWallet || 0));
        locked += Math.max(0, ct.liquidity - unbackedBase);
      }
      if (
        ct.mode === "tournament" &&
        ct.roundsPlayed === 0 &&
        ct.prizePoolCoins > 0 &&
        ct.balances &&
        typeof ct.balances[playerId] === "number"
      ) {
        locked += Number(ct.tournament?.ticketPrice) || 0;
      }
    }
  }

  return Math.max(0, Math.round(liquid + locked));
}

export function getSynchronousDurableWallet(
  playerId: string,
  currentMatchId?: string
): { walletCoins: number; found: boolean; lastDailyClaimDay?: string } {
  const cleanId = (playerId || "").trim();
  if (!cleanId || cleanId.startsWith("bot_")) {
    return { walletCoins: DEFAULT_GAME_COINS, found: false };
  }
  const local = inMemoryPlayerAccountLedger.get(cleanId);
  if (
    !local ||
    typeof local.walletCoins !== "number" ||
    !Number.isFinite(local.walletCoins) ||
    local.walletCoins < 0
  ) {
    return { walletCoins: DEFAULT_GAME_COINS, found: false };
  }
  const resolvedCoins =
    currentMatchId &&
    local.activeMatchId === currentMatchId &&
    typeof local.liquidWalletCoins === "number" &&
    local.liquidWalletCoins >= 0
      ? local.liquidWalletCoins
      : local.walletCoins;
  return {
    walletCoins: resolvedCoins,
    found: true,
    lastDailyClaimDay: sanitizeDailyClaimDay(local.lastDailyClaimDay),
  };
}

export async function loadDurablePlayerWallet(
  playerId: string,
  currentMatchId?: string
): Promise<{ walletCoins: number; found: boolean; lastDailyClaimDay?: string }> {
  const cleanId = (playerId || "").trim();
  if (!cleanId || cleanId.startsWith("bot_")) {
    return { walletCoins: DEFAULT_GAME_COINS, found: false };
  }

  let bestSnap = inMemoryPlayerAccountLedger.get(cleanId) || null;

  if (!isGameDataDisabled()) {
    try {
      const schemaOk = await Promise.race<boolean>([
        ensureBlackjackGameDataSchema(),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 800)),
      ]);
      if (schemaOk) {
        const remoteRec = await Promise.race([
          randseedPlatformClient.data.get<BlackjackDurablePlayerStanding>(
            PLAYER_STANDINGS_COLLECTION,
            cleanId
          ),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 800)),
        ]);
        if (
          remoteRec &&
          !remoteRec.deleted &&
          remoteRec.value &&
          typeof remoteRec.value.walletCoins === "number" &&
          Number.isFinite(remoteRec.value.walletCoins) &&
          remoteRec.value.walletCoins >= 0
        ) {
          const remoteUpdated = Number(remoteRec.value.updatedAtMs) || 0;
          const remoteClaimDay = sanitizeDailyClaimDay(remoteRec.value.lastDailyClaimDay);
          const localClaimDay = sanitizeDailyClaimDay(bestSnap?.lastDailyClaimDay);
          const mergedClaimDay =
            remoteClaimDay && localClaimDay
              ? remoteClaimDay >= localClaimDay
                ? remoteClaimDay
                : localClaimDay
              : remoteClaimDay || localClaimDay;

          if (!bestSnap || remoteUpdated >= (bestSnap.updatedAtMs || 0)) {
            bestSnap = {
              walletCoins: Math.round(remoteRec.value.walletCoins),
              liquidWalletCoins: Math.round(remoteRec.value.walletCoins),
              activeMatchId: bestSnap?.activeMatchId,
              netProfit: Math.round(Number(remoteRec.value.netProfit) || 0),
              handsPlayed: Math.round(Number(remoteRec.value.handsPlayed) || 0),
              handsWon: Math.round(Number(remoteRec.value.handsWon) || 0),
              blackjacks: Math.round(Number(remoteRec.value.blackjacks) || 0),
              ...(mergedClaimDay ? { lastDailyClaimDay: mergedClaimDay } : {}),
              revision: typeof remoteRec.revision === "number" ? remoteRec.revision : 0,
              updatedAtMs: remoteUpdated || Date.now(),
            };
            inMemoryPlayerAccountLedger.set(cleanId, bestSnap);
          } else if (mergedClaimDay && bestSnap.lastDailyClaimDay !== mergedClaimDay) {
            bestSnap.lastDailyClaimDay = mergedClaimDay;
            inMemoryPlayerAccountLedger.set(cleanId, bestSnap);
          }
        }
      }
    } catch {
      // Fall back to in-memory room ledger
    }
  }

  if (
    bestSnap &&
    typeof bestSnap.walletCoins === "number" &&
    Number.isFinite(bestSnap.walletCoins) &&
    bestSnap.walletCoins >= 0
  ) {
    const resolvedCoins =
      currentMatchId &&
      bestSnap.activeMatchId === currentMatchId &&
      typeof bestSnap.liquidWalletCoins === "number" &&
      bestSnap.liquidWalletCoins >= 0
        ? bestSnap.liquidWalletCoins
        : bestSnap.walletCoins;
    return {
      walletCoins: resolvedCoins,
      found: true,
      lastDailyClaimDay: sanitizeDailyClaimDay(bestSnap.lastDailyClaimDay),
    };
  }

  return { walletCoins: DEFAULT_GAME_COINS, found: false };
}

async function syncStandingToPlatformDataAsync(
  playerId: string,
  snap: DurableAccountSnapshot
): Promise<void> {
  if (isGameDataDisabled()) return;
  try {
    const ok = await ensureBlackjackGameDataSchema();
    if (!ok) return;
    const cleanInt = (n: number) => {
      const v = Math.round(Number(n) || 0);
      return Object.is(v, -0) ? 0 : v;
    };
    const standingValue: BlackjackDurablePlayerStanding = {
      season: 1,
      netProfit: cleanInt(snap.netProfit),
      handsPlayed: cleanInt(snap.handsPlayed),
      handsWon: cleanInt(snap.handsWon),
      blackjacks: cleanInt(snap.blackjacks),
      walletCoins: Math.max(0, cleanInt(snap.walletCoins)),
      ...(doesGameDataSupportDailyClaimField()
        ? { lastDailyClaimDay: sanitizeDailyClaimDay(snap.lastDailyClaimDay) || "" }
        : {}),
      updatedAtMs: cleanInt(snap.updatedAtMs),
    };
    const idempotencyKey = `wb_${playerId.slice(0, 32)}_${snap.updatedAtMs}_${Math.random()
      .toString(36)
      .slice(2, 7)}`.replace(/[^A-Za-z0-9._:-]/g, "_");
    try {
      const receipt = await randseedPlatformClient.data.put<BlackjackDurablePlayerStanding>({
        idempotencyKey,
        collection: PLAYER_STANDINGS_COLLECTION,
        id: playerId,
        expectedRevision: snap.revision || 0,
        value: standingValue,
      });
      const newRev = receipt?.items?.[0]?.revision;
      if (typeof newRev === "number") {
        const cur = inMemoryPlayerAccountLedger.get(playerId);
        if (cur) cur.revision = newRev;
      }
    } catch (putErr) {
      if (putErr instanceof PlatformDataError && putErr.status === 409) {
        const latest = await randseedPlatformClient.data.get<BlackjackDurablePlayerStanding>(
          PLAYER_STANDINGS_COLLECTION,
          playerId
        );
        const latestRev = typeof latest?.revision === "number" ? latest.revision : 0;
        const retryReceipt = await randseedPlatformClient.data.put<BlackjackDurablePlayerStanding>({
          idempotencyKey: `${idempotencyKey}_r`,
          collection: PLAYER_STANDINGS_COLLECTION,
          id: playerId,
          expectedRevision: latestRev,
          value: standingValue,
        });
        const newRev = retryReceipt?.items?.[0]?.revision;
        if (typeof newRev === "number") {
          const cur = inMemoryPlayerAccountLedger.get(playerId);
          if (cur) cur.revision = newRev;
        }
      }
    }
  } catch {
    // Non-fatal background sync
  }
}

export function persistRoomWalletsToDurableStore(
  state: RoyalBlackjackRoomState,
  onlyPlayerIds?: string[]
): void {
  if (Array.isArray(state.roundHistory) && state.roundHistory.length > 0) {
    const seen = new Set<string>();
    const merged: RoomRoundSummary[] = [];
    for (const r of [...state.roundHistory, ...persistedPrimaryRoundHistory]) {
      if (!r || !r.roundId || seen.has(r.roundId)) continue;
      seen.add(r.roundId);
      merged.push(r);
    }
    persistedPrimaryRoundHistory = merged.slice(0, 50);
  }
  if (Array.isArray(state.matchSettledRounds) && state.matchSettledRounds.length > 0) {
    const seen = new Set<string>();
    const merged: ArchivedRoundPayload[] = [];
    for (const r of [...persistedRecentSettledRounds, ...state.matchSettledRounds]) {
      if (!r || !r.roundId || seen.has(r.roundId)) continue;
      seen.add(r.roundId);
      merged.push(r);
    }
    persistedRecentSettledRounds = merged.slice(-100);
  }

  const candidateIds =
    onlyPlayerIds && onlyPlayerIds.length > 0
      ? onlyPlayerIds
      : Array.from(
          new Set([
            ...(state.players || []),
            ...Object.keys(state.walletCoins || {}),
          ])
        );

  const nowMs = Date.now();
  for (const rawPid of candidateIds) {
    const pid = (rawPid || "").trim();
    if (!pid || pid.startsWith("bot_")) continue;
    if (typeof state.walletCoins?.[pid] !== "number") continue;

    const totalAccountCoins = computePlayerTotalAccountCoinsInRoom(state, pid);
    const liquidCoins = Math.max(0, Math.round(state.walletCoins[pid]));
    if (!Number.isFinite(totalAccountCoins) || totalAccountCoins < 0) continue;

    const prev = inMemoryPlayerAccountLedger.get(pid);
    const stateClaimDay = sanitizeDailyClaimDay(state.lastDailyClaimDayByPlayer?.[pid]);
    const prevClaimDay = sanitizeDailyClaimDay(prev?.lastDailyClaimDay);
    const mergedClaimDay =
      stateClaimDay && prevClaimDay
        ? stateClaimDay >= prevClaimDay
          ? stateClaimDay
          : prevClaimDay
        : stateClaimDay || prevClaimDay;

    let handsPlayed = 0;
    let handsWon = 0;
    let blackjacks = 0;
    const netProfit = totalAccountCoins - DEFAULT_GAME_COINS;
    for (const r of persistedRecentSettledRounds) {
      for (const sr of r.seatResults || []) {
        if (sr.userId !== pid) continue;
        handsPlayed += 1;
        const act = String(sr.action || "").toLowerCase();
        if (act.includes("won") || act.includes("blackjack") || (sr.net || 0) > 0) {
          handsWon += 1;
        }
        if (act.includes("blackjack")) {
          blackjacks += 1;
        }
      }
    }

    const walletChanged =
      !prev ||
      prev.walletCoins !== totalAccountCoins ||
      prev.liquidWalletCoins !== liquidCoins ||
      prev.activeMatchId !== state.matchId ||
      prev.handsPlayed !== handsPlayed ||
      (mergedClaimDay || "") !== (prevClaimDay || "");

    if (!walletChanged) continue;

    const nextSnap: DurableAccountSnapshot = {
      walletCoins: totalAccountCoins,
      liquidWalletCoins: liquidCoins,
      activeMatchId: state.matchId,
      netProfit,
      handsPlayed: Math.max(handsPlayed, prev?.handsPlayed || 0),
      handsWon: Math.max(handsWon, prev?.handsWon || 0),
      blackjacks: Math.max(blackjacks, prev?.blackjacks || 0),
      ...(mergedClaimDay ? { lastDailyClaimDay: mergedClaimDay } : {}),
      revision: prev?.revision || 0,
      updatedAtMs: nowMs,
    };
    inMemoryPlayerAccountLedger.set(pid, nextSnap);

    if (
      !prev ||
      prev.walletCoins !== totalAccountCoins ||
      prev.handsPlayed !== nextSnap.handsPlayed ||
      (mergedClaimDay || "") !== (prevClaimDay || "")
    ) {
      void syncStandingToPlatformDataAsync(pid, nextSnap);
    }
  }
}
