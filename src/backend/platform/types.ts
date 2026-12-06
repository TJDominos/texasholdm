export type ParticipantOutcome = 'win' | 'loss' | 'push' | 'ranked' | 'completed' | 'eliminated';

export interface SettlementParticipantResult {
  playerId: string;
  outcome: ParticipantOutcome;
  rank?: number;
  metrics: Record<string, number>;
}

export interface LedgerTransferEntry {
  playerId: string;
  assetCode: 'GAME_COIN' | 'GCOIN' | 'TOURNAMENT_CHIP';
  direction: 'DEBIT' | 'CREDIT' | 'LOCK' | 'UNLOCK';
  amountMinor: string;
  reason:
    | 'bet_wager'
    | 'hand_payout'
    | 'blackjack_payout'
    | 'insurance_payout'
    | 'sidebet_payout'
    | 'tournament_ticket'
    | 'tournament_prize'
    | 'system_refill';
}

export interface LedgerSettlementReceipt {
  idempotencyKey: string;
  settlementUnitId: string;
  entries: LedgerTransferEntry[];
}

export interface SettlementUnitEnvelope {
  gameId: string;
  roomId: string;
  matchId: string;
  settlementUnitId: string;
  unitSeq: number;
  unitType: 'hand' | 'round' | 'tournament_final';
  rulesVersion: string;
  timestampMs: number;
  durationMs: number;
  participants: SettlementParticipantResult[];
  ledgerReceipt?: LedgerSettlementReceipt;
}

export const ROYAL_BLACKJACK_RULES_VERSION = 'blackjack-v1.2.0';

export interface StateProjectionEnvelope<TPublic = unknown, TPrivate = unknown> {
  publicState: TPublic;
  privateStates: Record<string, TPrivate>;
}

export function computeTableCodeHash(tableId: string, code: string): string {
  const input = `${tableId}:${code.trim()}:royal_bj_pin`;
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
