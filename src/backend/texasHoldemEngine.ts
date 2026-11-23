import type { CardSuit, CardValue, PlayingCard } from '../store/gameStore';
import type { ChaCha20Rng } from './serverSdk/prng';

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
}

export interface EvaluatedPokerHand {
  category: number; // 0 = High Card ... 9 = Royal Flush
  rankName: string;
  shortLabel: string;
  score: number; // Exact lexicographical integer comparison score
  bestFiveKeys: string[];
}

const SUITS: CardSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const VALUES: CardValue[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

const RANK_NUM: Record<CardValue, number> = {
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

const RANK_LABEL_SINGULAR: Record<number, string> = {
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

const RANK_LABEL_PLURAL: Record<number, string> = {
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

export function buildShuffledHoldemDeck(rng: ChaCha20Rng): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (const value of VALUES) {
      deck.push({ suit, value });
    }
  }
  return rng.shuffle(deck);
}

function encodeHandScore(category: number, tiebreakers: number[]): number {
  // Base-15 encoding fits comfortably inside JS safe integer (max ~10 * 15^5 = 7.6M)
  let s = category;
  for (let i = 0; i < 5; i++) {
    s = s * 15 + (tiebreakers[i] || 0);
  }
  return s;
}

function evaluateFiveCards(cards: PlayingCard[]): EvaluatedPokerHand {
  const ranks = cards.map((c) => RANK_NUM[c.value]).sort((a, b) => b - a);
  const isFlush = cards.every((c) => c.suit === cards[0].suit);

  // Count frequencies
  const freq = new Map<number, number>();
  for (const r of ranks) {
    freq.set(r, (freq.get(r) || 0) + 1);
  }

  const groups = Array.from(freq.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

  // Check straight (including A-2-3-4-5 wheel)
  const uniqueRanks = Array.from(new Set(ranks));
  let isStraight = false;
  let straightHigh = 0;
  if (uniqueRanks.length === 5) {
    if (uniqueRanks[0] - uniqueRanks[4] === 4) {
      isStraight = true;
      straightHigh = uniqueRanks[0];
    } else if (
      uniqueRanks[0] === 14 &&
      uniqueRanks[1] === 5 &&
      uniqueRanks[2] === 4 &&
      uniqueRanks[3] === 3 &&
      uniqueRanks[4] === 2
    ) {
      isStraight = true;
      straightHigh = 5;
    }
  }

  const keys = cards.map(cardKey);

  if (isFlush && isStraight) {
    if (straightHigh === 14) {
      return {
        category: 9,
        rankName: 'Royal Flush',
        shortLabel: 'Royal Flush',
        score: encodeHandScore(9, [14]),
        bestFiveKeys: keys,
      };
    }
    return {
      category: 8,
      rankName: `Straight Flush, ${RANK_LABEL_SINGULAR[straightHigh]}-High`,
      shortLabel: 'Straight Flush',
      score: encodeHandScore(8, [straightHigh]),
      bestFiveKeys: keys,
    };
  }

  if (groups[0][1] === 4) {
    const quad = groups[0][0];
    const kicker = groups[1][0];
    return {
      category: 7,
      rankName: `Four of a Kind, ${RANK_LABEL_PLURAL[quad]}`,
      shortLabel: `Quads (${RANK_LABEL_PLURAL[quad]})`,
      score: encodeHandScore(7, [quad, kicker]),
      bestFiveKeys: keys,
    };
  }

  if (groups[0][1] === 3 && groups[1][1] === 2) {
    const trips = groups[0][0];
    const pair = groups[1][0];
    return {
      category: 6,
      rankName: `Full House, ${RANK_LABEL_PLURAL[trips]} full of ${RANK_LABEL_PLURAL[pair]}`,
      shortLabel: 'Full House',
      score: encodeHandScore(6, [trips, pair]),
      bestFiveKeys: keys,
    };
  }

  if (isFlush) {
    return {
      category: 5,
      rankName: `Flush, ${RANK_LABEL_SINGULAR[ranks[0]]}-High`,
      shortLabel: `Flush (${RANK_LABEL_SINGULAR[ranks[0]]})`,
      score: encodeHandScore(5, ranks),
      bestFiveKeys: keys,
    };
  }

  if (isStraight) {
    return {
      category: 4,
      rankName: `Straight, ${RANK_LABEL_SINGULAR[straightHigh]}-High`,
      shortLabel: `Straight (${RANK_LABEL_SINGULAR[straightHigh]})`,
      score: encodeHandScore(4, [straightHigh]),
      bestFiveKeys: keys,
    };
  }

  if (groups[0][1] === 3) {
    const trips = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      category: 3,
      rankName: `Three of a Kind, ${RANK_LABEL_PLURAL[trips]}`,
      shortLabel: `Trips (${RANK_LABEL_PLURAL[trips]})`,
      score: encodeHandScore(3, [trips, ...kickers]),
      bestFiveKeys: keys,
    };
  }

  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const highPair = groups[0][0];
    const lowPair = groups[1][0];
    const kicker = groups[2][0];
    return {
      category: 2,
      rankName: `Two Pair, ${RANK_LABEL_PLURAL[highPair]} & ${RANK_LABEL_PLURAL[lowPair]}`,
      shortLabel: `Two Pair`,
      score: encodeHandScore(2, [highPair, lowPair, kicker]),
      bestFiveKeys: keys,
    };
  }

  if (groups[0][1] === 2) {
    const pair = groups[0][0];
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      category: 1,
      rankName: `Pair of ${RANK_LABEL_PLURAL[pair]}`,
      shortLabel: `Pair of ${RANK_LABEL_PLURAL[pair]}`,
      score: encodeHandScore(1, [pair, ...kickers]),
      bestFiveKeys: keys,
    };
  }

  return {
    category: 0,
    rankName: `High Card, ${RANK_LABEL_SINGULAR[ranks[0]]}`,
    shortLabel: `${RANK_LABEL_SINGULAR[ranks[0]]} High`,
    score: encodeHandScore(0, ranks),
    bestFiveKeys: keys,
  };
}

