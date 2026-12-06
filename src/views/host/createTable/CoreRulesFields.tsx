import React from 'react';
import { Copy } from 'lucide-react';
import type { TableSettings } from '@/store/gameStore';
import { systemConfig } from '@/config/systemConfig';
import { Input } from '@/components/ui/Input';

interface CoreRulesFieldsProps {
  settings: TableSettings;
  hasAttemptedSubmit: boolean;
  mockTableId: string;
  onChange: (next: TableSettings) => void;
}

export function CoreRulesFields({
  settings,
  hasAttemptedSubmit,
  mockTableId,
  onChange,
}: CoreRulesFieldsProps) {
  return (
    <div className="flex flex-col md:flex-row gap-6">
      <div className="flex-1 space-y-4">
        <div>
          <label className="text-xs font-semibold uppercase tracking-wider text-white/50 mb-2 block">
            Table Name <span className="text-rose-400">*</span>
          </label>
          <Input
            type="text"
            value={settings.name || ''}
            onChange={(e) => onChange({ ...settings, name: e.target.value })}
            maxLength={30}
            placeholder="Limit to 30 characters"
            className={`h-10 bg-white/5 text-white ${
              hasAttemptedSubmit && !settings.name
                ? 'border-red-500 ring-1 ring-red-500'
                : 'border-white/10 focus:border-[#126b6f]'
            }`}
          />
        </div>

        {settings.mode !== 'tournament' && (
          <>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-white/50 mb-2 block">
                  Min Bet
                </label>
                <Input
                  type="text"
                  value={
                    settings.minBet === ('' as any)
                      ? ''
                      : (settings.minBet || 0).toLocaleString()
                  }
                  onChange={(e) => {
                    const valStr = e.target.value.replace(/,/g, '');
                    if (valStr === '') onChange({ ...settings, minBet: '' as any });
                    else {
                      const val = parseInt(valStr, 10);
                      if (!isNaN(val)) {
                        onChange({ ...settings, minBet: val, maxBet: val * 5, minBuyIn: val * 5 });
                      }
                    }
                  }}
                  className="h-10 bg-white/5 text-white border-white/10 focus:border-[#126b6f]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-white/50 mb-2 block">
                  Max Bet
                </label>
                <Input
                  type="text"
                  value={
                    settings.maxBet === ('' as any)
                      ? ''
                      : (settings.maxBet || 0).toLocaleString()
                  }
                  onChange={(e) => {
                    const valStr = e.target.value.replace(/,/g, '');
                    if (valStr === '') onChange({ ...settings, maxBet: '' as any });
                    else {
                      const val = parseInt(valStr, 10);
                      if (!isNaN(val)) onChange({ ...settings, maxBet: val });
                    }
                  }}
                  className="h-10 bg-white/5 text-white border-white/10 focus:border-[#126b6f]"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-white/50 mb-2 block">
                Min Buy-In To Sit
              </label>
              <Input
                type="text"
                value={
                  settings.minBuyIn === ('' as any)
                    ? ''
                    : (settings.minBuyIn || settings.minBet * 5).toLocaleString()
                }
                onChange={(e) => {
                  const valStr = e.target.value.replace(/,/g, '');
                  if (valStr === '') onChange({ ...settings, minBuyIn: '' as any });
                  else {
                    const val = parseInt(valStr, 10);
                    if (!isNaN(val)) onChange({ ...settings, minBuyIn: val });
                  }
                }}
                className="h-10 bg-white/5 text-white border-white/10 focus:border-[#126b6f]"
              />
            </div>
          </>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-white/50 mb-2 block">
              Max Seats ({settings.mode === 'tournament' ? '3-15' : '1-7'})
            </label>
            <select
              value={settings.maxSeats.toString()}
              onChange={(e) => {
                const minAllowed = settings.mode === 'tournament' ? 3 : 1;
                const maxAllowed = settings.mode === 'tournament' ? 15 : 7;
                const newSeats = Math.min(
                  maxAllowed,
                  Math.max(minAllowed, parseInt(e.target.value, 10) || minAllowed)
                );
                const next = { ...settings, maxSeats: newSeats };
                if (settings.mode === 'tournament' && next.tournament) {
                  const t = { ...next.tournament };
                  if (t.minSeats && t.minSeats > newSeats) t.minSeats = newSeats;
                  t.targetSurvivors = Math.max(
                    1,
                    Math.min(t.targetSurvivors || 1, (t.minSeats || 3) - 1)
                  );
                  next.tournament = t;
                }
                onChange(next);
              }}
              className="w-full h-10 rounded-xl border border-white/10 bg-[#1a1b23] px-3 py-2 text-sm text-white focus:outline-none focus:border-[#126b6f]"
            >
              {(settings.mode === 'tournament'
                ? [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
                : [1, 2, 3, 4, 5, 6, 7]
              ).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-white/50 mb-2 block">
              Action Time
            </label>
            <select
              value={settings.actionTimeLimit.toString()}
              onChange={(e) =>
                onChange({ ...settings, actionTimeLimit: parseInt(e.target.value, 10) })
              }
              className="w-full h-10 rounded-xl border border-white/10 bg-[#1a1b23] px-3 py-2 text-sm text-white focus:outline-none focus:border-[#126b6f]"
            >
              <option value={systemConfig.actionTimeLimit.fast}>
                Fast ({systemConfig.actionTimeLimit.fast}s)
              </option>
              <option value={systemConfig.actionTimeLimit.normal}>
                Normal ({systemConfig.actionTimeLimit.normal}s)
              </option>
              <option value={systemConfig.actionTimeLimit.slow}>
                Slow ({systemConfig.actionTimeLimit.slow}s)
              </option>
            </select>
          </div>
        </div>
      </div>

      <div className="hidden md:block w-px bg-white/10" />

      <div className="flex-1 space-y-4">
        <div>
          <label className="text-xs font-semibold uppercase tracking-wider text-white/50 mb-2 block">
            Description
          </label>
          <Input
            type="text"
            value={settings.description || ''}
            onChange={(e) => onChange({ ...settings, description: e.target.value })}
            maxLength={50}
            placeholder="Up to 50 chars..."
            className="h-10 bg-white/5 border-white/10 text-white focus:border-[#126b6f]"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <label className="flex h-10 w-full items-center justify-between px-3 rounded-xl border border-white/10 bg-white/5 cursor-pointer">
            <span className="text-xs font-medium text-white">
              {settings.isPublic ? 'Public' : 'Private'}
            </span>
            <input
              type="checkbox"
              checked={settings.isPublic}
              onChange={(e) => onChange({ ...settings, isPublic: e.target.checked })}
              className="accent-[#126b6f]"
            />
          </label>
          <label className="flex h-10 w-full items-center justify-between px-3 rounded-xl border border-white/10 bg-white/5 cursor-pointer">
            <span className="text-xs font-medium text-white">Secret Bets</span>
            <input
              type="checkbox"
              checked={settings.secretBets}
              onChange={(e) => onChange({ ...settings, secretBets: e.target.checked })}
              className="accent-[#126b6f]"
            />
          </label>
        </div>

        <div className="flex items-center justify-between p-3 rounded-xl border border-white/10 bg-white/5">
          <div className="flex flex-col flex-1 min-w-0 pr-2">
            <span className="text-xs font-semibold text-white/50 mb-1">Invite Link</span>
            <span className="text-sm font-mono text-white truncate">{`/t/${mockTableId}`}</span>
          </div>
          <Copy className="w-4 h-4 text-white/50 shrink-0" />
        </div>
      </div>
    </div>
  );
}
