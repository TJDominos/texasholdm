import {
  isRandseedRoomConnected,
  sendRandseedRoomAction,
  sendRandseedRoomActionConfirmed,
  type RoomPlayer,
} from '../../lib/randseedRuntime';
import type { GameStore } from './types';

type SetFn = (
  partial: Partial<GameStore> | ((state: GameStore) => Partial<GameStore>)
) => void;
type GetFn = () => GameStore;

export const WALLET_AUTO_RETRY_DELAYS_MS = [1200, 2500, 5000] as const;

const NON_RETRYABLE_WALLET_CODES = new Set([
  'GAME_DATA_DISABLED',
  'GAME_DATA_SCOPE_UNAVAILABLE',
  'WALLET_RETIRED',
  'WALLET_CHECKPOINT_REQUIRED',
  'WALLET_CHECKPOINT_MISMATCH',
  'WALLET_INVALID_RECORD',
  'WALLET_INVALID_COMMIT',
  'WALLET_INVALID_BALANCE',
  'WALLET_IN_USE',
]);

export function isNonRetryableWalletCode(code: string | null | undefined): boolean {
  return Boolean(code && NON_RETRYABLE_WALLET_CODES.has(code));
}

export function buildRoomSnapshotSignature(params: {
  roomState: Record<string, any>;
  resolvedId: string;
  confirmedOwner: boolean;
  isMatchTransitioning: boolean;
  walletStatus: GameStore['walletStatus'];
  serverBalance: number;
  serverDailyClaimDay: string | null;
  serverDailyClaimAtMs: number | null;
  serverNextDailyClaimAtMs: number | null;
  serverTimeMs: number | null;
  sdkPlayers?: RoomPlayer[];
}): string {
  const {
    roomState,
    resolvedId,
    confirmedOwner,
    isMatchTransitioning,
    walletStatus,
    serverBalance,
    serverDailyClaimDay,
    serverDailyClaimAtMs,
    serverNextDailyClaimAtMs,
    serverTimeMs,
    sdkPlayers,
  } = params;
  const rosterSig = Array.isArray(sdkPlayers)
    ? sdkPlayers
        .map(
          (rp) =>
            `${rp.playerId}:${rp.displayName ?? ''}:${rp.avatarUrl ?? ''}:${
              rp.isGameCreator === true ? '1' : '0'
            }`
        )
        .join(',')
    : '';
  const disconnectedSig = Array.isArray(roomState.disconnectedPlayerIds)
    ? roomState.disconnectedPlayerIds.join(',')
    : '';
  const placeBetsGuardSig =
    typeof roomState.actionGuards?.placeBets === 'string'
      ? roomState.actionGuards.placeBets
      : '';
  const joinSeatGuardSig = roomState.actionGuards?.joinSeatBySeat
    ? Object.entries(roomState.actionGuards.joinSeatBySeat as Record<string, string>)
        .map(([k, v]) => `${k}=${v}`)
        .join(',')
    : '';
  const fbArr = Array.isArray(roomState._privateState?.recentPurchaseFeedback)
    ? (roomState._privateState.recentPurchaseFeedback as Array<Record<string, unknown>>)
    : [];
  const latestFb = fbArr[0];
  const fbSig = latestFb
    ? `${fbArr.length}:${String(latestFb.requestId ?? '')}:${String(latestFb.status ?? '')}`
    : '0';
  return `${roomState.matchId ?? ''}:${roomState.matchSeq ?? 0}:${Number(roomState.viewRev || 0)}:${resolvedId}:${confirmedOwner ? '1' : '0'}:${isMatchTransitioning ? '1' : '0'}:${walletStatus}:${serverBalance}:${serverDailyClaimDay ?? ''}:${serverDailyClaimAtMs ?? ''}:${serverNextDailyClaimAtMs ?? ''}:${serverTimeMs ?? ''}:${fbSig}:${placeBetsGuardSig}:${joinSeatGuardSig}:${rosterSig}:${disconnectedSig}`;
}

