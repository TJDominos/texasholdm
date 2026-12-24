import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { PlayingCard as PlayingCardType } from '@/store/gameStore';
import { useUIStore, selectFourColorDeck } from '@/store/uiStore';
import { soundManager } from '@/lib/sounds';
import { CARD_DEAL_STEP_MS, CARD_DEAL_STEP_SEC, CARD_FLIGHT_SEC } from './DelayedScore';

export interface PlayingCardProps {
  card: PlayingCardType;
  index?: number;
  globalDelayIndex?: number;
  /** Exact casino-choreographed delay in seconds; overrides globalDelayIndex when provided */
  customDelaySec?: number;
  /** Optional relative deck origin vector for authentic dealer-to-seat card pitch */
  dealFrom?: { x: number | string; y: number | string };
  size?: 'sm' | 'md' | 'lg';
  pan?: number;
  overlap?: boolean;
  isHighlighted?: boolean;
  isDimmed?: boolean;
  className?: string;
}

/**
 * Minimalist Gold Bracelet Card Back — crisp interlocking circular ring lines
 * on deep midnight sapphire felt, keeping the table clean and uncluttered.
 */
export function CardBackArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 140"
      className={cn('w-full h-full block select-none pointer-events-none', className)}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="cbSapphireBg" cx="50%" cy="45%" r="72%">
          <stop offset="0%" stopColor="#142240" />
          <stop offset="100%" stopColor="#081022" />
        </radialGradient>
        <linearGradient id="cbGoldStroke" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f5e1a4" />
          <stop offset="50%" stopColor="#d8b36a" />
          <stop offset="100%" stopColor="#b08438" />
        </linearGradient>
      </defs>

      {/* Deep Midnight Sapphire Surface */}
      <rect width="100" height="140" rx="6" fill="url(#cbSapphireBg)" />

      {/* Minimalist Hairline Gold Frame */}
      <rect
        x="6.5"
        y="6.5"
        width="87"
        height="127"
        rx="4"
        fill="none"
        stroke="url(#cbGoldStroke)"
        strokeWidth="1.2"
        opacity="0.78"
      />

      {/* Simple Interlocking Gold Bracelet Circular Ring Lines */}
      <g fill="none" stroke="url(#cbGoldStroke)" strokeLinecap="round">
        {/* Outer delicate bracelet halo */}
        <circle cx="50" cy="70" r="27" strokeWidth="1.2" opacity="0.42" />
        <circle cx="50" cy="70" r="22.5" strokeWidth="1.8" opacity="0.92" />

        {/* Vertical interlocking bracelet link rings */}
        <circle cx="50" cy="40" r="10.5" strokeWidth="1.5" opacity="0.82" />
        <circle cx="50" cy="100" r="10.5" strokeWidth="1.5" opacity="0.82" />

        {/* Central interlocking infinity-ring clasp */}
        <circle cx="43.5" cy="70" r="11" strokeWidth="1.6" opacity="0.95" />
        <circle cx="56.5" cy="70" r="11" strokeWidth="1.6" opacity="0.95" />

        {/* Subtle end clasp accents */}
        <circle cx="50" cy="24" r="2.2" strokeWidth="1.2" opacity="0.65" />
        <circle cx="50" cy="116" r="2.2" strokeWidth="1.2" opacity="0.65" />
      </g>
    </svg>
  );
}

export function getChampionshipSuitColor(suit: string, fourColorDeck: boolean): string {
  if (fourColorDeck) {
    switch (suit) {
      case 'hearts':
        return 'text-[#be123c]'; // Championship Crimson
      case 'diamonds':
        return 'text-[#1d4ed8]'; // Broadcast Royal Sapphire
      case 'clubs':
        return 'text-[#047857]'; // Tournament Emerald
      case 'spades':
      default:
        return 'text-[#0c1220]'; // Deep Obsidian
    }
  }
  return suit === 'hearts' || suit === 'diamonds' ? 'text-[#be123c]' : 'text-[#0c1220]';
}

export function getChampionshipSuitSymbol(suit: string): string {
  switch (suit) {
    case 'hearts':
      return '♥';
    case 'diamonds':
      return '♦';
    case 'clubs':
      return '♣';
    case 'spades':
      return '♠';
    default:
      return '';
  }
}

