import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Trophy, X } from 'lucide-react';
import type { Table } from '@/store/gameStore';

interface TournamentChampionsModalProps {
  isOpen: boolean;
  history: Table['tournamentHistory'];
  onClose: () => void;
}

export function TournamentChampionsModal({
  isOpen,
  history,
  onClose,
}: TournamentChampionsModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="w-full max-w-md bg-[#0d1424] border border-[#d8b36a]/35 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#080d18]">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#f0d89e]" />
                <h3 className="text-base font-bold text-white">Tournament History</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 space-y-3 hide-scrollbar">
              {!history || history.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No completed tournaments yet on this table.
                </div>
              ) : (
                history.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#f0d89e]">
                        Pool: {item.prizePool.toLocaleString()} Coins
                      </span>
                      <span className="text-slate-400 font-mono">{item.rounds} Hands</span>
                    </div>
                    <div className="space-y-1">
                      {item.winners.map((w, idx) => (
                        <div
                          key={`${item.id}-${w.userId}-${idx}`}
                          className="flex items-center justify-between text-xs bg-black/25 px-2.5 py-1.5 rounded-lg"
                        >
                          <span className="text-slate-200 truncate">
                            #{idx + 1} {w.name}
                          </span>
                          <span className="font-mono font-bold text-emerald-400 tabular-nums">
                            +{w.prizeCoins.toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
