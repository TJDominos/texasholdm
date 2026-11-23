import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/lib/utils';
import { useUIStore, selectFourColorDeck } from '@/store/uiStore';

function getShowcaseSuitInk(suit: ShowcaseCard['s'], fourColor: boolean): string {
  if (suit === '♥') return 'text-[#c81e3a]';
  if (suit === '♦') return fourColor ? 'text-[#1d4ed8]' : 'text-[#c81e3a]';
  if (suit === '♣') return fourColor ? 'text-[#047857]' : 'text-[#0f172a]';
  return 'text-[#0f172a]';
}

export interface ShowcaseCard {
  v: string;
  s: '♠' | '♥' | '♦' | '♣';
  red: boolean;
  keyCard?: boolean; // true = part of the made combination; false = kicker
}

export interface PokerHandRankDef {
  rank: number;
  name: string;
  shortName: string;
  desc: string;
  strengthPct: number;
  oddsLabel: string;
  cards: ShowcaseCard[];
}

export const POKER_HAND_RANKINGS: PokerHandRankDef[] = [
  {
    rank: 1,
    name: 'Royal Flush',
    shortName: 'Royal Flush',
    desc: 'A-K-Q-J-10 all in the same suit — the unbeatable nuts.',
    strengthPct: 100,
    oddsLabel: '0.003%',
    cards: [
      { v: 'A', s: '♠', red: false, keyCard: true },
      { v: 'K', s: '♠', red: false, keyCard: true },
      { v: 'Q', s: '♠', red: false, keyCard: true },
      { v: 'J', s: '♠', red: false, keyCard: true },
      { v: '10', s: '♠', red: false, keyCard: true },
    ],
  },
  {
    rank: 2,
    name: 'Straight Flush',
    shortName: 'Str. Flush',
    desc: 'Five sequential cards all sharing the same suit.',
    strengthPct: 92,
    oddsLabel: '0.028%',
    cards: [
      { v: '9', s: '♥', red: true, keyCard: true },
      { v: '8', s: '♥', red: true, keyCard: true },
      { v: '7', s: '♥', red: true, keyCard: true },
      { v: '6', s: '♥', red: true, keyCard: true },
      { v: '5', s: '♥', red: true, keyCard: true },
    ],
  },
  {
    rank: 3,
    name: 'Four of a Kind',
    shortName: 'Quads',
    desc: 'All four cards of the same rank plus highest kicker.',
    strengthPct: 84,
    oddsLabel: '0.168%',
    cards: [
      { v: 'A', s: '♠', red: false, keyCard: true },
      { v: 'A', s: '♥', red: true, keyCard: true },
      { v: 'A', s: '♦', red: true, keyCard: true },
      { v: 'A', s: '♣', red: false, keyCard: true },
      { v: 'K', s: '♠', red: false, keyCard: false },
    ],
  },
  {
    rank: 4,
    name: 'Full House',
    shortName: 'Full House',
    desc: 'Three cards of one rank paired with two of another.',
    strengthPct: 75,
    oddsLabel: '2.60%',
    cards: [
      { v: 'K', s: '♠', red: false, keyCard: true },
      { v: 'K', s: '♥', red: true, keyCard: true },
      { v: 'K', s: '♣', red: false, keyCard: true },
      { v: 'Q', s: '♦', red: true, keyCard: true },
      { v: 'Q', s: '♠', red: false, keyCard: true },
    ],
  },
  {
    rank: 5,
    name: 'Flush',
    shortName: 'Flush',
    desc: 'Any five non-sequential cards of the exact same suit.',
    strengthPct: 65,
    oddsLabel: '3.03%',
    cards: [
      { v: 'A', s: '♦', red: true, keyCard: true },
      { v: 'J', s: '♦', red: true, keyCard: true },
      { v: '9', s: '♦', red: true, keyCard: true },
      { v: '6', s: '♦', red: true, keyCard: true },
      { v: '2', s: '♦', red: true, keyCard: true },
    ],
  },
  {
    rank: 6,
    name: 'Straight',
    shortName: 'Straight',
    desc: 'Five consecutive ranks across mixed suits (A can be high or low).',
    strengthPct: 55,
    oddsLabel: '4.62%',
    cards: [
      { v: '10', s: '♠', red: false, keyCard: true },
      { v: '9', s: '♦', red: true, keyCard: true },
      { v: '8', s: '♣', red: false, keyCard: true },
      { v: '7', s: '♥', red: true, keyCard: true },
      { v: '6', s: '♠', red: false, keyCard: true },
    ],
  },
  {
    rank: 7,
    name: 'Three of a Kind',
    shortName: 'Trips / Set',
    desc: 'Three cards of matching rank plus two highest kickers.',
    strengthPct: 45,
    oddsLabel: '4.83%',
    cards: [
      { v: 'J', s: '♠', red: false, keyCard: true },
      { v: 'J', s: '♥', red: true, keyCard: true },
      { v: 'J', s: '♦', red: true, keyCard: true },
      { v: '9', s: '♣', red: false, keyCard: false },
      { v: '4', s: '♠', red: false, keyCard: false },
    ],
  },
  {
    rank: 8,
    name: 'Two Pair',
    shortName: 'Two Pair',
    desc: 'Two distinct pairs plus one side kicker card.',
    strengthPct: 34,
    oddsLabel: '23.5%',
    cards: [
      { v: 'Q', s: '♠', red: false, keyCard: true },
      { v: 'Q', s: '♣', red: false, keyCard: true },
      { v: '8', s: '♥', red: true, keyCard: true },
      { v: '8', s: '♦', red: true, keyCard: true },
      { v: 'A', s: '♠', red: false, keyCard: false },
    ],
  },
  {
    rank: 9,
    name: 'One Pair',
    shortName: 'One Pair',
    desc: 'Two cards of identical rank backed by three kickers.',
    strengthPct: 22,
    oddsLabel: '43.8%',
    cards: [
      { v: 'A', s: '♥', red: true, keyCard: true },
      { v: 'A', s: '♣', red: false, keyCard: true },
      { v: 'K', s: '♦', red: true, keyCard: false },
      { v: '9', s: '♠', red: false, keyCard: false },
      { v: '4', s: '♥', red: true, keyCard: false },
    ],
  },
  {
    rank: 10,
    name: 'High Card',
    shortName: 'High Card',
    desc: 'Highest single card wins when no combination is formed.',
    strengthPct: 12,
    oddsLabel: '17.4%',
    cards: [
      { v: 'A', s: '♠', red: false, keyCard: true },
      { v: 'Q', s: '♦', red: true, keyCard: false },
      { v: '9', s: '♣', red: false, keyCard: false },
      { v: '6', s: '♥', red: true, keyCard: false },
      { v: '2', s: '♠', red: false, keyCard: false },
    ],
  },
];