/** Precision vector SVG suit glyph for crisp broadcast legibility at any DPI */
function SuitVector({ suit, className }: { suit: string; className?: string }) {
  switch (suit) {
    case 'spades':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2C9.5 6.2 4 9.7 4 14.1C4 16.9 6.1 18.8 8.6 18.8C10 18.8 11 18.1 11.5 17.3C11.4 19.2 10.6 20.8 9.2 22H14.8C13.4 20.8 12.6 19.2 12.5 17.3C13 18.1 14 18.8 15.4 18.8C17.9 18.8 20 16.9 20 14.1C20 9.7 14.5 6.2 12 2Z" />
        </svg>
      );
    case 'hearts':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 21.35L10.55 20.03C5.4 15.36 2 12.28 2 8.5C2 5.42 4.42 3 7.5 3C9.24 3 10.91 3.81 12 5.09C13.09 3.81 14.76 3 16.5 3C19.58 3 22 5.42 22 8.5C22 12.28 18.6 15.36 13.45 20.04L12 21.35Z" />
        </svg>
      );
    case 'diamonds':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2L20.2 12L12 22L3.8 12L12 2Z" />
        </svg>
      );
    case 'clubs':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M12 2.4C9.7 2.4 7.9 4.2 7.9 6.5C7.9 7.8 8.5 9 9.5 9.7C8.9 9.5 8.2 9.3 7.5 9.3C5.2 9.3 3.4 11.1 3.4 13.4C3.4 15.7 5.2 17.5 7.5 17.5C9.2 17.5 10.7 16.5 11.3 15C11.2 17.5 10.4 20 9 21.6H15C13.6 20 12.8 17.5 12.7 15C13.3 16.5 14.8 17.5 16.5 17.5C18.8 17.5 20.6 15.7 20.6 13.4C20.6 11.1 18.8 9.3 16.5 9.3C15.8 9.3 15.1 9.5 14.5 9.7C15.5 9 16.1 7.8 16.1 6.5C16.1 4.2 14.3 2.4 12 2.4Z" />
        </svg>
      );
    default:
      return null;
  }
}

