import type { CardSuit, CardValue, PlayingCard } from '../../store/gameStore';

export type HoldemStreet = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

export type HoldemActionTag =
  | 'SB'
  | 'BB'
  | 'CHECK'
  | 'CALL'
  | 'BET'
  | 'RAISE'
  | 'ALL-IN'
  | 'FOLD'
  | 'WIN'
  | 'SPLIT';

export interface HoldemSidePot {
  amount: number;
  eligibleSeatIndices: number[];
}

export interface HoldemWinnerSummary {
  seatIndex: number;
  playerId: string;
  amount: number;
  handName: string;
  bestFiveKeys: string[];
}

export interface HoldemTableState {
  street: HoldemStreet;
  communityCards: PlayingCard[];
  pot: number;
  sidePots: HoldemSidePot[];
  smallBlind: number;
  bigBlind: number;
  ante: number;
  dealerSeatIndex: number;
  smallBlindSeatIndex: number;
  bigBlindSeatIndex: number;
  currentBet: number;
  minRaise: number;
  lastAggressorSeatIndex: number;
  actedThisStreet: number[];
  activeSeatIndices: number[];
  winners: HoldemWinnerSummary[];
  winningCardKeys: string[];
  showdownReason?: 'showdown' | 'fold';
  handId?: number;
  isAllInRunout?: boolean;
  nextRunoutAtElapsedSec?: number;
  dealReadyAtElapsedSec?: number;
}

export interface EvaluatedPokerHand {
  category: number;
  rankName: string;
  shortLabel: string;
  score: number;
  bestFiveKeys: string[];
}

export interface PotContribution {
  seatIndex: number;
  playerId: string;
  committed: number;
  folded: boolean;
}

export const SUITS: CardSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
export const VALUES: CardValue[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

export const RANK_NUM: Record<CardValue, number> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

export const RANK_LABEL_SINGULAR: Record<number, string> = {
  14: 'Ace',
  13: 'King',
  12: 'Queen',
  11: 'Jack',
  10: 'Ten',
  9: 'Nine',
  8: 'Eight',
  7: 'Seven',
  6: 'Six',
  5: 'Five',
  4: 'Four',
  3: 'Three',
  2: 'Two',
};

export const RANK_LABEL_PLURAL: Record<number, string> = {
  14: 'Aces',
  13: 'Kings',
  12: 'Queens',
  11: 'Jacks',
  10: 'Tens',
  9: 'Nines',
  8: 'Eights',
  7: 'Sevens',
  6: 'Sixes',
  5: 'Fives',
  4: 'Fours',
  3: 'Threes',
  2: 'Twos',
};

export function cardKey(card: PlayingCard): string {
  return `${card.value}:${card.suit}`;
}
