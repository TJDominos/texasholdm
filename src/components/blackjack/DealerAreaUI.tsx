import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { PlayingCard, CardBackArt } from './PlayingCardUI';
import {
  CARD_DEAL_STEP_SEC,
  FLOP_BURN_PAUSE_SEC,
  TURN_BURN_PAUSE_SEC,
  RIVER_BURN_PAUSE_SEC,
} from './DelayedScore';
import { Trophy, RefreshCw } from 'lucide-react';
import { Hand } from '@/store/gameStore';
import type { HoldemTableState } from '@/backend/texasHoldemEngine';
import { CurrencyIcon } from '../CurrencyIcon';
import { useUIStore, selectPersonaComboOffset } from '@/store/uiStore';
import { getTableDealerPersona } from '@/utils/tablePersonas';
import { soundManager } from '@/lib/sounds';

export const RoyalBlackjackLogo = ({ className }: { className?: string }) => {
  return (
    <svg viewBox="0 0 100 100" className={className} xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="rhBgGrad" cx="50%" cy="35%" r="72%">
          <stop offset="0%" stopColor="#1b2a4a" />
          <stop offset="65%" stopColor="#0d162a" />
          <stop offset="100%" stopColor="#060912" />
        </radialGradient>
        <linearGradient id="rhBrassGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f5df9d" />
          <stop offset="40%" stopColor="#d8b36a" />
          <stop offset="75%" stopColor="#a67c37" />
          <stop offset="100%" stopColor="#ebd08c" />
        </linearGradient>
        <linearGradient id="rhCardGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#faf7f2" />
          <stop offset="100%" stopColor="#e2dcd0" />
        </linearGradient>
      </defs>

      <circle cx="50" cy="50" r="49" fill="url(#rhBrassGrad)" />
      <circle cx="50" cy="50" r="45.5" fill="url(#rhBgGrad)" stroke="#060912" strokeWidth="1.5" />
      <circle
        cx="50"
        cy="50"
        r="41.5"
        fill="none"
        stroke="url(#rhBrassGrad)"
        strokeWidth="1"
        strokeDasharray="3 2.5"
        opacity="0.7"
      />

      <g transform="translate(36, 56) rotate(-13)">
        <rect
          x="-12"
          y="-16"
          width="24"
          height="32"
          rx="3.5"
          fill="#0f182c"
          stroke="url(#rhBrassGrad)"
          strokeWidth="1.7"
        />
        <text
          x="-7"
          y="-5"
          fill="#ebd08c"
          fontSize="8.5"
          fontWeight="900"
          fontFamily="serif"
        >
          A
        </text>
        <path
          d="M0 -3 C-3.5 1.5 -5.5 3.5 -5.5 5.8 C-5.5 7.6 -4 8.8 -2.5 8.8 C-1.4 8.8 -0.6 8.2 -0.3 7.6 L-1.3 11 L1.3 11 L0.3 7.6 C0.6 8.2 1.4 8.8 2.5 8.8 C4 8.8 5.5 7.6 5.5 5.8 C5.5 3.5 3.5 1.5 0 -3 Z"
          fill="#d8b36a"
        />
      </g>

      <g transform="translate(57, 56) rotate(11)">
        <rect
          x="-13"
          y="-17"
          width="26"
          height="34"
          rx="3.5"
          fill="url(#rhCardGrad)"
          stroke="url(#rhBrassGrad)"
          strokeWidth="1.8"
        />
        <path
          d="M0 -8 C-5 -2 -8 1 -8 4.5 C-8 7 -6 8.5 -3.8 8.5 C-2.2 8.5 -1 7.6 -0.5 6.8 L-2 11.5 L2 11.5 L0.5 6.8 C1 7.6 2.2 8.5 3.8 8.5 C6 8.5 8 7 8 4.5 C8 1 5 -2 0 -8 Z"
          fill="#0f172a"
        />
      </g>

      <g transform="translate(50, 24)">
        <path
          d="M-17 8 L-20 -4 L-8.5 2 L0 -8.5 L8.5 2 L20 -4 L17 8 Z"
          fill="url(#rhBrassGrad)"
          stroke="#3b2809"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <rect x="-17" y="8" width="34" height="3.8" rx="1.4" fill="url(#rhBrassGrad)" stroke="#3b2809" strokeWidth="1" />
        <circle cx="0" cy="-10" r="2.2" fill="#fff3c4" />
        <circle cx="-8.5" cy="9.9" r="1.2" fill="#c81e3a" />
        <circle cx="0" cy="9.9" r="1.3" fill="#0f172a" />
        <circle cx="8.5" cy="9.9" r="1.2" fill="#c81e3a" />
      </g>
    </svg>
  );
};

