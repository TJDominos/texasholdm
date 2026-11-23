import React, { useState } from 'react';
import { motion } from 'motion/react';
import { X, ShieldCheck, Trophy } from 'lucide-react';
import { WinningRule, TableSettings } from '@/store/gameStore';
import { PokerHandsShowcase } from '@/components/blackjack/PokerHandsShowcase';
import { cn } from '@/lib/utils';

export function RulesModal({
  onClose,
  settings,
}: {
  onClose: () => void;
  winningRule?: WinningRule;
  settings?: TableSettings;
}) {
  // Hands comes FIRST before Rules
  const [activeTab, setActiveTab] = useState<'hands' | 'rules'>('hands');

  const isTournament = settings?.mode === 'tournament';
  const tSettings = settings?.tournament;
  const bigBlind = isTournament
    ? tSettings?.minBetChips || settings?.minBet || 50
    : settings?.minBet || 20;
  const smallBlind = Math.max(1, Math.floor(bigBlind / 2));
  const prizePool = isTournament
    ? Math.round(
        (tSettings?.ticketPrice || 0) *
          (settings?.maxSeats || 3) *
          (1 - ((tSettings?.hostFeePct || 3) + (tSettings?.platformFeePct || 2)) / 100)
      )
    : 0;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        className="w-full max-w-xl bg-[#0d1424] border border-[#d8b36a]/35 shadow-2xl rounded-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="flex justify-between items-center px-5 py-4 border-b border-white/10 bg-[#080d18] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {isTournament ? (
              <Trophy className="w-5 h-5 text-[#f0d89e] shrink-0" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-[#d8b36a] shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white tracking-wide truncate">
                {isTournament ? "Tournament Hands & Rules" : "No-Limit Texas Hold'em Guide"}
              </h2>
              <p className="text-xs text-slate-400 tabular-nums">
                Blinds {smallBlind.toLocaleString()} / {bigBlind.toLocaleString()} · 1 Deck (52 Cards) · Pure PvP
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Switcher: Hands FIRST, Rules SECOND */}
        <div className="px-5 pt-3.5 pb-2 bg-[#0a1020] border-b border-white/10 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/40 border border-white/10">
            <button
              type="button"
              onClick={() => setActiveTab('hands')}
              className={cn(
                'py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap',
                activeTab === 'hands'
                  ? 'bg-[#d8b36a] text-[#060912] shadow-sm'
                  : 'text-slate-300 hover:text-white'
              )}
            >
              Poker Hands (1–10)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rules')}
              className={cn(
                'py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap',
                activeTab === 'rules'
                  ? 'bg-[#d8b36a] text-[#060912] shadow-sm'
                  : 'text-slate-300 hover:text-white'
              )}
            >
              Table Rules
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-5 space-y-5 text-sm text-slate-200 hide-scrollbar">
          {activeTab === 'hands' ? (
            <PokerHandsShowcase showFeaturedStage />
          ) : (
            <div className="space-y-5">
              {isTournament && tSettings && (
                <div className="space-y-3 bg-[#d8b36a]/10 border border-[#d8b36a]/30 p-4 rounded-xl">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[#f0d89e] font-bold uppercase tracking-wider text-xs flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5" />
                      <span>Prize Pool</span>
                    </h3>
                    <span className="font-mono font-bold text-[#f0d89e] tabular-nums">
                      {prizePool.toLocaleString()} Coins
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="flex justify-between bg-black/25 px-3 py-2 rounded-lg">
                      <span className="text-slate-400">Entry Ticket</span>
                      <span className="font-mono font-bold text-white tabular-nums">
                        {(tSettings.ticketPrice || 0).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between bg-black/25 px-3 py-2 rounded-lg">
                      <span className="text-slate-400">Starting Stack</span>
                      <span className="font-mono font-bold text-emerald-300 tabular-nums">
                        {(tSettings.startingChips || 5000).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between bg-black/25 px-3 py-2 rounded-lg">
                      <span className="text-slate-400">Target Winners</span>
                      <span className="font-mono font-bold text-white">
                        Top {tSettings.targetSurvivors || 1}
                      </span>
                    </div>
                    <div className="flex justify-between bg-black/25 px-3 py-2 rounded-lg">
                      <span className="text-slate-400">Blind Escalation</span>
                      <span className="font-mono font-bold text-white">
                        {tSettings.isScheduledEscalation ? `2x / ${tSettings.escalationRounds} Hds` : 'Flat'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Core Flow */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#d8b36a]">
                  International Championship Rules
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                    <div className="font-bold text-white">1. Pure PvP (No House)</div>
                    <p className="text-slate-400 leading-relaxed">
                      There is no house opponent. All chips go into the pot and are awarded directly to the winning player(s). The Dealer button (<span className="text-[#f0d89e] font-bold">D</span>) rotates clockwise; in Heads-Up, Button posts Small Blind.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                    <div className="font-bold text-white">2. 1 Deck · Shuffled Every Hand</div>
                    <p className="text-slate-400 leading-relaxed">
                      Uses exactly 1 standard 52-card deck, freshly VRF-shuffled before every single hand. Each player gets 2 private hole cards plus 5 shared board cards (3 Flop, 1 Turn, 1 River).
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                    <div className="font-bold text-white">3. Solo Pro Bot (1 Bot Only)</div>
                    <p className="text-slate-400 leading-relaxed">
                      When exactly 1 human is seated at a Cash Ring table, 1 Pro Bot automatically joins Heads-Up using pot-odds &amp; equity strategy (never sees hidden cards). When a 2nd player sits, it leaves immediately.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
                    <div className="font-bold text-white">4. No-Limit, Side Pots &amp; Showdown</div>
                    <p className="text-slate-400 leading-relaxed">
                      Fold, Check, Call, Bet/Raise (min raise ≥ prior raise increment), or All-In. Main &amp; Side Pots are computed automatically; best 5-card hand wins, and ties split evenly.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
