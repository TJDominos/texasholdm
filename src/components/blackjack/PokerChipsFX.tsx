import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/lib/utils';

interface ChipTheme {
  face: string;
  edge: string;
  stripe: string;
  ring: string;
}

const CHIP_THEMES: ChipTheme[] = [
  // Emerald ($25-tier)
  { face: '#0f8a5f', edge: '#074e36', stripe: '#e2f8ef', ring: '#5eead4' },
  // Royal Cobalt ($100-tier)
  { face: '#1d56b8', edge: '#0e2d66', stripe: '#dbeafe', ring: '#93c5fd' },
  // Crimson ($500-tier)
  { face: '#b91c3a', edge: '#650d1e', stripe: '#ffe4e6', ring: '#fda4af' },
  // Championship Gold ($1K-tier)
  { face: '#d8b36a', edge: '#7a5c1d', stripe: '#fff8dc', ring: '#fef08a' },
  // High-Roller Obsidian-Gold ($5K-tier)
  { face: '#1c2436', edge: '#090d16', stripe: '#f5df9d', ring: '#d8b36a' },
];

/** Single crisp 3D casino chip disc viewed at a subtle table perspective */
function ChipDisc({
  theme,
  size = 'md',
}: {
  theme: ChipTheme;
  size?: 'sm' | 'md';
}) {
  const isSm = size === 'sm';
  return (
    <div
      className={cn(
        'relative rounded-full shrink-0',
        isSm ? 'w-[16px] h-[9px]' : 'w-[22px] h-[11px]'
      )}
      style={{
        background: `linear-gradient(180deg, ${theme.face} 0%, ${theme.edge} 100%)`,
        boxShadow: `0 2px 0 ${theme.edge}, 0 3px 5px rgba(0,0,0,0.65), inset 0 1px 1px rgba(255,255,255,0.4)`,
        border: `1px solid ${theme.ring}88`,
      }}
    >
      <span
        aria-hidden="true"
        className="absolute top-[1px] left-[22%] w-[16%] h-[2px] rounded-full opacity-85"
        style={{ backgroundColor: theme.stripe }}
      />
      <span
        aria-hidden="true"
        className="absolute top-[1px] right-[22%] w-[16%] h-[2px] rounded-full opacity-85"
        style={{ backgroundColor: theme.stripe }}
      />
      <span
        aria-hidden="true"
        className="absolute bottom-[1px] left-1/2 -translate-x-1/2 w-[26%] h-[2px] rounded-full opacity-90"
        style={{ backgroundColor: theme.stripe }}
      />
    </div>
  );
}

/**
 * Computes realistic casino chip towers directly proportional to a player's
 * current coins / chip stack relative to the table's big blind.
 */
function buildProportionalStacks(
  amount: number,
  bigBlind: number,
  maxColumns: number
): Array<{ count: number; theme: ChipTheme }> {
  if (!Number.isFinite(amount) || amount <= 0) return [];
  const bb = Math.max(2, bigBlind);
  const ratio = amount / bb;

  let totalChips: number;
  if (ratio <= 2) totalChips = 1;
  else if (ratio <= 6) totalChips = 2;
  else if (ratio <= 14) totalChips = 4;
  else if (ratio <= 30) totalChips = 7;
  else if (ratio <= 60) totalChips = 10;
  else if (ratio <= 120) totalChips = 13;
  else if (ratio <= 250) totalChips = 16;
  else if (ratio <= 600) totalChips = 20;
  else if (ratio <= 1500) totalChips = 24;
  else totalChips = 28;

  const columnCount =
    totalChips <= 4
      ? 1
      : totalChips <= 10
      ? Math.min(2, maxColumns)
      : totalChips <= 19
      ? Math.min(3, maxColumns)
      : Math.min(4, maxColumns);

  const paletteOrder =
    amount >= 100000
      ? [4, 3, 2, 1]
      : amount >= 20000
      ? [3, 2, 1, 0]
      : amount >= 2000
      ? [2, 1, 3, 0]
      : [0, 1, 2, 3];

  const stacks: Array<{ count: number; theme: ChipTheme }> = [];
  let remaining = totalChips;
  for (let col = 0; col < columnCount; col++) {
    const colsLeft = columnCount - col;
    const base = Math.ceil(remaining / colsLeft);
    const height = Math.max(1, Math.min(8, base));
    remaining = Math.max(0, remaining - height);
    stacks.push({
      count: height,
      theme: CHIP_THEMES[paletteOrder[col % paletteOrder.length]],
    });
  }
  return stacks;
}

export interface SeatChipStackProps {
  amount?: number;
  bigBlind: number;
  isHero?: boolean;
  compact?: boolean;
  showAmountLabel?: boolean;
  className?: string;
}

