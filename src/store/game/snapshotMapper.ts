import type { HoldemTableState } from '../../backend/texasHoldemEngine';
import {
  DEFAULT_GAME_COINS,
  type Hand,
  type HandStatus,
  type PlayerSeat,
  type PlayingCard,
  type Table,
  type TableMode,
  type WinningRule,
} from './types';

export const sessionStartedAtMs = Date.now();
const MASKED_CARD: PlayingCard = { suit: 'spades', value: 'A', isHidden: true };
const CACHED_MASKED_DECK: PlayingCard[] = Array.from({ length: 320 }, () => MASKED_CARD);

import { readRoomPlayerState, unwrapOnlineRoomState } from './snapshotUnwrap';

export { readRoomPlayerState, unwrapOnlineRoomState };

export function mapRoomStateToTable(
  rawRoomState: Record<string, any>,
  tableId: string,
  existing?: Table,
  ownedCodeOverride?: string
): Table {
  const roomState = unwrapOnlineRoomState(rawRoomState);
  const mode: TableMode = roomState.mode === 'tournament' ? 'tournament' : 'regular';
  const minBet = Number(roomState.minBet) || existing?.settings?.minBet || 10;
  const maxBet = Number(roomState.maxBet) || existing?.settings?.maxBet || 500;
  const actionTimeLimit =
    Number(roomState.actionTimeLimitSec) || existing?.settings?.actionTimeLimit || 20;
  const winningRule: WinningRule =
    roomState.winningRule === 'dealer_wins_ties' ? 'dealer_wins_ties' : 'standard';
  const order: 'seat' | 'random' = roomState.order === 'random' ? 'random' : 'seat';

  const playerNames: Record<string, string> =
    roomState.playerNames && typeof roomState.playerNames === 'object' ? roomState.playerNames : {};
  const playerAvatars: Record<string, string> =
    roomState.playerAvatars && typeof roomState.playerAvatars === 'object'
      ? roomState.playerAvatars
      : {};
  const balances: Record<string, number> =
    roomState.balances && typeof roomState.balances === 'object' ? roomState.balances : {};

  const rawSeats: any[] = Array.isArray(roomState.seats) ? roomState.seats : [];
  const baseSeatCount = Math.max(
    1,
    rawSeats.filter((s) => !s?.isSplitHand).length ||
      Number(roomState.maxSeats) ||
      existing?.settings?.maxSeats ||
      7
  );

  let seats: PlayerSeat[];
  if (rawSeats.length > 0) {
    seats = rawSeats.map((s) => {
      const pid =
        typeof s?.playerId === 'string' && s.playerId
          ? s.playerId
          : typeof s?.userId === 'string' && s.userId
          ? s.userId
          : null;
      return {
        userId: pid,
        name: s?.name || (pid ? playerNames[pid] || pid : undefined),
        avatar: s?.avatar || (pid ? playerAvatars[pid] : undefined),
        isReady: Boolean(s?.isReady),
        isSplitHand: Boolean(s?.isSplitHand),
        originalSeatIndex:
          typeof s?.originalSeatIndex === 'number' ? s.originalSeatIndex : undefined,
        hand: s?.hand
          ? {
              cards: Array.isArray(s.hand.cards) ? s.hand.cards : [],
              bet: Number(s.hand.bet) || 0,
              streetBet: Number(s.hand.streetBet) || 0,
              totalCommitted: Number(s.hand.totalCommitted ?? s.hand.bet) || 0,
              folded: Boolean(s.hand.folded),
              allIn: Boolean(s.hand.allIn),
              lastAction: s.hand.lastAction,
              handRankLabel: typeof s.hand.handRankLabel === 'string' ? s.hand.handRankLabel : '',
              bestFiveKeys: Array.isArray(s.hand.bestFiveKeys) ? s.hand.bestFiveKeys : [],
              insuranceBet: Number(s.hand.insuranceBet) || 0,
              sideBets: s.hand.sideBets || { pair: 0, twentyOnePlusThree: 0 },
              sideBetPairWon: Number(s.hand.sideBetPairWon) || 0,
              sideBetPlus3Won: Number(s.hand.sideBetPlus3Won) || 0,
              status: (s.hand.status as HandStatus) || 'playing',
              score: Number(s.hand.score) || 0,
            }
          : null,
      };
    });
    while (seats.length < baseSeatCount) {
      seats.push({ userId: null, isReady: false, hand: null });
    }
  } else if (existing?.seats && existing.seats.length >= baseSeatCount) {
    seats = existing.seats.map((s) => ({ ...s }));
  } else {
    seats = Array.from({ length: baseSeatCount }, () => ({
      userId: null,
      isReady: false,
      hand: null,
    }));
  }

  const hasPinCode = Boolean(
    roomState.hasTableCode ??
      existing?.settings?.hasTableCode ??
      (typeof roomState.tableCode === 'string' && roomState.tableCode.trim().length > 0)
  );
  const resolvedHouseIdForBal =
    (typeof roomState.houseId === 'string' && roomState.houseId) || existing?.houseId || 'system';
  const buyInsByPlayer: Record<string, number> =
    roomState.buyInsByPlayer && typeof roomState.buyInsByPlayer === 'object'
      ? roomState.buyInsByPlayer
      : {};

  const userBalances: Record<
    string,
    { balance: number; initialBuyIn: number; currency?: 'Gcoin' | 'Bonus' }
  > = {};

  const startingBuyIn =
    mode === 'tournament'
      ? Number(roomState.tournament?.startingChips) || DEFAULT_GAME_COINS
      : DEFAULT_GAME_COINS;

  for (const [pid, bal] of Object.entries(balances)) {
    const buyInForPlayer =
      typeof buyInsByPlayer[pid] === 'number' && buyInsByPlayer[pid] > 0
        ? buyInsByPlayer[pid]
        : userBalances[pid]?.initialBuyIn || startingBuyIn;
    userBalances[pid] = {
      balance: Number(bal) || 0,
      initialBuyIn: buyInForPlayer,
      currency: 'Gcoin',
    };
  }

  const deckCount =
    typeof roomState.deckRemainingCount === 'number'
      ? roomState.deckRemainingCount
      : Array.isArray(roomState.deck)
      ? roomState.deck.length
      : 312;

  const isPlayingPhase = roomState.phase === 'playing' || roomState.phase === 'dealer_turn';
  const resolvedStatus: Table['status'] =
    roomState.status === 'closed' ||
    roomState.status === 'closing' ||
    roomState.status === 'paused'
      ? roomState.status
      : isPlayingPhase
      ? 'playing'
      : 'waiting';

  const dealerHand: Hand | null = roomState.dealerHand
    ? {
        cards: Array.isArray(roomState.dealerHand.cards)
          ? roomState.dealerHand.cards.map((c: PlayingCard) => (c.isHidden ? MASKED_CARD : c))
          : [],
        bet: 0,
        status: (roomState.dealerHand.status as HandStatus) || 'playing',
        score: Number(roomState.dealerHand.score) || 0,
      }
    : null;

  const tableName =
    (typeof roomState.name === 'string' && roomState.name.trim()) ||
    existing?.name ||
    (tableId === 'table_1' ? 'Table #1' : tableId);
  const tableDesc =
    typeof roomState.description === 'string' ? roomState.description : existing?.description || '';
  const houseId = resolvedHouseIdForBal;
  const houseName =
    roomState.houseName ||
    (houseId !== 'system' ? playerNames[houseId] || existing?.houseName || houseId : undefined);
  const houseAvatar =
    roomState.houseAvatar ||
    (houseId !== 'system' ? playerAvatars[houseId] || existing?.houseAvatar : undefined);
  const hasTableCode = Boolean(roomState.hasTableCode ?? existing?.settings?.hasTableCode);
  const tableCode =
    ownedCodeOverride ||
    (typeof roomState.tableCode === 'string' ? roomState.tableCode : existing?.settings?.tableCode);
  const tableCodeHash =
    typeof roomState.tableCodeHash === 'string'
      ? roomState.tableCodeHash
      : existing?.settings?.tableCodeHash;
  const isPublic = hasTableCode
    ? false
    : Boolean(roomState.isPublic ?? existing?.settings?.isPublic ?? true);

  return {
    id: tableId,
    name: tableName,
    description: tableDesc,
    houseId,
    houseName,
    houseAvatar,
    createdAt: Number(roomState.createdAt) || existing?.createdAt || sessionStartedAtMs,
    visits: Number(roomState.visits ?? existing?.visits ?? 1),
    liquidity: Number(roomState.liquidity ?? existing?.liquidity ?? 100000),
    initialLiquidity: Number(roomState.initialLiquidity ?? existing?.initialLiquidity ?? 100000),
    stakedFromWallet: Number(roomState.stakedFromWallet ?? existing?.stakedFromWallet ?? 0),
    safeAccountAddress: '',
    settings: {
      name: tableName,
      description: tableDesc,
      mode,
      tournament: roomState.tournament || existing?.settings?.tournament,
      minBet,
      maxBet,
      minBuyIn:
        mode === 'tournament' ? Number(roomState.tournament?.ticketPrice) || 100 : minBet * 5,
      secretBets: mode === 'tournament',
      actionTimeLimit,
      isPublic,
      hasTableCode,
      tableCode,
      tableCodeHash,
      maxSeats: baseSeatCount,
      winningRule,
      order,
    },
    seats,
    userBalances,
    buyInsByPlayer,
    inviteLink: `/t/${tableId}`,
    status: resolvedStatus,
    dealerHand,
    holdem: (roomState.holdem as HoldemTableState | null) || null,
    dealerButtonSeatIndex:
      typeof roomState.dealerButtonSeatIndex === 'number'
        ? roomState.dealerButtonSeatIndex
        : existing?.dealerButtonSeatIndex ?? -1,
    deck:
      deckCount <= CACHED_MASKED_DECK.length
        ? CACHED_MASKED_DECK.slice(0, Math.max(0, deckCount))
        : Array.from({ length: Math.max(0, deckCount) }, () => MASKED_CARD),
    discardCount: Number(roomState.discardCount) || 0,
    shuffleSeq:
      typeof roomState.shuffleSeq === 'number' ? roomState.shuffleSeq : existing?.shuffleSeq ?? 0,
    discardedCards:
      Number(roomState.discardCount || 0) === 0 ? [] : existing?.discardedCards || [],
    currentTurnIndex:
      roomState.phase === 'playing' ? Number(roomState.currentTurnSeatIndex ?? -1) : -1,
    turnOrder: Array.isArray(roomState.turnOrder)
      ? roomState.turnOrder.map((n: unknown) => Number(n))
      : existing?.turnOrder,
    roundsPlayed: Number(roomState.roundsPlayed) || 0,
    tournamentHistory: Array.isArray(roomState.tournamentHistory)
      ? roomState.tournamentHistory
      : existing?.tournamentHistory || [],
    emptySince: roomState.emptySince ?? existing?.emptySince ?? null,
    maxHostingTimeMs: roomState.maxHostingTimeMs ?? existing?.maxHostingTimeMs,
    expiresAt: roomState.expiresAt ?? existing?.expiresAt ?? null,
    lastRoundSummary: roomState.lastRoundSummary || existing?.lastRoundSummary,
    roundHistory: Array.isArray(roomState.roundHistory)
      ? roomState.roundHistory
      : existing?.roundHistory || [],
    lastTipEvent: roomState.lastTipEvent ?? existing?.lastTipEvent ?? null,
    actionGuards:
      roomState.actionGuards && typeof roomState.actionGuards === 'object'
        ? {
            joinSeatBySeat:
              roomState.actionGuards.joinSeatBySeat &&
              typeof roomState.actionGuards.joinSeatBySeat === 'object'
                ? { ...(roomState.actionGuards.joinSeatBySeat as Record<string, string>) }
                : {},
            placeBets:
              typeof roomState.actionGuards.placeBets === 'string'
                ? roomState.actionGuards.placeBets
                : null,
          }
        : undefined,
  };
}

