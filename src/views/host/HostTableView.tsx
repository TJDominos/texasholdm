import React, { useEffect, useRef, useState } from 'react';
import {
  useGameStore,
  type TableSettings,
  type TournamentSettings,
} from '@/store/gameStore';
import { systemConfig } from '@/config/systemConfig';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Play,
  Settings as SettingsIcon,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { HeaderUI } from '@/components/blackjack/HeaderUI';
import { CoreRulesFields } from './createTable/CoreRulesFields';
import { TournamentSettingsPanel } from './createTable/TournamentSettingsPanel';
import { LiquiditySection } from './createTable/LiquiditySection';

const DEFAULT_TOURNAMENT: TournamentSettings = {
  ticketPrice: 100,
  startingChips: 1000,
  hostFeePct: 3,
  platformFeePct: 2,
  minBetChips: 50,
  isForcedAnte: true,
  isScheduledEscalation: false,
  antePct: 1,
  escalationRounds: 2,
  isSurvivorCap: true,
  targetSurvivors: 2,
  isHardCapRounds: false,
  maxRounds: 30,
  prizeDistribution: 'survivorPaytable',
  minSeats: 3,
  autoCloseAndRefundTimeHours: 1,
};

export function HostTableView({
  onNavigate,
  onToggleSidebar,
  editTableId,
}: {
  onNavigate: (
    view: 'lobby' | 'table' | 'dashboard' | 'manage_tables',
    editId?: string
  ) => void;
  onToggleSidebar?: () => void;
  editTableId?: string | null;
}) {
  const { currentUser, createTable, tables, updateTableSettings } = useGameStore();
  const editingTable = editTableId ? tables[editTableId] : null;

  const [expandedSection, setExpandedSection] = useState<'liquidity' | 'settings' | null>(
    'settings'
  );
  const [depositAmount, setDepositAmount] = useState('150');
  const [mockTableId] = useState(() => Math.random().toString(36).substring(2, 8));
  const [isMuted, setIsMuted] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isHosting, setIsHosting] = useState(false);
  const [hostError, setHostError] = useState<string | null>(null);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);

  const [settings, setSettings] = useState<TableSettings>(
    editingTable?.settings
      ? {
          ...editingTable.settings,
          name: editingTable.name || editingTable.settings.name || '',
          description: editingTable.description || editingTable.settings.description || '',
          mode: editingTable.settings.mode || 'regular',
          tournament: editingTable.settings.tournament || DEFAULT_TOURNAMENT,
        }
      : {
          name: '',
          description: '',
          minBet: 10,
          maxBet: 50,
          minBuyIn: 50,
          secretBets: true,
          actionTimeLimit: systemConfig.actionTimeLimit.normal,
          isPublic: true,
          maxSeats: 3,
          winningRule: 'standard',
          order: 'seat',
          mode: 'regular',
          tournament: DEFAULT_TOURNAMENT,
        }
  );

  const minLiquidity = settings.maxBet * settings.maxSeats;
  const prevMinLiquidity = useRef(minLiquidity);
  useEffect(() => {
    if (prevMinLiquidity.current !== minLiquidity) {
      setDepositAmount(minLiquidity.toString());
      prevMinLiquidity.current = minLiquidity;
    }
  }, [minLiquidity]);

  const handleSubmit = async () => {
    setHasAttemptedSubmit(true);
    setHostError(null);
    const resolvedName = (settings.name || '').trim() || `${currentUser?.name || 'Creator'}'s Table`;
    const nextSettings: TableSettings = { ...settings, name: resolvedName };
    if (!settings.name?.trim()) setSettings(nextSettings);

    if (
      nextSettings.mode !== 'tournament' &&
      (!nextSettings.minBet || !nextSettings.maxBet || nextSettings.maxBet < nextSettings.minBet)
    ) {
      setExpandedSection('settings');
      setHostError('Max bet must be greater than or equal to min bet.');
      return;
    }
    if (nextSettings.mode === 'tournament') {
      if (
        nextSettings.tournament?.startingChips === ('' as any) ||
        (nextSettings.tournament?.startingChips ?? 0) < 100
      ) {
        setExpandedSection('settings');
        setHostError('Tournament starting allowance must be at least 100.');
        return;
      }
      if (nextSettings.tournament?.hostFeePct === ('' as any)) {
        setExpandedSection('settings');
        setHostError('Please enter a valid host fee percentage.');
        return;
      }
    }

    setIsHosting(true);
    try {
      if (editingTable) {
        await updateTableSettings(editingTable.id, nextSettings);
        onNavigate('manage_tables');
      } else {
        const newTableId = await createTable(
          nextSettings,
          nextSettings.mode === 'tournament' ? 0 : minLiquidity
        );
        if (!newTableId) throw new Error('Failed to create custom table.');
        onNavigate('table', newTableId);
      }
    } catch (err: any) {
      setHostError(err?.message || 'Failed to create custom table. Please try again.');
    } finally {
      setIsHosting(false);
    }
  };

  if (!currentUser) return null;

  return (
    <div className="absolute inset-0 flex flex-col bg-transparent font-sans overflow-hidden">
      <HeaderUI
        onLeave={() => onNavigate('table')}
        isMuted={isMuted}
        setIsMuted={setIsMuted}
        onToggleSidebar={() => onToggleSidebar && onToggleSidebar()}
      />

      <div className="flex-1 w-full overflow-y-auto overflow-x-hidden flex flex-col items-center [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
        <div className="w-full max-w-[1024px] flex flex-col items-center gap-2 z-40 px-4 pt-3 pb-1 relative pointer-events-none">
          <div className="flex flex-row items-center justify-center gap-2 sm:gap-4 pointer-events-auto w-full max-w-[420px] mx-auto">
            <div className="bg-[#1e2025]/90 backdrop-blur-sm border border-white/10 rounded-full px-3 sm:px-6 shadow-2xl flex items-center justify-center flex-1 h-[36px] min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider truncate">
                <span className="text-white/40 uppercase">Balance</span>
                <div className="w-3.5 h-3.5 rounded-full bg-[#ffc53d] border-[2px] border-[#eaaa08] shadow-[0_0_4px_rgba(255,197,61,0.4)] relative overflow-hidden shrink-0">
                  <div className="absolute top-0 right-0 w-1.5 h-1.5 bg-white/40 rounded-full blur-[1px]" />
                </div>
                <span className="text-[#32d5a4] text-sm font-mono truncate">
                  {currentUser.balance.toLocaleString('en-US', {
                    minimumFractionDigits: currentUser.balance % 1 !== 0 ? 2 : 0,
                    maximumFractionDigits: 2,
                  })}
                </span>
              </div>
            </div>
            <button
              onClick={() => onNavigate('table')}
              className="flex text-[10px] sm:text-xs font-bold uppercase tracking-wider text-white px-3 sm:px-4 py-2 sm:py-2.5 rounded-full bg-[#126b6f] hover:bg-[#0d4f52] items-center gap-1 shadow-lg transition-transform hover:scale-105 active:scale-95 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" /> Back to Table
            </button>
          </div>
        </div>

        <div className="w-full max-w-[1024px] flex flex-col min-h-[500px] px-4 sm:px-6 py-4 gap-3 mx-auto z-10 pointer-events-auto bg-[#0c1324] sm:rounded-[32px] mb-[48px] pb-12 border border-x-0 border-[#d8b36a]/15 sm:border-x shadow-2xl shrink-0">
          <div className="flex flex-col items-center gap-2 py-4 text-center px-4">
            <p className="text-white/65 text-sm w-full leading-relaxed">
              Create private tables for friends or public high-roller Texas Hold&apos;em poker
              rooms, fully backed by on-chain verifiable randomness.
            </p>
          </div>

          <div className="flex bg-black/40 rounded-xl p-1 border border-white/10 w-full md:w-fit self-center">
            <button
              className={`flex-1 px-8 py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all ${
                settings.mode === 'regular' || !settings.mode
                  ? 'bg-[#d8b36a] text-[#060912] shadow-md'
                  : 'text-white/55 hover:text-white'
              }`}
              onClick={() => setSettings({ ...settings, mode: 'regular' })}
            >
              Cash Ring
            </button>
            <button
              className={`flex-1 px-8 py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all ${
                settings.mode === 'tournament'
                  ? 'bg-[#d8b36a] text-[#060912] shadow-md'
                  : 'text-white/55 hover:text-white'
              }`}
              onClick={() => {
                const newMaxSeats = Math.max(3, settings.maxSeats);
                setSettings({
                  ...settings,
                  mode: 'tournament',
                  maxSeats: newMaxSeats,
                  tournament: {
                    ...settings.tournament!,
                    targetSurvivors: Math.max(1, (settings.tournament?.minSeats || 3) - 1),
                  },
                });
              }}
            >
              Tournament
            </button>
          </div>

          <Card className="overflow-hidden bg-white/5 shadow-sm rounded-3xl border border-white/10 p-3">
            <button
              onClick={() =>
                setExpandedSection(expandedSection === 'settings' ? null : 'settings')
              }
              className="w-full flex justify-between items-center hover:bg-white/5 transition-colors rounded-xl"
            >
              <div className="flex items-center gap-2 sm:gap-4 flex-1 overflow-hidden">
                <div
                  className={`p-2 sm:p-3 rounded-full shrink-0 ${
                    expandedSection === 'settings'
                      ? 'bg-[#126b6f] text-white'
                      : 'bg-white/10 shadow-sm text-white/80'
                  }`}
                >
                  <SettingsIcon className="w-4 h-4 sm:w-6 sm:h-6" />
                </div>
                <div className="text-left flex flex-col gap-1 sm:gap-2 truncate">
                  <div className="flex flex-col sm:flex-row gap-1 sm:gap-2 sm:items-center">
                    <div className="flex items-center gap-1.5 font-bold tracking-wider">
                      <span className="text-white/40 uppercase text-[11px] sm:text-[14px]">
                        Table Rules:
                      </span>
                      <span className="text-white text-[13px] sm:text-[16px] truncate">
                        {settings.mode === 'tournament'
                          ? `Entry ${(settings.tournament?.ticketPrice || 0).toLocaleString()} Coins`
                          : `Min ${settings.minBet.toLocaleString()} / Max ${settings.maxBet.toLocaleString()}`}
                      </span>
                    </div>
                    <div className="hidden sm:block w-px h-4 bg-white/10 mx-2" />
                    <div className="flex items-center gap-1.5 font-bold tracking-wider">
                      <span className="text-white/40 uppercase text-[11px] sm:text-[14px]">
                        Seats / Time:
                      </span>
                      <span className="text-white text-[13px] sm:text-[16px] truncate">
                        {settings.maxSeats} Seats / {settings.actionTimeLimit}s
                      </span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 sm:gap-2 shrink-0 ml-2">
                <span className="hidden sm:inline text-[13px] sm:text-[14px] font-bold uppercase tracking-wider text-[#126b6f] shrink-0">
                  Set Table
                </span>
                {expandedSection === 'settings' ? (
                  <ChevronDown className="w-5 h-5 sm:w-6 sm:h-6 text-white/50 shrink-0" />
                ) : (
                  <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6 text-white/50 shrink-0" />
                )}
              </div>
            </button>

            <AnimatePresence>
              {expandedSection === 'settings' && (
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: 'auto' }}
                  exit={{ height: 0 }}
                  className="overflow-hidden bg-black/20 text-white"
                >
                  <div className="p-3 border-t border-white/5 flex flex-col gap-4">
                    <CoreRulesFields
                      settings={settings}
                      hasAttemptedSubmit={hasAttemptedSubmit}
                      mockTableId={mockTableId}
                      onChange={setSettings}
                    />
                    {settings.mode === 'tournament' && (
                      <TournamentSettingsPanel settings={settings} onChange={setSettings} />
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>

          {settings.mode !== 'tournament' && (
            <LiquiditySection
              isExpanded={expandedSection === 'liquidity'}
              minLiquidity={minLiquidity}
              currentLiquidity={editTableId && editingTable ? editingTable.liquidity : 0}
              depositAmount={depositAmount}
              isRefreshing={isRefreshing}
              onToggleExpand={() =>
                setExpandedSection(expandedSection === 'liquidity' ? null : 'liquidity')
              }
              onChangeDeposit={setDepositAmount}
              onAddLiquidity={() => {
                if (editTableId) {
                  useGameStore.getState().depositLiquidity(editTableId, Number(depositAmount));
                }
                setExpandedSection('settings');
              }}
              onRefreshBalance={async () => {
                setIsRefreshing(true);
                await new Promise((r) => setTimeout(r, 500));
                setIsRefreshing(false);
              }}
            />
          )}

          <div className="pt-4 pb-8 flex flex-col gap-3">
            {hostError && (
              <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-sm text-rose-300">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{hostError}</span>
              </div>
            )}
            <Button
              size="lg"
              disabled={isHosting}
              className="w-full h-14 text-sm font-black uppercase tracking-widest bg-gradient-to-b from-[#28a19b] to-[#126b6f] hover:from-[#2ebaba] hover:to-[#178287] border border-[#0d4f52] text-white rounded-full disabled:opacity-50"
              onClick={handleSubmit}
            >
              {isHosting ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" /> Processing...
                </>
              ) : editTableId ? (
                <>
                  <SettingsIcon className="w-5 h-5 mr-2" /> Save Settings
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-5 h-5 mr-2" /> Host Table
                </>
              )}
            </Button>
            {editTableId && (
              <Button
                size="lg"
                variant="outline"
                className="w-full h-14 text-sm font-black uppercase tracking-widest bg-transparent border border-white/20 text-white hover:bg-white/5 rounded-full"
                onClick={() => onNavigate('manage_tables', editTableId || undefined)}
              >
                Cancel
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
