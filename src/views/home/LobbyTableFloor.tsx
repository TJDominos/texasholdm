import React from 'react';
import {
  AlertCircle,
  ChevronRight,
  Crown,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
  Zap,
} from 'lucide-react';
import type { Table, User } from '@/store/gameStore';
import { cn } from '@/lib/utils';
import { LobbyRoomCardView, LobbyRoomListView } from './LobbyRoomViews';

export type RoomFilter = 'regular' | 'tournament' | 'online';

export interface OnlinePlayerEntry {
  userId: string;
  name: string;
  avatar?: string;
  isGameCreator?: boolean;
  tableId?: string;
  tableName?: string;
  isPlaying?: boolean;
}

interface LobbyTableFloorProps {
  tables: Record<string, Table>;
  filteredRooms: Table[];
  userHostedTablesCount: number;
  realOnlineList: OnlinePlayerEntry[];
  currentUser: User | null;
  unlockedTableIds: Record<string, boolean>;
  roomFilter: RoomFilter;
  effectiveTableView: 'cards' | 'list';
  roomStatus: string;
  roomError: string | null;
  onChangeRoomFilter: (filter: RoomFilter) => void;
  onChangeTableView: (view: 'cards' | 'list') => void;
  onSelectTable: (tableId: string) => void;
  onManageTables: () => void;
  onOpenCreateModal: () => void;
  onReconnectRoom: () => void;
}