/**
 * Evaluates the strongest 5-card Texas Hold'em hand from 2–7 visible cards.
 * For 2 cards (Pre-Flop), returns a clear pre-flop label (Pocket Pair / High Card).
 * For 5–7 cards (Flop / Turn / River / Showdown), evaluates all C(n, 5) combinations.
 */
export function evaluateBestHoldemHand(cards: PlayingCard[]): EvaluatedPokerHand {
  const valid = cards.filter((c) => c && !c.isHidden);
  if (valid.length === 0) {
    return {
      category: 0,
      rankName: 'Waiting',
      shortLabel: '',
      score: 0,
      bestFiveKeys: [],
    };
  }

  if (valid.length < 5) {
    const ranks = valid.map((c) => RANK_NUM[c.value]).sort((a, b) => b - a);
    const freq = new Map<number, number>();
    for (const r of ranks) freq.set(r, (freq.get(r) || 0) + 1);
    const groups = Array.from(freq.entries()).sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    const keys = valid.map(cardKey);
    if (groups[0][1] >= 2) {
      const pair = groups[0][0];
      return {
        category: 1,
        rankName: `Pocket ${RANK_LABEL_PLURAL[pair]}`,
        shortLabel: `Pair of ${RANK_LABEL_PLURAL[pair]}`,
        score: encodeHandScore(1, [pair, ...ranks.filter((r) => r !== pair)]),
        bestFiveKeys: keys,
      };
    }
    const suited = valid.length === 2 && valid[0].suit === valid[1].suit;
    return {
      category: 0,
      rankName: `${RANK_LABEL_SINGULAR[ranks[0]]} High${suited ? ' Suited' : ''}`,
      shortLabel: `${RANK_LABEL_SINGULAR[ranks[0]]} High${suited ? 's' : ''}`,
      score: encodeHandScore(0, ranks),
      bestFiveKeys: keys,
    };
  }

  if (valid.length === 5) {
    return evaluateFiveCards(valid);
  }

  let best: EvaluatedPokerHand | null = null;
  const n = valid.length;
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const eval5 = evaluateFiveCards([valid[a], valid[b], valid[c], valid[d], valid[e]]);
            if (!best || eval5.score > best.score) {
              best = eval5;
            }
          }
        }
      }
    }
  }

  return best!;
}

export interface PotContribution {
  seatIndex: number;
  playerId: string;
  committed: number;
  folded: boolean;
}

/**
 * Computes exact Texas Hold'em Main Pot + Side Pots from each seat's total chips committed.
 * Merges consecutive pots with identical eligible seat lists.
 */
