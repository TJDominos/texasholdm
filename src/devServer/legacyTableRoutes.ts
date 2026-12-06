import crypto from "node:crypto";
import type express from "express";
import {
  tablesDb,
  reconcileSystemTables,
  getOrCreateUser,
  claimServerRefill,
  usersDb,
  houseStats,
} from "../backend/db";
import { hostTableApi } from "../backend/hostTableApi";
import { gameApi } from "../backend/gameApi";
import {
  ROYAL_BLACKJACK_RULES_VERSION,
  sanitizeTableForClient,
  sanitizeTablesMapForClient,
} from "../backend/platformContract";
import {
  CREATOR_SECRET,
  isAuthorizedCreator,
  resolveAuthenticatedPlatformPlayer,
  resolveServerGameId,
} from "./authAndScope";
import { persistedPlayerWallets } from "./persistence";
import {
  buildRoomSnapshotFrame,
  getOrCreateHostedRoom,
  hostedRoomInstances,
} from "./roomHostGateway";

function buildStatePayload(userId?: string, extra: Record<string, any> = {}) {
  reconcileSystemTables();
  const user = userId ? getOrCreateUser(userId) : null;
  const sanitizedExtra: Record<string, any> = { ...extra };
  if (sanitizedExtra.table) {
    sanitizedExtra.table = sanitizeTableForClient(sanitizedExtra.table, userId);
  }
  if (sanitizedExtra.room) {
    sanitizedExtra.room = sanitizeTableForClient(sanitizedExtra.room, userId);
  }
  return {
    user,
    tables: sanitizeTablesMapForClient(tablesDb, userId),
    ...sanitizedExtra,
  };
}

