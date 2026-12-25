import crypto from "node:crypto";
import { usersDb } from "../backend/db";
import { royalBlackjackGameServer } from "../backend/royalBlackjackRoomServer";
import { projectBlackjackRoomState } from "../backend/platformContract";
import {
  ActionReceiptFrame,
  HostedRoomInstance,
  buildRoomScope,
  encodeWsControlFrame,
  encodeWsTextFrame,
  sanitizeSdkAvatarUrl,
  sanitizeSdkDisplayName,
} from "./authAndScope";
import {
  accumulateResultUnitsIntoMatchStats,
  persistCompletedMatchArchive,
  persistedPlayerDailyClaims,
  persistedPlayerWallets,
  syncRoomWalletsToPersistentStore,
} from "./persistence";

export const hostedRoomInstances = new Map<string, HostedRoomInstance>();

export function getElapsedSeconds(inst: { startedAtMs: number }): number {
  return Math.max(0, (Date.now() - inst.startedAtMs) / 1000);
}

export async function processRoomTickOutcome(
  inst: HostedRoomInstance,
  tickRes: {
    state: any;
    playerViews?: Record<string, any>;
    broadcasts?: unknown[];
    resultUnits?: unknown[];
  }
) {
  inst.state = tickRes.state;
  if (tickRes.playerViews) {
    inst.playerViews = tickRes.playerViews;
  }
  inst.broadcasts = tickRes.broadcasts || [];
  syncRoomWalletsToPersistentStore(inst.state);
  const hasSettledUnits = Array.isArray(tickRes.resultUnits) && tickRes.resultUnits.length > 0;
  if (hasSettledUnits) {
    accumulateResultUnitsIntoMatchStats(inst.matchStatsByPlayer, tickRes.resultUnits);
  }
  inst.gameResult = await royalBlackjackGameServer.isGameOver(inst.state);
  if (inst.gameResult?.over) {
    if (!inst.gameOverAtMs) {
      inst.gameOverAtMs = Date.now();
    }
    persistCompletedMatchArchive(inst, false);
  } else if (hasSettledUnits) {
    persistCompletedMatchArchive(inst, true);
  }
}

export async function rolloverToNextMatchIfNeeded(inst: HostedRoomInstance): Promise<boolean> {
  if (!inst.gameResult?.over) return false;
  const policy = inst.gameResult.nextMatchPolicy;
  if (policy?.mode !== "auto_next_match") return false;

  inst.matchSeq += 1;
  inst.matchId = `${inst.roomId}_m${inst.matchSeq}`;
  inst.tick = 0;
  inst.startedAtMs = Date.now();
  inst.gameOverAtMs = undefined;
  inst.matchStatsByPlayer = {};
  inst.recentActionReceipts = [];

  const fallbackJoinedPlayers = Array.from(inst.playerJoinedAt.keys());
  const activePlayers =
    Array.isArray(inst.state?.players) && inst.state.players.length > 0
      ? inst.state.players
      : fallbackJoinedPlayers.length > 0
      ? fallbackJoinedPlayers
      : ["player_1"];

  const randomSeed = crypto.randomBytes(32).toString("hex");
  const initRes = await royalBlackjackGameServer.init({
    matchId: inst.matchId,
    gameId: inst.scope.gameId,
    players: activePlayers,
    matchSeq: inst.matchSeq,
    options: {
      randomSeed,
      randomSeedIndex: inst.matchSeq,
      mode: "regular",
      minBet: 10,
      maxBet: 500,
      maxSeats: 7,
      initialWalletCoins: { ...persistedPlayerWallets },
    },
    ...(policy.carryover ? { carryover: policy.carryover } : {}),
  });
  inst.state = initRes.state;
  inst.playerViews = initRes.playerViews as Record<string, any> | undefined;
  inst.broadcasts = initRes.broadcasts || [];
  inst.gameResult = { over: false };
  syncRoomWalletsToPersistentStore(inst.state);
  return true;
}