export function computeHoldemSidePots(contributions: PotContribution[]): HoldemSidePot[] {
  const positive = contributions.filter((c) => c.committed > 0);
  if (positive.length === 0) return [];

  const levels = Array.from(new Set(positive.map((c) => c.committed))).sort((a, b) => a - b);
  const rawPots: HoldemSidePot[] = [];
  let prev = 0;

  for (const level of levels) {
    const slice = level - prev;
    if (slice <= 0) continue;
    const contributorsAtLevel = positive.filter((c) => c.committed >= level);
    const amount = slice * contributorsAtLevel.length;
    const eligible = contributorsAtLevel
      .filter((c) => !c.folded)
      .map((c) => c.seatIndex)
      .sort((a, b) => a - b);

    if (amount > 0) {
      if (
        rawPots.length > 0 &&
        rawPots[rawPots.length - 1].eligibleSeatIndices.length === eligible.length &&
        rawPots[rawPots.length - 1].eligibleSeatIndices.every((idx, i) => idx === eligible[i])
      ) {
        rawPots[rawPots.length - 1].amount += amount;
      } else {
        rawPots.push({ amount, eligibleSeatIndices: eligible });
      }
    }
    prev = level;
  }

  return rawPots;
}

/**
 * Distributes main & side pots to the best hand(s) in each pot.
 * Ties split evenly; any odd-chip remainder goes to the first winning seat clockwise after the dealer button.
 */
export function settleHoldemPots(params: {
  contributions: PotContribution[];
  evaluations: Map<number, EvaluatedPokerHand>;
  dealerSeatIndex: number;
  totalSeats?: number;
}): {
  payoutsBySeat: Map<number, number>;
  winners: HoldemWinnerSummary[];
  winningCardKeys: string[];
  sidePots: HoldemSidePot[];
} {
  const { contributions, evaluations, dealerSeatIndex, totalSeats = 7 } = params;
  const sidePots = computeHoldemSidePots(contributions);
  const payoutsBySeat = new Map<number, number>();
  const playerIdBySeat = new Map<number, string>();
  for (const c of contributions) {
    playerIdBySeat.set(c.seatIndex, c.playerId);
  }

  const winnerHandKeys = new Set<string>();

  const clockwiseDist = (seatIdx: number) =>
    (seatIdx - dealerSeatIndex - 1 + totalSeats * 2) % totalSeats;

  for (const pot of sidePots) {
    const eligible = pot.eligibleSeatIndices;
    if (eligible.length === 0) {
      // Edge case: everyone folded to an uncalled bet? Refund proportionally to highest non-folded or remaining contributor.
      const fallback = contributions.find((c) => !c.folded) || contributions[0];
      if (fallback) {
        payoutsBySeat.set(fallback.seatIndex, (payoutsBySeat.get(fallback.seatIndex) || 0) + pot.amount);
      }
      continue;
    }

    if (eligible.length === 1) {
      const seatIdx = eligible[0];
      payoutsBySeat.set(seatIdx, (payoutsBySeat.get(seatIdx) || 0) + pot.amount);
      const ev = evaluations.get(seatIdx);
      if (ev) {
        for (const k of ev.bestFiveKeys) winnerHandKeys.add(k);
      }
      continue;
    }

    let bestScore = -1;
    let potWinners: number[] = [];
    for (const seatIdx of eligible) {
      const ev = evaluations.get(seatIdx);
      const score = ev ? ev.score : 0;
      if (score > bestScore) {
        bestScore = score;
        potWinners = [seatIdx];
      } else if (score === bestScore) {
        potWinners.push(seatIdx);
      }
    }

    potWinners.sort((a, b) => clockwiseDist(a) - clockwiseDist(b));
    const share = Math.floor(pot.amount / potWinners.length);
    let remainder = pot.amount - share * potWinners.length;

    for (const seatIdx of potWinners) {
      const bonus = remainder > 0 ? 1 : 0;
      if (remainder > 0) remainder -= 1;
      payoutsBySeat.set(seatIdx, (payoutsBySeat.get(seatIdx) || 0) + share + bonus);
      const ev = evaluations.get(seatIdx);
      if (ev) {
        for (const k of ev.bestFiveKeys) winnerHandKeys.add(k);
      }
    }
  }

  const winners: HoldemWinnerSummary[] = [];
  for (const [seatIndex, amount] of payoutsBySeat.entries()) {
    if (amount <= 0) continue;
    const ev = evaluations.get(seatIndex);
    winners.push({
      seatIndex,
      playerId: playerIdBySeat.get(seatIndex) || '',
      amount,
      handName: ev ? ev.rankName : 'Last Player Standing',
      bestFiveKeys: ev ? ev.bestFiveKeys : [],
    });
  }
  winners.sort((a, b) => b.amount - a.amount);

  return {
    payoutsBySeat,
    winners,
    winningCardKeys: Array.from(winnerHandKeys),
    sidePots,
  };
}

