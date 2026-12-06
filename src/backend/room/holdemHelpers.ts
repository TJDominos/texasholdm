import {
  computeHoldemSidePots,
  evaluateBestHoldemHand,
  type PotContribution,
} from "../texasHoldemEngine";
import { syncPlayerRegularBalanceAcrossTables } from "./walletAndPrivate";
import {
  DEFAULT_GAME_COINS,
  isPrivateBankrollRegularTable,
  type RoomSeatState,
  type RoyalBlackjackRoomState,
  type TableExecutionTarget,
} from "./types";

export const HOLDEM_HOUSE_BOT_ID = "bot_dealer";
export const HOLDEM_HOUSE_BOT_NAME = "Pro Bot";

export function getSeatClockwiseOrder(seatCount: number, afterSeatIndex: number): number[] {
  const res: number[] = [];
  for (let offset = 1; offset <= seatCount; offset++) {
    res.push((afterSeatIndex + offset + seatCount * 2) % seatCount);
  }
  return res;
}

export function getActiveHoldemSeats(target: TableExecutionTarget): RoomSeatState[] {
  return target.seats.filter(
    (s) => s.playerId !== null && s.hand !== null && !s.hand.folded
  );
}

export function getCanActHoldemSeats(target: TableExecutionTarget): RoomSeatState[] {
  return target.seats.filter(
    (s) =>
      s.playerId !== null &&
      s.hand !== null &&
      !s.hand.folded &&
      !s.hand.allIn &&
      s.hand.status === "playing"
  );
}

export function updateHoldemLiveEvaluations(target: TableExecutionTarget): void {
  const board = target.holdem?.communityCards || [];
  for (const seat of target.seats) {
    if (!seat.playerId || !seat.hand || seat.hand.cards.length === 0) continue;
    const ev = evaluateBestHoldemHand([...seat.hand.cards, ...board]);
    seat.hand.handRankLabel = ev.rankName;
    seat.hand.bestFiveKeys = ev.bestFiveKeys;
    seat.hand.score = ev.score;
  }
}

export function rebuildHoldemSidePots(target: TableExecutionTarget): void {
  if (!target.holdem) return;
  const contributions: PotContribution[] = [];
  let totalPot = 0;
  for (const seat of target.seats) {
    if (!seat.playerId || !seat.hand) continue;
    const committed = Math.max(0, Math.round(seat.hand.totalCommitted ?? seat.hand.bet ?? 0));
    totalPot += committed;
    if (committed > 0) {
      contributions.push({
        seatIndex: seat.seatIndex,
        playerId: seat.playerId,
        committed,
        folded: Boolean(seat.hand.folded),
      });
    }
  }
  target.holdem.pot = totalPot;
  target.holdem.sidePots = computeHoldemSidePots(contributions);
}

export function syncHoldemDealerHandMirror(target: TableExecutionTarget): void {
  if (!target.holdem) {
    target.dealerHand = null;
    return;
  }
  target.dealerHand = {
    cards: target.holdem.communityCards.map((c) => ({ ...c, isHidden: false })),
    score: target.holdem.pot,
    status: target.phase === "settled" ? "stood" : "playing",
  };
}

export function vacateHoldemBotIfUnneeded(target: TableExecutionTarget): void {
  const humanSeats = target.seats.filter(
    (s) => s.playerId !== null && !s.playerId.startsWith("bot_")
  );
  if (humanSeats.length !== 1) {
    for (const s of target.seats) {
      if (s.playerId === HOLDEM_HOUSE_BOT_ID) {
        // Never remove bot mid-hand while it has an active hand; it vacates cleanly before next hand
        if ((target.phase === "playing" || target.phase === "dealer_turn") && s.hand !== null) {
          continue;
        }
        s.playerId = null;
        s.hand = null;
        s.isReady = false;
        delete s.seatedAtElapsedSec;
      }
    }
  }
}

export function ensureSoloHoldemOpponent(
  rootState: RoyalBlackjackRoomState,
  target: TableExecutionTarget
): void {
  const humanSeats = target.seats.filter(
    (s) =>
      s.playerId !== null &&
      !s.playerId.startsWith("bot_") &&
      (target.balances[s.playerId] || 0) > 0
  );

  if (humanSeats.length !== 1 || target.mode === "tournament") {
    for (const s of target.seats) {
      if (s.playerId === HOLDEM_HOUSE_BOT_ID) {
        if ((target.phase === "playing" || target.phase === "dealer_turn") && s.hand !== null) {
          continue;
        }
        s.playerId = null;
        s.hand = null;
        s.isReady = false;
      }
    }
    return;
  }

  if (humanSeats.length === 1 && target.mode === "regular") {
    const humanSeat = humanSeats[0];
    const bigBlind = Math.max(2, target.minBet || 10);
    const humanStack = Math.max(
      bigBlind * 20,
      target.balances[humanSeat.playerId!] || DEFAULT_GAME_COINS
    );
    const botTargetStack = Math.max(bigBlind * 100, Math.min(humanStack, bigBlind * 250));

    let botSeat = target.seats.find((s) => s.playerId === HOLDEM_HOUSE_BOT_ID);
    if (!botSeat) {
      const preferredIdx =
        (humanSeat.seatIndex + Math.floor(target.seats.length / 2)) % target.seats.length;
      const openSeat =
        !target.seats[preferredIdx]?.playerId
          ? target.seats[preferredIdx]
          : target.seats.find((s) => !s.playerId);
      if (openSeat) {
        openSeat.playerId = HOLDEM_HOUSE_BOT_ID;
        openSeat.isReady = true;
        botSeat = openSeat;
      }
    }
    if (botSeat) {
      botSeat.isReady = true;
      if (!rootState.playerNames) rootState.playerNames = {};
      rootState.playerNames[HOLDEM_HOUSE_BOT_ID] = HOLDEM_HOUSE_BOT_NAME;
      const existingBotBal = target.balances[HOLDEM_HOUSE_BOT_ID] || 0;
      if (existingBotBal < bigBlind * 10) {
        target.balances[HOLDEM_HOUSE_BOT_ID] = botTargetStack;
      }
    }
  }
}

