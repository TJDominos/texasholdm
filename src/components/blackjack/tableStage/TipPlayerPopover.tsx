import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Gift, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Table, User } from '@/store/gameStore';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { getTableBotPersona } from '@/utils/tablePersonas';
import { getAvatarUrl } from '@/utils/avatar';
import { TIP_PRESET_AMOUNTS } from './seatLayout';

interface TipPlayerPopoverProps {
  table: Table;
  currentUser: User;
  tipSeatIdx: number | null;
  playerNames: Record<string, string>;
  personaComboOffset: number;
  tipSendingAmount: number | null;
  tipError: string | null;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  onSendTip: (amount: number) => void;
  onClose: () => void;
}

export function TipPlayerPopover({
  table,
  currentUser,
  tipSeatIdx,
  playerNames,
  personaComboOffset,
  tipSendingAmount,
  tipError,
  popoverRef,
  onSendTip,
  onClose,
}: TipPlayerPopoverProps) {
  return (
    <AnimatePresence>
      {tipSeatIdx !== null && (() => {
        const targetSeat = table.seats[tipSeatIdx];
        if (!targetSeat || !targetSeat.userId || targetSeat.userId === currentUser.id) {
          return null;
        }
        const isTargetBot = targetSeat.userId.startsWith('bot_');
        const botPersona = isTargetBot
          ? getTableBotPersona(table.id, tipSeatIdx, personaComboOffset, targetSeat.userId)
          : null;
        const targetName = isTargetBot
          ? botPersona?.name || 'Opponent'
          : playerNames[targetSeat.userId] || targetSeat.name || 'Player';
        const targetAvatar = isTargetBot
          ? botPersona?.avatar
          : getAvatarUrl(targetSeat.userId, targetSeat.avatar);
        const myWalletCoins = Math.max(0, Math.floor(currentUser.balance ?? 0));

        return (
          <motion.div
            ref={popoverRef}
            key={`tip-popover-${tipSeatIdx}`}
            initial={{ opacity: 0, scale: 0.94, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 4 }}
            transition={{ duration: 0.15 }}
            className="absolute top-3 left-1/2 -translate-x-1/2 md:top-5 z-50 w-[264px] sm:w-[292px] rounded-2xl bg-[#0a1224]/98 backdrop-blur-xl border border-[#d8b36a]/55 shadow-[0_20px_50px_rgba(0,0,0,0.85)] overflow-hidden pointer-events-auto"
          >
            <div className="px-3.5 py-2.5 bg-[#070d1b] border-b border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-full overflow-hidden border border-[#d8b36a]/60 bg-[#0d1629] shrink-0 flex items-center justify-center">
                  {targetAvatar ? (
                    <img
                      src={targetAvatar}
                      alt={targetName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[11px] font-bold text-[#f0d89e]">
                      {targetName.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                    <Gift className="w-3 h-3 text-[#f0d89e] shrink-0" />
                    <span className="truncate">Tip {targetName}</span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                    Wallet:{' '}
                    <span className="text-[#f0d89e] font-semibold">
                      {myWalletCoins.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0"
                aria-label="Close Tip Menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3">
              <div className="grid grid-cols-4 gap-1.5">
                {TIP_PRESET_AMOUNTS.map((amt) => {
                  const canAfford = myWalletCoins >= amt;
                  const isSending = tipSendingAmount === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      disabled={!canAfford || tipSendingAmount !== null}
                      onClick={() => onSendTip(amt)}
                      className={cn(
                        'py-2 px-1 rounded-xl border font-mono font-extrabold text-xs tabular-nums flex flex-col items-center justify-center gap-0.5 transition-all',
                        canAfford
                          ? 'bg-gradient-to-b from-[#1a2948] to-[#0f1a30] hover:from-[#d8b36a] hover:to-[#b38735] border-[#d8b36a]/45 hover:border-[#f5df9d] text-[#f5df9d] hover:text-[#060912] cursor-pointer active:scale-95 shadow-sm'
                          : 'bg-white/[0.02] border-white/10 text-slate-500 opacity-50 cursor-not-allowed'
                      )}
                    >
                      {isSending ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <>
                          <CurrencyIcon currency="Chip" className="w-3.5 h-3.5" />
                          <span>{amt}</span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>

              {tipError && (
                <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-400/30 text-[11px] text-rose-300 text-center">
                  {tipError}
                </div>
              )}
            </div>
          </motion.div>
        );
      })()}
    </AnimatePresence>
  );
}