/**
 * Detect post-flop draw equity bonus (4-to-a-flush, open-ended straight draw, gutshot)
 * on Flop or Turn so Pro Bot plays realistic championship draws and semi-bluffs.
 */
function computePostFlopDrawBonus(
  holeCards: PlayingCard[],
  communityCards: PlayingCard[],
  street: HoldemStreet
): number {
  if ((street !== 'flop' && street !== 'turn') || holeCards.length < 2 || communityCards.length < 3) {
    return 0;
  }
  const all = [...holeCards, ...communityCards];
  let bonus = 0;

  // 1. Flush draw (exactly 4 of the same suit, with at least 1 hole card contributing)
  const suitCounts: Record<string, number> = {};
  for (const c of all) suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1;
  for (const [suit, count] of Object.entries(suitCounts)) {
    if (count === 4 && holeCards.some((h) => h.suit === suit)) {
      // ~9 outs: ~35% on flop (two cards to come), ~19% on turn
      bonus += street === 'flop' ? 0.18 : 0.11;
      break;
    }
  }

  // 2. Straight draw (open-ended ~8 outs vs gutshot ~4 outs)
  const uniqRanks = Array.from(new Set(all.map((c) => RANK_NUM[c.value]))).sort((a, b) => a - b);
  if (uniqRanks.includes(14)) uniqRanks.unshift(1); // Ace-low wheel draw
  let hasOesd = false;
  let hasGutshot = false;
  for (let start = 1; start <= 10; start++) {
    let hits = 0;
    for (let r = start; r < start + 5; r++) {
      if (uniqRanks.includes(r)) hits++;
    }
    if (hits === 4) {
      // Check if 4 cards are consecutive inside the 5-card window (open-ended)
      const present = [start, start + 1, start + 2, start + 3, start + 4].filter((r) =>
        uniqRanks.includes(r)
      );
      if (present[3] - present[0] === 3 && start > 1 && start < 10) {
        hasOesd = true;
      } else {
        hasGutshot = true;
      }
    }
  }
  if (hasOesd) {
    bonus += street === 'flop' ? 0.15 : 0.09;
  } else if (hasGutshot) {
    bonus += street === 'flop' ? 0.07 : 0.04;
  }

  return Math.min(0.28, bonus);
}

/**
 * Deterministic VRF-backed Texas Hold'em opponent AI for the single solo-table Pro Bot (`bot_dealer`).
 * Strict fair-play: evaluates ONLY its own 2 hole cards + public community cards + pot odds.
 * Never inspects any human player's hole cards or remaining deck cards.
 */