export function createWalletSyncCoordinator(
  set: SetFn,
  get: GetFn,
  getLatestRoomState: () => Record<string, any> | null
) {
  let walletScope = '';
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let autoRetryCount = 0;
  let terminalFailure = false;
  let pendingProfileSync: { name: string; avatar?: string } | null = null;

  const clearRetryTimer = () => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const flushProfileSync = () => {
    const profile = pendingProfileSync;
    if (!profile || !isRandseedRoomConnected()) return;
    pendingProfileSync = null;
    const uid = get().currentUser?.id;
    const latest = getLatestRoomState();
    const sameName = Boolean(uid && latest?.playerNames?.[uid] === profile.name);
    const sameAvatar = !profile.avatar || Boolean(uid && latest?.playerAvatars?.[uid] === profile.avatar);
    if (sameName && sameAvatar) return;
    void sendRandseedRoomAction({
      action: 'sync_profile',
      name: profile.name,
      ...(profile.avatar && profile.avatar.length <= 4096 ? { avatar: profile.avatar } : {}),
    }).catch(() => false);
  };

  const scheduleAutoRetry = (scope: string) => {
    if (autoRetryCount >= WALLET_AUTO_RETRY_DELAYS_MS.length) return false;
    const delay = WALLET_AUTO_RETRY_DELAYS_MS[autoRetryCount++];
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (scope === walletScope && get().walletStatus !== 'ready') {
        void loadWallet(false);
      }
    }, delay);
    return true;
  };

  const loadWallet = async (manual = false) => {
    const scope = walletScope;
    const { roomStatus, walletStatus, isWalletLoading, isMatchTransitioning } = get();
    if (!scope || roomStatus !== 'connected' || walletStatus === 'ready' || isWalletLoading || isMatchTransitioning) {
      return;
    }
    clearRetryTimer();
    if (manual) {
      autoRetryCount = 0;
      terminalFailure = false;
    }
    set({ isWalletLoading: true, walletLoadError: null, walletLoadCode: null });

    let error: string | null = null;
    let errorCode: string | null = null;
    try {
      const result = await sendRandseedRoomActionConfirmed({ action: 'load_wallet' });
      if (!result.ok) {
        errorCode = result.code ?? null;
        error = result.error || 'Could not load your wallet. Try again.';
      }
    } catch {
      errorCode = 'WALLET_UNAVAILABLE';
      error = 'Could not load your wallet. Try again.';
    }

    if (scope !== walletScope) return;
    const latestStatus = get().walletStatus;
    if (latestStatus === 'ready') {
      autoRetryCount = 0;
      terminalFailure = false;
      set({ isWalletLoading: false, walletLoadError: null, walletLoadCode: null });
      flushProfileSync();
      return;
    }
    if (!error) {
      set({ isWalletLoading: false, walletLoadError: null, walletLoadCode: null });
      scheduleAutoRetry(scope);
      return;
    }

    const nonRetryable = latestStatus === 'in_use' || isNonRetryableWalletCode(errorCode);
    if (nonRetryable) terminalFailure = true;
    set({
      isWalletLoading: false,
      walletLoadError: error,
      walletLoadCode: errorCode ?? (latestStatus === 'in_use' ? 'WALLET_IN_USE' : null),
    });
    if (nonRetryable || !scheduleAutoRetry(scope)) {
      flushProfileSync();
    }
  };

  return {
    loadWallet,
    updateScope(nextScope: string, walletStatus: GameStore['walletStatus']): boolean {
      const changed = nextScope !== walletScope;
      walletScope = nextScope;
      if (changed || walletStatus === 'ready') {
        clearRetryTimer();
        autoRetryCount = 0;
        terminalFailure = false;
      }
      return changed;
    },
    onSnapshotApplied(
      walletStatus: GameStore['walletStatus'],
      newWalletScope: boolean,
      isMatchTransitioning: boolean
    ) {
      if (walletStatus === 'ready') {
        flushProfileSync();
      } else if (
        !isMatchTransitioning &&
        !get().isWalletLoading &&
        !retryTimer &&
        !terminalFailure &&
        (newWalletScope || walletStatus === 'pending')
      ) {
        void loadWallet(false);
      }
    },
    queueProfileSync(name: string, avatar?: string) {
      pendingProfileSync = { name, avatar };
      if (get().walletStatus === 'ready' && !get().isWalletLoading) {
        flushProfileSync();
      }
    },
    onConnectionStatus(status: GameStore['roomStatus']) {
      if (status !== 'connected') {
        clearRetryTimer();
        set({ isWalletLoading: false });
      } else if (
        get().walletStatus === 'pending' &&
        !get().isWalletLoading &&
        !retryTimer &&
        !terminalFailure
      ) {
        void loadWallet(false);
      }
    },
  };
}
