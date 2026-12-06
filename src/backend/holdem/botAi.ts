import type { PlayingCard } from '../../store/gameStore';
import { evaluateBestHoldemHand } from './evaluator';
import { RANK_NUM, type HoldemStreet } from './types';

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

  const suitCounts: Record<string, number> = {};
  for (const c of all) suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1;
  for (const [suit, count] of Object.entries(suitCounts)) {
    if (count === 4 && holeCards.some((h) => h.suit === suit)) {
      bonus += street === 'flop' ? 0.18 : 0.11;
      break;
    }
  }

  const uniqRanks = Array.from(new Set(all.map((c) => RANK_NUM[c.value]))).sort((a, b) => a - b);
  if (uniqRanks.includes(14)) uniqRanks.unshift(1);
  let hasOesd = false;
  let hasGutshot = false;
  for (let start = 1; start <= 10; start++) {
    let hits = 0;
    for (let r = start; r < start + 5; r++) {
      if (uniqRanks.includes(r)) hits++;
    }
    if (hits === 4) {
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
  roll: number;
}): { type: 'fold' | 'check' | 'call' | 'raise' | 'all_in'; amount?: number } {
  const { holeCards, communityCards, street, toCall, currentBet, minRaise, pot, botStack, bigBlind, roll } =
    params;

  if (botStack <= 0) {
    return { type: 'check' };
  }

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
    if (ev.category >= 6) strength = 0.98;
    else if (ev.category === 5) strength = 0.92;
    else if (ev.category === 4) strength = 0.88;
    else if (ev.category === 3) strength = 0.84;
    else if (ev.category === 2) strength = 0.76;
    else if (ev.category === 1) {
      const boardRanks = communityCards.map((c) => RANK_NUM[c.value]);
      const topBoard = boardRanks.length > 0 ? Math.max(...boardRanks) : 10;
      const holeMax = Math.max(...holeCards.map((c) => RANK_NUM[c.value]));
      strength = holeMax >= topBoard ? 0.68 : 0.54;
    } else {
      const holeMax = Math.max(...holeCards.map((c) => RANK_NUM[c.value]));
      strength = holeMax >= 13 ? 0.4 : 0.25;
    }

    if (ev.category <= 2) {
      drawBonus = computePostFlopDrawBonus(holeCards, communityCards, street);
      strength = Math.min(0.86, strength + drawBonus);
    }
  }

  strength = Math.max(0.05, Math.min(0.99, strength));

  const effectiveCall = Math.min(toCall, botStack);
  const potOdds = effectiveCall > 0 ? effectiveCall / Math.max(1, pot + effectiveCall) : 0;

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

  const isFacingLargeBet = toCall >= bigBlind * 4 || toCall >= pot * 0.75;

  if (strength >= 0.82) {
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

  if (street === 'preflop' && toCall <= bigBlind * 2 && strength >= 0.34) {
    return effectiveCall >= botStack ? { type: 'all_in' } : { type: 'call' };
  }
  if (toCall <= bigBlind && roll < 0.32) {
    return effectiveCall >= botStack ? { type: 'all_in' } : { type: 'call' };
  }

  return { type: 'fold' };
}