export function deductHoldemChips(
  rootState: RoyalBlackjackRoomState,
  target: TableExecutionTarget,
  playerId: string,
  requestedAmount: number
): { deducted: number; stackAfter: number } {
  const isPrivateSession = isPrivateBankrollRegularTable(target);
  const isBot = playerId.startsWith("bot_");
  if (!isBot && target.mode === "regular" && !isPrivateSession) {
    target.balances[playerId] =
      rootState.walletCoins[playerId] ?? target.balances[playerId] ?? DEFAULT_GAME_COINS;
  }
  const avail = Math.max(0, Math.floor(target.balances[playerId] || 0));
  const deducted = Math.max(0, Math.min(avail, Math.floor(requestedAmount)));
  const stackAfter = avail - deducted;
  target.balances[playerId] = stackAfter;
  if (!isBot && target.mode === "regular" && !isPrivateSession) {
    syncPlayerRegularBalanceAcrossTables(rootState, playerId, stackAfter);
  }
  return { deducted, stackAfter };
}

export function creditHoldemChips(
  rootState: RoyalBlackjackRoomState,
  target: TableExecutionTarget,
  playerId: string,
  amount: number
): void {
  const amt = Math.max(0, Math.round(amount));
  if (amt <= 0) return;
  const isPrivateSession = isPrivateBankrollRegularTable(target);
  const isBot = playerId.startsWith("bot_");
  target.balances[playerId] = Math.round((target.balances[playerId] || 0) + amt);
  if (!isBot && target.mode === "regular" && !isPrivateSession) {
    syncPlayerRegularBalanceAcrossTables(rootState, playerId, target.balances[playerId]);
  }
}

export function findNextHoldemTurnSeat(
  target: TableExecutionTarget,
  afterSeatIndex: number
): number {
  if (!target.holdem) return -1;
  const order = getSeatClockwiseOrder(target.seats.length, afterSeatIndex);
  for (const idx of order) {
    const seat = target.seats[idx];
    if (
      seat &&
      seat.playerId &&
      seat.hand &&
      !seat.hand.folded &&
      !seat.hand.allIn &&
      seat.hand.status === "playing"
    ) {
      const hasActed = target.holdem.actedThisStreet.includes(idx);
      const needsToMatch = (seat.hand.streetBet || 0) < target.holdem.currentBet;
      if (!hasActed || needsToMatch) {
        return idx;
      }
    }
  }
  return -1;
}

export function mapSeatIndexBeforePreparingSettledTable(
  target: TableExecutionTarget,
  rawIdx: number
): number {
  const idx = Math.trunc(Number(rawIdx));
  if (!Number.isSafeInteger(idx) || idx < 0) return -1;
  if (target.phase !== "settled" || !target.seats.some((s) => s.isSplitHand)) {
    return idx;
  }
  const seatObj = target.seats[idx];
  if (!seatObj) return idx;
  if (!seatObj.isSplitHand) {
    return target.seats.slice(0, idx).filter((s) => !s.isSplitHand).length;
  }
  for (let i = idx - 1; i >= 0; i--) {
    const prev = target.seats[i];
    if (prev && !prev.isSplitHand && prev.playerId === seatObj.playerId) {
      return target.seats.slice(0, i).filter((s) => !s.isSplitHand).length;
    }
  }
  return -1;
}

export function prepareNextBettingPhaseIfSettled(
  rootState: RoyalBlackjackRoomState,
  target: TableExecutionTarget
): void {
  if (target.phase !== "settled") return;
  target.phase = "betting";
  target.dealerHand = null;
  target.holdem = null;
  target.currentTurnSeatIndex = -1;
  target.phaseStartElapsedSec = rootState.elapsedSeconds;
  target.seats = target.seats
    .filter((s) => !s.isSplitHand)
    .map((seat, idx) => {
      const nextSeat: RoomSeatState = {
        ...seat,
        seatIndex: idx,
        isReady: false,
        hand: null,
      };
      if (nextSeat.playerId) {
        nextSeat.seatedAtElapsedSec = rootState.elapsedSeconds;
      } else {
        delete nextSeat.seatedAtElapsedSec;
      }
      delete nextSeat.isSplitHand;
      delete nextSeat.originalSeatIndex;
      return nextSeat;
    });
  vacateHoldemBotIfUnneeded(target);
  target.turnOrder = target.seats.map((_, i) => i);
}
