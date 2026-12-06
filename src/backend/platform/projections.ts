import type { Table, PlayingCard } from '../../store/gameStore';
import type {
  RoyalBlackjackRoomState,
  RoomSeatState,
  OnlineSubTableState,
} from '../royalBlackjackRoomServer';
import {
  buildPlayerRoomActionGuards,
  buildPublicTableActionGuards,
} from '../room/actionGuard';
import type { StateProjectionEnvelope } from './types';

const MASKED_CARD: PlayingCard = { suit: 'spades', value: 'A', isHidden: true };

export function sanitizeTableForClient(table: Table, viewerUserId?: string): Table {
  const cloned: Table = JSON.parse(JSON.stringify(table));

  if (Array.isArray(cloned.deck)) {
    cloned.deck = cloned.deck.map(() => ({ ...MASKED_CARD }));
  }

  if (cloned.dealerHand && Array.isArray(cloned.dealerHand.cards)) {
    cloned.dealerHand.cards = cloned.dealerHand.cards.map((c) =>
      c.isHidden ? { ...MASKED_CARD } : c
    );
  }

  if (cloned.settings && cloned.settings.tableCode && /^\d{4}$/.test(String(cloned.settings.tableCode))) {
    cloned.settings.hasTableCode = true;
    cloned.settings.isPublic = false;
    if (!viewerUserId || viewerUserId !== cloned.houseId) {
      cloned.settings.tableCode = '****';
    }
  }

  return cloned;
}

export function sanitizeTablesMapForClient(
  tables: Record<string, Table>,
  viewerUserId?: string
): Record<string, Table> {
  const result: Record<string, Table> = {};
  for (const [id, t] of Object.entries(tables)) {
    result[id] = sanitizeTableForClient(t, viewerUserId);
  }
  return result;
}

function projectSeatsPublic(
  seats: RoomSeatState[],
  playerNames: Record<string, string>,
  playerAvatars: Record<string, string>,
  hideSecretBets: boolean,
  revealShowdownCards: boolean
) {
  return seats.map((s: RoomSeatState) => {
    const canRevealCards = Boolean(revealShowdownCards && s.hand && !s.hand.folded);
    return {
      seatIndex: s.seatIndex,
      playerId: s.playerId,
      name: s.playerId ? playerNames[s.playerId] || (s.playerId === 'bot_dealer' ? 'Pro Bot' : s.playerId) : undefined,
      avatar: s.playerId ? playerAvatars[s.playerId] : undefined,
      isReady: s.isReady,
      isSplitHand: s.isSplitHand,
      originalSeatIndex: s.originalSeatIndex,
      hand: s.hand
        ? {
            cards: (s.hand.cards || []).map((c) =>
              canRevealCards ? { ...c, isHidden: false } : { ...MASKED_CARD }
            ),
            bet: hideSecretBets ? 0 : s.hand.bet,
            streetBet: s.hand.streetBet || 0,
            totalCommitted: s.hand.totalCommitted ?? s.hand.bet ?? 0,
            folded: Boolean(s.hand.folded),
            allIn: Boolean(s.hand.allIn),
            lastAction: s.hand.lastAction,
            handRankLabel: canRevealCards ? s.hand.handRankLabel || '' : '',
            bestFiveKeys: canRevealCards ? s.hand.bestFiveKeys || [] : [],
            insuranceBet: s.hand.insuranceBet,
            sideBets: hideSecretBets ? { pair: 0, twentyOnePlusThree: 0 } : s.hand.sideBets,
            sideBetPairWon: s.hand.sideBetPairWon,
            sideBetPlus3Won: s.hand.sideBetPlus3Won,
            status: s.hand.status,
            score: s.hand.score,
          }
        : null,
    };
  });
}