/** Subtle metallic royal crest icon for Championship Court Cards (K / Q / J) */
function CourtCrest({ value }: { value: string }) {
  if (value === 'K') {
    return (
      <svg viewBox="0 0 24 14" fill="currentColor" className="w-4 h-2.5 text-[#b58a3a]/85" aria-hidden="true">
        <path d="M2 12L4 4L9 8L12 2L15 8L20 4L22 12H2Z" />
      </svg>
    );
  }
  if (value === 'Q') {
    return (
      <svg viewBox="0 0 24 14" fill="currentColor" className="w-4 h-2.5 text-[#b58a3a]/85" aria-hidden="true">
        <path d="M3 12L5 5L9.5 8.5L12 2.5L14.5 8.5L19 5L21 12H3ZM12 1A1 1 0 1 1 12 3A1 1 0 1 1 12 1Z" />
      </svg>
    );
  }
  if (value === 'J') {
    return (
      <svg viewBox="0 0 24 14" fill="currentColor" className="w-3.5 h-2.5 text-[#b58a3a]/80" aria-hidden="true">
        <path d="M12 1L20 7L12 13L4 7L12 1Z" />
      </svg>
    );
  }
  return null;
}

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  index = 0,
  globalDelayIndex = 0,
  customDelaySec,
  dealFrom,
  size = 'md',
  pan = 0,
  overlap = true,
  isHighlighted = false,
  isDimmed = false,
  className,
}) => {
  const fourColorDeck = useUIStore(selectFourColorDeck);
  const [hasLanded, setHasLanded] = React.useState(false);
  const effectiveDelaySec =
    typeof customDelaySec === 'number'
      ? Math.max(0, customDelaySec)
      : Math.max(0, globalDelayIndex * CARD_DEAL_STEP_SEC);
  const mountDelaySecRef = useRef(effectiveDelaySec);
  const mountDelayMsRef = useRef(
    typeof customDelaySec === 'number'
      ? Math.round(Math.max(0, customDelaySec) * 1000)
      : Math.round(Math.max(0, globalDelayIndex) * CARD_DEAL_STEP_MS)
  );
  const mountPanRef = useRef(pan);

  useLayoutEffect(() => {
    const cancelSound = soundManager.playCardDeal(mountPanRef.current, mountDelaySecRef.current);
    return () => {
      cancelSound();
    };
  }, []);

  useEffect(() => {
    const landTimer = setTimeout(() => {
      setHasLanded(true);
    }, mountDelayMsRef.current + Math.round(CARD_FLIGHT_SEC * 1000) + 40);
    return () => {
      clearTimeout(landTimer);
    };
  }, []);

  const dealStartX = dealFrom ? dealFrom.x : `${Math.round(8 - pan * 12)}vw`;
  const dealStartY = dealFrom ? dealFrom.y : -88;

  // +10% larger card dimensions across all sizes
  const sizeClasses = {
    sm: 'w-[44px] h-[64px] sm:w-[53px] sm:h-[77px] md:w-[60px] md:h-[86px]',
    md: 'w-[51px] h-[73px] sm:w-[60px] sm:h-[86px] md:w-[68px] md:h-[99px] lg:w-[75px] lg:h-[108px]',
    lg: 'w-[57px] h-[81px] sm:w-[70px] sm:h-[101px] md:w-[79px] md:h-[114px] lg:w-[88px] lg:h-[128px]',
  };

  const overlapClasses = {
    sm: '-ml-[14px] sm:-ml-[16px]',
    md: '-ml-[15px] sm:-ml-[17px] md:-ml-[20px]',
    lg: '-ml-[13px] sm:-ml-[15px]',
  };

  const colorClass = getChampionshipSuitColor(card.suit, fourColorDeck);
  const isCourt = card.value === 'K' || card.value === 'Q' || card.value === 'J';
  const isAce = card.value === 'A';
  const isAceOfSpades = isAce && card.suit === 'spades';

  return (
    <motion.div
      initial={{ x: dealStartX, y: dealStartY, opacity: 0, scale: 0.72, rotate: -9 }}
      animate={{
        x: 0,
        y: isHighlighted ? -6 : 0,
        opacity: isDimmed ? 0.42 : 1,
        scale: isHighlighted ? 1.05 : 1,
        rotate: 0,
      }}
      transition={
        hasLanded
          ? { delay: 0, duration: 0.24, ease: [0.22, 1, 0.36, 1] }
          : {
              delay: mountDelaySecRef.current,
              duration: CARD_FLIGHT_SEC,
              ease: [0.22, 1, 0.36, 1],
            }
      }
      className={cn(
        'rounded-[9px] bg-gradient-to-b from-[#ffffff] via-[#fdfbf6] to-[#f4efe4] border shadow-[0_10px_24px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.95)] flex flex-col justify-between shrink-0 select-none relative overflow-hidden transition-shadow',
        isHighlighted
          ? 'border-[#e6c478] ring-2 ring-[#d8b36a] shadow-[0_0_24px_rgba(216,179,106,0.7)] z-20'
          : 'border-[#d6cebe]',
        !className && sizeClasses[size],
        overlap && index > 0 && overlapClasses[size],
        className
      )}
    >
      {card.isHidden ? (
        <div className="w-full h-full p-[2px] bg-[#f8f5ed]">
          <div className="w-full h-full rounded-[6px] overflow-hidden bg-[#081022] relative">
            <CardBackArt />
          </div>
        </div>
      ) : (
        <div className={cn('w-full h-full relative flex flex-col justify-between p-1 sm:p-1.5', colorClass)}>
          {/* Subtle Championship Gold Inner Frame */}
          <div
            className={cn(
              'absolute inset-[3px] rounded-[6px] pointer-events-none border',
              isAce || isCourt ? 'border-[#c69d4f]/35' : 'border-[#c69d4f]/16'
            )}
          />

          {/* Top-Left Jumbo Broadcast Corner Index */}
          <div className="relative z-10 flex flex-col items-center self-start leading-none">
            <span
              className={cn(
                'font-black tracking-tighter leading-[0.95]',
                card.value === '10'
                  ? 'text-[12px] sm:text-[14px] md:text-[16px]'
                  : 'text-[13px] sm:text-[16px] md:text-[18px]'
              )}
            >
              {card.value}
            </span>
            <SuitVector
              suit={card.suit}
              className="w-[10px] h-[10px] sm:w-[12px] sm:h-[12px] mt-[1px]"
            />
          </div>

          {/* Center Championship Emblem / Court Crest / Oversized Pip */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            {isAceOfSpades ? (
              <div className="w-[62%] aspect-square rounded-full border border-[#c69d4f]/55 bg-[#c69d4f]/[0.07] flex items-center justify-center shadow-[inset_0_0_10px_rgba(198,157,79,0.2)]">
                <SuitVector suit="spades" className="w-[66%] h-[66%]" />
              </div>
            ) : isAce ? (
              <div className="w-[58%] aspect-square rounded-full border border-[#c69d4f]/35 flex items-center justify-center">
                <SuitVector suit={card.suit} className="w-[66%] h-[66%]" />
              </div>
            ) : isCourt ? (
              <div className="flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded-[5px] bg-[#c69d4f]/[0.07] border border-[#c69d4f]/35">
                <CourtCrest value={card.value} />
                <SuitVector suit={card.suit} className="w-4 h-4 sm:w-5 sm:h-5 md:w-6 md:h-6" />
              </div>
            ) : (
              <SuitVector
                suit={card.suit}
                className="w-[42%] h-[42%] opacity-90"
              />
            )}
          </div>

          {/* Bottom-Right Mirrored Broadcast Index */}
          <div className="relative z-10 hidden sm:flex flex-col items-center self-end rotate-180 leading-none opacity-85">
            <span
              className={cn(
                'font-black tracking-tighter leading-[0.95]',
                card.value === '10' ? 'text-[11px] md:text-[13px]' : 'text-[12px] md:text-[14px]'
              )}
            >
              {card.value}
            </span>
            <SuitVector suit={card.suit} className="w-[9px] h-[9px] md:w-[10px] md:h-[10px] mt-[1px]" />
          </div>
        </div>
      )}
    </motion.div>
  );
};
