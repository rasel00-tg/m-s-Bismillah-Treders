import { useState, type FormEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { CashDepositRecord, NumeralMode } from '../types/ledger';
import { formatMoney, parseFlexibleNumber } from '../utils/format';
import { CashDepositHistoryView } from './CashDepositHistoryView';
import { CashDepositColorIcon, ProviderColorIcon } from './ColorIcons';

interface CashDepositViewProps {
  cashBalance: number;
  todayDepositTotal: number;
  cashDeposits: CashDepositRecord[];
  numeralMode: NumeralMode;
  onDeposit: (params: {
    amount: number;
    sourceName?: string;
    note?: string;
  }) => Promise<unknown>;
}

export function CashDepositView({
  cashBalance,
  todayDepositTotal,
  cashDeposits,
  numeralMode,
  onDeposit,
}: CashDepositViewProps) {
  const [amountStr, setAmountStr] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  const amountVal = parseFlexibleNumber(amountStr);
  const previewNewCash =
    amountVal > 0 ? Math.round((cashBalance + amountVal) * 100) / 100 : cashBalance;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (amountVal <= 0) {
      setError('সঠিক টাকার পরিমাণ লিখুন।');
      return;
    }
    setSaving(true);
    setError('');
    setSuccessMsg('');
    try {
      await onDeposit({
        amount: amountVal,
        sourceName: sourceName.trim() || undefined,
        note: note.trim() || undefined,
      });
      setSuccessMsg(
        `${formatMoney(amountVal, numeralMode)} সফলভাবে নগদ ক্যাশে জমা হয়েছে।`
      );
      setAmountStr('');
      setSourceName('');
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ক্যাশ জমা সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full max-w-none min-w-0 space-y-3 sm:space-y-6">
      <div className="w-full max-w-none min-w-0 space-y-2.5 sm:space-y-5">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <CashDepositColorIcon className="w-8 h-8 sm:w-11 sm:h-11 shrink-0" />
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-bold text-slate-900">ক্যাশ জমা করুন</h1>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
              দোকানের নগদ ক্যাশে সরাসরি নতুন টাকা বা পুঁজি জমা করুন
            </p>
          </div>
        </div>

      {/* Live Cash Status Strip */}
      <div className="grid grid-cols-2 gap-2 sm:gap-4">
        <div className="h-full rounded-xl sm:rounded-2xl p-2.5 sm:p-5 bg-linear-to-br from-emerald-500 to-teal-700 text-white shadow-sm flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-medium text-emerald-50">বর্তমান নগদ ক্যাশ</p>
            <p className="text-sm sm:text-2xl font-bold font-mono tabular-nums mt-0.5 sm:mt-1 truncate whitespace-nowrap">
              {formatMoney(cashBalance, numeralMode)}
            </p>
          </div>
          <ProviderColorIcon provider="cash" className="hidden sm:block w-11 h-11 shrink-0 shadow-xs rounded-xl" />
        </div>
        <div className="h-full rounded-xl sm:rounded-2xl p-2.5 sm:p-5 bg-linear-to-br from-cyan-500 to-sky-700 text-white shadow-sm flex flex-col justify-between min-w-0">
          <p className="text-[11px] sm:text-xs font-medium text-cyan-50">আজকের মোট ক্যাশ জমা</p>
          <p className="text-sm sm:text-2xl font-bold font-mono tabular-nums mt-0.5 sm:mt-1 truncate whitespace-nowrap">
            {formatMoney(todayDepositTotal, numeralMode)}
          </p>
        </div>
      </div>

      {/* Cash Deposit Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white border border-emerald-200 rounded-xl sm:rounded-2xl p-3 sm:p-6 shadow-xs space-y-2.5 sm:space-y-5"
      >
        <div>
          <label
            htmlFor="cash-deposit-amount"
            className="block text-sm font-bold text-slate-800 mb-1.5"
          >
            জমার পরিমাণ (টাকা) *
          </label>
          <input
            id="cash-deposit-amount"
            type="text"
            inputMode="decimal"
            value={amountStr}
            onChange={(e) => {
              setAmountStr(e.target.value);
              if (error) setError('');
              if (successMsg) setSuccessMsg('');
            }}
            placeholder="এখানে টাকার পরিমাণ লিখুন"
            className="w-full h-12 px-4 text-lg font-mono font-bold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="cash-deposit-source"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              জমাকারীর নাম / উৎস (ঐচ্ছিক)
            </label>
            <input
              id="cash-deposit-source"
              type="text"
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
              placeholder="যেমন: মালিকের পুঁজি, ব্যক্তিগত জমা"
              className="w-full h-11 px-3.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div>
            <label
              htmlFor="cash-deposit-note"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              নোট / বিবরণ (ঐচ্ছিক)
            </label>
            <input
              id="cash-deposit-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="যেমন: দোকানের অতিরিক্ত ক্যাশ"
              className="w-full h-11 px-3.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        </div>

        {amountVal > 0 && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-600">জমার আগের ক্যাশ:</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatMoney(cashBalance, numeralMode)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-emerald-700 font-semibold">নতুন জমা (+):</span>
              <span className="font-mono font-bold text-emerald-700">
                +{formatMoney(amountVal, numeralMode)}
              </span>
            </div>
            <div className="flex justify-between border-t border-emerald-200 pt-1.5 text-base font-bold text-emerald-900">
              <span>জমার পর মোট নগদ ক্যাশ:</span>
              <span className="font-mono">
                {formatMoney(previewNewCash, numeralMode)}
              </span>
            </div>
          </div>
        )}

        {error && (
          <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5" role="alert">
            {error}
          </p>
        )}

        {successMsg && (
          <div
            className="flex items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5"
            role="status"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full h-12 bg-linear-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-sm font-bold rounded-xl shadow-sm transition-all cursor-pointer disabled:opacity-50"
        >
          {saving ? 'জমা হচ্ছে...' : 'ক্যাশ জমা করুন'}
        </button>
      </form>
      </div>

      {/* Embedded Read-Only Cash Deposit History */}
      <section
        aria-label="ক্যাশ জমা হিস্ট্রি"
        className="pt-6 border-t border-slate-200/80"
      >
        <CashDepositHistoryView
          cashDeposits={cashDeposits}
          numeralMode={numeralMode}
          embedded
        />
      </section>
    </div>
  );
}
