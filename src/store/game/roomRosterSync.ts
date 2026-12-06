import {
  getRandseedCurrentPlayerProfile,
  getRandseedRoomAllocation,
  type RoomPlayer,
} from '../../lib/randseedRuntime';
import { buildOnlinePlayersList } from './onlinePlayers';
import type { GameStore, Table } from './types';

export function buildRosterStorePatch(
  state: GameStore,
  players: RoomPlayer[],
  latestOnlineRoomState: Record<string, any> | null
): Partial<GameStore> {
  const profileMap = new Map<string, RoomPlayer>();
  for (const rp of players) {
    if (rp && typeof rp.playerId === 'string' && rp.playerId.trim()) {
      profileMap.set(rp.playerId.trim(), rp);
    }
  }

  let nextUser = state.currentUser;
  let nextOwner = state.isGameOwner;
  const allocPlayerId =
    getRandseedRoomAllocation()?.playerId ||
    (players.length === 1 && typeof players[0]?.playerId === 'string'
      ? players[0].playerId.trim()
      : undefined);

  if (nextUser) {
    if (nextUser.id === 'connecting_player' && allocPlayerId) {
      nextUser = { ...nextUser, id: allocPlayerId };
    }
    const me = profileMap.get(nextUser.id);
    if (me) {
      const sdkName =
        typeof me.displayName === 'string' && me.displayName.trim()
          ? me.displayName.trim()
          : nextUser.name;
      const sdkAvatar =
        typeof me.avatarUrl === 'string' && me.avatarUrl.trim()
          ? me.avatarUrl.trim()
          : nextUser.avatar;
      if (me.isGameCreator === true) nextOwner = true;
      nextUser = {
        ...nextUser,
        name: sdkName,
        avatar: sdkAvatar,
        role: nextOwner ? 'creator' : 'player',
        isCreator: nextOwner,
      };
    }
  }

  const updatedTables: Record<string, Table> = {};
  for (const [tid, t] of Object.entries(state.tables)) {
    const hostEntry = t.houseId && t.houseId !== 'system' ? profileMap.get(t.houseId) : undefined;
    const nextHouseName =
      (typeof hostEntry?.displayName === 'string' && hostEntry.displayName.trim()) || t.houseName;
    const nextHouseAvatar =
      (typeof hostEntry?.avatarUrl === 'string' && hostEntry.avatarUrl.trim()) || t.houseAvatar;
    const nextSeats = t.seats.map((s) => {
      if (!s.userId) return s;
      const pEntry = profileMap.get(s.userId);
      if (!pEntry) return s;
      const sName =
        (typeof pEntry.displayName === 'string' && pEntry.displayName.trim()) || s.name;
      const sAvatar =
        (typeof pEntry.avatarUrl === 'string' && pEntry.avatarUrl.trim()) || s.avatar;
      return sName !== s.name || sAvatar !== s.avatar
        ? { ...s, name: sName, avatar: sAvatar }
        : s;
    });
    updatedTables[tid] = {
      ...t,
      houseName: nextHouseName,
      houseAvatar: nextHouseAvatar,
      seats: nextSeats,
    };
  }

  return {
    currentUser: nextUser,
    isGameOwner: nextOwner,
    tables: updatedTables,
    onlinePlayers: buildOnlinePlayersList(updatedTables, nextUser, players, latestOnlineRoomState),
  };
}

export async function resolveGameOwnerStatus(
  get: () => GameStore,
  set: (partial: Partial<GameStore> | ((s: GameStore) => Partial<GameStore>)) => void,
  getLatestRoomState: () => Record<string, any> | null
): Promise<boolean> {
  try {
    const metaOwner =
      typeof document !== 'undefined'
        ? (
            document.querySelector('meta[name="randseed-game-owner"]')?.getAttribute('content') ||
            document.querySelector('meta[name="randseed-is-owner"]')?.getAttribute('content') ||
            ''
          )
            .trim()
            .toLowerCase()
        : '';
    if (metaOwner === 'true' || metaOwner === '1') {
      set((state) => ({
        isGameOwner: true,
        currentUser: state.currentUser
          ? { ...state.currentUser, role: 'creator', isCreator: true }
          : null,
      }));
      return true;
    }

    const statsUrl = new URL('./api/stats', window.location.href).href;
    const res = await fetch(statsUrl, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return Boolean(get().isGameOwner);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) return Boolean(get().isGameOwner);
    const data = await res.json();
    const apiConfirmedOwner = Boolean(
      data && (data.isGameOwner === true || data.isCreator === true)
    );
    set((state) => {
      const sdkSelf = getRandseedCurrentPlayerProfile(state.currentUser?.id);
      const nextOwner = Boolean(
        state.isGameOwner ||
          apiConfirmedOwner ||
          sdkSelf?.isGameCreator === true ||
          getLatestRoomState()?._privateState?.isGameOwner === true
      );
      return {
        isGameOwner: nextOwner,
        currentUser: state.currentUser
          ? {
              ...state.currentUser,
              role: nextOwner ? 'creator' : 'player',
              isCreator: nextOwner,
            }
          : null,
      };
    });
    return Boolean(get().isGameOwner);
  } catch {
    return Boolean(get().isGameOwner);
  }
}
