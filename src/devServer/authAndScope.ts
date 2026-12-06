import type express from "express";
import type http from "node:http";
import type { Duplex } from "node:stream";
import { ROYAL_BLACKJACK_RULES_VERSION } from "../backend/platformContract";

export const RANDSEED_GAME_ID = (process.env.RANDSEED_GAME_ID || process.env.GAME_ID || "").trim();
export const LOCAL_PREVIEW_GAME_ID = /^[A-Za-z0-9_-]{1,64}$/.test(RANDSEED_GAME_ID)
  ? RANDSEED_GAME_ID
  : "royal-blackjack-preview";
export const CREATOR_SECRET =
  process.env.CREATOR_SECRET || process.env.PUBLISHER_SECRET || "royal-blackjack-publisher";
export const CREATOR_EMAIL = (
  process.env.CREATOR_EMAIL ||
  process.env.PUBLISHER_EMAIL ||
  "SnS.Bruce@gmail.com"
).toLowerCase();
export const ROOM_ENVIRONMENT = process.env.NODE_ENV || "development";

export interface MatchedPlayerInfo {
  playerId: string;
  name?: string;
  avatar?: string;
  isCreator?: boolean;
}

export interface ActionReceiptFrame {
  actionId: string;
  playerId: string;
  expectedTick: number;
  committedTick: number;
  status: "applied" | "rejected" | "unresolved";
  code?: string;
}

export interface HostedRoomInstance {
  roomId: string;
  matchId: string;
  matchSeq: number;
  tick: number;
  startedAtMs: number;
  gameOverAtMs?: number;
  scope: { gameId: string; environment: string; versionId: string };
  state: any;
  playerViews?: Record<string, any>;
  broadcasts: any[];
  gameResult: any;
  matchStatsByPlayer: Record<string, Record<string, number>>;
  sockets: Set<{ socket: Duplex; playerId: string; lastSeenMs: number }>;
  playerJoinedAt: Map<string, number>;
  observationGenerations: Map<string, number>;
  nextGenerationSeq: number;
  generationToPlayer: Map<number, MatchedPlayerInfo>;
  lastMatchedPlayer?: MatchedPlayerInfo;
  recentActionReceipts?: ActionReceiptFrame[];
}

export function getFirstHeader(
  headers: http.IncomingHttpHeaders,
  name: string
): string | undefined {
  const val = headers[name];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return undefined;
}

export function isAuthorizedCreator(req: express.Request | http.IncomingMessage): boolean {
  const headers = req.headers || {};
  const headerKey =
    getFirstHeader(headers, "x-creator-key") || getFirstHeader(headers, "x-publisher-key");
  const userRoleHeader = (
    getFirstHeader(headers, "x-user-role") ||
    getFirstHeader(headers, "x-randseed-role") ||
    ""
  ).toLowerCase();
  const ownerFlagHeader = (
    getFirstHeader(headers, "x-randseed-game-owner") ||
    getFirstHeader(headers, "x-randseed-is-owner") ||
    getFirstHeader(headers, "x-game-owner") ||
    ""
  ).toLowerCase();
  const authHeader = getFirstHeader(headers, "authorization");
  const bearerToken =
    authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
  const reqQuery =
    "query" in req && req.query ? (req.query as Record<string, unknown>) : undefined;
  const queryKey =
    typeof reqQuery?.creatorKey === "string"
      ? reqQuery.creatorKey
      : typeof reqQuery?.publisherKey === "string"
      ? reqQuery.publisherKey
      : undefined;
  const headerEmail = (
    getFirstHeader(headers, "x-creator-email") ||
    getFirstHeader(headers, "x-publisher-email") ||
    ""
  ).toLowerCase();

  if (
    ownerFlagHeader === "true" ||
    ownerFlagHeader === "1" ||
    userRoleHeader === "owner" ||
    userRoleHeader === "creator" ||
    headerKey === CREATOR_SECRET ||
    headerKey === "royal-blackjack-creator" ||
    bearerToken === CREATOR_SECRET ||
    queryKey === CREATOR_SECRET
  ) {
    return true;
  }
  if (headerEmail && headerEmail === CREATOR_EMAIL) {
    return true;
  }
  return false;
}

export function resolveServerGameId(req?: express.Request | http.IncomingMessage): string {
  if (RANDSEED_GAME_ID) return RANDSEED_GAME_ID;
  const headers = req?.headers || {};
  const headerGameId =
    (headers["x-randseed-game-id"] as string) || (headers["x-game-id"] as string);
  if (typeof headerGameId === "string" && headerGameId.trim()) {
    return headerGameId.trim();
  }
  const reqAny = req as express.Request | undefined;
  if (typeof reqAny?.body?.gameId === "string" && reqAny.body.gameId.trim()) {
    return reqAny.body.gameId.trim();
  }
  if (typeof reqAny?.query?.gameId === "string" && reqAny.query.gameId.trim()) {
    return reqAny.query.gameId.trim();
  }
  return LOCAL_PREVIEW_GAME_ID;
}

