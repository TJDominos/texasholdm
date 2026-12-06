import { Table, SideBets } from '../../store/gameStore';
import {
  tablesDb,
  reconcileSystemTables,
  delay,
  usersDb,
  getOrCreateUser,
  claimServerRefill,
  DEFAULT_GAME_COINS,
} from '../db';
import { botApi } from '../botApi';

export async function joinTable(
  tableId: string,
  userId: string,
  seatIndex: number,
  _lockAmount: number = 0,
  currency: 'Gcoin' | 'Bonus' = 'Gcoin'
): Promise<Table> {
  await delay(150);
  const table = tablesDb[tableId];
  if (!table) throw new Error('Table not found');
  const user = getOrCreateUser(userId);

  if (table.seats[seatIndex].userId === null) {
    if (table.settings.mode === 'tournament') {
      const alreadySeated = table.seats.some((s) => s.userId === userId);
      if (alreadySeated) {
        return JSON.parse(JSON.stringify(table));
      }
      const existingEntry = table.userBalances[userId];
      const lockedAllowance = Math.max(
        100,
        table.settings.tournament?.startingChips ?? DEFAULT_GAME_COINS
      );
      if (!existingEntry || existingEntry.initialBuyIn === 0) {
        const ticketPriceCoins = Math.max(0, table.settings.tournament?.ticketPrice ?? 100);
        if (usersDb[userId].balance < ticketPriceCoins) {
          throw new Error(
            `Insufficient Game Coins for tournament ticket (Ticket Price: ${ticketPriceCoins.toLocaleString()} Game Coins, Balance: ${usersDb[userId].balance.toLocaleString()} Game Coins)`
          );
        }
        usersDb[userId].balance -= ticketPriceCoins;
        table.liquidity = (table.liquidity || 0) + ticketPriceCoins;

        table.userBalances[userId] = {
          balance: lockedAllowance,
          initialBuyIn: ticketPriceCoins,
          currency: 'Gcoin',
        };
      }
      table.seats[seatIndex].userId = userId;
      table.seats[seatIndex].name = user.name;
      table.seats[seatIndex].avatar = user.avatar;
    } else {
      const hasActiveHandElsewhere = Object.values(tablesDb).some(
        (t) => t.status === 'playing' && t.seats.some((s) => s.userId === userId && s.hand)
      );
      if (usersDb[userId].balance <= 0 && !hasActiveHandElsewhere) {
        usersDb[userId].balance = DEFAULT_GAME_COINS;
      }
      table.seats[seatIndex].userId = userId;
      table.seats[seatIndex].name = user.name;
      table.seats[seatIndex].avatar = user.avatar;
      table.userBalances[userId] = {
        balance: usersDb[userId].balance,
        initialBuyIn:
          table.userBalances[userId]?.initialBuyIn || user.balance || DEFAULT_GAME_COINS,
        currency,
      };
    }
  }

  botApi.arrangeBots(table);
  reconcileSystemTables();

  return JSON.parse(JSON.stringify(tablesDb[tableId]));
}

export async function refillGameCoins(tableId: string, userId: string): Promise<Table> {
  await delay(100);
  const { table } = claimServerRefill(userId, tableId);
  if (!table && tableId && tablesDb[tableId]) {
    return JSON.parse(JSON.stringify(tablesDb[tableId]));
  }
  if (!table) throw new Error('Table not found');
  return table;
}

export async function leaveTable(
  tableId: string,
  userId: string,
  seatIndex?: number,
  isTimeout?: boolean
): Promise<{ table: Table; refundedAmount: number }> {
  await delay(150);
  const table = tablesDb[tableId];
  if (!table) throw new Error('Not found');
  getOrCreateUser(userId);

  if (table.settings.mode === 'tournament') {
    reconcileSystemTables();
    return { table: JSON.parse(JSON.stringify(table)), refundedAmount: 0 };
  }

  let turnAdvancedFrom = -1;

  table.seats = table.seats.map((s, i) => {
    if (s.userId === userId && (seatIndex === undefined || i === seatIndex)) {
      if (isTimeout && s.isReady) {
        return s;
      }

      if (s.isReady && s.hand && table.userBalances[userId]) {
        const refund =
          s.hand.bet +
          (s.hand.sideBets?.pair || 0) +
          (s.hand.sideBets?.twentyOnePlusThree || 0) +
          (s.hand.insuranceBet || 0);
        table.userBalances[userId].balance += refund;
        if (usersDb[userId]) {
          usersDb[userId].balance = table.userBalances[userId].balance;
        }
      }

      if (table.currentTurnIndex === i) {
        turnAdvancedFrom = i;
      }

      return { ...s, userId: null, name: undefined, avatar: undefined, hand: null, isReady: false };
    }
    return s;
  });

  if (turnAdvancedFrom !== -1 && table.status === 'playing') {
    table.currentTurnIndex = -1;
    for (let i = turnAdvancedFrom - 1; i >= 0; i--) {
      if (table.seats[i].isReady && ['playing'].includes(table.seats[i].hand?.status || '')) {
        table.currentTurnIndex = i;
        break;
      }
    }
  }

  if (table.status !== 'playing') {
    botApi.arrangeBots(table);
  }
  reconcileSystemTables();
  const tableClone = JSON.parse(JSON.stringify(tablesDb[tableId] || table));

  return { table: tableClone, refundedAmount: 0 };
}

