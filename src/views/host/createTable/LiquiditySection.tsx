import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, ChevronRight, Coins, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface LiquiditySectionProps {
  isExpanded: boolean;
  minLiquidity: number;
  currentLiquidity: number;
  depositAmount: string;
  isRefreshing: boolean;
  onToggleExpand: () => void;
  onChangeDeposit: (val: string) => void;
  onAddLiquidity: () => void;
  onRefreshBalance: () => void;
}

export function LiquiditySection({
  isExpanded,
  minLiquidity,
  currentLiquidity,
  depositAmount,
  isRefreshing,
  onToggleExpand,
  onChangeDeposit,
  onAddLiquidity,
  onRefreshBalance,
}: LiquiditySectionProps) {
  return (
    <Card className="overflow-hidden bg-white/5 shadow-sm rounded-3xl border border-white/10 p-3">
      <button
        onClick={onToggleExpand}
        className="w-full flex justify-between items-center hover:bg-white/5 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2 sm:gap-4 flex-1 overflow-hidden">
          <div
            className={`p-2 sm:p-3 rounded-full shrink-0 ${
              isExpanded ? 'bg-[#126b6f] text-white' : 'bg-white/10 shadow-sm text-white/80'
            }`}
          >
            <Coins className="w-4 h-4 sm:w-6 sm:h-6" />
          </div>
          <div className="text-left flex flex-col gap-1 sm:gap-2 min-w-0 flex-1">
            <div className="flex flex-row flex-wrap gap-x-3 sm:gap-x-4 gap-y-1 items-center">
              <div className="flex items-center gap-1.5 font-bold tracking-wider shrink-0">
                <span className="text-white/40 uppercase text-[11px] sm:text-[14px]">
                  Liquidity Requirement:
                </span>
                <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 rounded-full bg-[#ffc53d] border-[2px] border-[#eaaa08] shadow-[0_0_4px_rgba(255,197,61,0.4)] relative overflow-hidden">
                  <div className="absolute top-0 right-0 w-1.5 h-1.5 sm:w-2 sm:h-2 bg-white/40 rounded-full blur-[1px]" />
                </div>
                <span className="text-white text-[13px] sm:text-[16px] truncate">
                  {minLiquidity.toLocaleString()}
                </span>
              </div>
              <div className="hidden sm:block w-px h-4 bg-white/10" />
              <div className="flex items-center gap-1.5 font-bold tracking-wider shrink-0">
                <span className="text-white/40 uppercase text-[11px] sm:text-[14px]">
                  Liquidity Balance:
                </span>
                <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 rounded-full bg-[#ffc53d] border-[2px] border-[#eaaa08] shadow-[0_0_4px_rgba(255,197,61,0.4)] relative overflow-hidden">
                  <div className="absolute top-0 right-0 w-1.5 h-1.5 sm:w-2 sm:h-2 bg-white/40 rounded-full blur-[1px]" />
                </div>
                <span className="text-[#20a37c] text-[13px] sm:text-[16px] truncate">
                  {currentLiquidity.toLocaleString()}
                </span>
              </div>
            </div>
            <p className="text-[11px] sm:text-[14px] text-white/50 text-left leading-snug mt-0.5 sm:mt-1 whitespace-normal">
              Allocate Game Coins (Gcoin) to fund table liquidity. Returned automatically upon
              closing.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 sm:gap-2 shrink-0 ml-2">
          <span className="hidden sm:inline text-[13px] sm:text-[14px] font-bold uppercase tracking-wider text-[#126b6f] shrink-0">
            Add Liquidity
          </span>
          {isExpanded ? (
            <ChevronDown className="w-5 h-5 sm:w-6 sm:h-6 text-white/50 shrink-0" />
          ) : (
            <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6 text-white/50 shrink-0" />
          )}
        </div>
      </button>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            className="overflow-hidden bg-black/20 text-white"
          >
            <div className="p-0 border-t border-white/5 flex flex-col gap-[16px]">
              <div className="px-3 pt-3 pb-0">
                <div className="bg-[#126b6f]/20 p-4 rounded-xl border border-[#126b6f]/30 text-sm text-[#2ebaba]">
                  <div className="flex items-center gap-2 font-semibold mb-1 text-[#28a19b] justify-between">
                    <span>Liquidity Requirement</span>
                    <div className="flex items-center gap-1.5 font-bold">
                      <div className="w-3.5 h-3.5 rounded-full bg-[#ffc53d] border-[2px] border-[#eaaa08] shadow-[0_0_4px_rgba(255,197,61,0.4)] relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-1.5 h-1.5 bg-white/40 rounded-full blur-[1px]" />
                      </div>
                      <span>{minLiquidity.toLocaleString()}</span>
                    </div>
                  </div>
                  <p>
                    Minimum table liquidity is calculated as:{' '}
                    <span className="font-mono bg-white/10 px-1.5 py-0.5 rounded text-[#2ebaba] border border-[#2ebaba]/20">
                      Max Bet × Seats
                    </span>{' '}
                    (to cover 1 round).
                  </p>
                  <p className="mt-2 text-red-500 text-[11px] sm:text-xs font-semibold uppercase tracking-wider">
                    Note: If liquidity falls below this minimum before a new round starts, the
                    table will be paused until refilled.
                  </p>
                </div>
              </div>
              <div className="space-y-1 px-3 pt-2 pb-3">
                <div className="flex flex-col sm:flex-row gap-2 w-full items-start">
                  <div className="relative flex-[1.5] w-full flex flex-col gap-1.5">
                    <Input
                      type="number"
                      value={depositAmount}
                      onChange={(e) => onChangeDeposit(e.target.value)}
                      min={0}
                      step="any"
                      className="h-10 bg-black/20 sm:bg-white/5 border-white/10 w-full text-white focus:border-[#126b6f] focus:ring-[#126b6f]"
                    />
                    <div className="text-[10px] sm:text-xs text-white/50 pl-1">
                      Allocate{' '}
                      <span className="font-bold text-white/90">
                        {Math.floor(Number(depositAmount || 0)).toLocaleString()}
                      </span>{' '}
                      Gcoin from your Game Coins balance.
                    </div>
                  </div>

                  <Button
                    className="w-full sm:w-auto bg-[#126b6f] hover:bg-[#0d4f52] text-white font-bold uppercase tracking-widest text-xs h-[40px] px-6 shrink-0 shadow-sm"
                    onClick={onAddLiquidity}
                  >
                    Add Gcoin
                  </Button>
                </div>

                <div className="flex justify-between items-center mt-1 px-1">
                  <div className="text-xs text-white/50">
                    Liquidity Balance:{' '}
                    <span className="font-bold text-white/90">{currentLiquidity}</span> Gcoin
                  </div>
                  <button
                    className="flex items-center text-xs font-semibold text-[#2ebaba] hover:text-white transition-colors"
                    disabled={isRefreshing}
                    onClick={onRefreshBalance}
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 mr-1.5 ${isRefreshing ? 'animate-spin' : ''}`}
                    />
                    {isRefreshing ? 'Refreshing...' : 'Refresh Balance'}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}