export function LobbyTableFloor({
  tables,
  filteredRooms,
  userHostedTablesCount,
  realOnlineList,
  currentUser,
  unlockedTableIds,
  roomFilter,
  effectiveTableView,
  roomStatus,
  roomError,
  onChangeRoomFilter,
  onChangeTableView,
  onSelectTable,
  onManageTables,
  onOpenCreateModal,
  onReconnectRoom,
}: LobbyTableFloorProps) {
  return (
    <div className="w-full lg:col-span-7 rounded-2xl bg-[#0a1122]/95 border border-white/10 p-4 flex flex-col shrink-0 lg:shrink lg:min-h-0 lg:overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10 shrink-0">
        <div className="flex flex-wrap items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10 text-xs sm:text-sm max-w-full">
          {(
            [
              { id: 'regular', label: 'Cash Ring' },
              { id: 'tournament', label: 'Tournament' },
              { id: 'online', label: `Online (${realOnlineList.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeRoomFilter(tab.id)}
              className={cn(
                'px-2.5 sm:px-3.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap',
                roomFilter === tab.id
                  ? 'bg-[#d8b36a] text-[#060912] font-bold shadow-sm'
                  : 'text-slate-300 hover:text-white'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {roomFilter !== 'online' && filteredRooms.length > 0 && (
            <div
              className="flex items-center gap-0.5 bg-black/40 p-1 rounded-xl border border-white/10"
              title={
                effectiveTableView === 'list'
                  ? 'Compact Lobby List (Auto for 3+ tables)'
                  : 'Mini-Oval Table Cards'
              }
            >
              <button
                type="button"
                onClick={() => onChangeTableView('cards')}
                aria-label="Card View"
                title="Mini-Oval Card View"
                className={cn(
                  'w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer',
                  effectiveTableView === 'cards'
                    ? 'bg-[#d8b36a] text-[#060912] shadow-sm'
                    : 'text-slate-400 hover:text-white'
                )}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onChangeTableView('list')}
                aria-label="List View"
                title="Compact Lobby List View"
                className={cn(
                  'w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer',
                  effectiveTableView === 'list'
                    ? 'bg-[#d8b36a] text-[#060912] shadow-sm'
                    : 'text-slate-400 hover:text-white'
                )}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {userHostedTablesCount > 0 && (
            <button
              type="button"
              onClick={onManageTables}
              className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-200 bg-white/5 hover:bg-white/10 border border-white/10 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5 text-[#d8b36a]" />
              <span className="hidden sm:inline">My Tables ({userHostedTablesCount})</span>
              <span className="sm:hidden">Mine ({userHostedTablesCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenCreateModal}
            className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold text-[#f0d89e] bg-[#d8b36a]/12 hover:bg-[#d8b36a]/22 border border-[#d8b36a]/35 transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Table</span>
          </button>
        </div>
      </div>

      {/* Table List / Cards / Online */}
      <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto pr-0.5 hide-scrollbar-custom">
        {roomFilter === 'online' ? (
          <div className="space-y-2">
            {realOnlineList.length === 0 ? (
              <div className="rounded-2xl p-8 border border-white/10 bg-[#0d1528]/80 text-center space-y-2">
                <Zap className="w-6 h-6 text-[#d8b36a]/70 mx-auto" />
                <div className="text-slate-300 font-semibold text-sm">
                  No online players found.
                </div>
              </div>
            ) : (
              realOnlineList.map((player) => {
                const isMe = player.userId === currentUser?.id;
                return (
                  <div
                    key={player.userId}
                    className="flex items-center justify-between gap-3 py-2.5 px-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#1d3557] to-[#0f1d33] border border-[#d8b36a]/45 overflow-hidden flex items-center justify-center text-white font-bold text-xs select-none">
                          {player.avatar ? (
                            <img
                              src={player.avatar}
                              alt={player.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            (player.name || 'P').charAt(0).toUpperCase()
                          )}
                        </div>
                        <span
                          className={cn(
                            'absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[#0a1122]',
                            player.tableId
                              ? 'bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.8)]'
                              : 'bg-sky-400'
                          )}
                          title={player.tableId ? 'At Table' : 'In Lobby'}
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-white truncate flex items-center gap-1.5">
                          <span className="truncate">{player.name}</span>
                          {player.isGameCreator && (
                            <Crown className="w-3 h-3 text-[#d8b36a] shrink-0" />
                          )}
                          {isMe && (
                            <span className="text-[10px] font-mono text-sky-300 shrink-0">
                              (You)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {player.tableId ? 'Seated at Table' : 'In Lobby'}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {player.tableId && player.tableName ? (
                        <button
                          type="button"
                          onClick={() => onSelectTable(player.tableId!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#d8b36a]/15 hover:bg-[#d8b36a]/25 border border-[#d8b36a]/35 text-[#f0d89e] hover:text-white transition-all cursor-pointer max-w-[150px]"
                          title={`Join ${player.tableName}`}
                        >
                          <span className="truncate">{player.tableName}</span>
                          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      ) : (
                        <span className="text-xs font-mono text-slate-500">Lobby</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : Object.keys(tables).length === 0 ? (
          roomStatus === 'error' || roomStatus === 'closed' ? (
            <div className="rounded-2xl p-6 sm:p-8 border border-rose-500/35 bg-[#0f172a] text-center space-y-4">
              <div className="w-11 h-11 rounded-full bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto">
                <AlertCircle className="w-5 h-5 text-rose-400" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base sm:text-lg font-bold text-white">
                  Room Connection Failed
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
                  {roomError || 'Disconnected from the online multiplayer room server.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onReconnectRoom}
                className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-[#090d16] bg-[#d8b36a] hover:bg-[#e8c67d] transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry Room Connection</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl p-6 sm:p-8 border border-[#d8b36a]/30 bg-[#0f172a] text-center space-y-3">
              <Loader2 className="w-7 h-7 animate-spin text-[#d8b36a] mx-auto" />
              <h3 className="text-base sm:text-lg font-bold text-white">
                {roomStatus === 'reconnecting'
                  ? 'Reconnecting to Online Room...'
                  : roomStatus === 'matching'
                  ? 'Matching Online Room...'
                  : 'Connecting to Online Room...'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-400">
                Synchronizing live poker room tables...
              </p>
            </div>
          )
        ) : (
          <div className="space-y-3">
            {(roomStatus === 'error' || roomStatus === 'closed') && (
              <div className="rounded-xl px-4 py-3 border border-rose-500/35 bg-[#1c1018] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <p className="text-xs sm:text-sm text-slate-200 truncate">
                    {roomError || 'Disconnected from the online multiplayer room server.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onReconnectRoom}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-[#090d16] bg-[#d8b36a] hover:bg-[#e8c67d] transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {roomStatus === 'reconnecting' && (
              <div className="rounded-xl px-4 py-2.5 border border-[#d8b36a]/30 bg-[#0f172a] flex items-center gap-2.5">
                <Loader2 className="w-4 h-4 animate-spin text-[#d8b36a] shrink-0" />
                <span className="text-xs sm:text-sm text-slate-200 truncate">
                  Reconnecting to Online Room...
                </span>
              </div>
            )}

            {filteredRooms.length === 0 ? (
              <div className="rounded-2xl p-6 sm:p-8 border border-white/10 bg-[#0d1629] text-center space-y-2">
                <h3 className="text-base font-bold text-white">
                  No Active {roomFilter === 'tournament' ? 'Tournament' : 'Cash Ring'} Tables
                </h3>
                <p className="text-xs sm:text-sm text-slate-400">
                  Click &ldquo;New Table&rdquo; above to host a Texas Hold&apos;em table.
                </p>
              </div>
            ) : effectiveTableView === 'list' ? (
              <LobbyRoomListView
                rooms={filteredRooms}
                currentUser={currentUser}
                unlockedTableIds={unlockedTableIds}
                onSelectTable={onSelectTable}
              />
            ) : (
              <LobbyRoomCardView
                rooms={filteredRooms}
                currentUser={currentUser}
                unlockedTableIds={unlockedTableIds}
                onSelectTable={onSelectTable}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
