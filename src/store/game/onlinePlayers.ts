import { ROYAL_BLACKJACK_RULES_VERSION } from '../../backend/platformContract';
import {
  GAME_SLUG,
  RANDSEED_GAME_ID,
  formatOpaquePlayerId,
  getRandseedOnlinePlayers,
  type RoomPlayer,
} from '../../lib/randseedRuntime';
import { sessionStartedAtMs } from './snapshotMapper';
import { DEFAULT_GAME_COINS, type OnlinePlayerEntry, type Table, type User } from './types';

export function buildOnlinePlayersList(
  tables: Record<string, Table>,
  currentUser: User | null,
  roomPlayers?: RoomPlayer[],
  roomState?: Record<string, any> | null
): OnlinePlayerEntry[] {
  const map = new Map<string, OnlinePlayerEntry>();
  const sdkPlayers = roomPlayers ?? getRandseedOnlinePlayers();
  const stateNames: Record<string, string> =
    roomState?.playerNames && typeof roomState.playerNames === 'object'
      ? roomState.playerNames
      : {};
  const stateAvatars: Record<string, string> =
    roomState?.playerAvatars && typeof roomState.playerAvatars === 'object'
      ? roomState.playerAvatars
      : {};

  const findPlayerTableInfo = (uid: string) => {
    for (const t of Object.values(tables)) {
      if (t.status === 'closed' || t.status === 'closing') continue;
      const seat = t.seats.find((s) => s.userId === uid);
      if (seat) {
        return {
          tableId: t.id,
          tableName: t.name,
          isPlaying: Boolean(seat.hand && t.status === 'playing'),
          seatName: seat.name,
          seatAvatar: seat.avatar,
        };
      }
    }
    return null;
  };

  const disconnectedSet = new Set<string>(
    Array.isArray(roomState?.disconnectedPlayerIds)
      ? roomState.disconnectedPlayerIds.filter((id: unknown): id is string => typeof id === 'string')
      : []
  );

  for (const rp of sdkPlayers) {
    if (!rp || typeof rp.playerId !== 'string') continue;
    const uid = rp.playerId.trim();
    if (!uid || uid.startsWith('bot_')) continue;
    const isMe = currentUser?.id === uid;
    const tableInfo = findPlayerTableInfo(uid);
    const sdkDisplayName =
      typeof rp.displayName === 'string' && rp.displayName.trim() ? rp.displayName.trim() : '';
    const sdkAvatarUrl =
      typeof rp.avatarUrl === 'string' && rp.avatarUrl.trim() ? rp.avatarUrl.trim() : '';
    const resolvedName =
      sdkDisplayName ||
      (isMe && currentUser?.name && currentUser.name !== 'Player' ? currentUser.name : '') ||
      (stateNames[uid] && stateNames[uid] !== uid ? stateNames[uid] : '') ||
      tableInfo?.seatName ||
      formatOpaquePlayerId(uid);
    const resolvedAvatar =
      sdkAvatarUrl ||
      (isMe ? currentUser?.avatar : undefined) ||
      stateAvatars[uid] ||
      tableInfo?.seatAvatar ||
      undefined;

    map.set(uid, {
      userId: uid,
      name: resolvedName,
      avatar: resolvedAvatar,
      isGameCreator: rp.isGameCreator === true,
      joinedAt: rp.joinedAt,
      tableId: tableInfo?.tableId,
      tableName: tableInfo?.tableName,
      isPlaying: tableInfo?.isPlaying ?? false,
      isDisconnected: disconnectedSet.has(uid),
    });
  }

  const hasLiveSdkRoster = Array.isArray(sdkPlayers) && sdkPlayers.length > 0;
  if (!hasLiveSdkRoster) {
    const statePlayerIds: string[] = Array.isArray(roomState?.players) ? roomState.players : [];
    for (const rawId of statePlayerIds) {
      if (typeof rawId !== 'string') continue;
      const uid = rawId.trim();
      if (!uid || uid.startsWith('bot_') || map.has(uid)) continue;
      const isMe = currentUser?.id === uid;
      const tableInfo = findPlayerTableInfo(uid);
      const resolvedName =
        (isMe && currentUser?.name && currentUser.name !== 'Player' ? currentUser.name : '') ||
        (stateNames[uid] && stateNames[uid] !== uid ? stateNames[uid] : '') ||
        tableInfo?.seatName ||
        (isMe && currentUser?.name ? currentUser.name : '') ||
        formatOpaquePlayerId(uid);
      const resolvedAvatar =
        (isMe ? currentUser?.avatar : undefined) ||
        stateAvatars[uid] ||
        tableInfo?.seatAvatar ||
        undefined;

      map.set(uid, {
        userId: uid,
        name: resolvedName,
        avatar: resolvedAvatar,
        tableId: tableInfo?.tableId,
        tableName: tableInfo?.tableName,
        isPlaying: tableInfo?.isPlaying ?? false,
        isDisconnected: disconnectedSet.has(uid),
      });
    }
  }

  for (const t of Object.values(tables)) {
    if (t.status === 'closed' || t.status === 'closing') continue;
    for (const s of t.seats) {
      if (!s.userId || s.userId.startsWith('bot_')) continue;
      const uid = s.userId;
      if (map.has(uid)) {
        const existing = map.get(uid)!;
        if (!existing.tableId) {
          existing.tableId = t.id;
          existing.tableName = t.name;
          existing.isPlaying = Boolean(s.hand && t.status === 'playing');
        }
        continue;
      }
      if (hasLiveSdkRoster && !disconnectedSet.has(uid)) continue;
      const isMe = currentUser?.id === uid;
      const resolvedName =
        (isMe && currentUser?.name && currentUser.name !== 'Player' ? currentUser.name : '') ||
        (s.name && s.name !== uid ? s.name : '') ||
        (stateNames[uid] && stateNames[uid] !== uid ? stateNames[uid] : '') ||
        (isMe && currentUser?.name ? currentUser.name : '') ||
        formatOpaquePlayerId(uid);
      const resolvedAvatar =
        (isMe ? currentUser?.avatar : undefined) ||
        s.avatar ||
        stateAvatars[uid] ||
        undefined;

      map.set(uid, {
        userId: uid,
        name: resolvedName,
        avatar: resolvedAvatar,
        tableId: t.id,
        tableName: t.name,
        isPlaying: Boolean(s.hand && t.status === 'playing'),
        isDisconnected: disconnectedSet.has(uid),
      });
    }
  }

  if (
    currentUser?.id &&
    (currentUser.id !== 'connecting_player' || map.size === 0) &&
    !map.has(currentUser.id)
  ) {
    const tableInfo = findPlayerTableInfo(currentUser.id);
    map.set(currentUser.id, {
      userId: currentUser.id,
      name: currentUser.name || 'Player',
      avatar: currentUser.avatar,
      isGameCreator: Boolean(currentUser.isCreator),
      tableId: tableInfo?.tableId,
      tableName: tableInfo?.tableName,
      isPlaying: tableInfo?.isPlaying ?? false,
      isDisconnected: disconnectedSet.has(currentUser.id),
    });
  }

  return Array.from(map.values());
}

