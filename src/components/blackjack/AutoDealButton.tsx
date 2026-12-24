import React from 'react';
import { RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { soundManager } from '@/lib/sounds';

interface AutoDealButtonProps {
  autoDeal: boolean;
  onToggle: () => void;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Cohesive Royal Monte Carlo 3D circular tactile Auto push-button.
 * - Matches the table's brushed champagne-brass & casino emerald language (no black body, no flashing halo).
 * - OFF: Popped-up brushed warm champagne-ivory brass dome with crisp 3D depth & gentle gloss sweep.
 * - ON: Latched-in steady luxury casino emerald 3D dome.
 * - Press: Authentic physical downward travel into the machined brass bezel well.
 */
export function AutoDealButton({
  autoDeal,
  onToggle,
  size = 'md',
  className,
}: AutoDealButtonProps) {
  const isSmall = size === 'sm';

  return (
    <div
      className={cn(
        'relative rounded-full p-[2.5px] shrink-0 flex items-center justify-center transition-colors duration-200',
        isSmall
          ? 'w-[40px] h-[40px] sm:w-[44px] sm:h-[44px]'
          : 'w-[44px] h-[44px] sm:w-[48px] sm:h-[48px]',
        autoDeal
          ? 'bg-gradient-to-b from-[#6ee7b7]/80 via-[#059669]/85 to-[#064e3b] shadow-[0_3px_10px_rgba(4,120,87,0.4)]'
          : 'bg-gradient-to-b from-[#f0d89e]/85 via-[#b58a3a]/90 to-[#5c4114] shadow-[0_3px_10px_rgba(0,0,0,0.55)]',
        className
      )}
    >
      {/* Machined recessed metallic well so the 3D cap visibly rises and depresses */}
      <div className="relative z-10 w-full h-full rounded-full bg-[#131b2c] p-[2px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.85)] flex items-center justify-center">
        <button
          type="button"
          role="switch"
          aria-checked={autoDeal}
          aria-label={
            autoDeal
              ? 'Auto Deal On — Click to turn off'
              : 'Auto Deal Off — Click to turn on'
          }
          title={
            autoDeal
              ? 'Auto Deal: ON (Click to turn off)'
              : 'Auto Deal: OFF (Press to enable)'
          }
          onPointerDown={(e) => {
            if (e.button === 0) soundManager.playPress();
          }}
          onClick={() => {
            soundManager.playClick();
            onToggle();
          }}
          className={cn(
            'group relative w-full h-full rounded-full overflow-hidden flex flex-col items-center justify-center select-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5df9d] transition-all duration-150 ease-out',
            autoDeal
              ? /* Active ON: Steady luxury casino emerald 3D cap, slightly latched in */
                'translate-y-[1px] active:translate-y-[3px] bg-[radial-gradient(circle_at_35%_24%,#6ee7b7_0%,#10b981_48%,#047857_100%)] border border-emerald-200/80 text-white shadow-[0_2px_0_#064e3b,0_3px_8px_rgba(0,0,0,0.5),inset_0_1.5px_2px_rgba(255,255,255,0.55),inset_0_-2px_3px_rgba(6,78,59,0.55)] active:shadow-[0_0px_0_#064e3b,0_1px_3px_rgba(0,0,0,0.5),inset_0_2px_4px_rgba(6,78,59,0.7)]'
              : /* Inactive OFF: Popped-up warm champagne-brass medallion matching table hardware */
                '-translate-y-[2.5px] hover:-translate-y-[3px] active:translate-y-[1.5px] bg-[radial-gradient(circle_at_34%_24%,#fbf3df_0%,#e2c380_52%,#b08434_100%)] border border-[#fff3cf]/85 text-[#1c1306] shadow-[0_4px_0_#6c4c16,0_6px_11px_rgba(0,0,0,0.55),inset_0_1.5px_2px_rgba(255,255,255,0.72),inset_0_-2px_3px_rgba(108,76,22,0.45)] active:shadow-[0_1px_0_#6c4c16,0_2px_5px_rgba(0,0,0,0.55),inset_0_2px_4px_rgba(108,76,22,0.55)]'
          )}
        >
          {/* Curved top glass specular highlight for crisp 3D dome volume */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-[2px] left-1/2 -translate-x-1/2 w-[66%] h-[32%] rounded-full bg-gradient-to-b from-white/55 to-transparent"
          />

          {/* Subtle satin metallic glint when popped up (OFF) */}
          {!autoDeal && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 -left-1/2 w-[42%] bg-gradient-to-r from-transparent via-white/55 to-transparent auto-standby-sheen"
            />
          )}

          <RefreshCw
            className={cn(
              'relative z-10 transition-transform duration-300',
              isSmall ? 'w-2.5 h-2.5 sm:w-3 sm:h-3' : 'w-3 h-3 sm:w-3.5 sm:h-3.5',
              autoDeal
                ? 'text-white drop-shadow-[0_1px_1px_rgba(6,78,59,0.85)] animate-[spin_6s_linear_infinite]'
                : 'text-[#241807] group-hover:rotate-45'
            )}
          />
          <span
            className={cn(
              'relative z-10 font-black uppercase tracking-[0.06em] leading-none mt-[1px]',
              isSmall ? 'text-[7.5px] sm:text-[8px]' : 'text-[8px] sm:text-[8.5px]',
              autoDeal
                ? 'text-white drop-shadow-[0_1px_1px_rgba(6,78,59,0.9)]'
                : 'text-[#1c1306]'
            )}
          >
            Auto
          </span>
        </button>
      </div>
    </div>
  );
}
