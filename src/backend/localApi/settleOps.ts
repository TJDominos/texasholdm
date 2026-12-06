import { Table, HandStatus, SeatResult, TournamentRecord } from '../../store/gameStore';
import { gameRules } from '../../config/gameRules';
import { tablesDb, delay, usersDb, houseStats } from '../db';
import { botApi } from '../botApi';
import { emitBlackjackHandSettlementUnit } from '../platformContract';
import { calculateScore } from './playOps';

export async function dealerPlayAndResolve(
  tableId: string
): Promise<{
  table: Table;
  winnings: Record<string, number>;
  seatResults: SeatResult[];
  returnedLiquidity: number;
  dealerScore: number;
}> {
  const table = tablesDb[tableId];
  const winnings: Record<string, number> = {};
  const seatResults: SeatResult[] = [];
  let returnedLiquidity = 0;

  if (
    !table ||
    !table.dealerHand ||
    (table.status !== 'playing' && table.status !== 'closing') ||
    (table as any)._isResolving
  ) {
    return {
      table: table ? JSON.parse(JSON.stringify(table)) : ({} as Table),
      winnings: (table as any)?.lastRoundSummary?.winnings || winnings,
      seatResults: (table as any)?.lastRoundSummary?.seatResults || seatResults,
      returnedLiquidity,
      dealerScore: (table as any)?.lastRoundSummary?.dealerScore || 0,
    };
  }

  (table as any)._isResolving = true;
  try {
    await delay(600);

    if (table.dealerHand.cards.length > 0) {
      table.dealerHand.cards = table.dealerHand.cards.map((c) => ({ ...c, isHidden: false }));
      table.dealerHand.score = calculateScore(table.dealerHand.cards);

      const anyPlayerAlive = table.seats.some(
        (s) => s.isReady && s.hand && (s.hand.status === 'stood' || s.hand.status === 'blackjack')
      );

      while (anyPlayerAlive && table.dealerHand.score < 17) {
        const c = table.deck.pop();
        if (!c) break;
        table.dealerHand.cards.push(c);
        table.dealerHand.score = calculateScore(table.dealerHand.cards);
      }

      if (table.dealerHand.score > 21) {
        table.dealerHand.status = 'busted';
      } else if (table.dealerHand.score === 21 && table.dealerHand.cards.length === 2) {
        table.dealerHand.status = 'blackjack';
      } else {
        table.dealerHand.status = 'stood';
      }
    }

    let liquidityDelta = 0;
    const dealerScore = table.dealerHand.score;
    const dealerBust = table.dealerHand.status === 'busted';

    table.seats.forEach((seat) => {
      if (!seat.isReady || !seat.hand || !seat.userId) return;
      const pScore = seat.hand.score;
      const dealerHasBlackjack = dealerScore === 21 && table.dealerHand.cards.length === 2;
      const isSplit = Boolean(seat.isSplitHand || seat.originalSeatIndex !== undefined);
      const playerHasNaturalBlackjack =
        seat.hand.status === 'blackjack' && seat.hand.cards.length === 2 && !isSplit;

      let pStatus: string = seat.hand.status;

      if (pStatus === 'busted') {
        pStatus = 'busted_lost';
      } else if (playerHasNaturalBlackjack) {
        pStatus = dealerHasBlackjack ? 'push' : 'blackjack';
      } else if (dealerHasBlackjack) {
        pStatus = 'lost';
      } else if (dealerBust) {
        pStatus = 'won';
      } else if (pScore > dealerScore) {
        pStatus = 'won';
      } else if (pScore < dealerScore) {
        pStatus = 'lost';
      } else {
        pStatus = table.settings.winningRule === 'dealer_wins_ties' ? 'lost' : 'push';
      }

      let wonAmount = 0;
      if (pStatus === 'won') {
        wonAmount = seat.hand.bet * 2;
        liquidityDelta -= seat.hand.bet;
      } else if (pStatus === 'blackjack') {
        wonAmount = seat.hand.bet * (1 + gameRules.blackjackPayout);
        liquidityDelta -= seat.hand.bet * gameRules.blackjackPayout;
      } else if (pStatus === 'push') {
        wonAmount = seat.hand.bet;
      } else if (pStatus === 'lost' || pStatus === 'busted_lost') {
        liquidityDelta += seat.hand.bet;
      }

      if (pStatus === 'busted_lost') pStatus = 'lost';

      let insuranceWon = 0;
      if (seat.hand.insuranceBet) {
        if (dealerHasBlackjack) {
          insuranceWon = seat.hand.insuranceBet * 3;
          liquidityDelta -= seat.hand.insuranceBet * 2;
        } else {
          liquidityDelta += seat.hand.insuranceBet;
        }
      }

      let sideBetWon = 0;
      if (seat.hand.sideBets) {
        if (seat.hand.sideBets.pair > 0) {
          if (seat.hand.sideBetPairWon !== undefined && seat.hand.sideBetPairWon > 0) {
            const win = seat.hand.sideBetPairWon;
            sideBetWon += win;
            liquidityDelta -= win - seat.hand.sideBets.pair;
          } else {
            liquidityDelta += seat.hand.sideBets.pair;
          }
        }
        if (seat.hand.sideBets.twentyOnePlusThree > 0) {
          if (seat.hand.sideBetPlus3Won !== undefined && seat.hand.sideBetPlus3Won > 0) {
            const win = seat.hand.sideBetPlus3Won;
            sideBetWon += win;
            liquidityDelta -= win - seat.hand.sideBets.twentyOnePlusThree;
          } else {
            liquidityDelta += seat.hand.sideBets.twentyOnePlusThree;
          }
        }
      }
      wonAmount += sideBetWon + insuranceWon;

      seat.hand.status = pStatus as HandStatus;

      const userBal = table.userBalances[seat.userId];
      if (userBal) {
        userBal.balance += wonAmount;
        if (table.settings.mode !== 'tournament' && usersDb[seat.userId]) {
          usersDb[seat.userId].balance = userBal.balance;
        }
      }

      if (!winnings[seat.userId]) winnings[seat.userId] = 0;
      winnings[seat.userId] += wonAmount;

      if (wonAmount > 0 && table.houseId === 'system') {
        houseStats.totalTokensPaidOutToPlayers += wonAmount;
      }

      const sideBetTotal =
        (seat.hand.sideBets?.pair || 0) + (seat.hand.sideBets?.twentyOnePlusThree || 0);
      const totalBet = seat.hand.bet + sideBetTotal + (seat.hand.insuranceBet || 0);
      const net = wonAmount - totalBet;

      const seatIndexToRecord =
        seat.isSplitHand && seat.originalSeatIndex !== undefined
          ? seat.originalSeatIndex
          : table.seats.indexOf(seat);
      const seatUser = seat.userId ? usersDb[seat.userId] : undefined;
      seatResults.push({
        seatIndex: seatIndexToRecord,
        isSplit: !!seat.isSplitHand,
        userId: seat.userId || undefined,
        playerName: seat.name || seatUser?.name || seat.userId || undefined,
        playerAvatar: seat.avatar || seatUser?.avatar || undefined,
        bet: seat.hand.bet,
        sideBet: sideBetTotal,
        sideBetWin: sideBetWon,
        pairBet: seat.hand.sideBets?.pair || 0,
        pairWin: seat.hand.sideBetPairWon || 0,
        plus3Bet: seat.hand.sideBets?.twentyOnePlusThree || 0,
        plus3Win: seat.hand.sideBetPlus3Won || 0,
        insuranceBet: seat.hand.insuranceBet || 0,
        insuranceWin: insuranceWon,
        win: wonAmount,
        net,
        action: pStatus,
        score: pScore,
      });
    });

    if (table.settings.mode !== 'tournament') {
      table.liquidity += liquidityDelta;
    }

    table.roundsPlayed = (table.roundsPlayed || 0) + 1;
    const summaryObj = {
      roundId: `${table.id}_r${table.roundsPlayed}_${Date.now()}`,
      timestamp: Date.now(),
      winnings,
      seatResults,
      dealerScore,
    };
    table.lastRoundSummary = summaryObj;
    if (!Array.isArray(table.roundHistory)) {
      table.roundHistory = [];
    }
    table.roundHistory = [summaryObj, ...table.roundHistory].slice(0, 100);

    const endingBalances: Record<string, number> = {};
    for (const [uId, balObj] of Object.entries(table.userBalances)) {
      endingBalances[uId] = usersDb[uId] ? usersDb[uId].balance : balObj.balance;
    }
    emitBlackjackHandSettlementUnit({ table, seatResults, endingBalances });

    table.seats = table.seats
      .filter((s) => !s.isSplitHand)
      .map((s) => ({ ...s, isReady: false, originalSeatIndex: undefined }));

    if (table.settings.mode === 'tournament' && table.settings.tournament) {
      const t = table.settings.tournament;

      if (t.isScheduledEscalation) {
        const escRounds = Math.max(1, t.escalationRounds || 5);
        if (table.roundsPlayed % escRounds === 0) {
          table.settings.minBet *= 2;
          t.minBetChips = (t.minBetChips || 50) * 2;
        }
      }

      table.seats = table.seats.map((s) => {
        if (s.userId && (table.userBalances[s.userId]?.balance || 0) <= 0) {
          return {
            ...s,
            userId: null,
            name: undefined,
            avatar: undefined,
            hand: null,
            isReady: false,
          };
        }
        return s;
      });

      const activeSurvivorIds = Array.from(
        new Set(
          table.seats
            .filter((s) => s.userId !== null && (table.userBalances[s.userId]?.balance || 0) > 0)
            .map((s) => s.userId as string)
        )
      );

      const targetSurvivors = Math.max(1, t.targetSurvivors || 1);
      const hitSurvivorCap = Boolean(t.isSurvivorCap && activeSurvivorIds.length <= targetSurvivors);
      const hitRoundCap = Boolean(t.isHardCapRounds && table.roundsPlayed >= (t.maxRounds || 20));
      const allEliminated = activeSurvivorIds.length === 0;

      if (hitSurvivorCap || hitRoundCap || allEliminated) {
        const entrantCount = Object.keys(table.userBalances).length || Math.max(2, t.minSeats || 2);
        const grossPool =
          table.liquidity > 0 ? table.liquidity : (t.ticketPrice || 100) * entrantCount;
        const hostFee = Math.floor(grossPool * ((t.hostFeePct ?? 3) / 100));
        const platformFee = Math.floor(grossPool * ((t.platformFeePct ?? 2) / 100));
        const netPrizePool = Math.max(0, grossPool - hostFee - platformFee);

        if (table.houseId && table.houseId !== 'system' && usersDb[table.houseId]) {
          usersDb[table.houseId].balance += hostFee;
        }

        let rankedIds = [...activeSurvivorIds].sort(
          (a, b) => (table.userBalances[b]?.balance || 0) - (table.userBalances[a]?.balance || 0)
        );

        if (rankedIds.length === 0) {
          const roundParticipants = Array.from(
            new Set(seatResults.map((sr) => sr.userId).filter(Boolean) as string[])
          );
          rankedIds = roundParticipants.sort((a, b) => {
            const aBest = Math.max(
              ...seatResults.filter((sr) => sr.userId === a).map((sr) => sr.score || 0)
            );
            const bBest = Math.max(
              ...seatResults.filter((sr) => sr.userId === b).map((sr) => sr.score || 0)
            );
            return bBest - aBest;
          });
        }

        const winnersPayout: {
          userId: string;
          name: string;
          chips: number;
          prizeCoins: number;
        }[] = [];

        if (rankedIds.length > 0 && netPrizePool > 0) {
          if (t.prizeDistribution === 'splitByChips' || !t.isSurvivorCap) {
            const totalSurvivorChips = rankedIds.reduce(
              (sum, id) => sum + Math.max(1, table.userBalances[id]?.balance || 1),
              0
            );
            rankedIds.forEach((uId) => {
              const chips = table.userBalances[uId]?.balance || 0;
              const share = Math.max(1, chips) / totalSurvivorChips;
              const prizeCoins = Math.round(netPrizePool * share);
              if (usersDb[uId]) {
                usersDb[uId].balance += prizeCoins;
              }
              winnersPayout.push({
                userId: uId,
                name: usersDb[uId]?.name || uId,
                chips,
                prizeCoins,
              });
            });
          } else {
            const winnerCount = Math.min(rankedIds.length, targetSurvivors);
            const topWinners = rankedIds.slice(0, winnerCount);
            const paytableMap: Record<number, number[]> = {
              1: [1.0],
              2: [0.7, 0.3],
              3: [0.5, 0.3, 0.2],
              4: [0.4, 0.3, 0.2, 0.1],
              5: [0.35, 0.25, 0.2, 0.15, 0.05],
            };
            const weights = paytableMap[winnerCount] || paytableMap[5];
            const weightSum = weights.slice(0, topWinners.length).reduce((a, b) => a + b, 0) || 1;

            topWinners.forEach((uId, idx) => {
              const ratio = (weights[idx] || 0) / weightSum;
              const prizeCoins = Math.round(netPrizePool * ratio);
              const chips = table.userBalances[uId]?.balance || 0;
              if (usersDb[uId]) {
                usersDb[uId].balance += prizeCoins;
              }
              winnersPayout.push({
                userId: uId,
                name: usersDb[uId]?.name || uId,
                chips,
                prizeCoins,
              });
            });
          }
        }

        const trnRecord: TournamentRecord = {
          id: `T-${String((table.tournamentHistory?.length || 0) + 1).padStart(4, '0')}`,
          timestamp: Date.now(),
          rounds: table.roundsPlayed,
          seatsFilled: entrantCount,
          maxSeats: table.settings.maxSeats,
          ticketPrice: t.ticketPrice || 0,
          prizePool: netPrizePool,
          reason: hitSurvivorCap
            ? 'Survivor Cap Reached'
            : hitRoundCap
            ? 'Round Cap Reached'
            : 'Knockout Finish',
          winners: winnersPayout,
        };

        if (!table.tournamentHistory) table.tournamentHistory = [];
        table.tournamentHistory.unshift(trnRecord);

        table.status = 'waiting';
        table.roundsPlayed = 0;
        table.liquidity = 0;
        table.userBalances = {};
        table.seats = table.seats.map((s) => ({ ...s, userId: null, hand: null, isReady: false }));

        return {
          table: JSON.parse(JSON.stringify(table)),
          winnings,
          seatResults,
          returnedLiquidity,
          dealerScore,
        };
      }
    }

    if (table.status === 'closing') {
      table.status = 'closed';
    } else {
      table.status = 'waiting';
    }

    if (table.settings.mode !== 'tournament' && table.houseId !== 'system') {
      const requiredLiquidity = table.settings.minBet * table.settings.maxSeats;
      if (table.liquidity < requiredLiquidity * 0.3) {
        table.status = 'closed';
      }
    }

    botApi.handleRoundEnd(table);

    return {
      table: JSON.parse(JSON.stringify(table)),
      winnings,
      seatResults,
      returnedLiquidity,
      dealerScore,
    };
  } finally {
    (table as any)._isResolving = false;
  }
}
