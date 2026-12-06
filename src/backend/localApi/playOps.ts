import crypto from 'node:crypto';
import { Table, PlayingCard } from '../../store/gameStore';
import { gameRules } from '../../config/gameRules';
import { tablesDb, delay, usersDb, DEFAULT_GAME_COINS } from '../db';
import { ChaCha20Rng } from '../serverSdk/prng';
import { shuffleShoeWithVrfRng, calculateHandScore } from '../gameRules';

export const calculateScore = (cards: PlayingCard[]): number => calculateHandScore(cards, false);

const checkPair = (c1: PlayingCard, c2: PlayingCard): number => {
  if (c1.value !== c2.value) return 0;
  if (c1.suit === c2.suit) return gameRules.sideBets.perfectPair.perfect;
  const c1Color = c1.suit === 'hearts' || c1.suit === 'diamonds' ? 'red' : 'black';
  const c2Color = c2.suit === 'hearts' || c2.suit === 'diamonds' ? 'red' : 'black';
  if (c1Color === c2Color) return gameRules.sideBets.perfectPair.colored;
  return gameRules.sideBets.perfectPair.mixed;
};

const check21Plus3 = (c1: PlayingCard, c2: PlayingCard, dealerUp: PlayingCard): number => {
  const cards = [c1, c2, dealerUp];
  const suits = cards.map((c) => c.suit);
  const values = cards.map((c) => c.value);
  const isFlush = suits[0] === suits[1] && suits[1] === suits[2];

  const valueMap: Record<string, number> = {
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
  const sortedVals = values.map((v) => valueMap[v]).sort((a, b) => a - b);
  const isStraight =
    (sortedVals[0] + 1 === sortedVals[1] && sortedVals[1] + 1 === sortedVals[2]) ||
    (sortedVals[0] === 2 && sortedVals[1] === 3 && sortedVals[2] === 14);

  const isThreeOfAKind = values[0] === values[1] && values[1] === values[2];

  if (isThreeOfAKind && isFlush) return gameRules.sideBets.twentyOnePlusThree.suitedThreeOfAKind;
  if (isStraight && isFlush) return gameRules.sideBets.twentyOnePlusThree.straightFlush;
  if (isThreeOfAKind) return gameRules.sideBets.twentyOnePlusThree.threeOfAKind;
  if (isStraight) return gameRules.sideBets.twentyOnePlusThree.straight;
  if (isFlush) return gameRules.sideBets.twentyOnePlusThree.flush;
  return 0;
};

let vrfDeckCounter = 0;
const getVRFDeck = async (): Promise<PlayingCard[]> => {
  await delay(400);
  vrfDeckCounter += 1;
  const randomSeedHex = crypto.randomBytes(32).toString('hex');
  const rng = ChaCha20Rng.fromDerived(randomSeedHex, 'rest_table_shoe', String(vrfDeckCounter));
  return shuffleShoeWithVrfRng(rng, gameRules.deckCount);
};

export async function startGame(tableId: string): Promise<Table> {
  const table = tablesDb[tableId];
  if (!table || table.status !== 'waiting') return JSON.parse(JSON.stringify(table));

  table.seats = table.seats.filter((s) => !s.isSplitHand);

  const isTournament = table.settings.mode === 'tournament';

  if (isTournament) {
    const minBetReq = Math.max(
      1,
      table.settings.tournament?.minBetChips || table.settings.minBet || 50
    );
    table.seats.forEach((seat) => {
      if (seat.userId && (!seat.isReady || !seat.hand || seat.hand.bet <= 0)) {
        const uBal = table.userBalances[seat.userId];
        if (uBal && uBal.balance > 0) {
          const autoBet = Math.min(uBal.balance, minBetReq);
          uBal.balance -= autoBet;
          seat.isReady = true;
          seat.hand = {
            cards: [],
            bet: autoBet,
            sideBets: { pair: 0, twentyOnePlusThree: 0 },
            status: 'playing',
            score: 0,
          };
        }
      }
    });
  }

  if (
    isTournament &&
    table.settings.tournament?.isForcedAnte &&
    (table.settings.tournament.antePct || 0) > 0
  ) {
    const antePct = Math.min(2, Math.max(0, table.settings.tournament.antePct || 1));
    const baseAllowance = table.settings.tournament.startingChips || DEFAULT_GAME_COINS;
    const forcedAnte = Math.max(1, Math.floor((baseAllowance * antePct) / 100));

    table.seats.forEach((seat) => {
      if (seat.userId && seat.isReady && seat.hand && seat.hand.bet > 0) {
        const uBal = table.userBalances[seat.userId];
        if (uBal && uBal.balance > 0) {
          const actualAnte = Math.min(uBal.balance, forcedAnte);
          uBal.balance -= actualAnte;
          seat.hand.bet += actualAnte;
        }
      }
    });
  }

  let discardedThisRound = 0;
  const cardsToDiscard: PlayingCard[] = [];
  if (table.dealerHand) {
    discardedThisRound += table.dealerHand.cards.length;
    cardsToDiscard.push(...table.dealerHand.cards);
  }
  table.seats.forEach((seat) => {
    if (seat.hand && seat.hand.cards.length > 0) {
      discardedThisRound += seat.hand.cards.length;
      cardsToDiscard.push(...seat.hand.cards);
    }
  });

  table.discardCount += discardedThisRound;
  if (!table.discardedCards) table.discardedCards = [];
  table.discardedCards.push(...cardsToDiscard);

  const totalCards = gameRules.deckCount * 52;
  if (!table.deck || table.deck.length <= totalCards * (1 - gameRules.shufflePenetration)) {
    table.deck = await getVRFDeck();
    table.discardCount = 0;
    table.discardedCards = [];
  }

  const deck = table.deck;
  const hasAnyBettingSeat = table.seats.some((s) => s.isReady && s.hand && s.hand.bet > 0);

  table.seats = table.seats.map((seat) => {
    if (!seat.isReady || !seat.hand || seat.hand.bet <= 0) return { ...seat, hand: null };
    return {
      ...seat,
      hand: {
        ...seat.hand,
        cards: [deck.pop()!, deck.pop()!],
      },
    };
  });

  table.dealerHand = hasAnyBettingSeat
    ? {
        cards: [deck.pop()!, { ...deck.pop()!, isHidden: true }],
        bet: 0,
        status: 'playing',
        score: 0,
      }
    : {
        cards: [],
        bet: 0,
        status: 'stood',
        score: 0,
      };

  table.seats.forEach((s) => {
    if (s.hand && s.hand.cards.length >= 2) {
      s.hand.score = calculateScore(s.hand.cards);
      s.hand.status = s.hand.score === 21 ? 'blackjack' : 'playing';

      if (s.hand.sideBets) {
        if (s.hand.sideBets.pair > 0 && s.hand.cards.length >= 2) {
          const pairMult = checkPair(s.hand.cards[0], s.hand.cards[1]);
          s.hand.sideBetPairWon =
            pairMult > 0 ? s.hand.sideBets.pair * (pairMult + 1) : 0;
        }
        if (
          s.hand.sideBets.twentyOnePlusThree > 0 &&
          s.hand.cards.length >= 2 &&
          table.dealerHand &&
          table.dealerHand.cards.length > 0
        ) {
          const plus3Mult = check21Plus3(
            s.hand.cards[0],
            s.hand.cards[1],
            table.dealerHand.cards[0]
          );
          s.hand.sideBetPlus3Won =
            plus3Mult > 0 ? s.hand.sideBets.twentyOnePlusThree * (plus3Mult + 1) : 0;
        }
      }
    }
  });
  table.dealerHand.score = calculateScore(table.dealerHand.cards);

  let currentTurnIndex = -1;
  for (let i = table.seats.length - 1; i >= 0; i--) {
    if (table.seats[i].isReady && table.seats[i].hand?.status === 'playing') {
      currentTurnIndex = i;
      break;
    }
  }

  table.status = 'playing';
  table.deck = deck;
  table.currentTurnIndex = currentTurnIndex;

  return JSON.parse(JSON.stringify(table));
}

export async function hit(
  tableId: string,
  seatIndex: number,
  onUpdate?: (table: Table) => void
): Promise<Table> {
  await delay(300);
  const table = tablesDb[tableId];
  if (!table || table.currentTurnIndex !== seatIndex) return JSON.parse(JSON.stringify(table));

  const seat = table.seats[seatIndex];
  if (!seat.hand) return JSON.parse(JSON.stringify(table));

  const newCard = table.deck.pop()!;
  seat.hand.cards.push(newCard);
  seat.hand.score = calculateScore(seat.hand.cards);

  if (seat.hand.score >= 21) {
    seat.hand.status = seat.hand.score > 21 ? 'busted' : 'stood';

    if (onUpdate) onUpdate(JSON.parse(JSON.stringify(table)));
    await delay(table.seats.length * 150 + 800);

    table.currentTurnIndex = -1;
    for (let i = seatIndex - 1; i >= 0; i--) {
      if (table.seats[i].isReady && ['playing'].includes(table.seats[i].hand?.status || '')) {
        table.currentTurnIndex = i;
        break;
      }
    }
  }

  return JSON.parse(JSON.stringify(table));
}

export async function stand(
  tableId: string,
  seatIndex: number,
  onUpdate?: (table: Table) => void
): Promise<Table> {
  await delay(200);
  const table = tablesDb[tableId];
  if (!table || table.currentTurnIndex !== seatIndex) return JSON.parse(JSON.stringify(table));

  const seat = table.seats[seatIndex];
  if (seat.hand) {
    seat.hand.status = 'stood';
  }

  if (onUpdate) onUpdate(JSON.parse(JSON.stringify(table)));
  await delay(300);

  table.currentTurnIndex = -1;
  for (let i = seatIndex - 1; i >= 0; i--) {
    if (table.seats[i].isReady && ['playing'].includes(table.seats[i].hand?.status || '')) {
      table.currentTurnIndex = i;
      break;
    }
  }

  return JSON.parse(JSON.stringify(table));
}

export async function doubleDown(
  tableId: string,
  seatIndex: number,
  onUpdate?: (table: Table) => void
): Promise<Table> {
  await delay(300);
  const table = tablesDb[tableId];
  if (!table || table.currentTurnIndex !== seatIndex) return JSON.parse(JSON.stringify(table));

  const seat = table.seats[seatIndex];
  if (!seat.hand || !seat.userId) return JSON.parse(JSON.stringify(table));

  const userBal = table.userBalances[seat.userId];
  if (userBal) {
    userBal.balance -= seat.hand.bet;
    if (table.settings.mode !== 'tournament' && usersDb[seat.userId]) {
      usersDb[seat.userId].balance = userBal.balance;
    }
  }

  seat.hand.bet *= 2;

  const newCard = table.deck.pop()!;
  seat.hand.cards.push(newCard);
  seat.hand.score = calculateScore(seat.hand.cards);

  seat.hand.status = seat.hand.score > 21 ? 'busted' : 'stood';

  if (onUpdate) onUpdate(JSON.parse(JSON.stringify(table)));
  await delay(table.seats.length * 150 + 800);

  table.currentTurnIndex = -1;
  for (let i = seatIndex - 1; i >= 0; i--) {
    if (table.seats[i].isReady && ['playing'].includes(table.seats[i].hand?.status || '')) {
      table.currentTurnIndex = i;
      break;
    }
  }

  return JSON.parse(JSON.stringify(table));
}

export async function split(tableId: string, seatIndex: number): Promise<Table> {
  await delay(200);
  const table = tablesDb[tableId];
  if (!table || table.currentTurnIndex !== seatIndex) return JSON.parse(JSON.stringify(table));

  const seat = table.seats[seatIndex];
  if (
    !seat.hand ||
    !seat.userId ||
    seat.hand.cards.length !== 2 ||
    seat.hand.cards[0].value !== seat.hand.cards[1].value
  ) {
    return JSON.parse(JSON.stringify(table));
  }

  const origSeatIdx = seat.originalSeatIndex !== undefined ? seat.originalSeatIndex : seatIndex;
  const currentHandsCount =
    table.seats.filter((s) => s.originalSeatIndex === origSeatIdx).length +
    (seat.originalSeatIndex === undefined ? 1 : 0);

  if (currentHandsCount >= 4) {
    return JSON.parse(JSON.stringify(table));
  }

  if (seat.originalSeatIndex === undefined) {
    seat.originalSeatIndex = origSeatIdx;
  }

  const userBal = table.userBalances[seat.userId];
  if (userBal) {
    userBal.balance -= seat.hand.bet;
    if (table.settings.mode !== 'tournament' && usersDb[seat.userId]) {
      usersDb[seat.userId].balance = userBal.balance;
    }
  }

  const card1 = seat.hand.cards[0];
  const card2 = seat.hand.cards[1];
  const isSplittingAces = card1.value === 'A' && card2.value === 'A';

  seat.hand.cards = [card1];
  seat.hand.cards.push(table.deck.pop()!);
  seat.hand.score = calculateScore(seat.hand.cards);
  if (isSplittingAces || seat.hand.score === 21) seat.hand.status = 'stood';

  const splitHand: any = {
    cards: [card2],
    bet: seat.hand.bet,
    status: 'playing',
    score: 0,
  };
  splitHand.cards.push(table.deck.pop()!);
  splitHand.score = calculateScore(splitHand.cards);
  if (isSplittingAces || splitHand.score === 21) splitHand.status = 'stood';

  const newSeat = {
    userId: seat.userId,
    name: seat.name,
    avatar: seat.avatar,
    isReady: true,
    hand: splitHand,
    isSplitHand: true,
    originalSeatIndex: origSeatIdx,
  };

  table.seats.splice(seatIndex + 1, 0, newSeat);
  table.currentTurnIndex = seatIndex + 1;

  if (newSeat.hand.status !== 'playing') {
    let found = false;
    for (let i = seatIndex; i >= 0; i--) {
      if (table.seats[i].isReady && ['playing'].includes(table.seats[i].hand?.status || '')) {
        table.currentTurnIndex = i;
        found = true;
        break;
      }
    }
    if (!found) table.currentTurnIndex = -1;
  }

  return JSON.parse(JSON.stringify(table));
}

export async function buyInsurance(tableId: string, seatIndex: number): Promise<Table> {
  await delay(200);
  const table = tablesDb[tableId];
  const seat = table.seats[seatIndex];
  if (
    seat.hand &&
    seat.userId &&
    table.dealerHand?.cards[0]?.value === 'A' &&
    seat.hand.cards.length === 2 &&
    !seat.isSplitHand &&
    !seat.hand.insuranceBet
  ) {
    const insuranceCost = seat.hand.bet / 2;
    const userBal = table.userBalances[seat.userId];
    if (userBal && userBal.balance >= insuranceCost) {
      userBal.balance -= insuranceCost;
      if (table.settings.mode !== 'tournament' && usersDb[seat.userId]) {
        usersDb[seat.userId].balance = userBal.balance;
      }
      seat.hand.insuranceBet = insuranceCost;
    }
  }
  return JSON.parse(JSON.stringify(table));
}
