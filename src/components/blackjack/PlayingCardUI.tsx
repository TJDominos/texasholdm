import React, { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { PlayingCard as PlayingCardType } from '@/store/gameStore';
import { useUIStore, selectFourColorDeck } from '@/store/uiStore';
import { soundManager } from '@/lib/sounds';
import { CARD_DEAL_STEP_MS, CARD_DEAL_STEP_SEC } from './DelayedScore';
import championshipCardBackImg from '@/assets/images/championship_card_back_1795347422221.jpg';

export interface PlayingCardProps {
  card: PlayingCardType;
  index?: number;
  globalDelayIndex?: number;
  size?: 'sm' | 'md' | 'lg';
  pan?: number;
  overlap?: boolean;
  isHighlighted?: boolean;
  isDimmed?: boolean;
  className?: string;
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
  size = 'md',
  pan = 0,
  overlap = true,
  isHighlighted = false,
  isDimmed = false,
  className,
}) => {
  const fourColorDeck = useUIStore(selectFourColorDeck);
  const mountDelayRef = useRef(globalDelayIndex);
  const mountPanRef = useRef(pan);

  useEffect(() => {
    const timeout = setTimeout(() => {
      soundManager.playCardDeal(mountPanRef.current);
    }, mountDelayRef.current * CARD_DEAL_STEP_MS);
    return () => clearTimeout(timeout);
  }, []);

  const dealStartX = `${Math.round(12 - pan * 14)}vw`;

  const sizeClasses = {
    sm: 'w-[40px] h-[58px] sm:w-[48px] sm:h-[70px] md:w-[54px] md:h-[78px]',
    md: 'w-[46px] h-[66px] sm:w-[54px] sm:h-[78px] md:w-[62px] md:h-[90px] lg:w-[68px] lg:h-[98px]',
    lg: 'w-[52px] h-[74px] sm:w-[64px] sm:h-[92px] md:w-[72px] md:h-[104px] lg:w-[80px] lg:h-[116px]',
  };

  const overlapClasses = {
    sm: '-ml-[13px] sm:-ml-[15px]',
    md: '-ml-[14px] sm:-ml-[16px] md:-ml-[18px]',
    lg: '-ml-[12px] sm:-ml-[14px]',
  };

  const colorClass = getChampionshipSuitColor(card.suit, fourColorDeck);
  const isCourt = card.value === 'K' || card.value === 'Q' || card.value === 'J';
  const isAce = card.value === 'A';
  const isAceOfSpades = isAce && card.suit === 'spades';

  return (
    <motion.div
      initial={{ x: dealStartX, y: -96, opacity: 0, scale: 0.78 }}
      animate={{
        x: 0,
        y: isHighlighted ? -6 : 0,
        opacity: isDimmed ? 0.42 : 1,
        scale: isHighlighted ? 1.05 : 1,
      }}
      transition={{
        delay: mountDelayRef.current * CARD_DEAL_STEP_SEC,
        type: 'spring',
        stiffness: 260,
        damping: 24,
        mass: 0.75,
      }}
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
          <div className="w-full h-full rounded-[6px] overflow-hidden bg-[#0a1326] relative">
            <img
              src={championshipCardBackImg}
              alt="Championship poker card back"
              draggable={false}
              className="w-full h-full object-cover scale-[1.08] select-none pointer-events-none"
            />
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
                  ? 'text-[11px] sm:text-[13px] md:text-[15px]'
                  : 'text-[12px] sm:text-[15px] md:text-[17px]'
              )}
            >
              {card.value}
            </span>
            <SuitVector
              suit={card.suit}
              className="w-[9px] h-[9px] sm:w-[11px] sm:h-[11px] mt-[1px]"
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

          {/* Bottom-Right Mirrored Broadcast Index (Hidden on ultra-tiny cards to avoid crowding) */}
          <div className="relative z-10 hidden sm:flex flex-col items-center self-end rotate-180 leading-none opacity-85">
            <span
              className={cn(
                'font-black tracking-tighter leading-[0.95]',
                card.value === '10' ? 'text-[10px] md:text-[12px]' : 'text-[11px] md:text-[13px]'
              )}
            >
              {card.value}
            </span>
            <SuitVector suit={card.suit} className="w-[8px] h-[8px] md:w-[9px] md:h-[9px] mt-[1px]" />
          </div>
        </div>
      )}
    </motion.div>
  );
};
