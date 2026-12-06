import type { PlayerSeat, Table, User } from '@/store/gameStore';
import { getTableBotPersona } from '@/utils/tablePersonas';

export const ACTION_TAG_STYLES: Record<string, string> = {
  FOLD: 'bg-slate-800/90 text-slate-400 border-slate-600/50',
  CHECK: 'bg-sky-950/90 text-sky-200 border-sky-400/40',
  CALL: 'bg-emerald-950/90 text-emerald-200 border-emerald-400/40',
  BET: 'bg-amber-950/90 text-[#f0d89e] border-[#d8b36a]/50',
  RAISE: 'bg-amber-900/90 text-[#ffe6a6] border-[#d8b36a]/70',
  'ALL-IN': 'bg-rose-950/95 text-rose-200 border-rose-400/70',
  SB: 'bg-sky-950/85 text-sky-200 border-sky-400/35',
  BB: 'bg-amber-950/85 text-amber-200 border-amber-400/40',
  ANTE: 'bg-slate-900/85 text-slate-300 border-white/20',
  WIN: 'bg-emerald-500 text-slate-950 border-emerald-200 font-extrabold',
  SPLIT: 'bg-[#d8b36a] text-[#090d16] border-[#f6e3b4] font-extrabold',
};

export const TIP_PRESET_AMOUNTS = [10, 50, 100, 500] as const;

export interface OvalSlotCoord {
  leftPct: number;
  topPct: number;
  zone: 'bottom' | 'top' | 'left' | 'right';
}

export interface VisibleSeatEntry {
  seat: PlayerSeat;
  origIdx: number;
}

export interface RotatedSeatEntry extends VisibleSeatEntry {
  visualSlot: number;
}

/**
 * Computes 360° Texas Hold'em oval seat coordinates tuned for the +10% larger felt.
 * Slot 0 is ALWAYS bottom-center (6 o'clock — Hero position).
 */
export function getOvalSeatCoords(totalSeats: number): OvalSlotCoord[] {
  if (totalSeats <= 1) {
    return [{ leftPct: 50, topPct: 87, zone: 'bottom' }];
  }
  if (totalSeats === 2) {
    return [
      { leftPct: 50, topPct: 87, zone: 'bottom' },
      { leftPct: 50, topPct: 10, zone: 'top' },
    ];
  }
  if (totalSeats === 3) {
    return [
      { leftPct: 50, topPct: 87, zone: 'bottom' },
      { leftPct: 14, topPct: 22, zone: 'left' },
      { leftPct: 86, topPct: 22, zone: 'right' },
    ];
  }
  if (totalSeats === 4) {
    return [
      { leftPct: 50, topPct: 87, zone: 'bottom' },
      { leftPct: 11, topPct: 48, zone: 'left' },
      { leftPct: 50, topPct: 10, zone: 'top' },
      { leftPct: 89, topPct: 48, zone: 'right' },
    ];
  }
  if (totalSeats === 5) {
    return [
      { leftPct: 50, topPct: 87, zone: 'bottom' },
      { leftPct: 11, topPct: 58, zone: 'left' },
      { leftPct: 26, topPct: 11, zone: 'top' },
      { leftPct: 74, topPct: 11, zone: 'top' },
      { leftPct: 89, topPct: 58, zone: 'right' },
    ];
  }
  if (totalSeats === 6) {
    return [
      { leftPct: 50, topPct: 87, zone: 'bottom' },
      { leftPct: 11, topPct: 62, zone: 'left' },
      { leftPct: 18, topPct: 15, zone: 'top' },
      { leftPct: 50, topPct: 10, zone: 'top' },
      { leftPct: 82, topPct: 15, zone: 'top' },
      { leftPct: 89, topPct: 62, zone: 'right' },
    ];
  }
  const fullRing: OvalSlotCoord[] = [
    { leftPct: 50, topPct: 87, zone: 'bottom' },
    { leftPct: 12, topPct: 72, zone: 'left' },
    { leftPct: 11, topPct: 29, zone: 'left' },
    { leftPct: 35, topPct: 10, zone: 'top' },
    { leftPct: 65, topPct: 10, zone: 'top' },
    { leftPct: 89, topPct: 29, zone: 'right' },
    { leftPct: 88, topPct: 72, zone: 'right' },
  ];
  return fullRing.slice(0, totalSeats);
}

/**
 * Authentic Casino Dealer 2-pass clockwise deal order starting left of the Dealer Button.
 */
export function buildDealOrderMap(
  visibleSeats: VisibleSeatEntry[],
  dealerSeatIndex: number
): { rankBySeat: Map<number, number>; totalDealt: number } {
  const dealtSeats = visibleSeats.filter(
    ({ seat }) => seat.userId && (seat.hand?.cards?.length || 0) > 0
  );
  const totalDealt = dealtSeats.length;
  if (totalDealt === 0) return { rankBySeat: new Map<number, number>(), totalDealt: 0 };

  const total = visibleSeats.length || 1;
  const ordered = [...dealtSeats].sort((a, b) => {
    const distA = (a.origIdx - dealerSeatIndex - 1 + total * 2) % total;
    const distB = (b.origIdx - dealerSeatIndex - 1 + total * 2) % total;
    return distA - distB;
  });

  const rankBySeat = new Map<number, number>();
  ordered.forEach((entry, rank) => rankBySeat.set(entry.origIdx, rank));
  return { rankBySeat, totalDealt };
}

export function resolveTablePlayerNames(
  tableId: string,
  visibleSeats: VisibleSeatEntry[],
  currentUser: User,
  personaComboOffset: number
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const { seat, origIdx } of visibleSeats) {
    if (!seat.userId) continue;
    if (seat.userId === currentUser.id) {
      map[seat.userId] = currentUser.name || seat.name || 'You';
    } else if (seat.userId.startsWith('bot_')) {
      map[seat.userId] = getTableBotPersona(
        tableId,
        origIdx,
        personaComboOffset,
        seat.userId
      ).name;
    } else {
      map[seat.userId] = seat.name || seat.userId.slice(0, 10);
    }
  }
  return map;
}

export function resolveSeatChipStack(
  table: Table,
  seat: PlayerSeat,
  currentUser: User,
  isTournament: boolean,
  isPrivateSession: boolean
): number | undefined {
  if (!seat.userId) return undefined;
  if (isTournament || isPrivateSession) {
    return Math.floor(table.userBalances?.[seat.userId]?.balance ?? 0);
  }
  if (seat.userId === currentUser.id) {
    return Math.floor(table.userBalances?.[seat.userId]?.balance ?? currentUser.balance);
  }
  const bal = table.userBalances?.[seat.userId]?.balance;
  return typeof bal === 'number' ? Math.floor(bal) : undefined;
}
