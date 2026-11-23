import React from 'react';

interface ConfirmAction {
  title?: string;
  message: string | React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel?: () => void;
}

interface ConfirmModalProps {
  action: ConfirmAction;
  onClose: () => void;
}

export function ConfirmModal({ action, onClose }: ConfirmModalProps) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center pointer-events-auto bg-black/70 backdrop-blur-sm px-4">
      <div className="bg-[#0d1424] border border-[#d8b36a]/35 rounded-2xl p-6 flex flex-col items-center shadow-[0_14px_48px_rgba(0,0,0,0.85)] max-w-xs w-full relative">
        <button 
          onClick={onClose}
          className="absolute top-3 right-3 text-slate-400 hover:text-white transition-colors p-1 cursor-pointer"
          aria-label="Close"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>
        <h3 className="text-[#f0d89e] text-lg font-bold mb-4 text-center mt-2">{action.title || 'Confirm Action'}</h3>
        <div className="text-slate-200/85 text-sm mb-6 text-center">{action.message}</div>
        <div className="flex w-full gap-3">
          <button 
            onClick={() => {
              if (action.onCancel) action.onCancel();
              onClose();
            }}
            className="flex-1 py-3 px-2 rounded-xl bg-white/10 text-white text-xs font-bold uppercase tracking-wider hover:bg-white/15 transition-colors cursor-pointer"
          >
            {action.cancelText || 'Cancel'}
          </button>
          <button 
            onClick={() => {
              action.onConfirm();
              onClose();
            }}
            className="flex-1 py-3 px-2 rounded-xl bg-gradient-to-b from-[#f0d89e] to-[#c79d4b] text-[#090d16] text-xs font-bold uppercase tracking-wider hover:from-[#f6e3b4] hover:to-[#d8b36a] transition-colors cursor-pointer"
          >
            {action.confirmText || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