export function buildRoomSnapshotFrame(
  inst: HostedRoomInstance,
  actionReceipts?: ActionReceiptFrame[],
  viewerPlayerId?: string
) {
  const playerIds: string[] = Array.isArray(inst.state?.players) ? inst.state.players : [];
  const ownerSet = new Set<string>(
    Array.isArray(inst.state?.ownerPlayerIds) ? inst.state.ownerPlayerIds : []
  );
  const players = playerIds.slice(0, 100).map((pid) => {
    const displayName =
      typeof inst.state?.playerNames?.[pid] === "string" && inst.state.playerNames[pid].trim()
        ? inst.state.playerNames[pid].trim()
        : undefined;
    const avatarUrl =
      typeof inst.state?.playerAvatars?.[pid] === "string" && inst.state.playerAvatars[pid].trim()
        ? inst.state.playerAvatars[pid].trim()
        : undefined;
    return {
      playerId: pid,
      joinedAt: inst.playerJoinedAt.get(pid) ?? inst.startedAtMs,
      ...(displayName ? { displayName } : {}),
      ...(avatarUrl ? { avatarUrl } : {}),
      isGameCreator: ownerSet.has(pid),
    };
  });
  const authoritativePlayerView =
    viewerPlayerId && inst.playerViews && inst.playerViews[viewerPlayerId]
      ? inst.playerViews[viewerPlayerId]
      : null;
  const statePayload = authoritativePlayerView
    ? authoritativePlayerView
    : (() => {
        const projection = projectBlackjackRoomState(inst.state);
        return viewerPlayerId
          ? {
              ...(projection.publicState as Record<string, unknown>),
              self: {
                playerId: viewerPlayerId,
                privateState: projection.privateStates[viewerPlayerId] || null,
              },
            }
          : projection.publicState;
      })();
  const rawReceipts =
    actionReceipts && actionReceipts.length > 0
      ? actionReceipts
      : viewerPlayerId && inst.recentActionReceipts?.length
      ? inst.recentActionReceipts.filter((r) => r.playerId === viewerPlayerId)
      : undefined;
  const mergedReceipts = rawReceipts?.filter(
    (r) => r.expectedTick < r.committedTick && r.committedTick <= inst.tick
  );
  return {
    type: "snapshot" as const,
    scope: inst.scope,
    matchId: inst.matchId,
    matchSeq: inst.matchSeq,
    tick: inst.tick,
    players,
    state: statePayload,
    broadcasts: inst.broadcasts || [],
    gameResult: inst.gameResult || { over: false },
    ...(mergedReceipts && mergedReceipts.length > 0 ? { actionReceipts: mergedReceipts } : {}),
  };
}

export function broadcastRoomSnapshot(
  inst: HostedRoomInstance,
  actionReceipts?: ActionReceiptFrame[]
) {
  if (actionReceipts && actionReceipts.length > 0) {
    const existing = inst.recentActionReceipts ?? [];
    const seen = new Set(actionReceipts.map((r) => r.actionId));
    const combined = [...existing.filter((r) => !seen.has(r.actionId)), ...actionReceipts];
    inst.recentActionReceipts = combined.slice(-32);
  }
  for (const client of [...inst.sockets]) {
    if (client.socket.destroyed || !client.socket.writable) {
      inst.sockets.delete(client);
      continue;
    }
    const playerReceipts = inst.recentActionReceipts?.filter(
      (r) => r.playerId === client.playerId
    );
    const frame = buildRoomSnapshotFrame(inst, playerReceipts, client.playerId);
    client.socket.write(encodeWsTextFrame(JSON.stringify(frame)));
  }
}

export function applyPlayerProfileToRoomState(
  inst: HostedRoomInstance,
  playerId: string,
  playerName?: string,
  playerAvatar?: string
): boolean {
  const cleanName = sanitizeSdkDisplayName(playerName);
  const cleanAvatar = sanitizeSdkAvatarUrl(playerAvatar);
  const usableName =
    cleanName && cleanName !== "Player" && !cleanName.startsWith("Player #")
      ? cleanName
      : undefined;
  let changed = false;

  if (!inst.state.playerNames || typeof inst.state.playerNames !== "object") {
    inst.state.playerNames = {};
  }
  if (!inst.state.playerAvatars || typeof inst.state.playerAvatars !== "object") {
    inst.state.playerAvatars = {};
  }
  if (!Array.isArray(inst.state.ownerPlayerIds)) {
    inst.state.ownerPlayerIds = [];
  }
  if (usableName && inst.state.playerNames[playerId] !== usableName) {
    inst.state.playerNames[playerId] = usableName;
    changed = true;
  }
  if (cleanAvatar && inst.state.playerAvatars[playerId] !== cleanAvatar) {
    inst.state.playerAvatars[playerId] = cleanAvatar;
    changed = true;
  }
  if (usersDb[playerId]?.isCreator && !inst.state.ownerPlayerIds.includes(playerId)) {
    inst.state.ownerPlayerIds.push(playerId);
    changed = true;
  }
  return changed;
}

