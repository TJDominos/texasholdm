import type {
  GameRecord,
  OnlinePlayerEntry as OnlinePlayer,
  SeatResult,
  Table,
  User,
} from '@/store/gameStore';
import { isRandseedPlatformHosted } from '@/lib/randseedRuntime';
import { getTableBotPersona } from '@/utils/tablePersonas';

export interface NormalizedRound {
  id: string;
  timestamp: number;
  seatResults: SeatResult[];
}

export interface MyTableStats {
  rounds: number;
  wins: number;
  winRate: number;
  net: number;
  blackjacks: number;
  bestSingleWin: number;
  sideBetHands: number;
  sideBetWins: number;
  sideBetNet: number;
  sideBetGrossWin: number;
  pairHits: number;
  plus3Hits: number;
}

export interface PlayBoardLeaderboardEntry {
  userId: string;
  name: string;
  avatar?: string;
  isGameCreator?: boolean;
  isBot?: boolean;
  rounds: number;
  wins: number;
  winRate: number;
  amountWon: number;
  sideBetWins: number;
  sideBetNet: number;
}

export function mergeTableRounds(table: Table, gameRecords: GameRecord[]): NormalizedRound[] {
  const map = new Map<string, NormalizedRound>();

  if (Array.isArray(table.roundHistory)) {
    for (const r of table.roundHistory) {
      if (!r || !Array.isArray(r.seatResults)) continue;
      const key = (r as { id?: string }).id || r.roundId || `ts_${r.timestamp}`;
      map.set(key, {
        id: key,
        timestamp: r.timestamp || 0,
        seatResults: r.seatResults,
      });
    }
  }

  // Only merge local gameRecords fallback in non-platform local preview mode
  if (!isRandseedPlatformHosted()) {
    for (const rec of gameRecords) {
      if (rec.tableId !== table.id || !Array.isArray(rec.seatResults)) continue;
      const key = rec.id.replace(/^rec_/, '');
      if (!map.has(key)) {
        map.set(key, {
          id: key,
          timestamp: rec.timestamp || 0,
          seatResults: rec.seatResults,
        });
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => b.timestamp - a.timestamp);
}

export function computeMyTableStats(
  mergedTableRounds: NormalizedRound[],
  currentUser: User | null
): MyTableStats {
  let rounds = 0;
  let wins = 0;
  let net = 0;
  let blackjacks = 0;
  let bestSingleWin = 0;
  let sideBetHands = 0;
  let sideBetWins = 0;
  let sideBetNet = 0;
  let sideBetGrossWin = 0;
  let pairHits = 0;
  let plus3Hits = 0;

  if (!currentUser) {
    return {
      rounds: 0,
      wins: 0,
      winRate: 0,
      net: 0,
      blackjacks: 0,
      bestSingleWin: 0,
      sideBetHands: 0,
      sideBetWins: 0,
      sideBetNet: 0,
      sideBetGrossWin: 0,
      pairHits: 0,
      plus3Hits: 0,
    };
  }

  for (const round of mergedTableRounds) {
    const mySeats = (round.seatResults || []).filter((sr) => sr.userId === currentUser.id);
    if (mySeats.length === 0) continue;

    for (const sr of mySeats) {
      rounds += 1;
      const handNet = Number(sr.net || 0);
      const actionStr = String(sr.action || '').toLowerCase();
      const isWin = actionStr.includes('won') || actionStr.includes('blackjack') || handNet > 0;
      const isBJ = actionStr.includes('blackjack');

      if (isWin) wins += 1;
      if (isBJ) blackjacks += 1;
      if (handNet > bestSingleWin) bestSingleWin = handNet;
      net += handNet;

      const sbWager = Number(sr.sideBet || 0);
      const sbWin = Number(sr.sideBetWin || 0);
      if (sbWager > 0 || sbWin > 0) {
        sideBetHands += 1;
        if (sbWin > 0) sideBetWins += 1;
        sideBetGrossWin += sbWin;
        sideBetNet += sbWin - sbWager;
      }
      if (Number(sr.pairWin || 0) > 0) pairHits += 1;
      if (Number(sr.plus3Win || 0) > 0) plus3Hits += 1;
    }
  }

  const winRate = rounds > 0 ? Math.round((wins / rounds) * 100) : 0;
  return {
    rounds,
    wins,
    winRate,
    net,
    blackjacks,
    bestSingleWin,
    sideBetHands,
    sideBetWins,
    sideBetNet,
    sideBetGrossWin,
    pairHits,
    plus3Hits,
  };
}

interface ResolveIdentityContext {
  table: Table;
  tables: Record<string, Table>;
  currentUser: User | null;
  isGameOwner: boolean;
  onlinePlayers: OnlinePlayer[];
  personaComboOffset: number;
}

function resolvePlayerIdentity(
  ctx: ResolveIdentityContext,
  userId: string,
  fallbackName?: string,
  fallbackAvatar?: string,
  seatIndexHint?: number
) {
  const isBot = userId.startsWith('bot_');
  if (isBot) {
    const seatedIdx =
      typeof seatIndexHint === 'number' && seatIndexHint >= 0
        ? seatIndexHint
        : Math.max(
            0,
            ctx.table.seats.findIndex((s) => s.userId === userId)
          );
    const botPersona = getTableBotPersona(ctx.table.id, seatedIdx, ctx.personaComboOffset, userId);
    return {
      name: botPersona.name,
      avatar: botPersona.avatar,
      isGameCreator: false,
      isBot: true,
    };
  }

  const onlineMatch = ctx.onlinePlayers.find((p) => p.userId === userId);
  if (ctx.currentUser && userId === ctx.currentUser.id) {
    return {
      name: ctx.currentUser.name || onlineMatch?.name || fallbackName || 'Player',
      avatar: ctx.currentUser.avatar || onlineMatch?.avatar || fallbackAvatar,
      isGameCreator: Boolean(ctx.isGameOwner || onlineMatch?.isGameCreator),
      isBot: false,
    };
  }

  if (onlineMatch) {
    return {
      name: onlineMatch.name || fallbackName || userId.substring(0, 12),
      avatar: onlineMatch.avatar || fallbackAvatar,
      isGameCreator: Boolean(onlineMatch.isGameCreator),
      isBot: false,
    };
  }

  for (const t of Object.values(ctx.tables)) {
    for (const s of t.seats) {
      if (s.userId === userId) {
        return {
          name: s.name || fallbackName || userId.substring(0, 12),
          avatar: s.avatar || fallbackAvatar,
          isGameCreator: false,
          isBot: false,
        };
      }
    }
  }

  return {
    name: fallbackName || userId.substring(0, 12),
    avatar: fallbackAvatar,
    isGameCreator: false,
    isBot: false,
  };
}

export function computeTableLeaderboard(
  mergedTableRounds: NormalizedRound[],
  ctx: ResolveIdentityContext
): PlayBoardLeaderboardEntry[] {
  const stats: Record<string, PlayBoardLeaderboardEntry> = {};

  // Seed currently seated players (including Bots) so they appear immediately on the Play Board
  for (let sIdx = 0; sIdx < (ctx.table.seats || []).length; sIdx++) {
    const seat = ctx.table.seats[sIdx];
    if (!seat || !seat.userId || seat.isSplitHand) continue;
    if (stats[seat.userId]) continue;
    const identity = resolvePlayerIdentity(ctx, seat.userId, seat.name, seat.avatar, sIdx);
    stats[seat.userId] = {
      userId: seat.userId,
      name: identity.name,
      avatar: identity.avatar,
      isGameCreator: identity.isGameCreator,
      isBot: identity.isBot,
      rounds: 0,
      wins: 0,
      winRate: 0,
      amountWon: 0,
      sideBetWins: 0,
      sideBetNet: 0,
    };
  }

  for (const round of mergedTableRounds) {
    const usersInRound = new Set<string>();

    for (const sr of round.seatResults || []) {
      if (!sr.userId) continue;
      usersInRound.add(sr.userId);
      const identity = resolvePlayerIdentity(
        ctx,
        sr.userId,
        sr.playerName,
        sr.playerAvatar,
        sr.seatIndex
      );
      if (!stats[sr.userId]) {
        stats[sr.userId] = {
          userId: sr.userId,
          name: identity.name,
          avatar: identity.avatar,
          isGameCreator: identity.isGameCreator,
          isBot: identity.isBot,
          rounds: 0,
          wins: 0,
          winRate: 0,
          amountWon: 0,
          sideBetWins: 0,
          sideBetNet: 0,
        };
      } else if (identity.isBot) {
        stats[sr.userId].name = identity.name;
        stats[sr.userId].avatar = identity.avatar;
        stats[sr.userId].isBot = true;
      } else {
        if (identity.name && stats[sr.userId].name === sr.userId.substring(0, 12)) {
          stats[sr.userId].name = identity.name;
        }
        if (identity.avatar && !stats[sr.userId].avatar) {
          stats[sr.userId].avatar = identity.avatar;
        }
        if (identity.isGameCreator) {
          stats[sr.userId].isGameCreator = true;
        }
      }

      const handNet = Number(sr.net || 0);
      const actionStr = String(sr.action || '').toLowerCase();
      const isWin = actionStr.includes('won') || actionStr.includes('blackjack') || handNet > 0;
      if (isWin) stats[sr.userId].wins += 1;
      stats[sr.userId].amountWon += handNet;

      const sbWager = Number(sr.sideBet || 0);
      const sbWin = Number(sr.sideBetWin || 0);
      if (sbWin > 0) stats[sr.userId].sideBetWins += 1;
      if (sbWager > 0 || sbWin > 0) stats[sr.userId].sideBetNet += sbWin - sbWager;
    }

    usersInRound.forEach((uid) => {
      if (stats[uid]) stats[uid].rounds += 1;
    });
  }

  return Object.values(stats)
    .map((entry) => ({
      ...entry,
      winRate: entry.rounds > 0 ? Math.round((entry.wins / entry.rounds) * 100) : 0,
    }))
    .sort((a, b) => {
      if (b.amountWon !== a.amountWon) return b.amountWon - a.amountWon;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      return b.rounds - a.rounds;
    });
}
