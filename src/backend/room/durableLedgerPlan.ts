import { createHash } from "node:crypto";
import {
  PlatformDataError,
  SdkProtocolError,
  type GameDataPutMutation,
  type GameDataSchema,
  type TickContext,
  type TickResult,
} from "@randseed/server-sdk";
import { recordRoomActionOutcome } from "./roomServer";
import {
  DEFAULT_GAME_COINS,
  computeRoomJoinable,
  deterministicTimestampMs,
  isPrivateBankrollRegularTable,
  sanitizeDailyClaimDay,
  type BlackjackHostCommand,
  type BlackjackPlayerInput,
  type RoyalBlackjackRoomState,
  type TableExecutionTarget,
  type WalletAccount,
  type WalletStanding,
} from "./types";
import { sanitizeDailyClaimAtMs } from "../platform/coinPackCatalog";
import { buildCachedRoomPlayerViews, syncPlayerRegularBalanceAcrossTables } from "./walletAndPrivate";

export const STANDINGS = "playerStandings";
export const COMMITS = "walletCommits";
export const MAX_WALLETS_IN_BATCH = 24; // The 25th mutation records the atomic wallet commit in Game Data.

export const standingsSchema: GameDataSchema = {
  version: 4,
  fields: {
    season: "number",
    netProfit: "number",
    handsPlayed: "number",
    handsWon: "number",
    blackjacks: "number",
    walletCoins: "number",
    lastDailyClaimDay: "string",
    lastDailyClaimAtMs: "number",
    updatedAtMs: "number",
    reservedByMatch: "string",
  },
  indexes: ["netProfit", "handsWon", "updatedAtMs"],
  compoundIndexes: [["season", "netProfit"]],
};

export const commitsSchema: GameDataSchema = {
  version: 1,
  fields: { operationId: "string" },
};

export type Step = TickContext<BlackjackPlayerInput, BlackjackHostCommand>;
export type State = RoyalBlackjackRoomState;
export type Transition = { state: State; playerViews?: Record<string, unknown> };
export type WalletMutation = GameDataPutMutation<WalletStanding>;

export class WalletFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export function isPlayer(id: string): boolean {
  return Boolean(id && id !== "system" && !id.startsWith("bot_"));
}

export function digest(value: unknown): string {
  const json = JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    const fields = item as Record<string, unknown>;
    return Object.fromEntries(Object.keys(fields).sort().map((key) => [key, fields[key]]));
  });
  return createHash("sha256").update(json).digest("hex");
}

function defaultStanding(): WalletStanding {
  return {
    season: 1,
    walletCoins: DEFAULT_GAME_COINS,
    netProfit: 0,
    handsPlayed: 0,
    handsWon: 0,
    blackjacks: 0,
    updatedAtMs: 0,
  };
}

export function checkpoint(state: State) {
  if (!state.walletLedger) throw new WalletFailure("WALLET_CHECKPOINT_REQUIRED");
  return state.walletLedger;
}

export function reservations(target: TableExecutionTarget): Set<string> {
  const ids = new Set<string>();
  if ("houseId" in target) {
    if (target.status === "closed") return ids;
    if ((target.stakedFromWallet ?? 0) > 0 || (isPrivateBankrollRegularTable(target) && target.liquidity > 0)) {
      ids.add(target.houseId);
    }
    if (isPrivateBankrollRegularTable(target)) {
      for (const [id, balance] of Object.entries(target.balances)) {
        if (balance > 0) ids.add(id);
      }
    }
    if (target.mode === "tournament" && target.prizePoolCoins > 0) ids.add(target.houseId);
  }
  if (target.mode === "tournament" && target.prizePoolCoins > 0) {
    for (const id of target.tournamentParticipants ?? Object.keys(target.balances)) ids.add(id);
  }
  if (target.phase !== "settled") {
    for (const seat of target.seats) {
      if (seat.playerId && seat.hand && (seat.hand.bet > 0 || seat.hand.cards.length > 0)) {
        ids.add(seat.playerId);
      }
    }
  }
  return new Set([...ids].filter(isPlayer));
}

export function roomReservations(state: State): Set<string> {
  const ids = reservations(state);
  for (const table of Object.values(state.customTables ?? {})) {
    for (const id of reservations(table)) ids.add(id);
  }
  return ids;
}

function freshHandStats(previous: State, next: State) {
  const seenRounds = new Set(previous.matchSettledRounds?.map((round) => round.roundId));
  const changes = new Map<string, { handsPlayed: number; handsWon: number; blackjacks: number }>();
  for (const round of next.matchSettledRounds ?? []) {
    if (seenRounds.has(round.roundId)) continue;
    for (const player of round.settlementUnit?.participants ?? []) {
      const change = changes.get(player.playerId) ?? { handsPlayed: 0, handsWon: 0, blackjacks: 0 };
      change.handsPlayed += player.metrics.hands_played ?? 0;
      change.handsWon += player.metrics.hands_won ?? 0;
      change.blackjacks += player.metrics.blackjack_count ?? 0;
      changes.set(player.playerId, change);
    }
  }
  return changes;
}