function projectSingleSubTablePublic(
  ct: OnlineSubTableState,
  playerNames: Record<string, string>,
  playerAvatars: Record<string, string>
) {
  const sanitizedDealer = ct.dealerHand
    ? {
        score: ct.dealerHand.score,
        status: ct.dealerHand.status,
        cards: ct.dealerHand.cards.map((c) => (c.isHidden ? { ...MASKED_CARD } : c)),
      }
    : null;

  const hideSecretBets = ct.mode === 'tournament' && ct.phase === 'betting';
  const revealShowdownCards =
    (ct.phase === 'dealer_turn' || ct.phase === 'settled' || ct.holdem?.street === 'showdown') &&
    ct.holdem?.showdownReason !== 'fold';

  const publicSeats = projectSeatsPublic(
    ct.seats,
    playerNames,
    playerAvatars,
    hideSecretBets,
    revealShowdownCards
  );

  const hasPin = Boolean(ct.tableCode && /^\d{4}$/.test(String(ct.tableCode)));

  return {
    id: ct.id,
    name: ct.name,
    description: ct.description || '',
    houseId: ct.houseId,
    houseName: ct.houseName || (ct.houseId ? playerNames[ct.houseId] || ct.houseId : 'Host'),
    houseAvatar: ct.houseAvatar || (ct.houseId ? playerAvatars[ct.houseId] : undefined),
    createdAt: ct.createdAt,
    visits: ct.visits || 0,
    liquidity: ct.liquidity,
    initialLiquidity: ct.initialLiquidity,
    stakedFromWallet: ct.stakedFromWallet || 0,
    status: ct.status,
    hasTableCode: hasPin,
    tableCode: hasPin ? '****' : undefined,
    isPublic: hasPin ? false : Boolean(ct.isPublic ?? true),
    emptySince: ct.emptySince ?? null,
    maxHostingTimeMs: ct.maxHostingTimeMs,
    expiresAt: ct.expiresAt ?? null,
    mode: ct.mode,
    winningRule: ct.winningRule,
    order: ct.order,
    minBet: ct.minBet,
    maxBet: ct.maxBet,
    actionTimeLimitSec: ct.actionTimeLimitSec,
    phase: ct.phase,
    currentTurnSeatIndex: ct.currentTurnSeatIndex,
    turnOrder: ct.turnOrder,
    roundsPlayed: ct.roundsPlayed,
    deckRemainingCount: Array.isArray(ct.deck) ? ct.deck.length : 52,
    discardCount: ct.discardCount || 0,
    shuffleSeq: ct.shuffleSeq || 0,
    dealerHand: sanitizedDealer,
    holdem: ct.holdem || null,
    dealerButtonSeatIndex: ct.dealerButtonSeatIndex ?? -1,
    seats: publicSeats,
    balances: ct.balances || {},
    buyInsByPlayer: ct.buyInsByPlayer || {},
    prizePoolCoins: ct.prizePoolCoins || 0,
    tournament: ct.tournament || null,
    tournamentHistory: Array.isArray(ct.tournamentHistory) ? ct.tournamentHistory.slice(0, 10) : [],
    lastRoundSummary: ct.lastRoundSummary || null,
    roundHistory: Array.isArray(ct.roundHistory) ? ct.roundHistory.slice(0, 50) : [],
    lastTipEvent: ct.lastTipEvent || null,
    actionGuards: buildPublicTableActionGuards(ct),
  };
}

