import { sendRandseedRoomActionConfirmed } from '../../lib/randseedRuntime';
import { recordHumanBlackjackAction } from '../../lib/randseedAgentBridge';
import {
  getCoinPackByItemId,
  isValidPurchaseRequestId,
} from '../../backend/platform/coinPackCatalog';
import type { ActionOutcome, GameStore } from './types';

type SetFn = (partial: Partial<GameStore> | ((state: GameStore) => Partial<GameStore>)) => void;
type GetFn = () => GameStore;

export function getLocalCalendarDayKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generatePurchaseRequestUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createWalletActions(set: SetFn, get: GetFn) {
  let pendingCount = 0;
  const dispatchConfirmed = async (actionData: Record<string, any>): Promise<ActionOutcome> => {
    pendingCount += 1;
    if (pendingCount === 1) set({ isActionPending: true });
    try {
      return await sendRandseedRoomActionConfirmed(actionData);
    } finally {
      pendingCount = Math.max(0, pendingCount - 1);
      if (pendingCount === 0) set({ isActionPending: false });
    }
  };

  const inFlight = new Map<string, Promise<ActionOutcome>>();

  return {
    buyInTableChips: async (tableId: string, amount: number): Promise<ActionOutcome> => {
      const safeAmt = Math.round(Number(amount) || 0);
      if (safeAmt <= 0) {
        return { ok: false, code: 'INVALID_AMOUNT', error: 'Buy-in amount must be greater than 0.' };
      }
      const res = await dispatchConfirmed({ action: 'table_buy_in', tableId, amount: safeAmt });
      if (res.ok) recordHumanBlackjackAction({ action: 'table_buy_in', tableId, amount: safeAmt });
      return res;
    },

    unlockTableBalance: async (tableId: string): Promise<ActionOutcome> =>
      dispatchConfirmed({ action: 'unlock_table_balance', tableId }),

    refillGameCoins: async (tableId?: string): Promise<ActionOutcome> => {
      const { walletStatus, activeTableId, tables } = get();
      if (walletStatus !== 'ready') {
        return {
          ok: false,
          code: walletStatus === 'in_use' ? 'WALLET_IN_USE' : 'WALLET_LOADING',
          error:
            walletStatus === 'in_use'
              ? 'Your Coins are reserved for play in another room.'
              : 'Wait for your wallet to finish loading before claiming Coins.',
        };
      }

      const claimKey = 'account:claim_refill';
      const existing = inFlight.get(claimKey);
      if (existing) return existing;

      const targetTableId = tableId || activeTableId || Object.keys(tables)[0];
      const promise = dispatchConfirmed({
        action: 'claim_refill',
        ...(targetTableId ? { tableId: targetTableId } : {}),
      })
        .then((res) => {
          if (!res.ok && (res.code === 'DAILY_ALREADY_CLAIMED' || res.code === 'DAILY_CLAIM_ALREADY_USED')) {
            return {
              ...res,
              error: 'Free 1,000 Coins can be claimed once every 24 hours.',
            };
          }
          if (!res.ok && res.code === 'DAILY_CLAIM_TIME_UNAVAILABLE') {
            return {
              ...res,
              error: 'Authoritative server clock is unavailable. Please try again in a moment.',
            };
          }
          return res;
        })
        .finally(() => inFlight.delete(claimKey));

      inFlight.set(claimKey, promise);
      return promise;
    },

    buyGameCoins: async (itemId: string, requestId?: string): Promise<ActionOutcome> => {
      const { walletStatus } = get();
      if (walletStatus !== 'ready') {
        return {
          ok: false,
          code: walletStatus === 'in_use' ? 'WALLET_IN_USE' : 'WALLET_LOADING',
          error:
            walletStatus === 'in_use'
              ? 'Your Coins are reserved for play in another room.'
              : 'Wait for your wallet to finish loading before purchasing Coins.',
        };
      }

      const pack = getCoinPackByItemId(itemId);
      if (!pack) {
        return {
          ok: false,
          code: 'INVALID_ITEM_ID',
          error: 'Selected coin pack is no longer available.',
        };
      }

      const resolvedRequestId =
        requestId && isValidPurchaseRequestId(requestId)
          ? requestId.trim()
          : generatePurchaseRequestUuid();

      const purchaseKey = `account:buy_coins:${resolvedRequestId}`;
      const existing = inFlight.get(purchaseKey);
      if (existing) return existing;

      const promise = dispatchConfirmed({
        action: 'buy_coins',
        itemId: pack.itemId,
        requestId: resolvedRequestId,
      }).finally(() => inFlight.delete(purchaseKey));

      inFlight.set(purchaseKey, promise);
      return promise;
    },
  };
}