export async function getOrCreateHostedRoom(
  roomId: string,
  playerId: string,
  gameId: string,
  playerName?: string,
  playerAvatar?: string
): Promise<HostedRoomInstance> {
  if (!gameId) {
    throw new Error("RANDSEED_GAME_ID is required from the server environment or request.");
  }
  let inst = hostedRoomInstances.get(roomId);
  if (!inst) {
    const matchId = `${roomId}_m1`;
    const nowMs = Date.now();
    const scope = buildRoomScope(gameId);
    const randomSeed = crypto.randomBytes(32).toString("hex");
    const initRes = await royalBlackjackGameServer.init({
      matchId,
      gameId,
      players: [playerId],
      matchSeq: 1,
      options: {
        randomSeed,
        randomSeedIndex: 1,
        mode: "regular",
        minBet: 10,
        maxBet: 500,
        maxSeats: 7,
        initialWalletCoins: { ...persistedPlayerWallets },
      },
    });
    inst = {
      roomId,
      matchId,
      matchSeq: 1,
      tick: 0,
      startedAtMs: nowMs,
      scope,
      state: initRes.state,
      playerViews: initRes.playerViews as Record<string, any> | undefined,
      broadcasts: initRes.broadcasts || [],
      gameResult: { over: false },
      matchStatsByPlayer: {},
      sockets: new Set(),
      playerJoinedAt: new Map([[playerId, nowMs]]),
      observationGenerations: new Map(),
      nextGenerationSeq: 0,
      generationToPlayer: new Map(),
    };
    if (persistedPlayerDailyClaims[playerId]) {
      inst.state.lastDailyClaimAtMsByPlayer = {
        ...(inst.state.lastDailyClaimAtMsByPlayer || {}),
        [playerId]: persistedPlayerDailyClaims[playerId],
      };
    }
    inst.state.lastServerTimeMs = nowMs;
    if (applyPlayerProfileToRoomState(inst, playerId, playerName, playerAvatar) || persistedPlayerDailyClaims[playerId] || inst.state.lastServerTimeMs) {
      if (typeof royalBlackjackGameServer.derivePlayerViews === "function") {
        inst.playerViews = royalBlackjackGameServer.derivePlayerViews(
          inst.state,
          inst.state.players
        );
      }
    }
    syncRoomWalletsToPersistentStore(inst.state);
    hostedRoomInstances.set(roomId, inst);
  } else {
    if (
      playerId !== "player_1" &&
      Array.isArray(inst.state?.players) &&
      inst.state.players.includes("player_1")
    ) {
      const hasPlayer1Socket = Array.from(inst.sockets).some((c) => c.playerId === "player_1");
      const isPlayer1Seated =
        (Array.isArray(inst.state?.seats) &&
          inst.state.seats.some((s: any) => s?.playerId === "player_1")) ||
        (inst.state?.customTables &&
          typeof inst.state.customTables === "object" &&
          Object.values(inst.state.customTables).some(
            (ct: any) =>
              Array.isArray(ct?.seats) && ct.seats.some((s: any) => s?.playerId === "player_1")
          ));
      if (!hasPlayer1Socket && !isPlayer1Seated) {
        inst.state.players = inst.state.players.filter((id: string) => id !== "player_1");
        inst.playerJoinedAt.delete("player_1");
        if (inst.state.playerNames) delete inst.state.playerNames["player_1"];
        if (inst.state.playerAvatars) delete inst.state.playerAvatars["player_1"];
        if (inst.state.disconnectedAtElapsedSec) delete inst.state.disconnectedAtElapsedSec["player_1"];
      }
    }

    if (!inst.playerJoinedAt.has(playerId)) {
      inst.playerJoinedAt.set(playerId, Date.now());
    }
    const isReconnecting = inst.state?.disconnectedAtElapsedSec?.[playerId] !== undefined;
    if (!inst.state.players.includes(playerId) || isReconnecting) {
      if (
        typeof inst.state.walletCoins?.[playerId] !== "number" &&
        typeof persistedPlayerWallets[playerId] === "number" &&
        persistedPlayerWallets[playerId] >= 0
      ) {
        inst.state.walletCoins[playerId] = persistedPlayerWallets[playerId];
        if (inst.state.mode === "regular") {
          inst.state.balances[playerId] = persistedPlayerWallets[playerId];
        }
      }
      if (persistedPlayerDailyClaims[playerId]) {
        if (!inst.state.lastDailyClaimAtMsByPlayer) {
          inst.state.lastDailyClaimAtMsByPlayer = {};
        }
        const existingAt = inst.state.lastDailyClaimAtMsByPlayer[playerId];
        if (!existingAt || persistedPlayerDailyClaims[playerId] > existingAt) {
          inst.state.lastDailyClaimAtMsByPlayer[playerId] = persistedPlayerDailyClaims[playerId];
        }
      }
      inst.state.lastServerTimeMs = Date.now();
      applyPlayerProfileToRoomState(inst, playerId, playerName, playerAvatar);
      inst.state.elapsedSeconds = getElapsedSeconds(inst);
      const nextRoster = Array.from(new Set([...(inst.state.players || []), playerId]));
      const joinRes = await royalBlackjackGameServer.onPlayerJoin(playerId, inst.state, nextRoster);
      inst.state = joinRes.state;
      inst.playerViews = joinRes.playerViews as Record<string, any> | undefined;
      inst.broadcasts = joinRes.broadcasts || [];
      syncRoomWalletsToPersistentStore(inst.state);
      broadcastRoomSnapshot(inst);
    } else if (applyPlayerProfileToRoomState(inst, playerId, playerName, playerAvatar)) {
      if (typeof royalBlackjackGameServer.derivePlayerViews === "function") {
        inst.playerViews = royalBlackjackGameServer.derivePlayerViews(
          inst.state,
          inst.state.players
        );
      }
      broadcastRoomSnapshot(inst);
    }
  }
  return inst;
}

