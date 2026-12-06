import type { Table, SeatResult } from '../../store/gameStore';
import {
  ROYAL_BLACKJACK_RULES_VERSION,
  type LedgerTransferEntry,
  type ParticipantOutcome,
  type SettlementParticipantResult,
  type SettlementUnitEnvelope,
} from './types';

export function emitBlackjackHandSettlementUnit(params: {
  table: Table;
  seatResults: SeatResult[];
  endingBalances: Record<string, number>;
  timestampMs?: number;
}): SettlementUnitEnvelope {
  const { table, seatResults, endingBalances, timestampMs } = params;
  const unitSeq = table.roundsPlayed || 1;
  const now =
    typeof timestampMs === 'number' && Number.isSafeInteger(timestampMs) && timestampMs >= 0
      ? timestampMs
      : 1_700_000_000_000 + unitSeq * 1000;
  const settlementUnitId = `${table.id}_hand_${unitSeq}_${now}`;

  const byPlayer = new Map<
    string,
    {
      handsPlayed: number;
      handsWon: number;
      handsLost: number;
      handsPushed: number;
      blackjackCount: number;
      netCoinsDelta: number;
      grossPayout: number;
      grossWager: number;
    }
  >();

  for (const sr of seatResults) {
    if (!sr.userId) continue;
    const cur = byPlayer.get(sr.userId) || {
      handsPlayed: 0,
      handsWon: 0,
      handsLost: 0,
      handsPushed: 0,
      blackjackCount: 0,
      netCoinsDelta: 0,
      grossPayout: 0,
      grossWager: 0,
    };

    cur.handsPlayed += 1;
    if (sr.action === 'won' || sr.action === 'blackjack') {
      cur.handsWon += 1;
    } else if (sr.action === 'push') {
      cur.handsPushed += 1;
    } else {
      cur.handsLost += 1;
    }

    if (sr.action === 'blackjack') {
      cur.blackjackCount += 1;
    }

    const wager = (sr.bet || 0) + (sr.sideBet || 0) + (sr.insuranceBet || 0);
    cur.grossWager += wager;
    cur.grossPayout += sr.win || 0;
    cur.netCoinsDelta += sr.net || 0;

    byPlayer.set(sr.userId, cur);
  }

  const participants: SettlementParticipantResult[] = [];
  const ledgerEntries: LedgerTransferEntry[] = [];
  const assetCode = 'GAME_COIN';

  for (const [playerId, stats] of byPlayer.entries()) {
    const outcome: ParticipantOutcome =
      stats.handsWon > stats.handsLost
        ? 'win'
        : stats.handsLost > stats.handsWon
        ? 'loss'
        : 'push';

    participants.push({
      playerId,
      outcome,
      metrics: {
        hands_played: stats.handsPlayed,
        hands_won: stats.handsWon,
        hands_lost: stats.handsLost,
        hands_pushed: stats.handsPushed,
        blackjack_count: stats.blackjackCount,
        net_coins_delta: Math.round(stats.netCoinsDelta),
        ending_balance: Math.round(endingBalances[playerId] ?? 0),
      },
    });

    if (stats.grossWager > 0) {
      ledgerEntries.push({
        playerId,
        assetCode,
        direction: 'DEBIT',
        amountMinor: String(Math.round(stats.grossWager)),
        reason: 'bet_wager',
      });
    }
    if (stats.grossPayout > 0) {
      ledgerEntries.push({
        playerId,
        assetCode,
        direction: 'CREDIT',
        amountMinor: String(Math.round(stats.grossPayout)),
        reason: stats.blackjackCount > 0 ? 'blackjack_payout' : 'hand_payout',
      });
    }
  }

  return {
    gameId: 'royal-blackjack',
    roomId: table.id,
    matchId: `${table.id}_session`,
    settlementUnitId,
    unitSeq,
    unitType: 'hand',
    rulesVersion: ROYAL_BLACKJACK_RULES_VERSION,
    timestampMs: now,
    durationMs: 15000,
    participants,
    ledgerReceipt: {
      idempotencyKey: `idem_${settlementUnitId}`,
      settlementUnitId,
      entries: ledgerEntries,
    },
  };
}
