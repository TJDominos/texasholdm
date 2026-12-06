import type {
  EvaluatedPokerHand,
  HoldemSidePot,
  HoldemWinnerSummary,
  PotContribution,
} from './types';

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