const STREET_LABELS: Record<string, string> = {
  preflop: 'Pre-Flop',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
  showdown: 'Showdown',
};

export function DealerArea({
  tableId = 'table_1',
  houseId,
  name,
  houseName,
  dealerHand,
  holdem,
  minBet = 10,
  mode,
  playerNames,
  potPulseKey = 0,
}: {
  tableId?: string;
  houseId: string;
  name: string;
  houseName?: string;
  houseAvatar?: string;
  dealerHand: Hand | null;
  holdem?: HoldemTableState | null;
  minBet?: number;
  totalSeats?: number;
  activeDealtCount?: number;
  recentWinAmount?: any;
  mode?: 'regular' | 'tournament';
  liquidity?: number;
  isInitialDealRevealPending?: boolean;
  playerNames?: Record<string, string>;
  potPulseKey?: number;
}) {
  const personaComboOffset = useUIStore(selectPersonaComboOffset);
  const cyclePersonaCombo = useUIStore((s) => s.cyclePersonaCombo);
  const dealerPersona = React.useMemo(
    () => getTableDealerPersona(tableId, personaComboOffset),
    [tableId, personaComboOffset]
  );

  const [dealerImgError, setDealerImgError] = React.useState(false);
  React.useEffect(() => {
    setDealerImgError(false);
  }, [dealerPersona.avatar]);

  const resolvedHostName = houseName?.trim() || name.replace("'s Table", '').trim() || 'Championship';
  const displayTableTitle = houseId === 'system' ? "Royal Hold'em" : resolvedHostName;

  const communityCards = holdem?.communityCards || dealerHand?.cards || [];
  const pot = holdem?.pot ?? 0;
  const sidePots = holdem?.sidePots || [];
  const smallBlind = holdem?.smallBlind ?? Math.max(1, Math.floor(minBet / 2));
  const bigBlind = holdem?.bigBlind ?? Math.max(2, minBet);
  const streetLabel = holdem?.street ? STREET_LABELS[holdem.street] || holdem.street : 'Waiting for Deal';
  const winningKeySet = React.useMemo(
    () => new Set<string>(holdem?.winningCardKeys || []),
    [holdem?.winningCardKeys]
  );
  const isShowdown = holdem?.street === 'showdown';
  const topWinner = isShowdown && holdem?.winners && holdem.winners.length > 0 ? holdem.winners[0] : null;
  const topWinnerName = topWinner
    ? playerNames?.[topWinner.playerId] ||
      (topWinner.playerId === 'bot_dealer' ? 'Opponent' : topWinner.playerId)
    : '';

  // Authentic Casino Croupier community card rhythm:
  // Flop: burn pause (0.28s) + crisp 1-2-3 spread (0.34s apart)
  // Turn: deliberate burn pause (0.38s) + single glide
  // River: dramatic burn pause (0.48s) + single glide
  const getCommunityCardDelaySec = (slotIdx: number): number => {
    if (slotIdx < 3) {
      return FLOP_BURN_PAUSE_SEC + slotIdx * CARD_DEAL_STEP_SEC;
    }
    if (slotIdx === 3) {
      return TURN_BURN_PAUSE_SEC;
    }
    return RIVER_BURN_PAUSE_SEC;
  };

  return (
    <div className="w-full flex flex-col items-center justify-start z-20 pt-0.5 select-none">
      {/* Dealer Portrait Medallion (click to cycle 3F + 2M dealer/bot pairings) */}
      <div className="flex flex-col items-center mb-1.5">
        <button
          type="button"
          onClick={() => {
            soundManager.playClick();
            cyclePersonaCombo();
          }}
          title={`Dealer ${dealerPersona.name} · ${dealerPersona.feltTheme.label} — Click to switch Dealer & Felt`}
          className="relative flex items-center justify-center group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d8b36a] rounded-full"
        >
          <div className="w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 shrink-0 rounded-full p-[2px] bg-gradient-to-b from-[#f5df9d] via-[#c9a252] to-[#7c5d22] shadow-[0_8px_24px_rgba(0,0,0,0.75)] transition-transform group-hover:scale-105">
            <div className="w-full h-full rounded-full overflow-hidden bg-[#0a1224] border border-[#060912]">
              {!dealerImgError ? (
                <img
                  src={dealerPersona.avatar}
                  alt={`Dealer ${dealerPersona.name}`}
                  onError={() => setDealerImgError(true)}
                  className="block w-full h-full object-cover object-center scale-[1.04]"
                />
              ) : (
                <RoyalBlackjackLogo className="w-full h-full object-cover" />
              )}
            </div>
          </div>
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#090d16]/90 border border-[#d8b36a]/70 text-[#f5df9d] flex items-center justify-center shadow opacity-80 group-hover:opacity-100 group-hover:rotate-180 transition-all duration-300"
          >
            <RefreshCw className="w-2.5 h-2.5" />
          </span>
          <span className="absolute -bottom-1.5 px-2 py-[1px] rounded-full bg-gradient-to-b from-[#f5df9d] to-[#c49744] text-[#060912] font-black text-[8px] sm:text-[9px] uppercase tracking-[0.14em] border border-[#060912] shadow-md whitespace-nowrap">
            {dealerPersona.name}
          </span>
        </button>

        {/* Crisp Broadcast Info Line */}
        <div className="flex items-center justify-center flex-wrap gap-x-2 gap-y-0.5 px-4 mt-2 text-[11px] sm:text-xs text-slate-300 font-medium tracking-wide">
          <span className="text-white font-semibold flex items-center gap-1">
            {mode === 'tournament' && <Trophy className="w-3.5 h-3.5 text-[#d8b36a]" />}
            {displayTableTitle}
          </span>
          <span className="text-white/25">·</span>
          <span className="text-[#d8b36a] font-mono tabular-nums font-semibold">
            Blinds {smallBlind}/{bigBlind}
          </span>
          <span className="text-white/25">·</span>
          <span className="text-slate-300 uppercase text-[10px] sm:text-[11px] tracking-[0.14em] font-semibold">
            {streetLabel}
          </span>
        </div>
      </div>

      {/* Center Pot Readout */}
      <div className="flex flex-col items-center mb-1.5 sm:mb-2">
        <motion.div
          key={`pot-pulse-${potPulseKey}`}
          initial={potPulseKey > 0 ? { scale: 1.14 } : false}
          animate={{ scale: 1 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="flex items-center gap-2 px-3.5 py-0.5 rounded-full bg-[#070b15]/90 border border-[#d8b36a]/45 shadow-[0_6px_20px_rgba(0,0,0,0.6)]"
        >
          <span className="text-[10px] sm:text-[11px] uppercase tracking-[0.16em] text-slate-400 font-semibold">
            Pot
          </span>
          <CurrencyIcon currency="Chip" className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#d8b36a]" />
          <span className="font-mono tabular-nums font-bold text-sm sm:text-base text-[#f5df9d]">
            {pot.toLocaleString()}
          </span>
        </motion.div>

        {sidePots.length > 1 && (
          <div className="flex items-center gap-2 mt-1 text-[11px] font-mono tabular-nums text-slate-300/80">
            {sidePots.map((sp, i) => (
              <span key={i}>
                {i === 0 ? 'Main' : `Side ${i}`}: {sp.amount.toLocaleString()}
                {i < sidePots.length - 1 ? ' · ' : ''}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Single 52-Card Deck + 5 Community Card Slots (+10% enlarged) */}
      <div className="max-w-full overflow-hidden flex items-center justify-center gap-2 sm:gap-3 px-2 sm:px-3.5 py-2 rounded-2xl bg-[#070c18]/50 border border-[#d8b36a]/25 shadow-[inset_0_2px_18px_rgba(0,0,0,0.5)]">
        {/* Compact 1-Deck Stack with Minimalist Gold Bracelet Card Back (+10% size) */}
        <div
          title="1 Standard 52-Card Deck · VRF Shuffled Every Hand"
          className="hidden sm:flex flex-col items-center shrink-0 pr-2 border-r border-[#d8b36a]/15"
        >
          <div className="relative w-[46px] h-[66px] md:w-[51px] md:h-[73px]">
            <div className="absolute inset-0 translate-x-[3px] translate-y-[3px] rounded-md bg-[#ede8dd] border border-[#b99b5b]/60 shadow-sm" />
            <div className="absolute inset-0 translate-x-[1.5px] translate-y-[1.5px] rounded-md bg-[#f5f1e8] border border-[#c8ab68]/70 shadow-sm" />
            <div className="relative w-full h-full rounded-md overflow-hidden border border-[#d8b36a]/75 shadow-[0_6px_14px_rgba(0,0,0,0.65)] bg-[#f8f5ed] p-[1.5px]">
              <div className="w-full h-full rounded-[4px] overflow-hidden bg-[#081022]">
                <CardBackArt />
              </div>
            </div>
          </div>
          <span className="mt-1.5 text-[8px] font-mono uppercase tracking-[0.14em] text-[#d8b36a]/70">
            52 · 1 Deck
          </span>
        </div>

        {/* 5 Community Card Slots (+10% enlarged) */}
        <div className="flex items-center justify-center gap-1 sm:gap-2">
          {[0, 1, 2, 3, 4].map((slotIdx) => {
            const card = communityCards[slotIdx];
            const cardKeyStr = card ? `${card.value}:${card.suit}` : '';
            const isWinCard = Boolean(isShowdown && winningKeySet.size > 0 && winningKeySet.has(cardKeyStr));
            const isDimCard = Boolean(isShowdown && winningKeySet.size > 0 && !winningKeySet.has(cardKeyStr));

            return (
              <div
                key={slotIdx}
                className="w-[53px] h-[75px] sm:w-[70px] sm:h-[101px] md:w-[79px] md:h-[114px] lg:w-[88px] lg:h-[128px] rounded-lg border border-dashed border-[#d8b36a]/22 bg-[#0a1224]/40 flex items-center justify-center relative"
              >
                <AnimatePresence mode="popLayout">
                  {card ? (
                    <PlayingCard
                      key={`h${holdem?.handId ?? 0}-board-${slotIdx}-${card.value}-${card.suit}`}
                      card={card}
                      index={0}
                      size="lg"
                      overlap={false}
                      pan={(slotIdx - 2) * 0.22}
                      dealFrom={{ x: -72, y: -16 }}
                      customDelaySec={getCommunityCardDelaySec(slotIdx)}
                      isHighlighted={isWinCard}
                      isDimmed={isDimCard}
                    />
                  ) : (
                    <span className="text-[10px] font-mono uppercase tracking-widest text-[#d8b36a]/25">
                      {slotIdx < 3 ? 'Flop' : slotIdx === 3 ? 'Turn' : 'River'}
                    </span>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>

      {/* Showdown Winner Banner */}
      <AnimatePresence>
        {topWinner && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="mt-2 px-3.5 py-1 rounded-xl bg-[#0d1629]/95 border border-[#d8b36a]/55 shadow-[0_10px_28px_rgba(0,0,0,0.7)] flex items-center gap-2 text-xs sm:text-sm"
          >
            <Trophy className="w-3.5 h-3.5 text-[#e6c478] shrink-0" />
            <span className="text-white font-bold">{topWinnerName}</span>
            <span className="text-slate-400">wins</span>
            <span className="text-[#f5df9d] font-mono tabular-nums font-bold">
              +{topWinner.amount.toLocaleString()}
            </span>
            {topWinner.handName && (
              <>
                <span className="text-white/25">·</span>
                <span className="text-[#d8b36a] font-semibold">{topWinner.handName}</span>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
