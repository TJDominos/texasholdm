import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { PokerHandsShowcase } from '@/components/blackjack/PokerHandsShowcase';
import { cn } from '@/lib/utils';

export type LobbyGuideTab = 'hands' | 'core' | 'modes';

interface LobbyGuidePanelProps {
  activeRulesTab: LobbyGuideTab;
  selectedHandRank: number;
  isMobileExpanded: boolean;
  onToggleMobileExpanded: () => void;
  onSelectTab: (tab: LobbyGuideTab) => void;
  onSelectHandRank: (rank: number) => void;
}

export function LobbyGuidePanel({
  activeRulesTab,
  selectedHandRank,
  isMobileExpanded,
  onToggleMobileExpanded,
  onSelectTab,
  onSelectHandRank,
}: LobbyGuidePanelProps) {
  return (
    <div className="w-full lg:col-span-5 rounded-2xl bg-[#0a1122]/95 border border-white/10 p-4 flex flex-col overflow-hidden shrink-0 lg:shrink lg:min-h-0">
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-2 shrink-0',
          isMobileExpanded
            ? 'pb-3 border-b border-white/10'
            : 'lg:pb-3 lg:border-b lg:border-white/10'
        )}
      >
        <button
          type="button"
          onClick={onToggleMobileExpanded}
          className="flex items-center gap-2 text-left cursor-pointer lg:cursor-default"
        >
          <h2 className="text-sm sm:text-base font-bold text-white tracking-wide whitespace-nowrap flex items-center gap-2">
            {activeRulesTab === 'hands' ? (
              <span>Poker Hand Rankings</span>
            ) : activeRulesTab === 'core' ? (
              <span>Texas Hold&apos;em Rules</span>
            ) : (
              <span>Table Formats</span>
            )}
          </h2>
          <span className="lg:hidden inline-flex items-center gap-1 text-xs font-semibold text-[#f0d89e] bg-white/5 border border-white/10 px-2 py-0.5 rounded-lg">
            {isMobileExpanded ? (
              <>
                <span>Hide</span>
                <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                <span>Show</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </span>
        </button>

        <div
          className={cn(
            'flex-wrap items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10 text-xs max-w-full overflow-hidden',
            isMobileExpanded ? 'flex' : 'hidden lg:flex'
          )}
        >
          {(
            [
              { id: 'hands', label: 'Hands' },
              { id: 'core', label: 'Rules' },
              { id: 'modes', label: 'Modes' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTab(t.id)}
              className={cn(
                'px-2.5 py-1 rounded-lg font-semibold transition-colors whitespace-nowrap cursor-pointer',
                activeRulesTab === t.id
                  ? 'bg-[#d8b36a] text-[#060912] font-bold shadow-sm'
                  : 'text-slate-300 hover:text-white'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className={cn(
          'lg:flex-1 lg:min-h-0 overflow-y-auto pt-3 pr-1 space-y-2 text-xs sm:text-sm hide-scrollbar-custom',
          isMobileExpanded ? 'block max-h-[340px] lg:max-h-none' : 'hidden lg:block'
        )}
      >
        {activeRulesTab === 'hands' && (
          <PokerHandsShowcase
            selectedRank={selectedHandRank}
            onSelectRank={onSelectHandRank}
            showFeaturedStage={false}
            compact
          />
        )}

        {activeRulesTab === 'core' && (
          <div className="space-y-2.5">
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
              <div className="text-xs font-bold text-[#f0d89e]">
                1. Pure PvP (No House) &amp; Blinds
              </div>
              <div className="text-xs text-slate-300 leading-relaxed">
                Players compete directly for the pot with zero house bank. The Dealer button (
                <span className="font-bold text-white">D</span>) rotates clockwise; in Heads-Up,
                the Button posts Small Blind and acts first Pre-Flop.
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
              <div className="text-xs font-bold text-[#f0d89e]">
                2. 1 Standard 52-Card Deck · Fresh Shuffle
              </div>
              <div className="text-xs text-slate-300 leading-relaxed">
                Every single hand deals from 1 standard 52-card deck freshly VRF-shuffled before
                cards are dealt — 2 hole cards each plus 5 community cards (Flop, Turn, River).
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
              <div className="text-xs font-bold text-[#f0d89e]">
                3. No-Limit Actions &amp; Side Pots
              </div>
              <div className="text-xs text-slate-300 leading-relaxed">
                Fold, Check, Call, Bet/Raise (min raise ≥ previous raise size), or move All-In at
                any time. Multi-way All-In pots split cleanly into Main and Side Pots.
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
              <div className="text-xs font-bold text-[#f0d89e]">4. Showdown &amp; Split Pots</div>
              <div className="text-xs text-slate-300 leading-relaxed">
                Best 5-card hand from your 2 hole cards + 5 community cards takes the pot. Tied
                hands split evenly.
              </div>
            </div>
          </div>
        )}

        {activeRulesTab === 'modes' && (
          <div className="space-y-2.5 text-xs text-slate-200 leading-relaxed">
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
              <div className="font-bold text-[#f0d89e]">Cash Ring &amp; Solo Pro Bot</div>
              <p className="text-slate-300">
                Pure PvP pots with no house. When exactly 1 human sits at a table, a single Pro
                Bot automatically joins Heads-Up. The moment a second player sits, Pro Bot steps
                out.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
              <div className="font-bold text-[#f0d89e]">Knockout Tournaments</div>
              <p className="text-slate-300">
                Buy in with a ticket for an equal locked tournament stack. Blinds escalate as
                players are knocked out for the Game Coins prize pool.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1">
              <div className="font-bold text-[#f0d89e]">Private Host Tables</div>
              <p className="text-slate-300">
                Create a 4-digit PIN table with custom blinds, seats, and turn timers to play
                exclusively with friends.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