export function startBackgroundRoomTickLoop() {
  let backgroundLoopCycle = 0;
  setInterval(async () => {
    backgroundLoopCycle++;
    const nowMs = Date.now();
    for (const inst of hostedRoomInstances.values()) {
      for (const client of [...inst.sockets]) {
        if (client.socket.destroyed || !client.socket.writable) {
          inst.sockets.delete(client);
          continue;
        }
        if (nowMs - client.lastSeenMs > 45_000) {
          try {
            client.socket.destroy();
          } catch {
            // Ignore close failure
          }
          continue;
        }
        if (backgroundLoopCycle % 10 === 0) {
          try {
            client.socket.write(encodeWsControlFrame(0x09));
          } catch {
            // Destroy handled on next error/close
          }
        }
      }
      const hasDisconnectedPlayers =
        Boolean(inst.state?.disconnectedAtElapsedSec) &&
        Object.keys(inst.state.disconnectedAtElapsedSec).length > 0;
      const pendingRollover =
        Boolean(inst.gameResult?.over) &&
        inst.gameResult?.nextMatchPolicy?.mode === "auto_next_match";
      const hasActiveCustomTable =
        inst.state?.customTables && typeof inst.state.customTables === "object"
          ? Object.values(inst.state.customTables).some(
              (ct: any) =>
                ct &&
                ct.status !== "closed" &&
                (ct.phase === "playing" ||
                  ct.phase === "dealer_turn" ||
                  Boolean(ct.emptySince) ||
                  (ct.phase === "betting" &&
                    Array.isArray(ct.seats) &&
                    ct.seats.some((s: any) => s?.playerId && !s.isReady)))
            )
          : false;
      const hasSeatedBettingPlayerOnTable1 =
        inst.state?.phase === "betting" &&
        Array.isArray(inst.state?.seats) &&
        inst.state.seats.some((s: any) => s?.playerId && !s.isReady);
      const hasActivePlayingTable =
        inst.state?.phase === "playing" ||
        inst.state?.phase === "dealer_turn" ||
        hasSeatedBettingPlayerOnTable1 ||
        hasActiveCustomTable;
      if (inst.sockets.size === 0 && !hasDisconnectedPlayers && !pendingRollover) continue;
      if (!hasActivePlayingTable && !hasDisconnectedPlayers && !pendingRollover) continue;
      try {
        if (pendingRollover) {
          const timeoutMs = Number(inst.gameResult?.nextMatchPolicy?.timeoutMs ?? 3000);
          if (inst.gameOverAtMs && Date.now() - inst.gameOverAtMs >= timeoutMs) {
            const rolled = await rolloverToNextMatchIfNeeded(inst);
            if (rolled) broadcastRoomSnapshot(inst);
          }
          continue;
        }
        const prevViewRev = Number(inst.state?.viewRev || 0);
        const nextTick = inst.tick + 1;
        const activeRoster: string[] = Array.isArray(inst.state?.players) ? inst.state.players : [];
        const tickRes = await royalBlackjackGameServer.tick(
          { tick: nextTick, elapsedSeconds: getElapsedSeconds(inst), serverTimeMs: nowMs, inputs: [] },
          inst.state,
          activeRoster
        );
        await processRoomTickOutcome(inst, tickRes);
        const nextViewRev = Number(inst.state?.viewRev || 0);
        if (
          nextViewRev !== prevViewRev ||
          (tickRes.broadcasts && tickRes.broadcasts.length > 0) ||
          (tickRes.actionResults && tickRes.actionResults.length > 0)
        ) {
          inst.tick = nextTick;
          broadcastRoomSnapshot(inst);
        }
        if (
          inst.gameResult?.over &&
          inst.gameResult?.nextMatchPolicy?.mode === "auto_next_match" &&
          Number(inst.gameResult?.nextMatchPolicy?.timeoutMs ?? 0) <= 0
        ) {
          const rolled = await rolloverToNextMatchIfNeeded(inst);
          if (rolled) broadcastRoomSnapshot(inst);
        }
      } catch {
        // Ignore background tick error
      }
    }
  }, 1000);
}