export function registerLegacyTableRoutes(app: express.Express) {
  app.post("/api/game/session", async (req, res) => {
    try {
      const platformIdentity = resolveAuthenticatedPlatformPlayer(req, hostedRoomInstances);
      const { userId, name = "Player", avatar, publisherKey } = req.body || {};
      const resolvedId =
        platformIdentity.playerId && platformIdentity.playerId !== "player_1"
          ? platformIdentity.playerId
          : typeof userId === "string" && userId.trim()
          ? userId.trim()
          : `user_${crypto.randomBytes(6).toString("hex")}`;
      const resolvedName = platformIdentity.name || name || "Player";
      const resolvedAvatar = platformIdentity.avatar || avatar;
      const isCreatorAuth = Boolean(
        platformIdentity.isCreator ||
          (publisherKey &&
            (publisherKey === CREATOR_SECRET || publisherKey === "royal-blackjack-creator")) ||
          isAuthorizedCreator(req)
      );
      const user = getOrCreateUser(resolvedId, resolvedName, isCreatorAuth, resolvedAvatar);
      const gameId =
        resolveServerGameId(req) || hostedRoomInstances.get("table_1")?.scope.gameId || "";
      if (!gameId) {
        res.status(400).json({ error: "Server RANDSEED_GAME_ID or GAME_ID is not configured." });
        return;
      }
      const inst = await getOrCreateHostedRoom(
        "table_1",
        resolvedId,
        gameId,
        resolvedName,
        resolvedAvatar
      );
      res.setHeader(
        "Set-Cookie",
        `rs_player_id=${encodeURIComponent(resolvedId)}; Path=/; SameSite=Lax`
      );
      const snapFrame = buildRoomSnapshotFrame(inst, undefined, resolvedId);
      res.json({
        user,
        isGameOwner: isCreatorAuth,
        roomSnapshot: snapFrame.state,
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to initialize session" });
    }
  });

  app.get("/api/game/state", (req, res) => {
    const userId = typeof req.query.userId === "string" ? req.query.userId : undefined;
    res.json(buildStatePayload(userId));
  });

  app.post("/api/game/refill", (req, res) => {
    try {
      const { userId, tableId } = req.body || {};
      if (!userId) {
        res.status(400).json({ error: "userId is required" });
        return;
      }
      const { user, table } = claimServerRefill(userId, tableId);
      res.json({
        user,
        table: table ? sanitizeTableForClient(table, userId) : null,
        tables: sanitizeTablesMapForClient(tablesDb, userId),
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Refill denied by server" });
    }
  });

  app.get("/api/rooms", (_req, res) => {
    reconcileSystemTables();
    const rooms = Object.values(tablesDb)
      .filter((t) => t.status !== "closed")
      .map((t) => sanitizeTableForClient(t));
    res.json({ rooms });
  });

  app.post(["/api/rooms", "/api/game/tables"], async (req, res) => {
    try {
      const {
        userId = "host_user",
        userName = "Player",
        userAvatar,
        settings,
        liquidity = 0,
      } = req.body || {};
      getOrCreateUser(userId, userName, false, userAvatar);
      const room = await hostTableApi.createTable(
        userId,
        userName,
        settings,
        liquidity,
        userAvatar
      );
      res.status(201).json(buildStatePayload(userId, { room, table: room }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to create room" });
    }
  });

  app.post("/api/game/tables/:id/verify-code", (req, res) => {
    const table = tablesDb[req.params.id];
    if (!table || table.status === "closed") {
      res.status(404).json({ valid: false, error: "Table not found" });
      return;
    }
    const { userId, tableCode } = req.body || {};
    const expectedCode = table.settings?.tableCode;
    if (!expectedCode || (userId && userId === table.houseId)) {
      res.json({ valid: true });
      return;
    }
    const submitted = typeof tableCode === "string" ? tableCode.trim() : "";
    if (submitted === String(expectedCode).trim()) {
      res.json({ valid: true });
    } else {
      res.status(403).json({ valid: false, error: "Incorrect 4-digit Table Code" });
    }
  });

  app.put("/api/game/tables/:id/settings", async (req, res) => {
    try {
      const { userId, settings } = req.body || {};
      const table = await hostTableApi.updateTableSettings(req.params.id, userId, settings);
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to update settings" });
    }
  });

  app.post("/api/game/tables/:id/deposit", async (req, res) => {
    try {
      const { userId, amount } = req.body || {};
      const table = await hostTableApi.depositLiquidity(
        req.params.id,
        userId,
        Number(amount) || 0
      );
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to deposit liquidity" });
    }
  });

  app.post("/api/game/tables/:id/withdraw", async (req, res) => {
    try {
      const { userId, amount } = req.body || {};
      const table = await hostTableApi.withdrawLiquidity(
        req.params.id,
        userId,
        Number(amount) || 0
      );
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to withdraw liquidity" });
    }
  });

  app.post("/api/game/tables/:id/pause", async (req, res) => {
    try {
      const { userId } = req.body || {};
      const table = await hostTableApi.pauseTable(req.params.id, userId);
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to pause table" });
    }
  });

  app.post("/api/game/tables/:id/resume", async (req, res) => {
    try {
      const { userId } = req.body || {};
      const table = await hostTableApi.resumeTable(req.params.id, userId);
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to resume table" });
    }
  });

  app.post("/api/game/tables/:id/close", async (req, res) => {
    try {
      const { userId } = req.body || {};
      const { table } = await hostTableApi.closeTable(req.params.id, userId);
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to close table" });
    }
  });

  app.post("/api/game/tables/:id/visit", async (req, res) => {
    try {
      const { userId } = req.body || {};
      await hostTableApi.recordVisit(req.params.id);
      res.json(buildStatePayload(userId, { table: tablesDb[req.params.id] }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to record visit" });
    }
  });

  app.post("/api/game/tables/:id/join", async (req, res) => {
    try {
      const { userId, seatIndex, currency = "Gcoin" } = req.body || {};
      const table = await gameApi.joinTable(req.params.id, userId, Number(seatIndex), 0, currency);
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to join table" });
    }
  });

  app.post("/api/game/tables/:id/leave", async (req, res) => {
    try {
      const { userId, seatIndex, isTimeout } = req.body || {};
      const { table } = await gameApi.leaveTable(
        req.params.id,
        userId,
        seatIndex !== undefined ? Number(seatIndex) : undefined,
        Boolean(isTimeout)
      );
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to leave table" });
    }
  });

  app.post("/api/game/tables/:id/unlock", async (req, res) => {
    try {
      const { userId } = req.body || {};
      const { table, refundedAmount, currency } = await gameApi.unlockTableBalance(
        req.params.id,
        userId
      );
      res.json(buildStatePayload(userId, { table, refundedAmount, currency }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to unlock table balance" });
    }
  });

  app.post("/api/game/tables/:id/bet", async (req, res) => {
    try {
      const { userId, seatIndex, amount, sideBets } = req.body || {};
      const { table, deducted } = await gameApi.placeBet(
        req.params.id,
        Number(seatIndex),
        userId,
        Number(amount),
        sideBets
      );
      res.json(buildStatePayload(userId, { table, deducted }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to place bet" });
    }
  });

  app.post("/api/game/tables/:id/start", async (req, res) => {
    try {
      const { userId } = req.body || {};
      const table = await gameApi.startGame(req.params.id);
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to start game" });
    }
  });

  app.post("/api/game/tables/:id/hit", async (req, res) => {
    try {
      const { userId, seatIndex } = req.body || {};
      const table = await gameApi.hit(req.params.id, Number(seatIndex));
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to hit" });
    }
  });

  app.post("/api/game/tables/:id/stand", async (req, res) => {
    try {
      const { userId, seatIndex } = req.body || {};
      const table = await gameApi.stand(req.params.id, Number(seatIndex));
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to stand" });
    }
  });

  app.post("/api/game/tables/:id/double", async (req, res) => {
    try {
      const { userId, seatIndex } = req.body || {};
      const table = await gameApi.doubleDown(req.params.id, Number(seatIndex));
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to double down" });
    }
  });

  app.post("/api/game/tables/:id/split", async (req, res) => {
    try {
      const { userId, seatIndex } = req.body || {};
      const table = await gameApi.split(req.params.id, Number(seatIndex));
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to split" });
    }
  });

  app.post("/api/game/tables/:id/insurance", async (req, res) => {
    try {
      const { userId, seatIndex } = req.body || {};
      const table = await gameApi.buyInsurance(req.params.id, Number(seatIndex));
      res.json(buildStatePayload(userId, { table }));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to buy insurance" });
    }
  });

  app.post("/api/game/tables/:id/dealer-play", async (req, res) => {
    try {
      const { userId } = req.body || {};
      const result = await gameApi.dealerPlayAndResolve(req.params.id);
      res.json(buildStatePayload(userId, result));
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to resolve dealer hand" });
    }
  });

  app.get("/api/stats", (req, res) => {
    const ownerAuthorized = isAuthorizedCreator(req);
    const liveInstances = Array.from(hostedRoomInstances.values());

    if (liveInstances.length > 0) {
      const rooms: Array<{
        id: string;
        name: string;
        mode: string;
        status: string;
        roundsPlayed: number;
        visits: number;
        seatedPlayers: number;
        maxSeats: number;
      }> = [];
      let totalRoundsPlayed = 0;
      let totalVisits = 0;
      let seatedPlayersCount = 0;
      let tokensIssued = 0;
      let tokensPaidOut = 0;
      let totalRefillsCount = 0;
      const knownUsers = new Set<string>(Object.keys(persistedPlayerWallets));

      for (const inst of liveInstances) {
        const s = inst.state || {};
        if (Array.isArray(s.players)) {
          for (const pid of s.players) {
            if (typeof pid === "string" && !pid.startsWith("bot_")) knownUsers.add(pid);
          }
        }
        tokensIssued += Number(s.totalTokensIssued) || 0;
        tokensPaidOut += Number(s.totalTokensPaidOut) || 0;
        totalRefillsCount += Number(s.totalRefillsCount) || 0;

        const addRoomSummary = (tbl: any, id: string, defaultName: string) => {
          if (!tbl || tbl.status === "closed") return;
          const seatsArr: any[] = Array.isArray(tbl.seats) ? tbl.seats : [];
          const seated = seatsArr.filter((seat) => Boolean(seat?.playerId || seat?.userId)).length;
          const rounds = Number(tbl.roundsPlayed) || 0;
          const visits = Number(tbl.visits) || 0;
          totalRoundsPlayed += rounds;
          totalVisits += visits;
          seatedPlayersCount += seated;
          rooms.push({
            id,
            name: typeof tbl.name === "string" && tbl.name ? tbl.name : defaultName,
            mode: tbl.mode === "tournament" ? "tournament" : "regular",
            status: tbl.status || "waiting",
            roundsPlayed: rounds,
            visits,
            seatedPlayers: seated,
            maxSeats:
              Number(tbl.maxSeats) || seatsArr.filter((seat) => !seat?.isSplitHand).length || 7,
          });
        };

        addRoomSummary(s, inst.roomId === "table_1" ? "table_1" : inst.roomId, "Table #1");
        if (s.customTables && typeof s.customTables === "object") {
          for (const [cid, ct] of Object.entries(s.customTables)) {
            addRoomSummary(ct, cid, cid);
          }
        }
      }

      res.json({
        gameId: resolveServerGameId(req) || "royal-blackjack",
        rulesVersion: ROYAL_BLACKJACK_RULES_VERSION,
        uptimeSeconds: Math.floor(process.uptime()),
        activeRoomsCount: rooms.length,
        seatedPlayersCount,
        totalRoundsPlayed,
        totalVisits,
        totalUsersCount: Math.max(knownUsers.size, Object.keys(usersDb).length),
        houseDistributedTokens: tokensIssued + tokensPaidOut,
        tokensIssued,
        tokensPaidOut,
        totalRefillsCount,
        isCreator: ownerAuthorized,
        isGameOwner: ownerAuthorized,
        rooms,
      });
      return;
    }

    reconcileSystemTables();
    const allTables = Object.values(tablesDb);
    const activeRooms = allTables.filter((t) => t.status !== "closed");
    const totalRoundsPlayed = allTables.reduce((sum, t) => sum + (t.roundsPlayed || 0), 0);
    const totalVisits = allTables.reduce((sum, t) => sum + (t.visits || 0), 0);
    const seatedPlayers = activeRooms.reduce(
      (sum, t) => sum + t.seats.filter((s) => s.userId !== null).length,
      0
    );

    const tokensIssued = houseStats.totalTokensIssuedByHouse;
    const tokensPaidOut = houseStats.totalTokensPaidOutToPlayers;

    res.json({
      gameId: resolveServerGameId(req) || "royal-blackjack",
      rulesVersion: ROYAL_BLACKJACK_RULES_VERSION,
      uptimeSeconds: Math.floor(process.uptime()),
      activeRoomsCount: activeRooms.length,
      seatedPlayersCount: seatedPlayers,
      totalRoundsPlayed,
      totalVisits,
      totalUsersCount: Object.keys(usersDb).length,
      houseDistributedTokens: tokensIssued + tokensPaidOut,
      tokensIssued,
      tokensPaidOut,
      totalRefillsCount: houseStats.totalRefillsCount,
      isCreator: ownerAuthorized,
      isGameOwner: ownerAuthorized,
      rooms: activeRooms.map((r) => ({
        id: r.id,
        name: r.name,
        mode: r.settings.mode || "regular",
        status: r.status,
        roundsPlayed: r.roundsPlayed,
        visits: r.visits,
        seatedPlayers: r.seats.filter((s) => s.userId !== null).length,
        maxSeats: r.settings.maxSeats,
      })),
    });
  });
}
