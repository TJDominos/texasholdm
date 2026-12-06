import type { PlayerSeat, Table, User } from '@/store/gameStore';

export interface HoldemTurnCapabilities {
  bigBlind: number;
  pot: number;
  currentStreetBet: number;
  tableCurrentBet: number;
  toCall: number;
  callAmount: number;
  isCallAllIn: boolean;
  playerStack: number;
  minRaiseDelta: number;
  minRaiseTotal: number;
  maxStreetTotal: number;
  canCheck: boolean;
  canCall: boolean;
  canRaise: boolean;
  canAllIn: boolean;
  halfPotTotal: number;
  fullPotTotal: number;
}

/**
 * Resolve a player's effective chip stack at a given table (wallet-backed on regular
 * public tables; table-scoped stack on private PIN tables and tournaments).
 */
export function resolvePlayerTableStack(
  table: Table | undefined,
  currentUser: User | null
): number {
  const pid = currentUser?.id;
  if (!pid || !table) return 0;
  const isPrivate = Boolean(
    table.settings.mode === 'regular' &&
      table.houseId !== 'system' &&
      table.settings.hasTableCode
  );
  if (table.settings.mode === 'regular' && !isPrivate) {
    return Math.max(0, Math.floor(currentUser.balance ?? table.userBalances?.[pid]?.balance ?? 0));
  }
  return Math.max(0, Math.floor(table.userBalances?.[pid]?.balance ?? 0));
}

/**
 * Returns true when a seated player joined while a hand is already in progress
 * and is waiting to be dealt into the next round.
 */
export function isSeatWaitingForNextRound(
  tableStatus: Table['status'] | undefined,
  seat: PlayerSeat | undefined
): boolean {
  return Boolean(tableStatus === 'playing' && seat && seat.userId !== null && !seat.hand);
}

/**
 * Compute all legal Texas Hold'em betting capabilities and raise bounds for the active seat.
 */
export function computeHoldemTurnCapabilities(
  table: Table | undefined,
  activeSeatIndex: number,
  currentUser: User | null
): HoldemTurnCapabilities {
  const holdem = table?.holdem;
  const activeSeat = table?.seats?.[activeSeatIndex];
  const activeHand = activeSeat?.hand;

  const currentStreetBet = Math.max(0, Math.floor(activeHand?.streetBet || 0));
  const tableCurrentBet = Math.max(0, Math.floor(holdem?.currentBet || 0));
  const bigBlind = Math.max(2, Math.floor(holdem?.bigBlind || table?.settings?.minBet || 10));
  const minRaiseDelta = Math.max(bigBlind, Math.floor(holdem?.minRaise || bigBlind));
  const pot = Math.max(0, Math.floor(holdem?.pot || 0));
  const toCall = Math.max(0, tableCurrentBet - currentStreetBet);

  const playerStack = resolvePlayerTableStack(table, currentUser);
  const maxStreetTotal = currentStreetBet + playerStack;
  const rawMinRaiseTotal =
    tableCurrentBet === 0 ? bigBlind : tableCurrentBet + minRaiseDelta;
  const minRaiseTotal = Math.min(maxStreetTotal, rawMinRaiseTotal);

  const callAmount = Math.min(toCall, playerStack);
  const isCallAllIn = toCall > 0 && callAmount >= playerStack;
  const canCheck = toCall === 0;
  const canCall = toCall > 0 && playerStack > 0;
  const canRaise = playerStack > toCall && maxStreetTotal > tableCurrentBet;
  const canAllIn = playerStack > 0;

  const clampRaise = (val: number) =>
    Math.max(minRaiseTotal, Math.min(maxStreetTotal, Math.round(val)));

  const halfPotTotal = clampRaise(
    tableCurrentBet + Math.max(minRaiseDelta, Math.round((pot + toCall) * 0.5))
  );
  const fullPotTotal = clampRaise(
    tableCurrentBet + Math.max(minRaiseDelta, pot + toCall)
  );

  return {
    bigBlind,
    pot,
    currentStreetBet,
    tableCurrentBet,
    toCall,
    callAmount,
    isCallAllIn,
    playerStack,
    minRaiseDelta,
    minRaiseTotal,
    maxStreetTotal,
    canCheck,
    canCall,
    canRaise,
    canAllIn,
    halfPotTotal,
    fullPotTotal,
  };
}