/**
 * Physical 3D casino chip towers sitting right in front of every player's seat on the felt,
 * scaling visually in height and tower count proportionally to each player's chip/coin balance.
 */
export function SeatChipStack({
  amount,
  bigBlind,
  isHero = false,
  compact = false,
  showAmountLabel = true,
  className,
}: SeatChipStackProps) {
  if (typeof amount !== 'number' || amount <= 0) return null;

  const maxCols = isHero ? (compact ? 3 : 4) : compact ? 2 : 3;
  const stacks = buildProportionalStacks(amount, bigBlind, maxCols);
  if (stacks.length === 0) return null;

  const discSize: 'sm' | 'md' = isHero && !compact ? 'md' : 'sm';
  const stepPx = discSize === 'md' ? 3.5 : 2.6;

  return (
    <div
      title={`Stack: ${amount.toLocaleString()} Chips`}
      className={cn(
        'flex flex-col items-center justify-end select-none pointer-events-none shrink-0',
        className
      )}
    >
      <div className="flex items-end justify-center -space-x-1.5">
        {stacks.map((col, colIdx) => {
          const stackHeight = (discSize === 'md' ? 11 : 9) + (col.count - 1) * stepPx;
          return (
            <div
              key={colIdx}
              className="relative"
              style={{
                width: discSize === 'md' ? 22 : 16,
                height: Math.ceil(stackHeight) + 2,
                zIndex: colIdx + 1,
              }}
            >
              {Array.from({ length: col.count }).map((_, chipIdx) => (
                <div
                  key={chipIdx}
                  className="absolute left-0"
                  style={{
                    bottom: chipIdx * stepPx,
                    zIndex: chipIdx + 1,
                  }}
                >
                  <ChipDisc theme={col.theme} size={discSize} />
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {showAmountLabel && (
        <span
          className={cn(
            'mt-1 px-1.5 py-[1px] rounded font-mono tabular-nums font-bold leading-tight shadow whitespace-nowrap',
            isHero
              ? 'bg-[#070d1c]/90 border border-[#d8b36a]/50 text-[9px] sm:text-[10px] text-[#f5df9d]'
              : 'bg-[#070d1c]/85 border border-[#d8b36a]/35 text-[8px] sm:text-[9px] text-[#ecd293]'
          )}
        >
          {amount >= 1_000_000
            ? `${(amount / 1_000_000).toFixed(1)}M`
            : amount >= 10_000
            ? `${(amount / 1_000).toFixed(1)}K`
            : amount.toLocaleString()}
        </span>
      )}
    </div>
  );
}

export interface ChipFlightEvent {
  id: string;
  kind: 'bet' | 'win';
  fromLeftPct: number;
  fromTopPct: number;
  toLeftPct: number;
  toTopPct: number;
  amount: number;
  chipCount: number;
}

// Deterministic subtle pile offsets (px) so pot-push clusters move together naturally across the felt
const WIN_CLUSTER_OFFSETS: Array<{ x: number; y: number }> = [
  { x: 0, y: 0 },
  { x: -12, y: 4 },
  { x: 12, y: 3 },
  { x: -7, y: -8 },
  { x: 8, y: -7 },
  { x: -18, y: -2 },
  { x: 18, y: -1 },
  { x: 0, y: 10 },
  { x: -10, y: 11 },
  { x: 11, y: 10 },
  { x: -15, y: 8 },
  { x: 15, y: 7 },
];

const BET_STACK_OFFSETS: Array<{ x: number; y: number }> = [
  { x: 0, y: 0 },
  { x: -7, y: 3 },
  { x: 7, y: 2 },
  { x: 0, y: -4 },
];

/**
 * 100% GPU-composited overlay (`transform: translate3d` + `opacity` only — zero layout reflow).
 * - `kind: 'bet'`: crisp 0.48s felt slide from player seat -> center pot (finishes before cards deal).
 * - `kind: 'win'`: authentic 1.15s dealer sweep pushing the pot's chip cluster across the felt -> winning player.
 */
export function FlyingChipsOverlay({ flights }: { flights: ChipFlightEvent[] }) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [bounds, setBounds] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBounds((prev) =>
          Math.abs(prev.w - rect.width) < 1 && Math.abs(prev.h - rect.height) < 1
            ? prev
            : { w: rect.width, h: rect.height }
        );
      }
    };

    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  return (
    <div
      ref={overlayRef}
      className="pointer-events-none absolute inset-0 z-40 overflow-hidden"
    >
      {bounds.w > 0 && bounds.h > 0 && (
        <AnimatePresence>
          {flights.map((flight) => {
            const isWin = flight.kind === 'win';
            const fromX = (flight.fromLeftPct / 100) * bounds.w;
            const fromY = (flight.fromTopPct / 100) * bounds.h;
            const toX = (flight.toLeftPct / 100) * bounds.w;
            const toY = (flight.toTopPct / 100) * bounds.h;

            const themeIdx =
              flight.amount >= 5000
                ? 4
                : flight.amount >= 1000
                ? 3
                : flight.amount >= 250
                ? 2
                : flight.amount >= 50
                ? 1
                : 0;

            const chipTotal = isWin
              ? Math.max(8, Math.min(12, flight.chipCount))
              : Math.max(2, Math.min(4, flight.chipCount));

            const slideDuration = isWin ? 1.15 : 0.48;
            const staggerSec = isWin ? 0.025 : 0.03;

            return (
              <React.Fragment key={flight.id}>
                {/* Crisp GPU-composited sliding chips across the felt */}
                {Array.from({ length: chipTotal }).map((_, idx) => {
                  const offset = isWin
                    ? WIN_CLUSTER_OFFSETS[idx % WIN_CLUSTER_OFFSETS.length]
                    : BET_STACK_OFFSETS[idx % BET_STACK_OFFSETS.length];
                  const chipTheme =
                    CHIP_THEMES[(themeIdx + (idx % 3)) % CHIP_THEMES.length];

                  // Keep chips flat and gliding smoothly along the baize felt (no jerky arcs)
                  const startPxX = fromX + offset.x - 10;
                  const startPxY = fromY + offset.y - 10;
                  const endPxX = toX + (isWin ? offset.x * 0.75 : offset.x * 0.45) - 10;
                  const endPxY = toY + (isWin ? offset.y * 0.75 : offset.y * 0.45) - 10;

                  return (
                    <motion.div
                      key={`${flight.id}-c-${idx}`}
                      initial={{
                        x: startPxX,
                        y: startPxY,
                        opacity: 0,
                        scale: isWin ? 0.92 : 0.88,
                      }}
                      animate={{
                        x: endPxX,
                        y: endPxY,
                        opacity: [0, 1, 1, 0],
                        scale: isWin ? [0.95, 1.04, 0.96, 0.8] : [0.9, 1, 0.92, 0.75],
                      }}
                      exit={{ opacity: 0 }}
                      transition={{
                        delay: idx * staggerSec,
                        duration: slideDuration,
                        times: [0, 0.14, 0.86, 1],
                        ease: isWin ? [0.18, 0.9, 0.28, 1] : [0.22, 1, 0.36, 1],
                      }}
                      style={{ willChange: 'transform, opacity' }}
                      className="absolute top-0 left-0 transform-gpu"
                    >
                      <div
                        className={cn(
                          'rounded-full flex items-center justify-center shadow-[0_4px_10px_rgba(0,0,0,0.65)]',
                          isWin ? 'w-[20px] h-[20px] sm:w-[22px] sm:h-[22px]' : 'w-[18px] h-[18px] sm:w-[20px] sm:h-[20px]'
                        )}
                        style={{
                          background: `radial-gradient(circle at 35% 30%, ${chipTheme.face} 0%, ${chipTheme.edge} 100%)`,
                          border: `2px dashed ${chipTheme.stripe}`,
                        }}
                      >
                        <span
                          className="w-[8px] h-[8px] rounded-full border"
                          style={{
                            borderColor: `${chipTheme.ring}cc`,
                            backgroundColor: `${chipTheme.edge}aa`,
                          }}
                        />
                      </div>
                    </motion.div>
                  );
                })}

                {/* Win payout badge landing softly at the winning seat */}
                {isWin && (
                  <motion.div
                    initial={{
                      x: toX - 38,
                      y: toY - 6,
                      opacity: 0,
                      scale: 0.82,
                    }}
                    animate={{
                      x: toX - 38,
                      y: toY - 34,
                      opacity: [0, 1, 1, 0],
                      scale: [0.85, 1.08, 1, 0.96],
                    }}
                    exit={{ opacity: 0 }}
                    transition={{
                      delay: 0.78,
                      duration: 1.55,
                      times: [0, 0.16, 0.8, 1],
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    style={{ willChange: 'transform, opacity' }}
                    className="absolute top-0 left-0 transform-gpu px-2.5 py-0.5 rounded-full bg-emerald-500/95 border border-emerald-200 text-slate-950 font-mono tabular-nums text-xs font-black shadow-[0_6px_18px_rgba(16,185,129,0.55)] whitespace-nowrap"
                  >
                    +{flight.amount.toLocaleString()}
                  </motion.div>
                )}
              </React.Fragment>
            );
          })}
        </AnimatePresence>
      )}
    </div>
  );
}
