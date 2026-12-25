import {
  PlatformClient,
  PlatformDataError,
  type GameDataPutMutation,
  type GameDataRecord,
  type GameDataWriteRequest,
  type GameServer,
  type TickResult,
} from "@randseed/server-sdk";
import { validateGuardedActionPrecondition } from "./actionGuard";
import {
  COMMITS,
  STANDINGS,
  WalletFailure,
  applyAccount,
  checkpoint,
  commitsSchema,
  digest,
  isPlayer,
  planMutations,
  projectTransition,
  rejectTick,
  reservations,
  roomReservations,
  standingsSchema,
  verifyClosure,
  walletCallback,
  walletCode,
  type State,
  type Step,
  type WalletMutation,
} from "./durableLedgerPlan";
import { initializeRoyalBlackjackRoom } from "./roomInit";
import { recordRoomActionOutcome, royalBlackjackGameServer } from "./roomServer";
import {
  computeRoomJoinable,
  resolveTableTarget,
  type BlackjackHostCommand,
  type BlackjackPlayerInput,
  type WalletAccount,
  type WalletStanding,
} from "./types";
import { walletBlockReason } from "./walletAndPrivate";

type Data = Pick<PlatformClient["data"], "registerSchema" | "get" | "mutate">;
type PlayerInput = Step["inputs"][number];
type WalletLoadInput = PlayerInput & { actionId: string };
type Commit = { operationId: string };
type CommitRecord = GameDataRecord<Commit> | null;

const platform = new PlatformClient({
  fetch: (input, init) => {
    const timeout = AbortSignal.timeout(2500);
    const signal =
      init?.signal && typeof AbortSignal.any === "function"
        ? AbortSignal.any([init.signal, timeout])
        : timeout;
    return globalThis.fetch(input, { ...init, signal });
  },
});

