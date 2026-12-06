import { isRandseedPlatformHosted } from '../../lib/randseedRuntime';
import type { GameRecord, User } from './types';

const CLIENT_ACCOUNT_STORAGE_KEY = 'rs_royal_bj_account_v1';

export interface ClientPersistedAccount {
  userId: string;
  name: string;
  avatar?: string;
  balance: number;
  lastDailyClaimDay?: string;
  isCreator: boolean;
  records: GameRecord[];
  updatedAt: number;
}

/**
 * Local browser cache fallback is STRICTLY disabled in RandSeed platform-hosted
 * deployments so authoritative room state and platform durable storage remain the sole source of truth.
 */
function canUseLocalAccountCache(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  return !isRandseedPlatformHosted();
}

export function readClientAccountsMap(): Record<string, ClientPersistedAccount> {
  if (!canUseLocalAccountCache()) return {};
  try {
    const raw = window.localStorage.getItem(CLIENT_ACCOUNT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, ClientPersistedAccount>;
    }
  } catch {
    // Ignore storage read error
  }
  return {};
}

export function getClientPersistedAccount(userId?: string): ClientPersistedAccount | null {
  if (!canUseLocalAccountCache() || !userId || userId === 'connecting_player') return null;
  const map = readClientAccountsMap();
  return map[userId] || null;
}

export function getLastClientPersistedAccount(): ClientPersistedAccount | null {
  if (!canUseLocalAccountCache()) return null;
  const map = readClientAccountsMap();
  let latest: ClientPersistedAccount | null = null;
  for (const entry of Object.values(map)) {
    if (
      entry &&
      typeof entry.userId === 'string' &&
      entry.userId !== 'connecting_player' &&
      typeof entry.balance === 'number'
    ) {
      if (!latest || (entry.updatedAt || 0) > (latest.updatedAt || 0)) {
        latest = entry;
      }
    }
  }
  return latest;
}

export function saveClientPersistedAccount(
  user: User,
  records: GameRecord[],
  lastDailyClaimDay?: string | null
): void {
  if (!canUseLocalAccountCache() || !user?.id || user.id === 'connecting_player') {
    return;
  }
  try {
    const map = readClientAccountsMap();
    const prevClaimDay = map[user.id]?.lastDailyClaimDay;
    const cleanNextDay =
      typeof lastDailyClaimDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lastDailyClaimDay)
        ? lastDailyClaimDay
        : undefined;
    const mergedClaimDay =
      cleanNextDay && prevClaimDay
        ? cleanNextDay >= prevClaimDay
          ? cleanNextDay
          : prevClaimDay
        : cleanNextDay || prevClaimDay;

    map[user.id] = {
      userId: user.id,
      name: user.name || 'Player',
      avatar: user.avatar,
      balance: Math.max(0, Math.round(Number(user.balance) || 0)),
      ...(mergedClaimDay ? { lastDailyClaimDay: mergedClaimDay } : {}),
      isCreator: Boolean(user.isCreator),
      records: Array.isArray(records) ? records.slice(0, 100) : [],
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(CLIENT_ACCOUNT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage write error
  }
}