export function projectBlackjackRoomState(state: RoyalBlackjackRoomState): StateProjectionEnvelope {
  const playerNames = state.playerNames || {};
  const playerAvatars = state.playerAvatars || {};

  const sanitizedDealer = state.dealerHand
    ? {
        score: state.dealerHand.score,
        status: state.dealerHand.status,
        cards: state.dealerHand.cards.map((c) => (c.isHidden ? { ...MASKED_CARD } : c)),
      }
    : null;

  const hideSecretBets = state.mode === 'tournament' && state.phase === 'betting';
  const revealPrimaryShowdown =
    (state.phase === 'dealer_turn' || state.phase === 'settled' || state.holdem?.street === 'showdown') &&
    state.holdem?.showdownReason !== 'fold';

  const publicSeats = projectSeatsPublic(
    state.seats,
    playerNames,
    playerAvatars,
    hideSecretBets,
    revealPrimaryShowdown
  );

  const publicCustomTables: Record<string, ReturnType<typeof projectSingleSubTablePublic>> = {};
  if (state.customTables) {
    for (const [tid, ct] of Object.entries(state.customTables)) {
      if (!ct || ct.status === 'closed') continue;
      publicCustomTables[tid] = projectSingleSubTablePublic(ct, playerNames, playerAvatars);
    }
  }

  const publicState = {
    matchId: state.matchId,
    matchSeq: state.matchSeq,
    viewRev: state.viewRev || 0,
    mode: state.mode,
    winningRule: state.winningRule,
    order: state.order,
    minBet: state.minBet,
    maxBet: state.maxBet,
    actionTimeLimitSec: state.actionTimeLimitSec,
    disconnectGraceSec: state.disconnectGraceSec ?? 10,
    lagGraceSec: state.lagGraceSec ?? 10,
    disconnectedPlayerIds: Object.keys(state.disconnectedAtElapsedSec || {}),
    phase: state.phase,
    currentTurnSeatIndex: state.currentTurnSeatIndex,
    turnOrder: state.turnOrder,
    roundsPlayed: state.roundsPlayed,
    visits: state.visits ?? 1,
    totalTokensIssued: state.totalTokensIssued || 0,
    totalTokensPaidOut: state.totalTokensPaidOut || 0,
    totalRefillsCount: state.totalRefillsCount || 0,
    deckRemainingCount: state.deck.length,
    discardCount: state.discardCount,
    shuffleSeq: state.shuffleSeq || 0,
    dealerHand: sanitizedDealer,
    holdem: state.holdem || null,
    dealerButtonSeatIndex: state.dealerButtonSeatIndex ?? -1,
    seats: publicSeats,
    balances: state.balances,
    walletCoins: state.walletCoins,
    prizePoolCoins: state.prizePoolCoins,
    tournament: state.tournament || null,
    tournamentHistory: Array.isArray(state.tournamentHistory) ? state.tournamentHistory.slice(0, 10) : [],
    lastRoundSummary: state.lastRoundSummary || null,
    roundHistory: Array.isArray(state.roundHistory) ? state.roundHistory.slice(0, 50) : [],
    matchSettledRounds: Array.isArray(state.matchSettledRounds) ? state.matchSettledRounds.slice(0, 100) : [],
    matchTournamentResults: Array.isArray(state.matchTournamentResults) ? state.matchTournamentResults.slice(0, 30) : [],
    recentClientActionOutcomes: state.recentClientActionOutcomes || {},
    durableWalletLoadedByPlayer: state.durableWalletLoadedByPlayer || {},
    lastDailyClaimDayByPlayer: state.lastDailyClaimDayByPlayer || {},
    lastTipEvent: state.lastTipEvent || null,
    actionGuards: buildPublicTableActionGuards(state),
    customTables: publicCustomTables,
    players: state.players || [],
    playerNames,
    playerAvatars,
  };

  const ownerSet = new Set<string>(
    Array.isArray(state.ownerPlayerIds) ? state.ownerPlayerIds : []
  );
  const privateStates: Record<string, unknown> = {};
  for (const pid of state.players) {
    const mySeats = state.seats
      .filter((s) => s.playerId === pid)
      .map((s) => ({
        tableId: 'table_1',
        seatIndex: s.seatIndex,
        actualBet: s.hand?.bet || 0,
        sideBets: s.hand?.sideBets || { pair: 0, twentyOnePlusThree: 0 },
        holeCards: (s.hand?.cards || []).map((c) => ({ ...c, isHidden: false })),
        handRankLabel: s.hand?.handRankLabel || '',
        bestFiveKeys: s.hand?.bestFiveKeys || [],
      }));

    const ownedTableCodes: Record<string, string> = {};
    if (state.customTables) {
      for (const [tid, ct] of Object.entries(state.customTables)) {
        if (!ct || ct.status === 'closed') continue;
        if (ct.houseId === pid && ct.tableCode) {
          ownedTableCodes[tid] = ct.tableCode;
        }
        for (const s of ct.seats) {
          if (s.playerId === pid) {
            mySeats.push({
              tableId: tid,
              seatIndex: s.seatIndex,
              actualBet: s.hand?.bet || 0,
              sideBets: s.hand?.sideBets || { pair: 0, twentyOnePlusThree: 0 },
              holeCards: (s.hand?.cards || []).map((c) => ({ ...c, isHidden: false })),
              handRankLabel: s.hand?.handRankLabel || '',
              bestFiveKeys: s.hand?.bestFiveKeys || [],
            });
          }
        }
      }
    }

    privateStates[pid] = {
      playerId: pid,
      isGameOwner: ownerSet.has(pid),
      balance: state.balances[pid] || 0,
      walletCoins: state.walletCoins[pid] || 0,
      mySeats,
      actionGuardsByTable: buildPlayerRoomActionGuards(state, pid),
      unlockedTableIds: state.unlockedTablesByPlayer?.[pid] || [],
      ownedTableCodes,
      recentActionOutcomes: state.recentClientActionOutcomes?.[pid] || [],
      recentPrivateSettlements: state.recentPrivateSettlements?.[pid] || [],
    };
  }

  return { publicState, privateStates };
}