export function applyAccount(state: State, id: string, account: WalletAccount) {
  const accounts = checkpoint(state).accounts;
  if (account.standing === null && !Object.hasOwn(accounts, id)) {
    state.totalTokensIssued = (state.totalTokensIssued ?? 0) + DEFAULT_GAME_COINS;
  }
  accounts[id] = account;
  const foreignReservation = account.standing?.reservedByMatch && account.standing.reservedByMatch !== state.matchId;
  syncPlayerRegularBalanceAcrossTables(state, id, foreignReservation ? 0 : account.standing?.walletCoins ?? DEFAULT_GAME_COINS);
  (state.durableWalletLoadedByPlayer ??= {})[id] = account.standing !== null;
  const claims = state.lastDailyClaimDayByPlayer ??= {};
  const lastDay = sanitizeDailyClaimDay(account.standing?.lastDailyClaimDay);
  if (lastDay) claims[id] = lastDay;
  else delete claims[id];
  const claimAts = state.lastDailyClaimAtMsByPlayer ??= {};
  const lastAtMs = sanitizeDailyClaimAtMs(account.standing?.lastDailyClaimAtMs);
  if (lastAtMs !== null) claimAts[id] = lastAtMs;
  else delete claimAts[id];
}

export function planMutations(previous: State, next: State): WalletMutation[] {
  const reserved = roomReservations(next);
  const stats = freshHandStats(previous, next);
  const accounts = checkpoint(previous).accounts;
  const ids = new Set([...Object.keys(next.walletCoins), ...reserved, ...stats.keys()]);
  const mutations: WalletMutation[] = [];

  for (const id of [...ids].filter(isPlayer).sort()) {
    const account = Object.hasOwn(accounts, id) ? accounts[id] : undefined;
    if (!account) throw new WalletFailure("WALLET_CHECKPOINT_REQUIRED");
    const standing = account.standing ?? defaultStanding();
    const neededReservation = reserved.has(id) ? next.matchId : "";
    const roundStats = stats.get(id);
    const walletCoins = next.walletCoins[id];
    const lastDailyClaimDay = next.lastDailyClaimDayByPlayer?.[id] ?? "";
    const lastDailyClaimAtMs = sanitizeDailyClaimAtMs(next.lastDailyClaimAtMsByPlayer?.[id]) ?? 0;
    const prevDailyClaimAtMs = sanitizeDailyClaimAtMs(previous.lastDailyClaimAtMsByPlayer?.[id]) ?? 0;
    const walletChanged = walletCoins !== previous.walletCoins[id] ||
      lastDailyClaimDay !== (previous.lastDailyClaimDayByPlayer?.[id] ?? "") ||
      lastDailyClaimAtMs !== prevDailyClaimAtMs;
    const heldHere = standing.reservedByMatch === next.matchId;
    if (!walletChanged && !roundStats && Boolean(neededReservation) === heldHere) continue;
    if (standing.reservedByMatch && !heldHere) throw new WalletFailure("WALLET_IN_USE");
    if (!Number.isFinite(walletCoins) || walletCoins < 0 || walletCoins > Number.MAX_SAFE_INTEGER) {
      throw new WalletFailure("WALLET_INVALID_BALANCE");
    }

    mutations.push({
      op: "put",
      collection: STANDINGS,
      id,
      expectedRevision: account.revision,
      value: {
        ...standing,
        walletCoins,
        netProfit: Math.round(walletCoins - DEFAULT_GAME_COINS) || 0,
        handsPlayed: standing.handsPlayed + (roundStats?.handsPlayed ?? 0),
        handsWon: standing.handsWon + (roundStats?.handsWon ?? 0),
        blackjacks: standing.blackjacks + (roundStats?.blackjacks ?? 0),
        updatedAtMs: Math.max(standing.updatedAtMs, deterministicTimestampMs(next)),
        lastDailyClaimDay,
        lastDailyClaimAtMs,
        reservedByMatch: neededReservation,
      },
    });
  }

  if (mutations.length > MAX_WALLETS_IN_BATCH || reserved.size > MAX_WALLETS_IN_BATCH) {
    throw new WalletFailure("WALLET_BATCH_TOO_LARGE");
  }
  return mutations;
}

export function rejectTick(previous: State, step: Step, code: string, players?: readonly string[]): TickResult<State> {
  const state = structuredClone(previous);
  state.elapsedSeconds = step.elapsedSeconds;
  state.viewRev = (state.viewRev ?? 0) + 1;
  if (players) state.players = [...players];
  const actionResults = step.inputs.flatMap(({ playerId, actionId }) =>
    actionId ? [recordRoomActionOutcome(state, playerId, actionId, { status: "rejected", code })] : []);
  return {
    state,
    actionResults,
    persist: true,
    joinable: computeRoomJoinable(state, players),
    playerViews: buildCachedRoomPlayerViews(state, players, true) as TickResult<State>["playerViews"],
  };
}

export function projectTransition<T extends Transition>(result: T, players?: readonly string[]): T {
  return { ...result, playerViews: buildCachedRoomPlayerViews(result.state, players, true) };
}

export function verifyClosure(next: State) {
  if (next.forceClose && roomReservations(next).size > 0) {
    throw new WalletFailure("WALLET_SETTLEMENT_REQUIRED");
  }
  for (const table of Object.values(next.customTables ?? {})) {
    if (table.status === "closed" && reservations({ ...table, status: "waiting" }).size > 0) {
      throw new WalletFailure("WALLET_SETTLEMENT_REQUIRED");
    }
  }
}

export function walletCode(error: unknown): string {
  if (error instanceof WalletFailure || error instanceof PlatformDataError) return error.code;
  return "WALLET_DATA_UNAVAILABLE";
}

export async function walletCallback<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof SdkProtocolError) throw error;
    const code = walletCode(error);
    console.warn("[Royal Hold'em wallet]", code);
    const retryable = error instanceof PlatformDataError ? error.retryable : code === "WALLET_DATA_UNAVAILABLE";
    throw new SdkProtocolError(retryable ? "INTERNAL_ERROR" : "CALLBACK_FAILED", code);
  }
}
