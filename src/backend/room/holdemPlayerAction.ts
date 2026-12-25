import { deductHoldemChips, rebuildHoldemSidePots } from "./holdemHelpers";
import { advanceTurnOrSettle } from "./holdemRound";
import {
  isPrivateBankrollRegularTable,
  type InputApplyOutcome,
  type RoyalBlackjackRoomState,
  type TableExecutionTarget,
} from "./types";

export function applyHoldemPlayerAction(
  rootState: RoyalBlackjackRoomState,
  target: TableExecutionTarget,
  seatIndex: number,
  playerId: string,
  actionType: "fold" | "check" | "call" | "raise" | "all_in",
  rawAmount: number | undefined,
  broadcasts: unknown[]
): InputApplyOutcome {
  if (target.phase !== "playing" || !target.holdem) {
    return { status: "rejected", code: "INVALID_PHASE" };
  }
  if (target.currentTurnSeatIndex !== seatIndex) {
    return { status: "rejected", code: "NOT_YOUR_TURN" };
  }
  const seat = target.seats[seatIndex];
  if (!seat || seat.playerId !== playerId || !seat.hand || seat.hand.folded || seat.hand.allIn) {
    return { status: "rejected", code: "NOT_YOUR_TURN" };
  }

  const holdem = target.holdem;
  const hand = seat.hand;
  const currentStreetBet = hand.streetBet || 0;
  const toCall = Math.max(0, holdem.currentBet - currentStreetBet);
  const stack = Math.max(
    0,
    Math.floor(
      !playerId.startsWith("bot_") &&
        target.mode === "regular" &&
        !isPrivateBankrollRegularTable(target)
        ? rootState.walletCoins[playerId] ?? target.balances[playerId] ?? 0
        : target.balances[playerId] ?? 0
    )
  );

  if (actionType === "fold") {
    hand.folded = true;
    hand.status = "lost";
    hand.lastAction = "FOLD";
    if (!holdem.actedThisStreet.includes(seatIndex)) holdem.actedThisStreet.push(seatIndex);
    advanceTurnOrSettle(rootState, target, broadcasts);
    return { status: "applied" };
  }

  if (actionType === "check") {
    if (toCall > 0) return { status: "rejected", code: "CANNOT_CHECK_FACING_BET" };
    hand.lastAction = "CHECK";
    if (!holdem.actedThisStreet.includes(seatIndex)) holdem.actedThisStreet.push(seatIndex);
    advanceTurnOrSettle(rootState, target, broadcasts);
    return { status: "applied" };
  }

  if (actionType === "call") {
    if (toCall <= 0) {
      hand.lastAction = "CHECK";
      if (!holdem.actedThisStreet.includes(seatIndex)) holdem.actedThisStreet.push(seatIndex);
      advanceTurnOrSettle(rootState, target, broadcasts);
      return { status: "applied" };
    }
    if (stack <= 0) return { status: "rejected", code: "INSUFFICIENT_FUNDS" };
    const { deducted, stackAfter } = deductHoldemChips(rootState, target, playerId, toCall);
    hand.streetBet = currentStreetBet + deducted;
    hand.totalCommitted = (hand.totalCommitted || 0) + deducted;
    hand.bet = hand.totalCommitted;
    if (stackAfter === 0) {
      hand.allIn = true;
      hand.lastAction = "ALL-IN";
    } else {
      hand.lastAction = "CALL";
    }
    if (!holdem.actedThisStreet.includes(seatIndex)) holdem.actedThisStreet.push(seatIndex);
    rebuildHoldemSidePots(target);
    advanceTurnOrSettle(rootState, target, broadcasts);
    return { status: "applied" };
  }

  if (actionType === "all_in") {
    if (stack <= 0) return { status: "rejected", code: "INSUFFICIENT_FUNDS" };
    const prevCurrentBet = holdem.currentBet;
    const { deducted } = deductHoldemChips(rootState, target, playerId, stack);
    hand.streetBet = currentStreetBet + deducted;
    hand.totalCommitted = (hand.totalCommitted || 0) + deducted;
    hand.bet = hand.totalCommitted;
    hand.allIn = true;
    hand.lastAction = "ALL-IN";
    if (hand.streetBet > prevCurrentBet) {
      const raiseDelta = hand.streetBet - prevCurrentBet;
      if (raiseDelta >= holdem.minRaise) holdem.minRaise = raiseDelta;
      holdem.currentBet = hand.streetBet;
      holdem.lastAggressorSeatIndex = seatIndex;
      holdem.actedThisStreet = [seatIndex];
    } else if (!holdem.actedThisStreet.includes(seatIndex)) {
      holdem.actedThisStreet.push(seatIndex);
    }
    rebuildHoldemSidePots(target);
    advanceTurnOrSettle(rootState, target, broadcasts);
    return { status: "applied" };
  }

  if (stack <= 0) return { status: "rejected", code: "INSUFFICIENT_FUNDS" };
  const isBot = playerId.startsWith("bot_");
  const maxStreetBet = currentStreetBet + stack;
  const minRaiseTarget =
    holdem.currentBet === 0
      ? holdem.bigBlind
      : holdem.currentBet + Math.max(holdem.bigBlind, holdem.minRaise);

  let targetStreetBet: number;
  if (isBot) {
    targetStreetBet = Math.round(Number(rawAmount) || minRaiseTarget);
    if (targetStreetBet >= maxStreetBet) {
      targetStreetBet = maxStreetBet;
    } else if (targetStreetBet < minRaiseTarget) {
      targetStreetBet = Math.min(maxStreetBet, minRaiseTarget);
    }
  } else {
    if (typeof rawAmount !== "number" || !Number.isFinite(rawAmount) || rawAmount <= 0) {
      return { status: "rejected", code: "INVALID_RAISE_AMOUNT" };
    }
    targetStreetBet = Math.round(rawAmount);
    if (targetStreetBet > maxStreetBet) {
      return { status: "rejected", code: "INSUFFICIENT_FUNDS" };
    }
    if (targetStreetBet <= currentStreetBet || targetStreetBet <= holdem.currentBet) {
      return { status: "rejected", code: "INVALID_RAISE_AMOUNT" };
    }
    if (targetStreetBet < minRaiseTarget && targetStreetBet !== maxStreetBet) {
      return { status: "rejected", code: "INVALID_RAISE_AMOUNT" };
    }
  }

  const needed = Math.max(0, targetStreetBet - currentStreetBet);
  if (needed <= 0) return { status: "rejected", code: "INVALID_RAISE_AMOUNT" };

  const prevCurrentBet = holdem.currentBet;
  const { deducted, stackAfter } = deductHoldemChips(rootState, target, playerId, needed);
  hand.streetBet = currentStreetBet + deducted;
  hand.totalCommitted = (hand.totalCommitted || 0) + deducted;
  hand.bet = hand.totalCommitted;

  if (stackAfter === 0) {
    hand.allIn = true;
    hand.lastAction = "ALL-IN";
  } else {
    hand.lastAction = prevCurrentBet === 0 ? "BET" : "RAISE";
  }

  if (hand.streetBet > prevCurrentBet) {
    const raiseDelta = hand.streetBet - prevCurrentBet;
    if (raiseDelta >= holdem.minRaise) holdem.minRaise = raiseDelta;
    holdem.currentBet = hand.streetBet;
    holdem.lastAggressorSeatIndex = seatIndex;
    holdem.actedThisStreet = [seatIndex];
  } else if (!holdem.actedThisStreet.includes(seatIndex)) {
    holdem.actedThisStreet.push(seatIndex);
  }

  rebuildHoldemSidePots(target);
  advanceTurnOrSettle(rootState, target, broadcasts);
  return { status: "applied" };
}
