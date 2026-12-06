import {
  fetchMatchReplay,
  fetchPlayerMatchHistory,
  type ArchiveHistoryEntry,
  type ArchiveHistoryPage,
  type MatchReplayResult,
} from "@randseed/game-sdk";
import { resolveRoomBaseUrl, safeGetRandseedGameId } from "./env";
import { getActiveLocalSimHost, getRandseedRoomAllocation } from "./roomClientManager";

export interface PersonalArchiveFetchResult {
  items: ArchiveHistoryEntry[];
  total: number;
  error: string | null;
}

export async function fetchAllRandseedMatchHistory(options?: {
  pageSize?: number;
  maxPages?: number;
}): Promise<PersonalArchiveFetchResult> {
  const simHost = getActiveLocalSimHost();
  if (simHost) {
    const page = simHost.getArchivePage(options?.pageSize ?? 100, 0);
    return {
      items: page.items,
      total: page.pagination?.total ?? page.items.length,
      error: null,
    };
  }
  const gameId = safeGetRandseedGameId() || getRandseedRoomAllocation()?.scope.gameId;
  if (!gameId) {
    return {
      items: [],
      total: 0,
      error: "Game ID is unavailable until the room session connects.",
    };
  }

  const pageSize = Math.min(100, Math.max(1, Math.trunc(options?.pageSize ?? 100)));
  const maxPages = Math.max(1, Math.trunc(options?.maxPages ?? 10));
  const baseUrl = resolveRoomBaseUrl();
  const allItems: ArchiveHistoryEntry[] = [];
  let total = 0;

  try {
    for (let pageIndex = 0; pageIndex < maxPages; pageIndex++) {
      const offset = pageIndex * pageSize;
      const page = await fetchPlayerMatchHistory({
        gameId,
        playerId: "me",
        baseUrl,
        limit: pageSize,
        offset,
      });
      total = page.pagination?.total ?? allItems.length + page.items.length;
      if (page.items.length > 0) {
        allItems.push(...page.items);
      }
      if (page.items.length < pageSize || allItems.length >= total) {
        break;
      }
    }
    return {
      items: allItems,
      total: Math.max(total, allItems.length),
      error: null,
    };
  } catch (err: unknown) {
    return {
      items: allItems,
      total: allItems.length,
      error:
        err instanceof Error && err.message
          ? err.message
          : "Failed to load persistent player archive.",
    };
  }
}

export async function fetchRandseedMatchHistory(options?: {
  limit?: number;
  offset?: number;
}): Promise<ArchiveHistoryPage | null> {
  const simHost = getActiveLocalSimHost();
  if (simHost) {
    return simHost.getArchivePage(options?.limit ?? 50, options?.offset ?? 0);
  }
  const gameId = safeGetRandseedGameId() || getRandseedRoomAllocation()?.scope.gameId;
  if (!gameId) return null;
  try {
    return await fetchPlayerMatchHistory({
      gameId,
      baseUrl: resolveRoomBaseUrl(),
      ...(options?.limit !== undefined ? { limit: options.limit } : {}),
      ...(options?.offset !== undefined ? { offset: options.offset } : {}),
    });
  } catch {
    return null;
  }
}

export async function fetchRandseedMatchReplay(matchId: string): Promise<MatchReplayResult | null> {
  const gameId = safeGetRandseedGameId() || getRandseedRoomAllocation()?.scope.gameId;
  if (!gameId || !matchId) return null;
  try {
    return await fetchMatchReplay({
      gameId,
      matchId,
      baseUrl: resolveRoomBaseUrl(),
    });
  } catch {
    return null;
  }
}
