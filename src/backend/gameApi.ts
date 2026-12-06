import { joinTable, refillGameCoins, leaveTable, unlockTableBalance, placeBet } from './localApi/seatOps';
import { startGame, hit, stand, doubleDown, split, buyInsurance } from './localApi/playOps';
import { dealerPlayAndResolve } from './localApi/settleOps';

export const gameApi = {
  joinTable,
  refillGameCoins,
  leaveTable,
  unlockTableBalance,
  placeBet,
  startGame,
  hit,
  stand,
  doubleDown,
  split,
  buyInsurance,
  dealerPlayAndResolve,
};
