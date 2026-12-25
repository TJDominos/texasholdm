import React from 'react';
import { AlertTriangle, Loader2, Lock, RefreshCw } from 'lucide-react';
import { useGameStore } from '@/store/gameStore';
import { cn } from '@/lib/utils';

export function WalletStatusBanner() {
  const {
    hasReceivedRoomSnapshot,
    walletStatus,
    isWalletLoading,
    walletLoadError,
    walletLoadCode,
    roomStatus,
    isMatchTransitioning,
    loadWallet,
  } = useGameStore();

  if (!hasReceivedRoomSnapshot || walletStatus === 'ready') return null;

  const isInUse = walletStatus === 'in_use' || walletLoadCode === 'WALLET_IN_USE';
  const hasError = !isWalletLoading && Boolean(walletLoadError);
  const canRetry = !isWalletLoading && roomStatus === 'connected' && !isMatchTransitioning;

  const message = isWalletLoading
    ? 'Syncing your wallet…'
    : walletLoadError ||
      (isInUse
        ? 'Your Coins are currently reserved in another room. Finish that game or retry once free.'
        : 'Waiting for your wallet to sync…');

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex shrink-0 flex-wrap items-center justify-center gap-3 border-b px-4 py-2 text-xs sm:text-sm',
        isInUse
          ? 'border-amber-400/35 bg-amber-950/50 text-amber-100'
          : hasError
          ? 'border-rose-400/35 bg-rose-950/45 text-rose-100'
          : 'border-[#d8b36a]/30 bg-[#101c34] text-[#f5e6c8]'
      )}
    >
      <span className="flex items-center gap-2 font-medium">
        {isWalletLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f0d89e] shrink-0" />
        ) : isInUse ? (
          <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
        ) : hasError ? (
          <AlertTriangle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
        ) : (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f0d89e] shrink-0" />
        )}
        <span>{message}</span>
      </span>

      {!isWalletLoading && (
        <button
          type="button"
          onClick={() => void loadWallet(true)}
          disabled={!canRetry}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8b36a]/45 bg-white/5 px-3 py-1 text-xs font-semibold text-[#f5e6c8] hover:bg-white/15 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed transition-colors"
        >
          <RefreshCw className="w-3 h-3" />
          <span>Retry Wallet</span>
        </button>
      )}
    </div>
  );
}