/**
 * Tactile fanned 5-card hand preview stage (used in Lobby Hero & Rules Modal)
 */
export function FeaturedPokerHandStage({
  hand,
  compact = false,
  className,
}: {
  hand: PokerHandRankDef;
  compact?: boolean;
  className?: string;
}) {
  const fourColorDeck = useUIStore(selectFourColorDeck);
  return (
    <div
      className={cn(
        'relative rounded-2xl bg-gradient-to-br from-[#0f2142] via-[#0b1730] to-[#070e1f] border border-[#d8b36a]/30 overflow-hidden shadow-[inset_0_0_32px_rgba(0,0,0,0.65)]',
        compact ? 'px-3.5 py-3' : 'px-4 py-4 sm:px-5 sm:py-4',
        className
      )}
    >
      {/* Subtle inner brass hairline */}
      <div className="absolute inset-2 rounded-xl border border-[#d8b36a]/15 pointer-events-none" />

      <div className="relative z-10 flex flex-col gap-3">
        {/* Top Metadata Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="font-mono text-xs font-bold text-[#d8b36a] tabular-nums shrink-0">
              #{hand.rank}
            </span>
            <h4 className="text-sm sm:text-base font-bold text-white truncate">
              {hand.name}
            </h4>
          </div>
          <span className="text-[11px] font-mono text-slate-300/85 tabular-nums whitespace-nowrap shrink-0">
            7-Card Freq · {hand.oddsLabel}
          </span>
        </div>

        {/* 5 Fanned Tactile Ivory Cards */}
        <div className="flex items-center justify-center py-1">
          <AnimatePresence mode="wait">
            <motion.div
              key={hand.rank}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center justify-center gap-1 sm:gap-2"
            >
              {hand.cards.map((c, idx) => {
                const rot = (idx - 2) * 3.5;
                const yShift = Math.abs(idx - 2) * 2.5;
                const isKey = c.keyCard !== false;
                return (
                  <motion.div
                    key={`${hand.rank}-${idx}`}
                    initial={{ opacity: 0, y: 12, rotate: rot - 4 }}
                    animate={{
                      opacity: isKey ? 1 : 0.62,
                      y: isKey ? yShift - 3 : yShift + 2,
                      rotate: rot,
                    }}
                    transition={{
                      duration: 0.18,
                      delay: idx * 0.025,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className={cn(
                      'rounded-lg bg-gradient-to-br from-[#fffdf9] via-[#faf6ec] to-[#f0e9da] flex flex-col justify-between select-none shrink-0 relative transition-shadow',
                      compact
                        ? 'w-[42px] h-[60px] p-1'
                        : 'w-[48px] h-[68px] sm:w-[56px] sm:h-[78px] p-1.5',
                      isKey
                        ? 'border-[1.5px] border-[#d8b36a] shadow-[0_8px_20px_rgba(0,0,0,0.55),0_0_14px_rgba(216,179,106,0.28)]'
                        : 'border border-slate-300/80 shadow-md',
                      getShowcaseSuitInk(c.s, fourColorDeck)
                    )}
                  >
                    {isKey && (
                      <div className="pointer-events-none absolute inset-[2px] rounded-[5px] border border-[#d8b36a]/25" />
                    )}
                    <div className="flex flex-col items-start leading-none">
                      <span className={cn('font-black tracking-tight', compact ? 'text-[10px]' : 'text-xs')}>
                        {c.v}
                      </span>
                      <span className={cn('leading-none', compact ? 'text-[9px]' : 'text-[10px]')}>
                        {c.s}
                      </span>
                    </div>
                    <div
                      className={cn(
                        'self-center leading-none',
                        compact ? 'text-base' : 'text-lg sm:text-xl'
                      )}
                    >
                      {c.s}
                    </div>
                    <div className="self-end rotate-180 leading-none">
                      <span className={cn('font-black tracking-tight', compact ? 'text-[9px]' : 'text-[10px]')}>
                        {c.v}
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Description + Strength Bar */}
        <div className="space-y-1.5">
          <p className="text-xs text-slate-300 leading-snug text-center">
            {hand.desc}
          </p>
          <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-[#b58a3a] via-[#e8c67d] to-[#f6e3b4]"
              initial={false}
              animate={{ width: `${hand.strengthPct}%` }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Interactive 10-Tier Poker Hand Rankings list with crisp mini playing cards.
 * Supports controlled selection so Lobby Hero Stage stays synchronized on hover/click.
 */
export function PokerHandsShowcase({
  selectedRank,
  onSelectRank,
  showFeaturedStage = true,
  compact = false,
}: {
  selectedRank?: number;
  onSelectRank?: (rank: number) => void;
  showFeaturedStage?: boolean;
  compact?: boolean;
}) {
  const [internalRank, setInternalRank] = useState<number>(1);
  const fourColorDeck = useUIStore(selectFourColorDeck);
  const activeRank = selectedRank ?? internalRank;
  const activeHand =
    POKER_HAND_RANKINGS.find((h) => h.rank === activeRank) || POKER_HAND_RANKINGS[0];

  const handleSelect = (rank: number) => {
    setInternalRank(rank);
    onSelectRank?.(rank);
  };

  return (
    <div className="space-y-2.5">
      {showFeaturedStage && (
        <FeaturedPokerHandStage hand={activeHand} compact={compact} />
      )}

      <div className="space-y-1.5">
        {POKER_HAND_RANKINGS.map((hand) => {
          const isSelected = hand.rank === activeRank;
          return (
            <button
              key={hand.rank}
              type="button"
              onClick={() => handleSelect(hand.rank)}
              onMouseEnter={() => handleSelect(hand.rank)}
              className={cn(
                'w-full text-left flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border transition-all duration-150 cursor-pointer group',
                isSelected
                  ? 'bg-[#13203b] border-[#d8b36a]/60 shadow-[0_4px_16px_rgba(0,0,0,0.35)]'
                  : 'bg-white/[0.025] border-white/[0.06] hover:bg-white/[0.055] hover:border-white/15'
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={cn(
                    'w-5 h-5 rounded-md font-mono text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums transition-colors',
                    isSelected
                      ? 'bg-[#d8b36a] text-[#060912]'
                      : 'bg-white/[0.06] text-[#d8b36a]'
                  )}
                >
                  {hand.rank}
                </span>
                <div className="min-w-0">
                  <div
                    className={cn(
                      'text-xs font-bold truncate transition-colors',
                      isSelected ? 'text-[#f5df9d]' : 'text-white'
                    )}
                  >
                    {hand.name}
                  </div>
                  {!compact && (
                    <div className="text-[11px] text-slate-400 truncate">
                      {hand.desc}
                    </div>
                  )}
                </div>
              </div>

              {/* 5 Tactile Mini Cards */}
              <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                {hand.cards.map((c, idx) => {
                  const isKey = c.keyCard !== false;
                  return (
                    <span
                      key={idx}
                      className={cn(
                        'w-[22px] h-[30px] sm:w-[24px] sm:h-[33px] rounded-[4px] bg-gradient-to-br from-[#fffdf9] to-[#f1eadc] flex flex-col items-center justify-center leading-none transition-transform duration-150',
                        isKey
                          ? isSelected
                            ? 'border border-[#d8b36a] -translate-y-0.5 shadow-[0_2px_8px_rgba(216,179,106,0.35)]'
                            : 'border border-slate-300 shadow-sm'
                          : 'border border-slate-300/60 opacity-50',
                        getShowcaseSuitInk(c.s, fourColorDeck)
                      )}
                    >
                      <span className="text-[8px] sm:text-[9px] font-black tracking-tighter">
                        {c.v}
                      </span>
                      <span className="text-[8px] sm:text-[9px] leading-none">
                        {c.s}
                      </span>
                    </span>
                  );
                })}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
