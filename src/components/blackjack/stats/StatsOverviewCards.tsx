import React from 'react';
import { cn } from '@/lib/utils';
import type { CareerStats } from './statsCalc';

interface StatsOverviewCardsProps {
  activeTab: 'all' | 'regular' | 'tournament';
  stats: CareerStats;
}

export const StatsOverviewCards: React.FC<StatsOverviewCardsProps> = ({ activeTab, stats }) => {
  if (activeTab === 'all') {
    return (
      <div className="grid grid-cols-2 gap-2.5">
        <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5">
          <div className="text-[10px] text-slate-400 uppercase tracking-wider">Total Hands</div>
          <div className="text-xl font-mono font-bold text-white mt-1 tabular-nums">
            {stats.totalRounds}
          </div>
          <div className="text-[10px] text-emerald-400 font-mono mt-0.5 tabular-nums">
            {stats.totalWins} won ({stats.overallWinRate}%)
          </div>
        </div>

        <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5">
          <div className="text-[10px] text-slate-400 uppercase tracking-wider">Total Net Won</div>
          <div
            className={cn(
              'text-xl font-mono font-bold mt-1 tabular-nums',
              stats.totalNet >= 0 ? 'text-emerald-400' : 'text-rose-400'
            )}
          >
            {stats.totalNet >= 0 ? '+' : ''}
            {stats.totalNet.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-400 font-mono mt-0.5">Game Coins</div>
        </div>

        <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5">
          <div className="text-[10px] text-slate-400 uppercase tracking-wider">Win Rate</div>
          <div className="text-xl font-mono font-bold text-[#f0d89e] mt-1 tabular-nums">
            {stats.overallWinRate}%
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">All Hold&apos;em Hands</div>
        </div>

        <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5">
          <div className="text-[10px] text-slate-400 uppercase tracking-wider">Best Single Pot</div>
          <div className="text-xl font-mono font-bold text-emerald-400 mt-1 tabular-nums">
            +{stats.bestSingleWin.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Highest Hand Net</div>
        </div>
      </div>
    );
  }

  if (activeTab === 'regular') {
    return (
      <div className="grid grid-cols-2 gap-2.5">
        <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5">
          <div className="text-[10px] text-slate-400 uppercase tracking-wider">Cash Ring Hands</div>
          <div className="text-xl font-mono font-bold text-white mt-1 tabular-nums">
            {stats.regular.rounds}
          </div>
          <div className="text-[10px] text-emerald-400 font-mono mt-0.5 tabular-nums">
            {stats.regular.wins} won ({stats.regular.winRate}%)
          </div>
        </div>

        <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5">
          <div className="text-[10px] text-slate-400 uppercase tracking-wider">Cash Ring Net</div>
          <div
            className={cn(
              'text-xl font-mono font-bold mt-1 tabular-nums',
              stats.regular.net >= 0 ? 'text-emerald-400' : 'text-rose-400'
            )}
          >
            {stats.regular.net >= 0 ? '+' : ''}
            {stats.regular.net.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Game Coins</div>
        </div>

        <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5">
          <div className="text-[10px] text-slate-400 uppercase tracking-wider">Win Rate</div>
          <div className="text-xl font-mono font-bold text-[#f0d89e] mt-1 tabular-nums">
            {stats.regular.winRate}%
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Ring Table Rate</div>
        </div>

        <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5">
          <div className="text-[10px] text-slate-400 uppercase tracking-wider">Best Pot Net</div>
          <div className="text-xl font-mono font-bold text-emerald-400 mt-1 tabular-nums">
            +{stats.bestSingleWin.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Top Cash Hand</div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2.5">
      <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5">
        <div className="text-[10px] text-slate-400 uppercase tracking-wider">
          Tournaments Entered
        </div>
        <div className="text-xl font-mono font-bold text-white mt-1 tabular-nums">
          {stats.tournament.entered}
        </div>
        <div className="text-[10px] text-amber-300 font-mono mt-0.5 tabular-nums">
          {stats.tournament.topFinishes} Top Finishes
        </div>
      </div>

      <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5">
        <div className="text-[10px] text-slate-400 uppercase tracking-wider">Tournament Net</div>
        <div
          className={cn(
            'text-xl font-mono font-bold mt-1 tabular-nums',
            stats.tournament.net >= 0 ? 'text-emerald-400' : 'text-rose-400'
          )}
        >
          {stats.tournament.net >= 0 ? '+' : ''}
          {stats.tournament.net.toLocaleString()}
        </div>
        <div className="text-[10px] text-slate-400 mt-0.5">Prizes &amp; Payouts</div>
      </div>

      <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5">
        <div className="text-[10px] text-slate-400 uppercase tracking-wider">Hands Played</div>
        <div className="text-xl font-mono font-bold text-[#f0d89e] mt-1 tabular-nums">
          {stats.tournament.rounds}
        </div>
        <div className="text-[10px] text-emerald-400 font-mono mt-0.5 tabular-nums">
          {stats.tournament.wins} pots won
        </div>
      </div>

      <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5">
        <div className="text-[10px] text-slate-400 uppercase tracking-wider">
          Tournament Win Rate
        </div>
        <div className="text-xl font-mono font-bold text-amber-400 mt-1 tabular-nums">
          {stats.tournament.winRate}%
        </div>
        <div className="text-[10px] text-slate-400 mt-0.5">Per-hand win rate</div>
      </div>
    </div>
  );
};