export function createHostedRoomServer(
  data: Data = platform.data,
): GameServer<State, BlackjackPlayerInput, BlackjackHostCommand> {
  let schemas: Promise<unknown> | undefined;
  function registerSchemas() {
    return schemas ??= Promise.all([
      data.registerSchema(STANDINGS, standingsSchema),
      data.registerSchema(COMMITS, commitsSchema),
    ]).catch((error) => {
      schemas = undefined;
      throw error;
    });
  }

  async function readWallet(id: string, minimumRevision = 0): Promise<WalletAccount> {
    const record = await data.get<WalletStanding>(STANDINGS, id);
    if (record === null) {
      if (minimumRevision > 0) throw new WalletFailure("WALLET_CHECKPOINT_MISMATCH");
      return { revision: 0, standing: null };
    }
    if (record?.deleted === true) throw new WalletFailure("WALLET_RETIRED");
    const standing = record?.value;
    if (!standing || record.id !== id || record.deleted !== false ||
        !Number.isSafeInteger(record.revision) || record.revision < 1 ||
        !Number.isFinite(standing.walletCoins) || standing.walletCoins < 0 ||
        standing.walletCoins > Number.MAX_SAFE_INTEGER ||
        !Number.isFinite(standing.updatedAtMs) || !Number.isFinite(standing.season) ||
        ![standing.netProfit, standing.handsPlayed, standing.handsWon, standing.blackjacks].every(Number.isSafeInteger) ||
        (standing.reservedByMatch !== undefined && typeof standing.reservedByMatch !== "string")) {
      throw new WalletFailure("WALLET_INVALID_RECORD");
    }
    if (record.revision < minimumRevision) throw new WalletFailure("WALLET_CHECKPOINT_MISMATCH");
    return { revision: record.revision, standing };
  }

  async function readCommit(id: string): Promise<CommitRecord> {
    const record = await data.get<Commit>(COMMITS, id);
    if (record !== null && (record?.id !== id || record.deleted !== false ||
        !Number.isSafeInteger(record.revision) || record.revision < 1 ||
        typeof record.value?.operationId !== "string")) {
      throw new WalletFailure("WALLET_INVALID_COMMIT");
    }
    return record;
  }

  function matchesCommit(record: CommitRecord, revision: number, operationId: string) {
    return record?.revision === revision + 1 && record.value?.operationId === operationId;
  }

  async function confirmCommit(request: GameDataWriteRequest<WalletStanding | Commit>, marker: GameDataPutMutation<Commit>) {
    const { id, expectedRevision, value: { operationId } } = marker;
    const readback = await readCommit(id);
    if (matchesCommit(readback, expectedRevision, operationId)) return;
    if ((readback?.revision ?? 0) !== expectedRevision) {
      throw new WalletFailure("WALLET_CHECKPOINT_MISMATCH");
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const receipt = await data.mutate(request);
        if (receipt?.idempotencyKey === request.idempotencyKey &&
            Array.isArray(receipt.items) && receipt.items.length === request.mutations.length &&
            request.mutations.every((mutation) => receipt.items.some((item) =>
              item?.id === mutation.id && item.collection === mutation.collection &&
              item.deleted === false && item.revision === mutation.expectedRevision + 1))) return;
        throw new WalletFailure("WALLET_INVALID_RECEIPT");
      } catch (error) {
        if (error instanceof PlatformDataError && error.code === "GAME_DATA_DISABLED") throw error;
        const confirmed = await readCommit(id);
        if (matchesCommit(confirmed, expectedRevision, operationId)) return;
        if ((confirmed?.revision ?? 0) !== expectedRevision) {
          throw new WalletFailure("WALLET_CHECKPOINT_MISMATCH");
        }
        if (attempt === 1 || (error instanceof PlatformDataError &&
            !error.retryable && !["GAME_DATA_INVALID_RESPONSE", "GAME_DATA_HTTP_ERROR"].includes(error.code))) {
          throw error;
        }
        // Repeat the exact request after an uncertain response in this callback.
      }
    }
  }

  async function commitTransition(previous: State, next: State, identity: unknown, mutations: WalletMutation[]) {
    if (mutations.length === 0) return;
    await registerSchemas();
    const revision = checkpoint(previous).revision;
    const operationId = digest([previous.matchId, revision, previous.viewRev, identity, mutations]);
    const marker: GameDataPutMutation<Commit> = {
      op: "put",
      collection: COMMITS,
      id: digest(previous.matchId),
      expectedRevision: revision,
      value: { operationId },
    };
    await confirmCommit({ idempotencyKey: operationId, mutations: [...mutations, marker] }, marker);
    for (const mutation of mutations) {
      checkpoint(next).accounts[mutation.id] = {
        revision: mutation.expectedRevision + 1,
        standing: mutation.value,
      };
      (next.durableWalletLoadedByPlayer ??= {})[mutation.id] = true;
    }
    checkpoint(next).revision = revision + 1;
  }

  async function completeWalletLoads(
    result: TickResult<State>,
    previous: State,
    requests: readonly WalletLoadInput[],
    players?: readonly string[],
  ): Promise<TickResult<State>> {
    if (!requests.length) return result;
    const idle = result.state.viewRev === previous.viewRev;
    const state = idle ? structuredClone(result.state) : result.state;
    if (idle) state.viewRev = (state.viewRev ?? 0) + 1;
    const ledger = checkpoint(state);
    const roster = players ?? previous.players;
    type Load = { account?: WalletAccount; code?: string };
    const reads = new Map<string, Promise<Load>>();
    let readyToRead: Promise<void> | undefined;

    async function load(id: string): Promise<Load> {
      try {
        await (readyToRead ??= (async () => {
          await registerSchemas();
          if (ledger.revision === 0 && await readCommit(digest(state.matchId))) {
            throw new WalletFailure("WALLET_CHECKPOINT_REQUIRED");
          }
        })());
        const account = await readWallet(id, ledger.accounts[id]?.revision);
        if (account.standing?.reservedByMatch === state.matchId) {
          throw new WalletFailure("WALLET_CHECKPOINT_REQUIRED");
        }
        if (account.standing?.reservedByMatch) {
          return { account, code: "WALLET_IN_USE" };
        }
        return { account };
      } catch (error) {
        const code = walletCode(error);
        const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        console.warn("[Royal Hold'em wallet load]", code, detail);
        return { code };
      }
    }

    async function resolve(input: WalletLoadInput): Promise<Load> {
      const { playerId, actionId, data } = input;
      if (state.recentClientActionOutcomes?.[playerId]?.some((item) => item.reqId === actionId)) return {};
      if (!isPlayer(playerId) || !roster.includes(playerId)) return { code: "PLAYER_NOT_IN_ROOM" };
      const guard = validateGuardedActionPrecondition(previous, playerId, data);
      if (guard.ok === false) return { code: guard.code };
      if (!walletBlockReason(state, playerId)) return {};
      let read = reads.get(playerId);
      if (!read) {
        read = load(playerId);
        reads.set(playerId, read);
      }
      return read;
    }

    const loads = await Promise.all(requests.map(resolve));
    const actionResults = [...(result.actionResults ?? [])];
    for (const [index, { playerId, actionId }] of requests.entries()) {
      const { account, code } = loads[index];
      if (account) applyAccount(state, playerId, account);
      actionResults.push(recordRoomActionOutcome(state, playerId, actionId,
        code ? { status: "rejected", code } : { status: "applied" }));
    }
    return projectTransition({ ...result, state, actionResults }, players);
  }

  return {
    ...royalBlackjackGameServer,
    durability: "strict",

    init: (config) => initializeRoyalBlackjackRoom(config, { hostedWallets: true }),

    onCommand: (cmd, previous, players) => walletCallback(async () => {
      if (cmd.type === "close_table" || cmd.data?.action === "close_table") {
        const target = resolveTableTarget(previous, cmd.data?.tableId);
        const active = target && target !== previous ? reservations(target) : roomReservations(previous);
        if (active.size) throw new WalletFailure("WALLET_SETTLEMENT_REQUIRED");
      }
      // The stream calls lifecycle handlers before tick in the same Room transition.
      // Keep wallet mutations in tick so there is just one Game Data commit to reconcile.
      const state = structuredClone(previous);
      if (players) state.players = [...players];
      (checkpoint(state).commands ??= []).push(cmd);
      return projectTransition({ state, joinable: computeRoomJoinable(state, players) }, players);
    }),

    tick: (step, previous, players) => walletCallback(async () => {
      const ledger = checkpoint(previous);
      const inputs: PlayerInput[] = [];
      const walletLoads: WalletLoadInput[] = [];
      for (const input of step.inputs) {
        if (input.data?.action !== "load_wallet") inputs.push(input);
        else if (input.actionId) walletLoads.push({ ...input, actionId: input.actionId });
      }
      const commands = [...(ledger.commands ?? []), ...(step.commands ?? [])];
      const result = await royalBlackjackGameServer.tick({ ...step, inputs, commands }, previous, players);
      if (result.state.viewRev === previous.viewRev) {
        return completeWalletLoads(result, previous, walletLoads, players);
      }
      result.state.walletLedger = { revision: ledger.revision, accounts: { ...ledger.accounts } };
      verifyClosure(result.state);
      let mutations: WalletMutation[];
      try {
        mutations = planMutations(previous, result.state);
      } catch (error) {
        const code = walletCode(error);
        if (step.inputs.length && ["WALLET_BATCH_TOO_LARGE", "WALLET_IN_USE"].includes(code)) {
          return rejectTick(previous, step, code, players);
        }
        throw error;
      }

      try {
        await commitTransition(previous, result.state, ["tick", step.tick, step.inputs, commands], mutations);
      } catch (error) {
        if (!(error instanceof PlatformDataError) || error.code !== "DATA_REVISION_CONFLICT") throw error;
        const refreshed = structuredClone(previous);
        let refreshedWallets = 0;
        for (const mutation of mutations) {
          const { id, expectedRevision } = mutation;
          const account = await readWallet(id, expectedRevision);
          if (account.revision === expectedRevision) continue;
          if (checkpoint(previous).accounts[id]?.standing?.reservedByMatch === previous.matchId ||
              account.standing?.reservedByMatch === previous.matchId) {
            throw new WalletFailure("WALLET_CHECKPOINT_MISMATCH");
          }
          applyAccount(refreshed, id, account);
          refreshedWallets += 1;
        }
        if (!refreshedWallets) throw error;
        return rejectTick(refreshed, step, "WALLET_CHANGED", players);
      }

      // Reads affect the next checkpoint, so replay always plans this tick's
      // financial mutations from the same starting accounts.
      if (walletLoads.length) return completeWalletLoads(result, previous, walletLoads, players);
      return mutations.length ? projectTransition(result, players) : result;
    }),
  };
}
