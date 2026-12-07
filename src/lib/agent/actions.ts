import type { AgentActionResult, JsonValue } from "@randseed/game-sdk";
import { useGameStore } from "@/store/gameStore";
import { resolveObservedTable } from "./observation";

function isPlainRecord(value: JsonValue): value is Record<string, JsonValue> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function applyRoyalBlackjackAgentAction(
  action: JsonValue,
  runStoreCall: (fn: () => Promise<unknown>) => void
): AgentActionResult {
  if (!isPlainRecord(action) || typeof action.action !== "string") {
    return { accepted: false, reason: "Action must be an object with a string 'action' field." };
  }

  const store = useGameStore.getState();
  const playerId = store.currentUser?.id;
  if (!playerId || playerId === "connecting_player") {
    return { accepted: false, reason: "Player session is not connected yet." };
  }
  if (
    store.roomStatus !== "connected" ||
    !store.hasReceivedRoomSnapshot ||
    store.isMatchTransitioning ||
    store.isActionPending
  ) {
    return { accepted: false, reason: "Room is syncing, transitioning, or confirming a previous action." };
  }

  const requestedTableId = typeof action.tableId === "string" ? action.tableId : undefined;
  const table =
    (requestedTableId ? store.tables[requestedTableId] : null) || resolveObservedTable();
  if (!table || table.status === "closed") {
    return { accepted: false, reason: "No active table is available." };
  }

  const actionName = action.action;
  const mySeatIndexDefault = table.seats.findIndex((s) => s.userId === playerId);
  const explicitSeatIndex =
    typeof action.seatIndex === "number" && Number.isInteger(action.seatIndex)
      ? action.seatIndex
      : undefined;

  if (actionName === "join_seat") {
    const seatIdx =
      explicitSeatIndex !== undefined
        ? explicitSeatIndex
        : table.seats.findIndex((s) => s.userId === null);
    if (seatIdx < 0 || seatIdx >= table.seats.length || table.seats[seatIdx]?.userId !== null) {
      return { accepted: false, reason: "Requested seat is unavailable." };
    }
    if (!table.actionGuards?.joinSeatBySeat?.[String(seatIdx)]) {
      return { accepted: false, reason: "ACTION_PRECONDITION_FAILED: Seat guard is not available on current snapshot." };
    }
    const buyIn =
      typeof action.buyInAmount === "number" &&
      Number.isFinite(action.buyInAmount) &&
      action.buyInAmount > 0
        ? Math.round(action.buyInAmount)
        : undefined;
    runStoreCall(() => store.joinTable(table.id, seatIdx, "Gcoin", buyIn));
    return { accepted: true };
  }

  if (actionName === "leave_seat") {
    if (table.settings.mode === "tournament") {
      return { accepted: false, reason: "Cannot leave a tournament seat once seated." };
    }
    if (table.status === "playing") {
      const targetSeatIdx = explicitSeatIndex !== undefined ? explicitSeatIndex : mySeatIndexDefault;
      const targetSeat = targetSeatIdx >= 0 ? table.seats[targetSeatIdx] : null;
      if (!targetSeat || targetSeat.userId !== playerId || targetSeat.hand !== null) {
        return { accepted: false, reason: "Cannot leave seat during an active hand." };
      }
    }
    runStoreCall(() => store.leaveTable(table.id, explicitSeatIndex));
    return { accepted: true };
  }

  if (actionName === "place_bet" || actionName === "place_bets") {
    if (table.status === "playing") {
      return { accepted: false, reason: "Cannot place bets while a hand is in progress." };
    }
    if (!table.actionGuards?.placeBets) {
      return { accepted: false, reason: "ACTION_PRECONDITION_FAILED: Deal guard is not available on current snapshot." };
    }
    const requestedIndices = Array.isArray(action.seatIndices)
      ? action.seatIndices.filter((n): n is number => typeof n === "number" && Number.isInteger(n))
      : [];
    const seatIndices =
      requestedIndices.length > 0
        ? requestedIndices
        : explicitSeatIndex !== undefined
        ? [explicitSeatIndex]
        : mySeatIndexDefault >= 0
        ? [mySeatIndexDefault]
        : [];
    if (seatIndices.length === 0 || seatIndices.some((idx) => idx < 0 || idx >= table.seats.length)) {
      return { accepted: false, reason: "Player must occupy or specify a valid seat." };
    }
    const amount =
      typeof action.amount === "number" && Number.isFinite(action.amount)
        ? Math.round(action.amount)
        : table.settings.minBet;
    if (amount < table.settings.minBet || amount > table.settings.maxBet) {
      return { accepted: false, reason: "Bet amount is outside table limits." };
    }
    const pairBet =
      typeof action.pairBet === "number" && Number.isFinite(action.pairBet)
        ? Math.max(0, Math.round(action.pairBet))
        : 0;
    const plus3Bet =
      typeof action.plus3Bet === "number" && Number.isFinite(action.plus3Bet)
        ? Math.max(0, Math.round(action.plus3Bet))
        : 0;
    runStoreCall(() =>
      store.placeBets(table.id, seatIndices, amount, {
        pair: pairBet,
        twentyOnePlusThree: plus3Bet,
      })
    );
    return { accepted: true };
  }

  if (actionName === "start_game") {
    if (table.status === "playing") {
      return { accepted: false, reason: "Hand is already in progress." };
    }
    if (!table.actionGuards?.placeBets) {
      return { accepted: false, reason: "ACTION_PRECONDITION_FAILED: Deal guard is not available on current snapshot." };
    }
    runStoreCall(() => store.startGame(table.id));
    return { accepted: true };
  }

  if (actionName === "table_buy_in") {
    const amount =
      typeof action.amount === "number" && Number.isFinite(action.amount)
        ? Math.round(action.amount)
        : 0;
    if (amount < table.settings.minBet) {
      return { accepted: false, reason: "Buy-in amount must be at least minBet." };
    }
    runStoreCall(() => store.buyInTableChips(table.id, amount));
    return { accepted: true };
  }

  if (actionName === "ready_next") {
    runStoreCall(() => store.dealerPlay(table.id));
    return { accepted: true };
  }

  if (
    actionName === "fold" ||
    actionName === "check" ||
    actionName === "call" ||
    actionName === "raise" ||
    actionName === "all_in" ||
    actionName === "hit" ||
    actionName === "stand" ||
    actionName === "double_down" ||
    actionName === "split" ||
    actionName === "buy_insurance"
  ) {
    if (table.status !== "playing") {
      return { accepted: false, reason: "Table is not currently in the playing phase." };
    }
    const seatIdx =
      explicitSeatIndex !== undefined ? explicitSeatIndex : table.currentTurnIndex;
    const seat = seatIdx >= 0 ? table.seats[seatIdx] : null;
    if (!seat || seat.userId !== playerId || seatIdx !== table.currentTurnIndex) {
      return { accepted: false, reason: "It is not currently this player's turn." };
    }
    if (actionName === "fold") {
      runStoreCall(() => store.fold(table.id, seatIdx));
    } else if (actionName === "check") {
      runStoreCall(() => store.check(table.id, seatIdx));
    } else if (actionName === "call") {
      runStoreCall(() => store.call(table.id, seatIdx));
    } else if (actionName === "raise") {
      const amount =
        typeof action.amount === "number" && Number.isFinite(action.amount)
          ? Math.round(action.amount)
          : (table.holdem?.currentBet || 0) +
            Math.max(table.holdem?.bigBlind || 10, table.holdem?.minRaise || 10);
      runStoreCall(() => store.raise(table.id, seatIdx, amount));
    } else if (actionName === "all_in") {
      runStoreCall(() => store.allIn(table.id, seatIdx));
    } else if (actionName === "hit") {
      runStoreCall(() => store.hit(table.id, seatIdx));
    } else if (actionName === "stand") {
      runStoreCall(() => store.stand(table.id, seatIdx));
    } else if (actionName === "double_down") {
      runStoreCall(() => store.doubleDown(table.id, seatIdx));
    } else if (actionName === "split") {
      runStoreCall(() => store.split(table.id, seatIdx));
    } else {
      runStoreCall(() => store.buyInsurance(table.id, seatIdx));
    }
    return { accepted: true };
  }

  return { accepted: false, reason: `Unsupported action '${actionName}'.` };
}
