import React from 'react';
import { LogOut, Volume2, VolumeX } from 'lucide-react';
import { useUIStore, selectFourColorDeck } from '@/store/uiStore';
import { cn } from '@/lib/utils';

export function HeaderUI({
  onLeave,
  isMuted,
  setIsMuted,
  hideLeaveButton,
  centerContent,
}: {
  onLeave: () => void;
  isMuted?: boolean;
  setIsMuted?: (val: boolean) => void;
  onOpenTable?: () => void;
  onToggleSidebar?: () => void;
  hideLeaveButton?: boolean;
  centerContent?: React.ReactNode;
}) {
  const fourColorDeck = useUIStore(selectFourColorDeck);
  const setFourColorDeck = useUIStore((s) => s.setFourColorDeck);

  return (
    <div className="w-full h-[52px] sm:h-[60px] bg-[#0a1020]/95 backdrop-blur-md shadow-lg flex items-center justify-center z-50 shrink-0 border-b border-[#d8b36a]/20 top-0 sticky">
      <div className="w-full max-w-[1024px] h-full px-4 flex items-center justify-between relative gap-2">
        <div className="flex items-center gap-2 relative z-10 w-10 sm:flex-1 shrink-0">
          {!hideLeaveButton && (
            <button
              type="button"
              onClick={onLeave}
              className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-[#f0d89e] rounded-xl transition-colors hover:bg-white/5 cursor-pointer"
              title="Return to Lobby"
            >
              <LogOut className="w-5 h-5 scale-x-[-1]" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-3 justify-center z-0 flex-1 min-w-0 px-2">
          <h1
            onClick={onLeave}
            className="text-sm sm:text-lg font-extrabold text-[#f5e6c8] tracking-[0.14em] whitespace-nowrap cursor-pointer hover:text-[#d8b36a] transition-colors truncate"
            title="Back to Royal Hold'em Lobby"
          >
            ROYAL HOLD&apos;EM
          </h1>
          {centerContent && (
            <div className="scale-90 sm:scale-100 origin-center flex shrink-0">
              {centerContent}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5 relative z-10 sm:flex-1 shrink-0 justify-end">
          <button
            type="button"
            onClick={() => setFourColorDeck(!fourColorDeck)}
            className={cn(
              'h-9 px-2.5 rounded-xl border text-[11px] font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1',
              fourColorDeck
                ? 'bg-[#111c36] border-[#d8b36a]/55 text-[#f0d89e]'
                : 'bg-white/[0.03] border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.08]'
            )}
            title={
              fourColorDeck
                ? '4-Color Championship Deck Active (Click for Classic 2-Color)'
                : 'Classic 2-Color Deck (Click for 4-Color Championship Deck)'
            }
          >
            <span className="text-[11px] leading-none flex items-center gap-0.5">
              <span className="text-slate-100">♠</span>
              <span className="text-rose-400">♥</span>
              <span className={fourColorDeck ? 'text-sky-400' : 'text-rose-400'}>♦</span>
              <span className={fourColorDeck ? 'text-emerald-400' : 'text-slate-100'}>♣</span>
            </span>
            <span className="hidden sm:inline">{fourColorDeck ? '4-Color' : '2-Color'}</span>
          </button>

          {setIsMuted && (
            <button
              type="button"
              onClick={() => setIsMuted(!isMuted)}
              className="w-10 h-10 flex items-center justify-center text-slate-400 hover:text-[#f0d89e] transition-colors rounded-xl hover:bg-white/5 cursor-pointer"
              title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
