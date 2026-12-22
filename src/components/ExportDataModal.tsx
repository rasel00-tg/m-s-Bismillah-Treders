import { useMemo, useState } from 'react';
import { CalendarDays, Download, FileSpreadsheet, FileText, X } from 'lucide-react';
import type {
  BankAccount,
  CashDepositRecord,
  CashWithdrawalRecord,
  DebtPaymentRecord,
  DueCollectionRecord,
  DueRecord,
  ExpenseRecord,
  NumeralMode,
  RechargeLoadRecord,
  RechargeNumber,
  Transaction,
  Wallet,
} from '../types/ledger';
import {
  buildAllDataExportPayload,
  exportAllDataFile,
  type ExportFormat,
  type ExportMode,
} from '../utils/export';
import { formatCount, getDaysAgoDateStr, getTodayDateStr } from '../utils/format';

interface ExportDataModalProps {
  numeralMode: NumeralMode;
  transactions: Transaction[];
  rechargeLoads: RechargeLoadRecord[];
  dues: DueRecord[];
  dueCollections: DueCollectionRecord[];
  expensesLog: ExpenseRecord[];
  debtPayments: DebtPaymentRecord[];
  cashWithdrawals: CashWithdrawalRecord[];
  cashDeposits: CashDepositRecord[];
  wallets: Wallet[];
  rechargeNumbers: RechargeNumber[];
  bankAccounts: BankAccount[];
  onClose: () => void;
}

export function ExportDataModal({
  numeralMode,
  transactions,
  rechargeLoads,
  dues,
  dueCollections,
  expensesLog,
  debtPayments,
  cashWithdrawals,
  cashDeposits,
  wallets,
  rechargeNumbers,
  bankAccounts,
  onClose,
}: ExportDataModalProps) {
  const todayStr = getTodayDateStr();
  const [mode, setMode] = useState<ExportMode>('range');
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [fromDate, setFromDate] = useState(todayStr);
  const [toDate, setToDate] = useState(todayStr);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );

  const preview = useMemo(
    () =>
      buildAllDataExportPayload({
        mode,
        format,
        fromDate,
        toDate,
        numeralMode,
        transactions,
        rechargeLoads,
        dues,
        dueCollections,
        expensesLog,
        debtPayments,
        cashWithdrawals,
        cashDeposits,
        wallets,
        rechargeNumbers,
        bankAccounts,
      }),
    [
      mode,
      format,
      fromDate,
      toDate,
      numeralMode,
      transactions,
      rechargeLoads,
      dues,
      dueCollections,
      expensesLog,
      debtPayments,
      cashWithdrawals,
      cashDeposits,
      wallets,
      rechargeNumbers,
      bankAccounts,
    ]
  );

  const handleDownload = () => {
    setFeedback(null);
    if (mode === 'range' && (!fromDate || !toDate)) {
      setFeedback({
        type: 'error',
        text: 'অনুগ্রহ করে শুরুর তারিখ ও শেষের তারিখ নির্বাচন করুন।',
      });
      return;
    }

    try {
      const result = exportAllDataFile({
        mode,
        format,
        fromDate,
        toDate,
        numeralMode,
        transactions,
        rechargeLoads,
        dues,
        dueCollections,
        expensesLog,
        debtPayments,
        cashWithdrawals,
        cashDeposits,
        wallets,
        rechargeNumbers,
        bankAccounts,
      });

      if (result.skippedWrite || result.count === 0) {
        setFeedback({
          type: 'error',
          text: 'নির্বাচিত তারিখে কোনো ডাটা পাওয়া যায়নি। অন্য তারিখ বা “সকল ডাটা ডাউনলোড” নির্বাচন করুন।',
        });
        return;
      }

      setFeedback({
        type: 'success',
        text: `${formatCount(result.count, numeralMode)} টি রেকর্ড সফলভাবে ${format === 'xlsx' ? 'Excel (.xlsx)' : 'CSV (.csv)'} ফাইলে ডাউনলোড হয়েছে!`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'ফাইল ডাউনলোড করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[95vw] sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-xl font-sans">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="export-modal-title"
                className="text-base font-bold text-slate-900 truncate font-serif"
              >
                ডাটা Excel / CSV ডাউনলোড
              </h2>
              <p className="text-xs text-slate-500">
                তারিখ বা সম্পূর্ণ ডাটা নির্বাচন করে ফাইল সেভ করুন
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Export Mode Selection */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              কোন ডাটা ডাউনলোড করবেন?
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMode('range');
                  setFeedback(null);
                }}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  mode === 'range'
                    ? 'bg-emerald-50 border-emerald-600 text-emerald-900'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm">
                  <CalendarDays className="w-4 h-4 shrink-0" />
                  <span>তারিখ অনুযায়ী ডাউনলোড</span>
                </div>
                <p className="text-[11px] opacity-80 mt-0.5">
                  একটি দিন অথবা নির্দিষ্ট সময়সীমা বেছে নিন
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('all');
                  setFeedback(null);
                }}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  mode === 'all'
                    ? 'bg-emerald-50 border-emerald-600 text-emerald-900'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm">
                  <Download className="w-4 h-4 shrink-0" />
                  <span>সকল ডাটা ডাউনলোড</span>
                </div>
                <p className="text-[11px] opacity-80 mt-0.5">
                  শুরু থেকে এখন পর্যন্ত সব হিসাব ও তালিকা
                </p>
              </button>
            </div>
          </div>

          {/* Date Range Picker */}
          {mode === 'range' && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'আজ', from: todayStr, to: todayStr },
                  {
                    label: 'গত ৭ দিন',
                    from: getDaysAgoDateStr(6),
                    to: todayStr,
                  },
                  {
                    label: 'গত ৩০ দিন',
                    from: getDaysAgoDateStr(29),
                    to: todayStr,
                  },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setFromDate(preset.from);
                      setToDate(preset.to);
                      setFeedback(null);
                    }}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-lg border cursor-pointer ${
                      fromDate === preset.from && toDate === preset.to
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="export-from-date"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    শুরুর তারিখ
                  </label>
                  <input
                    id="export-from-date"
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setFromDate(e.target.value);
                      setFeedback(null);
                    }}
                    className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="export-to-date"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    শেষের তারিখ
                  </label>
                  <input
                    id="export-to-date"
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setToDate(e.target.value);
                      setFeedback(null);
                    }}
                    className="w-full h-10 px-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
            </div>
          )}

          {/* File Format Selection */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              ফাইলের ফরম্যাট নির্বাচন করুন
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setFormat('xlsx');
                  setFeedback(null);
                }}
                className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer ${
                  format === 'xlsx'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span>Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormat('csv');
                  setFeedback(null);
                }}
                className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer ${
                  format === 'csv'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span>CSV (.csv)</span>
              </button>
            </div>
          </div>

          {/* Matching Rows Summary */}
          <div className="px-4 py-3 rounded-xl bg-sky-50 border border-sky-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-sky-900 font-medium">
              পাওয়া গেছে মোট রেকর্ড:
            </span>
            <span className="font-bold text-sky-900">
              {formatCount(preview.totalRows, numeralMode)} টি
            </span>
          </div>

          {feedback && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              className={`px-4 py-3 rounded-xl border text-xs font-semibold ${
                feedback.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>ডাউনলোড করুন</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
