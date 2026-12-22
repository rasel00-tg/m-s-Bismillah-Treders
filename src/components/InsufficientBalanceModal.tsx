import { AlertTriangle } from 'lucide-react';
import type { InsufficientBalanceInfo, NumeralMode } from '../types/ledger';
import { formatMoney } from '../utils/format';

interface InsufficientBalanceModalProps {
  info: InsufficientBalanceInfo;
  numeralMode: NumeralMode;
  onClose: () => void;
}

export function InsufficientBalanceModal({
  info,
  numeralMode,
  onClose,
}: InsufficientBalanceModalProps) {
  return (
    <div
      className="fixed inset-0 z-60 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="insufficient-balance-title"
      data-testid="insufficient-balance-modal"
    >
      <div className="w-full max-w-[95vw] sm:max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-2xl border-2 border-red-300 shadow-2xl">
        <div className="px-5 py-5 bg-linear-to-r from-red-600 via-orange-600 to-amber-500 text-white flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-6 h-6 text-white" />
          </div>
          <div className="min-w-0">
            <h2
              id="insufficient-balance-title"
              className="text-base sm:text-lg font-bold leading-snug"
            >
              ব্যালেন্স নেই! অনুগ্রহ করে ব্যালেন্স যোগ করুন।
            </h2>
            <p className="text-xs text-red-50 mt-1">
              পর্যাপ্ত ব্যালেন্স না থাকায় লেনদেনটি সম্পন্ন করা যায়নি।
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl bg-red-50/70 border border-red-200 p-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-600">অ্যাকাউন্ট / মাধ্যম:</span>
              <span className="font-bold text-slate-900 text-right break-words">
                {info.sourceName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-red-200/70 pt-2">
              <span className="text-slate-600">বর্তমান ব্যালেন্স:</span>
              <span className="font-mono font-bold text-red-700">
                {formatMoney(info.currentBalance, numeralMode)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-red-200/70 pt-2">
              <span className="text-slate-600">প্রয়োজনীয় টাকা:</span>
              <span className="font-mono font-bold text-slate-900">
                {formatMoney(info.requiredAmount, numeralMode)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="w-full h-11 bg-linear-to-r from-red-600 to-orange-600 hover:from-red-700 hover:to-orange-700 text-white text-sm font-bold rounded-xl shadow-xs cursor-pointer transition-all"
          >
            ঠিক আছে
          </button>
        </div>
      </div>
    </div>
  );
}
