import type { PlayingCard } from '../../store/gameStore';
import type { ChaCha20Rng } from '../serverSdk/prng';
import {
  SUITS,
  VALUES,
  RANK_NUM,
  RANK_LABEL_SINGULAR,
  RANK_LABEL_PLURAL,
  cardKey,
  type EvaluatedPokerHand,
} from './types';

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
  let s = category;
  for (let i = 0; i < 5; i++) {
    s = s * 15 + (tiebreakers[i] || 0);
  }
  return s;
}

function evaluateFiveCards(cards: PlayingCard[]): EvaluatedPokerHand {
  const ranks = cards.map((c) => RANK_NUM[c.value]).sort((a, b) => b - a);
  const isFlush = cards.every((c) => c.suit === cards[0].suit);

  const freq = new Map<number, number>();
  for (const r of ranks) {
    freq.set(r, (freq.get(r) || 0) + 1);
  }

  const groups = Array.from(freq.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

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
      shortLabel: 'Two Pair',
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