export function buildRoomScope(gameId: string) {
  return {
    gameId,
    environment: ROOM_ENVIRONMENT,
    versionId: ROYAL_BLACKJACK_RULES_VERSION,
  };
}

export function parseCookies(cookieHeader = ""): Record<string, string> {
  const cookies: Record<string, string> = {};
  cookieHeader.split(";").forEach((pair) => {
    const idx = pair.indexOf("=");
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = decodeURIComponent(pair.slice(idx + 1).trim());
      cookies[k] = v;
    }
  });
  return cookies;
}

export function sanitizeSdkDisplayName(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const stripped = raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim();
  const cleaned = Array.from(stripped).slice(0, 60).join("").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

export function sanitizeSdkAvatarUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4096 || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return undefined;
  }
  if (/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" && !parsed.username && !parsed.password && !parsed.hash) {
      return trimmed;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function encodeWsTextFrame(text: string): Buffer {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

export function encodeWsControlFrame(opcode: number, payload: Buffer = Buffer.alloc(0)): Buffer {
  const body = payload.length > 125 ? payload.subarray(0, 125) : payload;
  const header = Buffer.allocUnsafe(2);
  header[0] = 0x80 | (opcode & 0x0f);
  header[1] = body.length;
  return body.length > 0 ? Buffer.concat([header, body]) : header;
}

export function resolveAuthenticatedPlatformPlayer(
  req: express.Request | http.IncomingMessage,
  hostedRoomInstances: Map<string, HostedRoomInstance>,
  roomIdHint?: string
): MatchedPlayerInfo {
  const headers = req.headers || {};
  const headerPlayerId =
    (headers["x-randseed-player-id"] as string) ||
    (headers["x-player-id"] as string) ||
    (headers["x-user-id"] as string);
  const headerName =
    (headers["x-randseed-player-name"] as string) ||
    (headers["x-player-name"] as string) ||
    (headers["x-user-name"] as string);
  const headerAvatar =
    (headers["x-randseed-player-avatar"] as string) || (headers["x-player-avatar"] as string);

  const cookies = parseCookies(headers.cookie || "");
  const cookiePlayerId =
    cookies["rs_player_id"] || cookies["randseed_player_id"] || cookies["player_id"];
  const cookieName = cookies["rs_player_name"] || cookies["player_name"];

  const body = (req as express.Request).body;
  const query = (req as express.Request).query;
  const parsedUrl = (() => {
    try {
      return new URL(req.url || "/", `http://${headers.host || "localhost"}`);
    } catch {
      return null;
    }
  })();

  const targetRoomId =
    roomIdHint ||
    (typeof body?.roomId === "string" && body.roomId) ||
    (typeof (req as express.Request).params?.roomId === "string" &&
      (req as express.Request).params.roomId) ||
    "room_main";
  const inst = hostedRoomInstances.get(targetRoomId);

  const rawGen =
    query?.observationGeneration ??
    parsedUrl?.searchParams.get("observationGeneration") ??
    body?.observationGeneration ??
    body?.startupGeneration;
  const genNum =
    typeof rawGen === "number" ? rawGen : typeof rawGen === "string" ? Number(rawGen) : NaN;
  const genMatchedPlayer =
    Number.isSafeInteger(genNum) && genNum >= 1 ? inst?.generationToPlayer.get(genNum) : undefined;

  const explicitId =
    headerPlayerId ||
    genMatchedPlayer?.playerId ||
    cookiePlayerId ||
    (typeof body?.playerId === "string" && body.playerId) ||
    (typeof body?.userId === "string" && body.userId) ||
    (typeof query?.playerId === "string" && query.playerId) ||
    parsedUrl?.searchParams.get("playerId") ||
    inst?.lastMatchedPlayer?.playerId ||
    "player_1";

  return {
    playerId: explicitId.trim(),
    name:
      headerName ||
      genMatchedPlayer?.name ||
      cookieName ||
      body?.name ||
      inst?.lastMatchedPlayer?.name,
    avatar:
      headerAvatar ||
      genMatchedPlayer?.avatar ||
      body?.avatar ||
      inst?.lastMatchedPlayer?.avatar,
    isCreator: Boolean(
      isAuthorizedCreator(req) ||
        genMatchedPlayer?.isCreator ||
        inst?.lastMatchedPlayer?.isCreator
    ),
  };
}