export function computeRuntimeGameStats(
  tables: Record<string, Table>,
  onlinePlayers: OnlinePlayerEntry[],
  isGameOwner: boolean,
  latestRoomState: Record<string, any> | null
) {
  const allTables = Object.values(tables);
  const activeRooms = allTables.filter((t) => t.status !== 'closed');
  const totalRoundsPlayed = allTables.reduce((sum, t) => sum + (t.roundsPlayed || 0), 0);
  const totalVisits = allTables.reduce((sum, t) => sum + (t.visits || 0), 0);
  const seatedPlayers = activeRooms.reduce(
    (sum, t) => sum + t.seats.filter((s) => s.userId !== null).length,
    0
  );

  const onlinePlayersCount = onlinePlayers.length;
  const tokensIssued =
    Number(latestRoomState?.totalTokensIssued) || onlinePlayersCount * DEFAULT_GAME_COINS;
  const tokensPaidOut = Number(latestRoomState?.totalTokensPaidOut) || 0;
  const totalRefillsCount = Number(latestRoomState?.totalRefillsCount) || 0;

  return {
    gameId: RANDSEED_GAME_ID,
    slug: GAME_SLUG,
    rulesVersion: ROYAL_BLACKJACK_RULES_VERSION,
    uptimeSeconds: Math.max(1, Math.floor((Date.now() - sessionStartedAtMs) / 1000)),
    activeRoomsCount: activeRooms.length,
    seatedPlayersCount: seatedPlayers,
    totalRoundsPlayed,
    totalVisits,
    totalUsersCount: onlinePlayersCount,
    houseDistributedTokens: tokensIssued + tokensPaidOut,
    tokensIssued,
    tokensPaidOut,
    totalRefillsCount,
    isCreator: Boolean(isGameOwner),
    isGameOwner: Boolean(isGameOwner),
    rooms: activeRooms.map((r) => ({
      id: r.id,
      name: r.name,
      mode: r.settings.mode || 'regular',
      status: r.status,
      roundsPlayed: r.roundsPlayed,
      visits: r.visits,
      seatedPlayers: r.seats.filter((s) => s.userId !== null).length,
      maxSeats: r.settings.maxSeats,
    })),
  };
}