export function mapAllRoomTablesFromSnapshot(
  roomState: Record<string, any>,
  existingTables: Record<string, Table>
): Record<string, Table> {
  if (!roomState || !Array.isArray(roomState.seats)) return {};

  const ownedTableCodes: Record<string, string> =
    roomState._privateState?.ownedTableCodes &&
    typeof roomState._privateState.ownedTableCodes === 'object'
      ? roomState._privateState.ownedTableCodes
      : {};

  const nextTables: Record<string, Table> = {};
  nextTables['table_1'] = mapRoomStateToTable(roomState, 'table_1', existingTables['table_1']);

  if (roomState.customTables && typeof roomState.customTables === 'object') {
    for (const [tid, rawSub] of Object.entries(roomState.customTables)) {
      if (!rawSub || typeof rawSub !== 'object') continue;
      const subObj = rawSub as Record<string, any>;
      if (subObj.status === 'closed') continue;
      nextTables[tid] = mapRoomStateToTable(
        {
          ...subObj,
          playerNames: roomState.playerNames,
          playerAvatars: roomState.playerAvatars,
          walletCoins: roomState.walletCoins,
        },
        tid,
        existingTables[tid],
        ownedTableCodes[tid]
      );
    }
  }

  return nextTables;
}

export function createInitialBootstrapTable1(): Table {
  return mapRoomStateToTable(
    {
      name: 'Table #1',
      houseId: 'system',
      mode: 'regular',
      winningRule: 'standard',
      order: 'sequential',
      minBet: 10,
      maxBet: 500,
      actionTimeLimitSec: 20,
      phase: 'betting',
      isPublic: true,
      visits: 1,
      liquidity: 100000,
      initialLiquidity: 100000,
      deckRemainingCount: 312,
      discardCount: 0,
      roundsPlayed: 0,
      seats: Array.from({ length: 7 }, (_, seatIndex) => ({
        seatIndex,
        playerId: null,
        isReady: false,
        hand: null,
      })),
      balances: {},
      walletCoins: {},
    },
    'table_1'
  );
}