export function decideHoldemBotAction(params: {
  holeCards: PlayingCard[];
  communityCards: PlayingCard[];
  street: HoldemStreet;
  toCall: number;
  currentBet: number;
  minRaise: number;
  pot: number;
  botStack: number;
  bigBlind: number;
  roll: number; // deterministic float in [0, 1)
}): { type: 'fold' | 'check' | 'call' | 'raise' | 'all_in'; amount?: number } {
  const { holeCards, communityCards, street, toCall, currentBet, minRaise, pot, botStack, bigBlind, roll } =
    params;

  if (botStack <= 0) {
    return { type: 'check' };
  }

  // Step 1: Hand strength & draw equity estimation [0.05 .. 0.99]
  let strength = 0.35;
  let drawBonus = 0;
  if (street === 'preflop' && holeCards.length >= 2) {
    const r1 = RANK_NUM[holeCards[0].value];
    const r2 = RANK_NUM[holeCards[1].value];
    const hi = Math.max(r1, r2);
    const lo = Math.min(r1, r2);
    const suited = holeCards[0].suit === holeCards[1].suit;
    const gap = hi - lo;

    if (hi === lo) {
      // Pocket pair: 22 -> 0.62, AA -> 0.96
      strength = 0.56 + (hi / 14) * 0.4;
    } else {
      strength = (hi * 1.45 + lo * 0.85) / 34;
      if (suited) strength += 0.06;
      if (gap <= 2) strength += 0.04;
      if (hi === 14 && lo >= 10) strength += 0.14;
      if (hi === 13 && lo >= 11) strength += 0.08;
    }
  } else {
    const ev = evaluateBestHoldemHand([...holeCards, ...communityCards]);
    if (ev.category >= 6) strength = 0.98; // Full House+
    else if (ev.category === 5) strength = 0.92; // Flush
    else if (ev.category === 4) strength = 0.88; // Straight
    else if (ev.category === 3) strength = 0.84; // Three of a Kind
    else if (ev.category === 2) strength = 0.76; // Two Pair
    else if (ev.category === 1) {
      const boardRanks = communityCards.map((c) => RANK_NUM[c.value]);
      const topBoard = boardRanks.length > 0 ? Math.max(...boardRanks) : 10;
      const holeMax = Math.max(...holeCards.map((c) => RANK_NUM[c.value]));
      strength = holeMax >= topBoard ? 0.68 : 0.54;
    } else {
      const holeMax = Math.max(...holeCards.map((c) => RANK_NUM[c.value]));
      strength = holeMax >= 13 ? 0.4 : 0.25;
    }

    // Add flush/straight draw equity on Flop & Turn when not already a monster
    if (ev.category <= 2) {
      drawBonus = computePostFlopDrawBonus(holeCards, communityCards, street);
      strength = Math.min(0.86, strength + drawBonus);
    }
  }

  strength = Math.max(0.05, Math.min(0.99, strength));

  // Step 2: Pot-Odds & Stack-to-Pot geometry
  const effectiveCall = Math.min(toCall, botStack);
  const potOdds = effectiveCall > 0 ? effectiveCall / Math.max(1, pot + effectiveCall) : 0;

  // Step 3A: Facing no bet (Check or Value Bet / Semi-Bluff / Bluff)
  if (toCall <= 0) {
    const isSemiBluff = drawBonus >= 0.14 && roll < 0.45;
    if (strength >= 0.68 || isSemiBluff || (strength >= 0.46 && roll < 0.26) || roll < 0.11) {
      const sizingFactor = strength >= 0.82 ? 0.72 : isSemiBluff ? 0.58 : 0.5;
      const betSize = Math.max(
        bigBlind,
        minRaise,
        Math.round((pot * sizingFactor) / Math.max(1, bigBlind)) * bigBlind
      );
      if (betSize >= botStack) {
        return strength >= 0.76 ? { type: 'all_in' } : { type: 'check' };
      }
      return { type: 'raise', amount: currentBet + betSize };
    }
    return { type: 'check' };
  }

  // Step 3B: Facing a bet / raise
  const isFacingLargeBet = toCall >= bigBlind * 4 || toCall >= pot * 0.75;

  if (strength >= 0.82) {
    // Premium hand: value raise (~62%) or slow-play call (~38%)
    if (roll < 0.62 && botStack > toCall + minRaise) {
      const raiseTarget = Math.min(
        currentBet + botStack,
        Math.max(currentBet + minRaise, currentBet + Math.round(pot * 0.68))
      );
      if (raiseTarget >= currentBet + botStack) {
        return { type: 'all_in' };
      }
      return { type: 'raise', amount: raiseTarget };
    }
    return effectiveCall >= botStack ? { type: 'all_in' } : { type: 'call' };
  }

  if (strength >= potOdds + 0.13) {
    // Profitable equity vs pot odds: call or occasional semi-bluff raise
    const canSemiBluffRaise =
      !isFacingLargeBet &&
      (strength >= 0.64 || drawBonus >= 0.15) &&
      roll < 0.22 &&
      botStack > toCall + minRaise;
    if (canSemiBluffRaise) {
      const raiseTarget = currentBet + Math.max(minRaise, Math.round(pot * 0.52));
      if (raiseTarget < currentBet + botStack) {
        return { type: 'raise', amount: raiseTarget };
      }
    }
    return effectiveCall >= botStack ? { type: 'all_in' } : { type: 'call' };
  }

  // Defend big blind / cheap pre-flop raises with playable hands
  if (street === 'preflop' && toCall <= bigBlind * 2 && strength >= 0.34) {
    return effectiveCall >= botStack ? { type: 'all_in' } : { type: 'call' };
  }
  if (toCall <= bigBlind && roll < 0.32) {
    return effectiveCall >= botStack ? { type: 'all_in' } : { type: 'call' };
  }

  return { type: 'fold' };
}
