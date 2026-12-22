import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Printer,
  Share2,
} from 'lucide-react';
import type {
  BankAccount,
  DailyReconciliation,
  DailySummary,
  NumeralMode,
  Transaction,
  Wallet,
} from '../types/ledger';
import {
  formatCount,
  formatDateLabel,
  formatMoney,
  getDaysAgoDateStr,
  getTodayDateStr,
  parseFlexibleNumber,
  resolveRecordDateStr,
} from '../utils/format';
import { generateWhatsAppSummaryText, isCashWalletEntity } from '../utils/ledger';
import { exportTransactionsToCsv } from '../utils/export';
import { BankBrandIcon, SimOperatorIcon } from './ColorIcons';

interface DailySummaryViewProps {
  shopName: string;
  wallets: Wallet[];
  bankAccounts?: BankAccount[];
  transactions: Transaction[];
  reconciliations: Record<string, DailyReconciliation>;
  numeralMode: NumeralMode;
  getSummaryForDate: (dateStr: string) => DailySummary;
  onSaveReconciliation: (rec: DailyReconciliation) => Promise<void>;
}

export function DailySummaryView({
  shopName,
  wallets,
  transactions,
  reconciliations,
  numeralMode,
  getSummaryForDate,
  onSaveReconciliation,
}: DailySummaryViewProps) {
  const todayStr = getTodayDateStr();
  const yesterdayStr = getDaysAgoDateStr(1);

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const summary = getSummaryForDate(selectedDate);
  const existingRec = reconciliations[selectedDate];

  const [physicalCashInput, setPhysicalCashInput] = useState<string>(
    existingRec ? String(existingRec.physicalCashCounted) : ''
  );
  const [recNote, setRecNote] = useState<string>(existingRec?.note ?? '');
  const [copiedToast, setCopiedToast] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    const rec = reconciliations[selectedDate];
    setPhysicalCashInput(rec ? String(rec.physicalCashCounted) : '');
    setRecNote(rec?.note ?? '');
  }, [selectedDate, reconciliations]);

  const physicalCashValue =
    physicalCashInput.trim() === '' ? null : parseFlexibleNumber(physicalCashInput);
  const cashDrawerDiff =
    physicalCashValue === null
      ? null
      : Math.round((physicalCashValue - summary.cashClosingBalance) * 100) / 100;

  const whatsAppText = generateWhatsAppSummaryText(summary, shopName, numeralMode);
  const whatsAppUrl = `https://wa.me/?text=${encodeURIComponent(whatsAppText)}`;

  const handleCopyWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(whatsAppText);
      setCopiedToast(true);
      setTimeout(() => setCopiedToast(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  const handleExportDayCsv = () => {
    const dayTxs = transactions.filter(
      (t) => resolveRecordDateStr(t) === selectedDate
    );
    exportTransactionsToCsv(dayTxs, wallets, `bismillah-traders-${selectedDate}`);
  };

  const handleSaveCashCheck = async () => {
    if (physicalCashValue === null) return;
    await onSaveReconciliation({
      dateStr: selectedDate,
      physicalCashCounted: physicalCashValue,
      note: recNote.trim() || undefined,
    });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2500);
  };

  const isCapitalMatched = Math.abs(summary.capitalDifference) < 0.01;
  const totalWalletAdded = summary.walletBreakdowns.reduce(
    (s, b) => s + b.totalAdded,
    0
  );
  const totalWalletDeducted = summary.walletBreakdowns.reduce(
    (s, b) => s + b.totalDeducted,
    0
  );
  const totalRechargeAdded = summary.rechargeBreakdowns.reduce(
    (s, r) => s + r.totalAdded,
    0
  );
  const totalRechargeDeducted = summary.rechargeBreakdowns.reduce(
    (s, r) => s + r.totalDeducted,
    0
  );
  const totalBankAdded = summary.bankBreakdowns.reduce(
    (s, b) => s + b.depositTotal,
    0
  );
  const totalBankDeducted = summary.bankBreakdowns.reduce(
    (s, b) => s + b.withdrawTotal,
    0
  );

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-6">
      {/* Header & Date Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">{shopName}</p>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 break-words">
            ডেইলি হিসাব সামারি রিপোর্ট
          </h1>
          <p className="text-[11px] text-slate-500 mt-0.5">
            বাংলাদেশ লোকাল সময় (Asia/Dhaka) অনুযায়ী ০:০০ থেকে ২৩:৫৯ পর্যন্ত পূর্ণ হিসাব
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate(todayStr)}
            className={`px-3 py-2 text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap ${
              selectedDate === todayStr
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            আজ ({formatDateLabel(todayStr, numeralMode)})
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(yesterdayStr)}
            className={`px-3 py-2 text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap ${
              selectedDate === yesterdayStr
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            গতকাল
          </button>
          <input
            type="date"
            aria-label="রিপোর্টের তারিখ নির্বাচন করুন"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            className="h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
      </div>

      {/* Action Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4 no-print">
        <div className="text-sm text-slate-700 min-w-0 break-words">
          রিপোর্টের তারিখ:{' '}
          <span className="font-bold text-slate-900">
            {formatDateLabel(selectedDate, numeralMode)}
          </span>{' '}
          · মোট লেনদেন{' '}
          <span className="font-mono font-semibold">
            {formatCount(summary.totalTransactionCount, numeralMode)}
          </span>{' '}
          টি
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-xl hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>PDF / প্রিন্ট</span>
          </button>
          <button
            type="button"
            onClick={handleExportDayCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 text-slate-800 rounded-xl hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Excel / CSV</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyWhatsApp()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-200 text-slate-800 rounded-xl hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            {copiedToast ? (
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <Copy className="w-4 h-4 shrink-0" />
            )}
            <span>{copiedToast ? 'কপি হয়েছে!' : 'রিপোর্ট টেক্সট কপি'}</span>
          </button>
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-xl hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>WhatsApp শেয়ার</span>
          </a>
        </div>
      </div>

      {/* Print-Ready Header */}
      <div className="hidden print-only border-b border-slate-300 pb-3 mb-4">
        <h1 className="text-2xl font-bold text-slate-900">{shopName}</h1>
        <p className="text-sm text-slate-600">
          দৈনিক মোবাইল ব্যাংকিং সামারি রিপোর্ট — {formatDateLabel(selectedDate, numeralMode)} (মোট লেনদেন: {formatCount(summary.totalTransactionCount, numeralMode)} টি)
        </p>
      </div>

      {/* Section 3: Commission & Net Profit Hero Highlights */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl p-4 sm:p-5 bg-linear-to-br from-emerald-500 to-teal-700 text-white shadow-sm min-w-0">
          <p className="text-xs font-medium text-emerald-50">মোট কমিশন / আয় (এজেন্ট)</p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 break-words">
            {formatMoney(summary.totalCommission, numeralMode)}
          </p>
          <p className="text-[11px] text-emerald-100 mt-1">
            ক্যাশ-ইন ও ক্যাশ-আউট কমিশন
          </p>
        </div>
        <div className="rounded-2xl p-4 sm:p-5 bg-linear-to-br from-rose-500 to-red-700 text-white shadow-sm min-w-0">
          <p className="text-xs font-medium text-rose-50">মোট দোকানের খরচ</p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 break-words">
            {formatMoney(summary.totalExpenses, numeralMode)}
          </p>
          <p className="text-[11px] text-rose-100 mt-1">
            ক্যাশ ও অনলাইন মিলিয়ে মোট খরচ
          </p>
        </div>
        <div
          className={`rounded-2xl p-4 sm:p-5 text-white shadow-sm min-w-0 ${
            summary.netProfit >= 0
              ? 'bg-linear-to-br from-indigo-600 to-violet-700'
              : 'bg-linear-to-br from-orange-600 to-red-800'
          }`}
        >
          <p className="text-xs font-medium text-white/90">
            নিট লাভ (কমিশন − খরচ)
          </p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 break-words">
            {formatMoney(summary.netProfit, numeralMode)}
          </p>
          <p className="text-[11px] text-white/80 mt-1">
            {formatMoney(summary.totalCommission, numeralMode)} −{' '}
            {formatMoney(summary.totalExpenses, numeralMode)}
          </p>
        </div>
      </div>

      {/* Section 1: Total Transaction Summary */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              মোট লেনদেন সামারি
            </h2>
            <p className="text-xs text-slate-500">
              সিলেক্ট করা তারিখের সকল ক্যাশ-ইন, ক্যাশ-আউট, বিটুবি, রিচার্জ, ব্যাংক ও ক্যাশ জমা
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-800 font-mono">
            মোট {formatCount(summary.totalTransactionCount, numeralMode)} টি
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          <div className="rounded-xl p-3.5 bg-emerald-50/70 border border-emerald-200/80 min-w-0">
            <p className="text-xs text-emerald-800 font-medium">মোট ক্যাশ-ইন</p>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-950 mt-1 break-words">
              {formatMoney(summary.totalCashIn, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-sky-50/70 border border-sky-200/80 min-w-0">
            <p className="text-xs text-sky-800 font-medium">মোট ক্যাশ-আউট</p>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-sky-950 mt-1 break-words">
              {formatMoney(summary.totalCashOut, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-indigo-50/70 border border-indigo-200/80 min-w-0">
            <p className="text-xs text-indigo-800 font-medium">সেন্ড মানি / বিল পে</p>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-indigo-950 mt-1 break-words">
              {formatMoney(summary.totalSendMoney + summary.totalBillPay, numeralMode)}
            </p>
            <p className="text-[10px] text-indigo-700 mt-0.5 break-words">
              সেন্ড {formatMoney(summary.totalSendMoney, numeralMode)} · বিল {formatMoney(summary.totalBillPay, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-cyan-50/70 border border-cyan-200/80 min-w-0">
            <p className="text-xs text-cyan-800 font-medium">মোবাইল রিচার্জ</p>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-cyan-950 mt-1 break-words">
              {formatMoney(summary.totalRecharge, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-blue-50/70 border border-blue-200/80 min-w-0">
            <p className="text-xs text-blue-800 font-medium">রিচার্জ লোড (সিম)</p>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-blue-950 mt-1 break-words">
              {formatMoney(summary.totalRechargeLoad, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-violet-50/70 border border-violet-200/80 min-w-0">
            <p className="text-xs text-violet-800 font-medium">বিটুবি (B2B) লোড নেওয়া</p>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-violet-950 mt-1 break-words">
              {formatMoney(summary.totalB2BReceive, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-fuchsia-50/70 border border-fuchsia-200/80 min-w-0">
            <p className="text-xs text-fuchsia-800 font-medium">বিটুবি ব্যালেন্স দেওয়া</p>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-fuchsia-950 mt-1 break-words">
              {formatMoney(summary.totalB2BSend, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-teal-50/70 border border-teal-200/80 min-w-0">
            <p className="text-xs text-teal-800 font-medium">মোট ক্যাশ জমা</p>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-teal-950 mt-1 break-words">
              {formatMoney(summary.totalCashDeposit, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-slate-50 border border-slate-200 min-w-0">
            <p className="text-xs text-slate-600 font-medium">ব্যাংক জমা / লোড</p>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 mt-1 break-words">
              {formatMoney(summary.totalBankDeposit, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-slate-50 border border-slate-200 min-w-0">
            <p className="text-xs text-slate-600 font-medium">ব্যাংক উত্তোলন</p>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 mt-1 break-words">
              {formatMoney(summary.totalBankWithdraw, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-slate-50 border border-slate-200 min-w-0">
            <p className="text-xs text-slate-600 font-medium">ব্যাংক ট্রান্সফার</p>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 mt-1 break-words">
              {formatMoney(summary.totalBankTransfer, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-slate-50 border border-slate-200 min-w-0">
            <p className="text-xs text-slate-600 font-medium">ব্যাংক রিসিভ</p>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 mt-1 break-words">
              {formatMoney(summary.totalBankReceive, numeralMode)}
            </p>
          </div>
        </div>
      </section>

      {/* Section 2: Dues, Debt & Expense Summary */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            বাকি, দেনা ও খরচ সামারি
          </h2>
          <p className="text-xs text-slate-500">
            ওই দিনের নতুন বাকি (কমিশন ছাড়া শুধু মূল টাকা), বাকি আদায় (ক্যাশ ও অনলাইন আলাদা), দেনা পরিশোধ ও উত্তোলন
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl p-3.5 bg-amber-50/70 border border-amber-200/80 min-w-0">
            <p className="text-xs text-amber-800 font-medium">নতুন বাকি দেওয়া (মূল টাকা)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-amber-950 mt-1 break-words">
              {formatMoney(summary.totalNewDueGiven, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-emerald-50/70 border border-emerald-200/80 min-w-0">
            <p className="text-xs text-emerald-800 font-medium">মোট বাকি আদায়</p>
            <p className="text-lg font-bold font-mono tabular-nums text-emerald-950 mt-1 break-words">
              {formatMoney(summary.totalDueCollected, numeralMode)}
            </p>
            <p className="text-[11px] text-emerald-800 mt-1 break-words">
              ক্যাশ: {formatMoney(summary.totalDueCollectedCash, numeralMode)} · অনলাইন:{' '}
              {formatMoney(summary.totalDueCollectedOnline, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-rose-50/70 border border-rose-200/80 min-w-0">
            <p className="text-xs text-rose-800 font-medium">মোট দেনা পরিশোধ</p>
            <p className="text-lg font-bold font-mono tabular-nums text-rose-950 mt-1 break-words">
              {formatMoney(summary.totalDebtPaid, numeralMode)}
            </p>
          </div>
          <div className="rounded-xl p-3.5 bg-orange-50/70 border border-orange-200/80 min-w-0">
            <p className="text-xs text-orange-800 font-medium">ক্যাশ উত্তোলন ও খরচ</p>
            <p className="text-lg font-bold font-mono tabular-nums text-orange-950 mt-1 break-words">
              {formatMoney(summary.totalExpenses + summary.totalCashWithdraw, numeralMode)}
            </p>
            <p className="text-[11px] text-orange-800 mt-1 break-words">
              খরচ: {formatMoney(summary.totalExpenses, numeralMode)} · উত্তোলন:{' '}
              {formatMoney(summary.totalCashWithdraw, numeralMode)}
            </p>
          </div>
        </div>
      </section>

      {/* Section 4A: Opening to Closing Balance Table (Wallets + Cash) */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">
            মোবাইল ব্যাংকিং ওয়ালেট ও নগদ ক্যাশ ব্যালেন্স
          </h2>
          <p className="text-xs text-slate-500">
            ওপেনিং + দিনের মোট যোগ (+) − দিনের মোট বিয়োগ (−) = ক্লোজিং ব্যালেন্স
          </p>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm text-left">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">অ্যাকাউন্ট / ওয়ালেট</th>
                <th className="py-3 px-4 text-right">ওপেনিং</th>
                <th className="py-3 px-4 text-right">দিনের যোগ (+)</th>
                <th className="py-3 px-4 text-right">দিনের বিয়োগ (−)</th>
                <th className="py-3 px-4 text-right">কমিশন আয়</th>
                <th className="py-3 px-4 text-right">ক্লোজিং</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summary.walletBreakdowns.map((bd) => (
                <tr key={bd.wallet.id} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2 font-medium text-slate-900 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: bd.wallet.color }}
                      />
                      <span className="truncate">{bd.wallet.name}</span>
                      {isCashWalletEntity(bd.wallet) && (
                        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                          নগদ ক্যাশ
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {formatMoney(bd.openingBalance, numeralMode)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                    +{formatMoney(bd.totalAdded, numeralMode)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                    −{formatMoney(bd.totalDeducted, numeralMode)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-indigo-700 whitespace-nowrap">
                    {isCashWalletEntity(bd.wallet)
                      ? '—'
                      : formatMoney(bd.commissionEarnedInWallet, numeralMode)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                    {formatMoney(bd.closingBalance, numeralMode)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
              <tr>
                <td className="py-3.5 px-4">মোট ওয়ালেট + নগদ ক্যাশ</td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatMoney(
                    summary.totalDigitalOpening + summary.cashOpeningBalance,
                    numeralMode
                  )}
                </td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                  +{formatMoney(totalWalletAdded, numeralMode)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                  −{formatMoney(totalWalletDeducted, numeralMode)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-indigo-700 whitespace-nowrap">
                  {formatMoney(summary.totalCommission, numeralMode)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatMoney(
                    summary.totalDigitalClosing + summary.cashClosingBalance,
                    numeralMode
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Section 4B: Flexiload SIM Opening to Closing Balance Table */}
      {summary.rechargeBreakdowns.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-100 bg-sky-50/40 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ফ্লেক্সিলোড সিম ভিত্তিক ওপেনিং ও ক্লোজিং ব্যালেন্স
              </h2>
              <p className="text-xs text-slate-500">
                রিচার্জ লোড (+): {formatMoney(summary.totalRechargeLoad, numeralMode)} · রিচার্জ ও খরচ (−):{' '}
                {formatMoney(totalRechargeDeducted, numeralMode)}
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-sky-800 whitespace-nowrap">
              মোট: {formatMoney(summary.totalRechargeClosing, numeralMode)}
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[580px] text-sm text-left">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">রিচার্জ সিম / নম্বর</th>
                  <th className="py-3 px-4 text-right">ওপেনিং</th>
                  <th className="py-3 px-4 text-right">দিনের যোগ (+)</th>
                  <th className="py-3 px-4 text-right">দিনের বিয়োগ (−)</th>
                  <th className="py-3 px-4 text-right">ক্লোজিং</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.rechargeBreakdowns.map((rbd) => (
                  <tr key={rbd.rechargeNumber.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <SimOperatorIcon
                          operator={rbd.rechargeNumber.operator}
                          className="w-7 h-7 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">
                            {rbd.rechargeNumber.label}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {rbd.rechargeNumber.phoneNumber}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatMoney(rbd.openingBalance, numeralMode)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                      +{formatMoney(rbd.totalAdded, numeralMode)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                      −{formatMoney(rbd.totalDeducted, numeralMode)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                      {formatMoney(rbd.closingBalance, numeralMode)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                <tr>
                  <td className="py-3.5 px-4">সর্বমোট ফ্লেক্সিলোড সিম ব্যালেন্স</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatMoney(summary.totalRechargeOpening, numeralMode)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                    +{formatMoney(totalRechargeAdded, numeralMode)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                    −{formatMoney(totalRechargeDeducted, numeralMode)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatMoney(summary.totalRechargeClosing, numeralMode)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Section 4C: Bank Account Opening to Closing Balance Table */}
      {summary.bankBreakdowns.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-100 bg-teal-50/40 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ব্যাংক অ্যাকাউন্ট ভিত্তিক ওপেনিং ও ক্লোজিং ব্যালেন্স
              </h2>
              <p className="text-xs text-slate-500">
                জমা / রিসিভ: {formatMoney(totalBankAdded, numeralMode)} · উত্তোলন / ট্রান্সফার:{' '}
                {formatMoney(totalBankDeducted, numeralMode)}
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-teal-800 whitespace-nowrap">
              মোট: {formatMoney(summary.totalBankClosing, numeralMode)}
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[580px] text-sm text-left">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">ব্যাংক ও অ্যাকাউন্ট নম্বর</th>
                  <th className="py-3 px-4 text-right">ওপেনিং</th>
                  <th className="py-3 px-4 text-right">দিনের যোগ (+)</th>
                  <th className="py-3 px-4 text-right">দিনের বিয়োগ (−)</th>
                  <th className="py-3 px-4 text-right">ক্লোজিং</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.bankBreakdowns.map((bbd) => (
                  <tr key={bbd.bankAccount.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <BankBrandIcon
                          color={bbd.bankAccount.color}
                          className="w-7 h-7 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">
                            {bbd.bankAccount.bankName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {bbd.bankAccount.accountNumber}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatMoney(bbd.openingBalance, numeralMode)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                      +{formatMoney(bbd.depositTotal, numeralMode)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                      −{formatMoney(bbd.withdrawTotal, numeralMode)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                      {formatMoney(bbd.closingBalance, numeralMode)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-slate-900">
                <tr>
                  <td className="py-3.5 px-4">সর্বমোট ব্যাংক ব্যালেন্স</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatMoney(summary.totalBankOpening, numeralMode)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                    +{formatMoney(totalBankAdded, numeralMode)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                    −{formatMoney(totalBankDeducted, numeralMode)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatMoney(summary.totalBankClosing, numeralMode)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Section 5: Total Capital Check + Physical Cash Drawer Check */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              মোট পুঁজি ম্যাচিং (Total Capital Check)
            </h2>
            {isCapitalMatched ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>সঠিক (Matched)</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>গড়মিল ({formatMoney(summary.capitalDifference, numeralMode, { showSign: true })})</span>
              </span>
            )}
          </div>

          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
              <dt className="text-slate-600">সকল ডিজিটাল ওয়ালেট (ক্লোজিং)</dt>
              <dd className="font-mono tabular-nums font-medium whitespace-nowrap">
                {formatMoney(summary.totalDigitalClosing, numeralMode)}
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
              <dt className="text-slate-600">(+) ফ্লেক্সিলোড সিম ব্যালেন্স (ক্লোজিং)</dt>
              <dd className="font-mono tabular-nums font-medium whitespace-nowrap">
                {formatMoney(summary.totalRechargeClosing, numeralMode)}
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
              <dt className="text-slate-600">(+) সকল ব্যাংক ব্যালেন্স (ক্লোজিং)</dt>
              <dd className="font-mono tabular-nums font-medium text-teal-700 whitespace-nowrap">
                {formatMoney(summary.totalBankClosing, numeralMode)}
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
              <dt className="text-slate-600">(+) হাতে থাকা নগদ ক্যাশ</dt>
              <dd className="font-mono tabular-nums font-medium whitespace-nowrap">
                {formatMoney(summary.cashClosingBalance, numeralMode)}
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
              <dt className="text-slate-600">(+) পেন্ডিং চলমান বাকি (পাওনা)</dt>
              <dd className="font-mono tabular-nums font-medium text-emerald-700 whitespace-nowrap">
                {formatMoney(summary.totalReceivableEnd, numeralMode)}
              </dd>
            </div>
            <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
              <dt className="text-slate-600">(−) পেন্ডিং চলমান দেনা</dt>
              <dd className="font-mono tabular-nums font-medium text-rose-700 whitespace-nowrap">
                {formatMoney(summary.totalPayableEnd, numeralMode)}
              </dd>
            </div>
            <div className="flex justify-between gap-2 pt-2 text-base font-bold text-slate-900">
              <dt>মোট বর্তমান পুঁজি (Actual)</dt>
              <dd className="font-mono tabular-nums whitespace-nowrap">
                {formatMoney(summary.actualCapital, numeralMode)}
              </dd>
            </div>
            <div className="flex justify-between gap-2 text-xs text-slate-500">
              <dt>প্রত্যাশিত পুঁজি (Expected)</dt>
              <dd className="font-mono tabular-nums whitespace-nowrap">
                {formatMoney(summary.expectedCapital, numeralMode)}
              </dd>
            </div>
          </dl>
        </div>

        {/* Physical Cash Drawer Verification */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 no-print min-w-0">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              বাস্তব নগদ ক্যাশ মিলিয়ে দেখুন (Short / Excess Check)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              দিন শেষে ক্যাশ বাক্স গুনে মোট টাকা লিখলে গড়মিল থাকলে সাথে সাথে দেখাবে
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap justify-between gap-2 text-sm bg-slate-50 px-3.5 py-2.5 rounded-xl">
              <span className="text-slate-600">সফটওয়্যার অনুযায়ী নগদ ক্যাশ:</span>
              <span className="font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                {formatMoney(summary.cashClosingBalance, numeralMode)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="physical-cash-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  বাক্সে গুনে পাওয়া নগদ টাকা (৳)
                </label>
                <input
                  id="physical-cash-input"
                  type="text"
                  inputMode="decimal"
                  value={physicalCashInput}
                  onChange={(e) => setPhysicalCashInput(e.target.value)}
                  placeholder="এখানে টাকার পরিমাণ লিখুন"
                  className="w-full h-11 px-3.5 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label
                  htmlFor="physical-cash-note"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  মন্তব্য (ঐচ্ছিক)
                </label>
                <input
                  id="physical-cash-note"
                  type="text"
                  value={recNote}
                  onChange={(e) => setRecNote(e.target.value)}
                  placeholder="হিসাব মিলের নোট"
                  className="w-full h-11 px-3.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            {cashDrawerDiff !== null && (
              <div
                className={`p-3 rounded-xl text-sm font-semibold flex flex-wrap items-center justify-between gap-2 ${
                  Math.abs(cashDrawerDiff) < 0.01
                    ? 'bg-emerald-50 text-emerald-800'
                    : cashDrawerDiff > 0
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-red-50 text-red-800'
                }`}
              >
                <span>
                  {Math.abs(cashDrawerDiff) < 0.01
                    ? 'ক্যাশ বাক্স শতভাগ মিলেছে!'
                    : cashDrawerDiff > 0
                    ? 'ক্যাশ বেশি আছে (Excess):'
                    : 'ক্যাশ কম আছে (Short):'}
                </span>
                <span className="font-mono tabular-nums whitespace-nowrap">
                  {formatMoney(cashDrawerDiff, numeralMode, { showSign: true })}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleSaveCashCheck()}
              disabled={physicalCashValue === null}
              className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-xl hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              {savedToast ? 'সংরক্ষিত হয়েছে!' : 'ক্যাশ মিল রেকর্ড সেভ করুন'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
