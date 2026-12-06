import React from 'react';
import { ChevronRight, Landmark, Lock, Trophy } from 'lucide-react';
import {
  isPrivateSessionRegularTable,
  isPrivateTableLockedForUser,
  type Table,
  type User,
} from '@/store/gameStore';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { cn } from '@/lib/utils';

interface LobbyRoomsProps {
  rooms: Table[];
  currentUser: User | null;
  unlockedTableIds: Record<string, boolean>;
  onSelectTable: (tableId: string) => void;
}

export function LobbyRoomListView({
  rooms,
  currentUser,
  unlockedTableIds,
  onSelectTable,
}: LobbyRoomsProps) {
  return (
    <div className="space-y-1.5">
      <div className="hidden sm:grid sm:grid-cols-12 items-center gap-2 px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
        <span className="col-span-5">Table</span>
        <span className="col-span-3">Blinds</span>
        <span className="col-span-2">Seats</span>
        <span className="col-span-2 text-right">Action</span>
      </div>

      {rooms.map((room) => {
        const isTournament = room.settings.mode === 'tournament';
        const isSystemTable = room.houseId === 'system';
        const occupiedSeats = room.seats.filter(
          (s) => s.userId !== null && !s.userId.startsWith('bot_')
        ).length;
        const totalSeats = room.settings.maxSeats;
        const isFull = occupiedSeats >= totalSeats;
        const trn = room.settings.tournament;
        const isLockedForMe = isPrivateTableLockedForUser(room, currentUser?.id, unlockedTableIds);
        const isPrivate = !room.settings.isPublic || room.settings.hasTableCode;
        const bigBlind = Math.max(
          2,
          isTournament ? trn?.minBetChips || room.settings.minBet : room.settings.minBet
        );
        const smallBlind = Math.max(1, Math.floor(bigBlind / 2));

        return (
          <div
            key={room.id}
            onClick={() => onSelectTable(room.id)}
            className={cn(
              'group grid grid-cols-12 items-center gap-2 px-3 sm:px-3.5 py-2.5 rounded-xl border transition-all duration-150 cursor-pointer',
              isSystemTable
                ? 'bg-gradient-to-r from-[#111e38] via-[#0d172c] to-[#0b1326] border-[#d8b36a]/35 hover:border-[#f0d89e]'
                : 'bg-[#0e172b]/95 border-white/10 hover:border-[#d8b36a]/55 hover:bg-[#121e36]'
            )}
          >
            <div className="col-span-6 sm:col-span-5 min-w-0 flex items-center gap-2.5">
              <span
                className={cn(
                  'w-1.5 h-7 rounded-full shrink-0',
                  isSystemTable
                    ? 'bg-[#d8b36a]'
                    : isTournament
                    ? 'bg-amber-400'
                    : occupiedSeats > 0
                    ? 'bg-emerald-400'
                    : 'bg-sky-400/60'
                )}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  {isTournament && <Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                  <span className="text-xs sm:text-sm font-bold text-white truncate group-hover:text-[#f0d89e] transition-colors">
                    {room.name}
                  </span>
                  {isPrivate && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-300 shrink-0">
                      <Lock className="w-2.5 h-2.5" />
                      {room.houseId === currentUser?.id &&
                      room.settings.tableCode &&
                      room.settings.tableCode !== '****'
                        ? room.settings.tableCode
                        : ''}
                    </span>
                  )}
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-400 truncate">
                  {isTournament && trn
                    ? `Ticket ${trn.ticketPrice.toLocaleString()} · Stack ${(trn.startingChips || 5000).toLocaleString()}`
                    : isPrivateSessionRegularTable(room)
                    ? `Bankroll ${Math.floor(room.liquidity || 0).toLocaleString()} · ${room.houseName || 'Private'}`
                    : isSystemTable
                    ? 'Official Cash Table'
                    : `Hosted by ${room.houseName || 'Host'}`}
                </div>
              </div>
            </div>

            <div className="col-span-3 sm:col-span-3 flex flex-col justify-center min-w-0">
              <span className="font-mono font-extrabold text-xs sm:text-sm text-[#f5df9d] tabular-nums leading-tight">
                {smallBlind.toLocaleString()}/{bigBlind.toLocaleString()}
              </span>
              <span className="text-[10px] text-slate-400 leading-tight sm:hidden">
                <span className={isFull ? 'text-amber-400' : 'text-emerald-400'}>
                  {occupiedSeats}/{totalSeats}
                </span>{' '}
                Seated
              </span>
              <span className="hidden sm:inline text-[10px] text-slate-500 uppercase tracking-wider leading-tight">
                SB / BB
              </span>
            </div>

            <div className="hidden sm:flex sm:col-span-2 flex-col items-start justify-center gap-1">
              <div className="flex items-center gap-1">
                {Array.from({ length: totalSeats }).map((_, idx) => {
                  const seatObj = room.seats[idx];
                  const taken = Boolean(seatObj?.userId && !seatObj.userId.startsWith('bot_'));
                  return (
                    <span
                      key={idx}
                      className={cn(
                        'w-2 h-2 rounded-full border',
                        taken
                          ? 'bg-[#d8b36a] border-[#fff3d1] shadow-[0_0_5px_rgba(216,179,106,0.75)]'
                          : 'bg-[#081020] border-white/25'
                      )}
                    />
                  );
                })}
              </div>
              <span
                className={cn(
                  'text-[11px] font-mono font-bold tabular-nums leading-none',
                  isFull ? 'text-amber-400' : 'text-emerald-400'
                )}
              >
                {occupiedSeats}/{totalSeats}
              </span>
            </div>

            <div className="col-span-3 sm:col-span-2 flex justify-end">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectTable(room.id);
                }}
                className="h-8 px-2.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold text-[#060912] bg-gradient-to-b from-[#e8c67d] to-[#b58a3a] group-hover:from-[#f2d490] group-hover:to-[#c49744] transition-all inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
              >
                {isLockedForMe ? (
                  <>
                    <Lock className="w-3 h-3" />
                    <span>PIN</span>
                  </>
                ) : (
                  <>
                    <span>Enter</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function LobbyRoomCardView({
  rooms,
  currentUser,
  unlockedTableIds,
  onSelectTable,
}: LobbyRoomsProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
      {rooms.map((room) => {
        const isTournament = room.settings.mode === 'tournament';
        const isSystemTable = room.houseId === 'system';
        const occupiedSeats = room.seats.filter(
          (s) => s.userId !== null && !s.userId.startsWith('bot_')
        ).length;
        const totalSeats = room.settings.maxSeats;
        const isFull = occupiedSeats >= totalSeats;
        const trn = room.settings.tournament;
        const isLockedForMe = isPrivateTableLockedForUser(room, currentUser?.id, unlockedTableIds);
        const isPrivate = !room.settings.isPublic || room.settings.hasTableCode;
        const bigBlind = Math.max(
          2,
          isTournament ? trn?.minBetChips || room.settings.minBet : room.settings.minBet
        );
        const smallBlind = Math.max(1, Math.floor(bigBlind / 2));

        return (
          <div
            key={room.id}
            onClick={() => onSelectTable(room.id)}
            className={cn(
              'group relative rounded-2xl p-4 border transition-all duration-150 flex flex-col justify-between gap-3.5 cursor-pointer hover:-translate-y-0.5',
              isSystemTable
                ? 'bg-gradient-to-b from-[#111e38] to-[#0b1326] border-[#d8b36a]/40 hover:border-[#f0d89e]'
                : 'bg-[#0e172b] border-white/10 hover:border-[#d8b36a]/55'
            )}
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 font-medium">
                <span className="flex items-center gap-1.5 truncate">
                  {isTournament ? (
                    <>
                      <Trophy className="w-3 h-3 text-amber-300 shrink-0" />
                      <span className="text-amber-300 font-semibold">Tournament</span>
                    </>
                  ) : (
                    <span className="text-sky-300 font-semibold">
                      {isSystemTable ? 'Cash Ring' : 'Hosted Ring'}
                    </span>
                  )}
                  {isPrivate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-300 inline-flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" />
                        Private
                        {room.houseId === currentUser?.id &&
                        room.settings.tableCode &&
                        room.settings.tableCode !== '****'
                          ? ` ${room.settings.tableCode}`
                          : ''}
                      </span>
                    </>
                  )}
                </span>
                <span
                  className={cn(
                    'font-mono font-bold tabular-nums shrink-0',
                    isFull ? 'text-amber-400' : 'text-emerald-400'
                  )}
                >
                  {occupiedSeats}/{totalSeats} Seated
                </span>
              </div>

              <h3 className="text-base font-bold text-white truncate group-hover:text-[#f0d89e] transition-colors">
                {room.name}
              </h3>
            </div>

            <div className="relative h-[88px] flex items-center justify-center my-0.5">
              <div className="relative w-[84%] h-[62px] rounded-[999px] bg-gradient-to-b from-[#132952] to-[#0a162f] border-[3px] border-[#2e2217] shadow-[inset_0_0_22px_rgba(0,0,0,0.75),0_6px_16px_rgba(0,0,0,0.45)] flex flex-col items-center justify-center">
                <div className="absolute inset-1.5 rounded-[999px] border border-[#d8b36a]/25 pointer-events-none" />
                <span className="text-[10px] uppercase tracking-[0.14em] text-slate-400 font-semibold leading-none">
                  Blinds
                </span>
                <span className="font-mono font-extrabold text-sm text-[#f5df9d] tabular-nums mt-0.5 leading-none">
                  {smallBlind.toLocaleString()} / {bigBlind.toLocaleString()}
                </span>
              </div>

              {Array.from({ length: totalSeats }).map((_, idx) => {
                const angle = Math.PI / 2 + (idx / Math.max(1, totalSeats)) * Math.PI * 2;
                const left = 50 + 44 * Math.cos(angle);
                const top = 50 + 39 * Math.sin(angle);
                const seatObj = room.seats[idx];
                const taken = Boolean(seatObj?.userId && !seatObj.userId.startsWith('bot_'));
                return (
                  <span
                    key={idx}
                    style={{ left: `${left}%`, top: `${top}%` }}
                    className={cn(
                      'absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full border transition-colors',
                      taken
                        ? 'bg-[#d8b36a] border-[#fff3d1] shadow-[0_0_8px_rgba(216,179,106,0.75)]'
                        : 'bg-[#081020] border-white/25'
                    )}
                  />
                );
              })}
            </div>

            <div className="space-y-2.5 pt-1 border-t border-white/[0.06]">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-300 tabular-nums">
                {isTournament && trn ? (
                  <>
                    <span className="flex items-center gap-1">
                      <CurrencyIcon currency="Chip" className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-slate-400">Ticket</span>
                      <strong className="font-mono text-[#f0d89e]">
                        {trn.ticketPrice.toLocaleString()}
                      </strong>
                    </span>
                    <span className="text-slate-400">
                      Stack{' '}
                      <strong className="font-mono text-emerald-300">
                        {(trn.startingChips || 5000).toLocaleString()}
                      </strong>
                    </span>
                  </>
                ) : isPrivateSessionRegularTable(room) ? (
                  <>
                    <span className="flex items-center gap-1 text-amber-300">
                      <Landmark className="w-3.5 h-3.5 shrink-0" />
                      <span>Bankroll</span>
                      <strong className="font-mono">
                        {Math.floor(room.liquidity || 0).toLocaleString()}
                      </strong>
                    </span>
                    <span className="text-slate-400 truncate">
                      {room.houseName || 'Private Host'}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-slate-400">
                      {isSystemTable ? 'Official Cash Table' : 'Custom Cash Table'}
                    </span>
                    {!isSystemTable && room.houseName && (
                      <span className="text-slate-400 truncate max-w-[110px]">
                        {room.houseName}
                      </span>
                    )}
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectTable(room.id);
                }}
                className="w-full min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-[#060912] bg-gradient-to-b from-[#e8c67d] to-[#b58a3a] group-hover:from-[#f2d490] group-hover:to-[#c49744] transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {isLockedForMe ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Enter PIN</span>
                  </>
                ) : (
                  <>
                    <span>Enter Table</span>
                    <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