export async function unlockTableBalance(
  tableId: string,
  userId: string
): Promise<{ table: Table; refundedAmount: number; currency: 'Gcoin' | 'Bonus' }> {
  await delay(150);
  const table = tablesDb[tableId];
  if (!table) throw new Error('Not found');
  getOrCreateUser(userId);

  let turnAdvancedFrom = -1;
  table.seats = table.seats.map((s, i) => {
    if (s.userId === userId) {
      if (table.currentTurnIndex === i) {
        turnAdvancedFrom = i;
      }
      return { ...s, userId: null, hand: null, isReady: false };
    }
    return s;
  });

  if (turnAdvancedFrom !== -1 && table.status === 'playing') {
    table.currentTurnIndex = -1;
    for (let i = turnAdvancedFrom - 1; i >= 0; i--) {
      if (table.seats[i].isReady && ['playing'].includes(table.seats[i].hand?.status || '')) {
        table.currentTurnIndex = i;
        break;
      }
    }
  }

  let refundedAmount = 0;
  let currency: 'Gcoin' | 'Bonus' = 'Gcoin';
  const userBal = table.userBalances[userId];
  if (userBal) {
    currency = userBal.currency || 'Gcoin';
    if (table.settings.mode === 'tournament') {
      if (table.status === 'waiting' && (table.roundsPlayed || 0) === 0) {
        refundedAmount = userBal.initialBuyIn || table.settings.tournament?.ticketPrice || 0;
        usersDb[userId].balance += refundedAmount;
        table.liquidity = Math.max(0, (table.liquidity || 0) - refundedAmount);
      } else {
        refundedAmount = 0;
      }
    } else {
      refundedAmount = userBal.balance;
      usersDb[userId].balance = refundedAmount > 0 ? refundedAmount : DEFAULT_GAME_COINS;
    }
    delete table.userBalances[userId];
  }
  const tableClone = JSON.parse(JSON.stringify(table));
  reconcileSystemTables();
  return { table: tableClone, refundedAmount, currency };
}

export async function placeBet(
  tableId: string,
  seatIndex: number,
  userId: string,
  amount: number,
  sideBets?: SideBets
): Promise<{ table: Table; deducted: number }> {
  await delay(150);
  const table = tablesDb[tableId];
  if (!table || table.status !== 'waiting') throw new Error('Game already started');
  getOrCreateUser(userId);

  if (table.seats[seatIndex].userId !== userId) {
    throw new Error('You are not seated at this seat. Your deal was too late.');
  }

  if (table.seats[seatIndex].isReady) {
    return { table: JSON.parse(JSON.stringify(table)), deducted: 0 };
  }

  const isTournament = table.settings.mode === 'tournament';
  if (amount <= 0) {
    throw new Error(
      isTournament
        ? 'Skipping rounds is not allowed in tournament mode.'
        : 'Bet amount must be greater than 0.'
    );
  }

  const deducted = amount + (sideBets?.pair || 0) + (sideBets?.twentyOnePlusThree || 0);

  if (!table.userBalances[userId]) {
    const initialAllowance = isTournament
      ? Math.max(100, table.settings.tournament?.startingChips ?? DEFAULT_GAME_COINS)
      : usersDb[userId].balance;
    table.userBalances[userId] = {
      balance: initialAllowance,
      initialBuyIn: isTournament
        ? table.settings.tournament?.ticketPrice ?? 100
        : usersDb[userId].balance,
      currency: 'Gcoin',
    };
  }
  const userBal = table.userBalances[userId];
  if (!userBal || userBal.balance < deducted) {
    throw new Error(isTournament ? 'Insufficient Tournament Allowance' : 'Insufficient Game Coins');
  }

  userBal.balance -= deducted;
  if (!isTournament && usersDb[userId]) {
    usersDb[userId].balance = userBal.balance;
  }

  table.seats[seatIndex] = {
    ...table.seats[seatIndex],
    isReady: true,
    hand: {
      cards: table.seats[seatIndex].hand?.cards || [],
      bet: amount,
      sideBets: sideBets || { pair: 0, twentyOnePlusThree: 0 },
      status: 'playing',
      score: table.seats[seatIndex].hand?.score || 0,
    },
  };
  return { table: JSON.parse(JSON.stringify(table)), deducted };
}
