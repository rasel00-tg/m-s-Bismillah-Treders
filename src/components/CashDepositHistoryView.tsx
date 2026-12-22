import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { CashDepositRecord, NumeralMode } from '../types/ledger';
import {
  formatCount,
  formatDateLabel,
  formatMoney,
  formatTimeLabel,
} from '../utils/format';
import { CashDepositHistoryColorIcon, ProviderColorIcon } from './ColorIcons';

interface CashDepositHistoryViewProps {
  cashDeposits: CashDepositRecord[];
  numeralMode: NumeralMode;
  onOpenDeposit?: () => void;
  embedded?: boolean;
}

export function CashDepositHistoryView({
  cashDeposits,
  numeralMode,
  onOpenDeposit,
  embedded = false,
}: CashDepositHistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cashDeposits.filter((dep) => {
      const d = dep.dateStr || dep.date;
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      if (!q) return true;
      return (
        (dep.sourceName ?? '').toLowerCase().includes(q) ||
        (dep.note ?? '').toLowerCase().includes(q) ||
        String(dep.amount).includes(q)
      );
    });
  }, [cashDeposits, searchQuery, startDate, endDate]);

  const totalDeposited = useMemo(
    () => filtered.reduce((sum, dep) => sum + (Number.isFinite(dep.amount) ? dep.amount : 0), 0),
    [filtered]
  );

  return (
    <div className="w-full max-w-full min-w-0 space-y-2.5 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-3">
          <CashDepositHistoryColorIcon className={embedded ? 'w-8 h-8 sm:w-10 sm:h-10 shrink-0' : 'w-8 h-8 sm:w-11 sm:h-11 shrink-0'} />
          <div>
            {embedded ? (
              <h2 className="text-base sm:text-xl font-bold text-slate-900">ক্যাশ জমা হিস্ট্রি</h2>
            ) : (
              <h1 className="text-lg sm:text-2xl font-bold text-slate-900">ক্যাশ জমা হিস্ট্রি</h1>
            )}
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
              তারিখ অনুযায়ী সকল নগদ ক্যাশ জমার অপরিবর্তনীয় রেকর্ড
            </p>
          </div>
        </div>
        {!embedded && onOpenDeposit && (
          <button
            type="button"
            onClick={onOpenDeposit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl cursor-pointer self-start"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>ক্যাশ জমা করুন</span>
          </button>
        )}
      </div>

      {/* Total Summary Strip */}
      <div className="grid grid-cols-2 gap-2 sm:gap-4">
        <div className="h-full flex flex-col justify-between min-w-0 rounded-xl sm:rounded-2xl p-2.5 sm:p-5 bg-linear-to-br from-cyan-500 to-teal-700 text-white shadow-sm">
          <p className="text-[11px] sm:text-xs font-medium text-cyan-50">মোট জমাকৃত ক্যাশ</p>
          <p className="text-sm sm:text-2xl font-bold font-mono tabular-nums mt-0.5 sm:mt-1 truncate whitespace-nowrap">
            {formatMoney(totalDeposited, numeralMode)}
          </p>
        </div>
        <div className="h-full flex flex-col justify-between min-w-0 rounded-xl sm:rounded-2xl p-2.5 sm:p-5 bg-linear-to-br from-emerald-500 to-green-700 text-white shadow-sm">
          <p className="text-[11px] sm:text-xs font-medium text-emerald-50">মোট জমার সংখ্যা</p>
          <p className="text-sm sm:text-2xl font-bold font-mono tabular-nums mt-0.5 sm:mt-1 truncate whitespace-nowrap">
            {formatCount(filtered.length, numeralMode)} টি
          </p>
        </div>
      </div>

      {/* Search & Date Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl sm:rounded-2xl p-2.5 sm:p-4 shadow-xs space-y-2 sm:space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
          <div className="relative">
            <label htmlFor="cdep-search" className="sr-only">
              উৎস বা নোট দিয়ে সার্চ করুন
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="cdep-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="জমাকারীর নাম, উৎস বা নোট লিখুন..."
              className="w-full h-10 pl-10 pr-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-cyan-600"
            />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="cdep-start" className="text-xs text-slate-600 shrink-0">
              শুরু:
            </label>
            <input
              id="cdep-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full h-10 px-2.5 border border-slate-200 rounded-xl font-mono text-xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="cdep-end" className="text-xs text-slate-600 shrink-0">
              শেষ:
            </label>
            <input
              id="cdep-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full h-10 px-2.5 border border-slate-200 rounded-xl font-mono text-xs"
            />
          </div>
        </div>
        {(searchQuery || startDate || endDate) && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStartDate('');
                setEndDate('');
              }}
              className="text-xs font-bold text-cyan-700 hover:text-cyan-800 cursor-pointer"
            >
              ফিল্টার রিসেট করুন
            </button>
          </div>
        )}
      </div>

      {/* Read-Only Deposit History List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-slate-100 bg-cyan-50/50 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">ক্যাশ জমার তালিকা</h2>
          <span className="text-xs font-medium text-slate-500">
            মোট {formatCount(filtered.length, numeralMode)} টি রেকর্ড
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            কোনো ক্যাশ জমার রেকর্ড পাওয়া যায়নি।
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((dep) => (
              <div
                key={dep.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <ProviderColorIcon provider="cash" className="w-9 h-9 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-sm sm:text-base text-slate-900 break-words">
                        {dep.sourceName || 'নগদ ক্যাশ জমা'}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        ক্যাশ জমা
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        নগদ ক্যাশ
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>
                        আগের ক্যাশ:{' '}
                        <strong className="font-mono text-slate-800">
                          {formatMoney(dep.previousCashBalance, numeralMode)}
                        </strong>
                      </span>
                      <span>→</span>
                      <span>
                        জমার পর:{' '}
                        <strong className="font-mono text-emerald-700">
                          {formatMoney(dep.newCashBalance, numeralMode)}
                        </strong>
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span>
                        {formatDateLabel(dep.dateStr || dep.date, numeralMode)} ·{' '}
                        {formatTimeLabel(dep.timestamp, numeralMode)}
                      </span>
                      {dep.note && <span className="break-words">· {dep.note}</span>}
                    </p>
                  </div>
                </div>
                <span className="font-mono font-bold text-base text-emerald-700 shrink-0 self-end sm:self-center">
                  +{formatMoney(dep.amount, numeralMode)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
