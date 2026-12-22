import { useState } from 'react';
import { Edit3, Landmark, Plus, Smartphone, Wallet as WalletIcon } from 'lucide-react';
import type {
  AppTab,
  BankAccount,
  DailySummary,
  NumeralMode,
  PaymentSourceKind,
  RechargeNumber,
  Transaction,
  TransactionType,
  Wallet,
} from '../types/ledger';
import {
  PROVIDER_META,
  RECHARGE_OPERATOR_META,
  TRANSACTION_TYPE_META,
} from '../utils/defaults';
import { formatCount, formatDateLabel, formatMoney, formatTimeLabel } from '../utils/format';
import {
  isCashWalletEntity,
  resolveSourceMeta,
  type LiveLedgerState,
} from '../utils/ledger';
import {
  BankBrandIcon,
  CapitalColorIcon,
  CashDepositColorIcon,
  CashInColorIcon,
  CashOutColorIcon,
  DueBookColorIcon,
  ExpenseColorIcon,
  ProfitColorIcon,
  ProviderColorIcon,
  RechargeColorIcon,
  RechargeLoadColorIcon,
  SendMoneyColorIcon,
  SimOperatorIcon,
} from './ColorIcons';

type AccountHubTab = 'mobile_banking' | 'flexiload' | 'banking';

interface DashboardViewProps {
  shopName: string;
  wallets: Wallet[];
  rechargeNumbers: RechargeNumber[];
  bankAccounts: BankAccount[];
  liveBalances: LiveLedgerState;
  todaySummary: DailySummary;
  recentTransactions: Transaction[];
  numeralMode: NumeralMode;
  activeReceivable?: number;
  activePayable?: number;
  onQuickTransaction: (
    type?: TransactionType,
    walletId?: string,
    sourceKind?: PaymentSourceKind
  ) => void;
  onOpenRechargeLoad: () => void;
  onEditWallet: (wallet: Wallet) => void;
  onAddWallet: () => void;
  onAddRechargeNumber: () => void;
  onEditRechargeNumber: (rn: RechargeNumber) => void;
  onAddBankAccount: () => void;
  onEditBankAccount: (bank: BankAccount) => void;
  onNavigate: (tab: AppTab) => void;
}

export function DashboardView({
  shopName,
  wallets,
  rechargeNumbers,
  bankAccounts,
  liveBalances,
  todaySummary,
  recentTransactions,
  numeralMode,
  activeReceivable,
  activePayable,
  onQuickTransaction,
  onOpenRechargeLoad,
  onEditWallet,
  onAddWallet,
  onAddRechargeNumber,
  onEditRechargeNumber,
  onAddBankAccount,
  onEditBankAccount,
  onNavigate,
}: DashboardViewProps) {
  const [hubTab, setHubTab] = useState<AccountHubTab>('mobile_banking');

  const displayReceivable = activeReceivable ?? liveBalances.totalReceivable;
  const displayPayable = activePayable ?? liveBalances.totalPayable;
  const digitalWalletCount = wallets.filter((w) => !isCashWalletEntity(w)).length;

  return (
    <div className="w-full max-w-full min-w-0 space-y-6">
      {/* Top Shop Overview Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-teal-700">
            আজকের তারিখ · {formatDateLabel(todaySummary.dateStr, numeralMode)}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1 text-balance break-words">
            {shopName}
          </h1>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:flex lg:flex-wrap lg:items-center w-full lg:w-auto min-w-0">
          <button
            type="button"
            onClick={() => onQuickTransaction('cash_in')}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-bold text-emerald-900 cursor-pointer min-h-[44px] min-w-0 transition-colors"
          >
            <CashInColorIcon className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
            <span className="truncate">ক্যাশ ইন</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickTransaction('cash_out')}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-200 text-xs font-bold text-orange-900 cursor-pointer min-h-[44px] min-w-0 transition-colors"
          >
            <CashOutColorIcon className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
            <span className="truncate">ক্যাশ আউট</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickTransaction('send_money')}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-pink-50 hover:bg-pink-100 border border-pink-200 text-xs font-bold text-pink-900 cursor-pointer min-h-[44px] min-w-0 transition-colors"
          >
            <SendMoneyColorIcon className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
            <span className="truncate">সেন্ড মানি</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickTransaction('recharge')}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-xs font-bold text-sky-900 cursor-pointer min-h-[44px] min-w-0 transition-colors"
          >
            <RechargeColorIcon className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
            <span className="truncate">রিচার্জ</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickTransaction('bank_deposit', bankAccounts[0]?.id, 'bank_account')}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-xs font-bold text-teal-900 cursor-pointer min-h-[44px] min-w-0 transition-colors"
          >
            <BankBrandIcon color="#0F766E" className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
            <span className="truncate">ব্যাংক লেনদেন</span>
          </button>
          <button
            type="button"
            onClick={onOpenRechargeLoad}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-bold text-blue-900 cursor-pointer min-h-[44px] min-w-0 transition-colors"
          >
            <RechargeLoadColorIcon className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
            <span className="truncate">রিচার্জ লোড</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('cash_deposit')}
            className="col-span-2 sm:col-span-2 lg:col-span-1 w-full lg:w-auto inline-flex items-center justify-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white cursor-pointer min-h-[44px] min-w-0 transition-colors shadow-xs"
          >
            <CashDepositColorIcon className="w-5 h-5 sm:w-6 sm:h-6 shrink-0 rounded-md ring-1 ring-white/30" />
            <span className="truncate">ক্যাশ জমা</span>
          </button>
        </div>
      </section>

      {/* 8 Distinctly Colored KPI / Summary Cards (Balanced 2x4 / 4x2 Grid) */}
      <section
        aria-label="মূল হিসাব পরিসংখ্যান"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        {/* 1. Cash in Hand — Emerald / Green */}
        <div className="h-full flex flex-col justify-between rounded-2xl p-3.5 sm:p-5 bg-linear-to-br from-emerald-500 to-green-700 text-white shadow-sm min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-emerald-50">
              হাতে নগদ ক্যাশ
            </p>
            <ProviderColorIcon provider="cash" className="w-8 h-8 shrink-0 ring-2 ring-white/30 rounded-xl" />
          </div>
          <p className="text-lg sm:text-2xl font-bold font-mono tabular-nums mt-2 truncate">
            {formatMoney(liveBalances.cashBalance, numeralMode)}
          </p>
          <p className="text-[11px] sm:text-xs text-emerald-100 mt-1 truncate">
            শুরু: {formatMoney(todaySummary.cashOpeningBalance, numeralMode)}
          </p>
        </div>

        {/* 2. Total Mobile Banking Wallets — Blue / Indigo */}
        <div className="h-full flex flex-col justify-between rounded-2xl p-3.5 sm:p-5 bg-linear-to-br from-blue-600 to-indigo-700 text-white shadow-sm min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-blue-50">
              মোবাইল ব্যাংকিং
            </p>
            <ProviderColorIcon provider="bkash" className="w-8 h-8 shrink-0 ring-2 ring-white/30 rounded-xl" />
          </div>
          <p className="text-lg sm:text-2xl font-bold font-mono tabular-nums mt-2 truncate">
            {formatMoney(liveBalances.totalDigitalBalance, numeralMode)}
          </p>
          <p className="text-[11px] sm:text-xs text-blue-100 mt-1 truncate">
            {formatCount(digitalWalletCount, numeralMode)} টি ডিজিটাল ওয়ালেট
          </p>
        </div>

        {/* 3. Total Flexiload SIM Balance — Sky / Blue */}
        <div className="h-full flex flex-col justify-between rounded-2xl p-3.5 sm:p-5 bg-linear-to-br from-sky-500 to-cyan-700 text-white shadow-sm min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-sky-50">
              ফ্লেক্সিলোড সিম
            </p>
            <RechargeLoadColorIcon className="w-8 h-8 shrink-0 ring-2 ring-white/30 rounded-xl" />
          </div>
          <p className="text-lg sm:text-2xl font-bold font-mono tabular-nums mt-2 truncate">
            {formatMoney(liveBalances.totalRechargeBalance, numeralMode)}
          </p>
          <p className="text-[11px] sm:text-xs text-sky-100 mt-1 truncate">
            {formatCount(rechargeNumbers.length, numeralMode)} টি রিচার্জ নম্বর
          </p>
        </div>

        {/* 4. Total Bank Balance — Teal / Emerald Dark */}
        <div className="h-full flex flex-col justify-between rounded-2xl p-3.5 sm:p-5 bg-linear-to-br from-teal-600 to-emerald-800 text-white shadow-sm min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-teal-50">
              মোট ব্যাংক ব্যালেন্স
            </p>
            <BankBrandIcon color="#0F766E" className="w-8 h-8 shrink-0 ring-2 ring-white/30 rounded-xl" />
          </div>
          <p
            data-testid="kpi-bank-balance"
            className="text-lg sm:text-2xl font-bold font-mono tabular-nums mt-2 truncate"
          >
            {formatMoney(liveBalances.totalBankBalance, numeralMode)}
          </p>
          <p className="text-[11px] sm:text-xs text-teal-100 mt-1 truncate">
            {formatCount(bankAccounts.length, numeralMode)} টি ব্যাংক অ্যাকাউন্ট
          </p>
        </div>

        {/* 5. Total Due / Receivable — Orange / Amber */}
        <div className="h-full flex flex-col justify-between rounded-2xl p-3.5 sm:p-5 bg-linear-to-br from-amber-500 to-orange-600 text-white shadow-sm min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-amber-50">
              মোট বাকি / পাওনা
            </p>
            <DueBookColorIcon className="w-8 h-8 shrink-0 ring-2 ring-white/30 rounded-xl" />
          </div>
          <p
            data-testid="kpi-due-receivable"
            className="text-lg sm:text-2xl font-bold font-mono tabular-nums mt-2 truncate"
          >
            {formatMoney(displayReceivable, numeralMode)}
          </p>
          <p className="text-[11px] sm:text-xs text-amber-100 mt-1 truncate">
            মোট দেনা: {formatMoney(displayPayable, numeralMode)}
          </p>
        </div>

        {/* 6. Daily Expense — Red / Rose */}
        <div className="h-full flex flex-col justify-between rounded-2xl p-3.5 sm:p-5 bg-linear-to-br from-rose-500 to-red-700 text-white shadow-sm min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-rose-50">
              আজকের দৈনিক খরচ
            </p>
            <ExpenseColorIcon className="w-8 h-8 shrink-0 ring-2 ring-white/30 rounded-xl" />
          </div>
          <p className="text-lg sm:text-2xl font-bold font-mono tabular-nums mt-2 truncate">
            {formatMoney(todaySummary.totalExpenses, numeralMode)}
          </p>
          <p className="text-[11px] sm:text-xs text-rose-100 mt-1 truncate">
            রিচার্জ লোড: {formatMoney(todaySummary.totalRechargeLoad, numeralMode)}
          </p>
        </div>

        {/* 7. Profit / Commission — Cyan / Deep Teal */}
        <div className="h-full flex flex-col justify-between rounded-2xl p-3.5 sm:p-5 bg-linear-to-br from-cyan-600 to-teal-800 text-white shadow-sm min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-cyan-50">
              মোট লাভ / কমিশন
            </p>
            <ProfitColorIcon className="w-8 h-8 shrink-0 ring-2 ring-white/30 rounded-xl" />
          </div>
          <p className="text-lg sm:text-2xl font-bold font-mono tabular-nums mt-2 truncate">
            {formatMoney(todaySummary.netProfit, numeralMode)}
          </p>
          <p className="text-[11px] sm:text-xs text-cyan-100 mt-1 truncate">
            কমিশন: {formatMoney(todaySummary.totalCommission, numeralMode)}
          </p>
        </div>

        {/* 8. Total Capital — Purple / Violet */}
        <div className="h-full flex flex-col justify-between rounded-2xl p-3.5 sm:p-5 bg-linear-to-br from-violet-600 to-purple-800 text-white shadow-sm min-w-0">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-purple-50">
              মোট পুঁজি (ক্যাপিটাল)
            </p>
            <CapitalColorIcon className="w-8 h-8 shrink-0 ring-2 ring-white/30 rounded-xl" />
          </div>
          <p
            data-testid="kpi-total-capital"
            className="text-lg sm:text-2xl font-bold font-mono tabular-nums mt-2 truncate"
          >
            {formatMoney(liveBalances.totalCapital, numeralMode)}
          </p>
          <p className="text-[11px] sm:text-xs text-purple-100 mt-1 truncate">
            ম্যাচিং:{' '}
            {Math.abs(todaySummary.capitalDifference) < 0.01
              ? 'সঠিক'
              : formatMoney(todaySummary.capitalDifference, numeralMode, {
                  showSign: true,
                })}
          </p>
        </div>
      </section>

      {/* Colorful 3-Tab Account Hub: Mobile Banking | Flexiload | Banking */}
      <section aria-label="অ্যাকাউন্ট হাব" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="অ্যাকাউন্ট বিভাগ"
            className="grid grid-cols-3 sm:inline-flex gap-1 sm:gap-1.5 p-1 sm:p-1.5 bg-slate-100/90 border border-slate-200 rounded-2xl w-full sm:w-auto min-w-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={hubTab === 'mobile_banking'}
              data-testid="hub-tab-mobile"
              onClick={() => setHubTab('mobile_banking')}
              className={`min-w-0 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-sm font-bold transition-all cursor-pointer overflow-hidden ${
                hubTab === 'mobile_banking'
                  ? 'bg-linear-to-r from-indigo-600 to-blue-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white/80'
              }`}
            >
              <WalletIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">মোবাইল ব্যাংকিং</span>
              <span
                className={`hidden sm:inline-flex px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                  hubTab === 'mobile_banking'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {formatCount(wallets.length, numeralMode)}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={hubTab === 'flexiload'}
              data-testid="hub-tab-flexiload"
              onClick={() => setHubTab('flexiload')}
              className={`min-w-0 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-sm font-bold transition-all cursor-pointer overflow-hidden ${
                hubTab === 'flexiload'
                  ? 'bg-linear-to-r from-sky-500 to-cyan-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white/80'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">ফ্লেক্সিলোড</span>
              <span
                className={`hidden sm:inline-flex px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                  hubTab === 'flexiload'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {formatCount(rechargeNumbers.length, numeralMode)}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={hubTab === 'banking'}
              data-testid="hub-tab-banking"
              onClick={() => setHubTab('banking')}
              className={`min-w-0 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-sm font-bold transition-all cursor-pointer overflow-hidden ${
                hubTab === 'banking'
                  ? 'bg-linear-to-r from-teal-600 to-emerald-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white/80'
              }`}
            >
              <Landmark className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">ব্যাংকিং লেনদেন</span>
              <span
                className={`hidden sm:inline-flex px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                  hubTab === 'banking'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {formatCount(bankAccounts.length, numeralMode)}
              </span>
            </button>
          </div>

          {/* Context-aware primary add action */}
          {hubTab === 'mobile_banking' && (
            <button
              type="button"
              onClick={onAddWallet}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-xl hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>নতুন অ্যাকাউন্ট</span>
            </button>
          )}
          {hubTab === 'flexiload' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenRechargeLoad}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-sky-800 bg-sky-50 border border-sky-200 rounded-xl hover:bg-sky-100 cursor-pointer whitespace-nowrap"
              >
                <RechargeLoadColorIcon className="w-4 h-4 shrink-0" />
                <span>রিচার্জ লোড</span>
              </button>
              <button
                type="button"
                data-testid="add-recharge-number-btn"
                onClick={onAddRechargeNumber}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>নতুন রিচার্জ নম্বর যোগ করুন</span>
              </button>
            </div>
          )}
          {hubTab === 'banking' && (
            <button
              type="button"
              data-testid="add-bank-account-btn"
              onClick={onAddBankAccount}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>নতুন ব্যাংক অ্যাকাউন্ট যোগ করুন</span>
            </button>
          )}
        </div>

        {/* Tab 1: Mobile Banking Wallets */}
        {hubTab === 'mobile_banking' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {wallets.map((w) => {
              const balance = liveBalances.walletBalances[w.id] ?? w.openingBalance;
              const meta = PROVIDER_META[w.provider];
              const isCash = isCashWalletEntity(w);
              return (
                <div
                  key={w.id}
                  className="h-full min-w-0 bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-col justify-between gap-4 shadow-xs hover:shadow-sm transition-shadow"
                  style={{ borderTopWidth: '4px', borderTopColor: w.color }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <ProviderColorIcon
                        provider={w.provider}
                        className="w-10 h-10 shrink-0 drop-shadow-xs"
                      />
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 truncate">
                          {w.name}
                        </h3>
                        <p className="text-xs text-slate-500 truncate">
                          {meta.label}
                          {w.accountNumber ? ` · ${w.accountNumber}` : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEditWallet(w)}
                      aria-label={`${w.name} এডিট করুন`}
                      className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-end justify-between gap-2 pt-2 border-t border-slate-100">
                    <div>
                      <span className="block text-[11px] font-medium text-slate-500">
                        বর্তমান ব্যালেন্স
                      </span>
                      <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                        {formatMoney(balance, numeralMode)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onQuickTransaction(
                          isCash ? 'expense' : 'cash_in',
                          w.id,
                          'wallet'
                        )
                      }
                      className="px-3.5 py-1.5 text-xs font-bold rounded-xl text-white transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap shadow-xs"
                      style={{ backgroundColor: w.color }}
                    >
                      লেনদেন
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Tab 2: Flexiload Recharge SIMs */}
        {hubTab === 'flexiload' && (
          <>
            {rechargeNumbers.length === 0 ? (
              <div className="bg-sky-50/70 border border-sky-200 rounded-2xl p-6 text-center space-y-3">
                <RechargeLoadColorIcon className="w-10 h-10 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    এখনো কোনো রিচার্জ সিম বা নম্বর যোগ করা হয়নি
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    গ্রামীণফোন, রবি, বাংলালিংক, এয়ারটেল বা টেলিটক রিচার্জ সিম যুক্ত করে ব্যালেন্স ও লেনদেন ট্র্যাক করুন।
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onAddRechargeNumber}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>নতুন রিচার্জ নম্বর যোগ করুন</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {rechargeNumbers.map((rn) => {
                  const balance = liveBalances.rechargeBalances[rn.id] ?? rn.openingBalance;
                  const opMeta = RECHARGE_OPERATOR_META[rn.operator] ?? RECHARGE_OPERATOR_META.all;
                  const cardColor = rn.color || opMeta.color;
                  return (
                    <div
                      key={rn.id}
                      data-testid={`flexiload-card-${rn.id}`}
                      className="h-full min-w-0 bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-col justify-between gap-4 shadow-xs hover:shadow-sm transition-shadow"
                      style={{ borderTopWidth: '4px', borderTopColor: cardColor }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <SimOperatorIcon
                            operator={rn.operator}
                            className="w-10 h-10 shrink-0 drop-shadow-xs"
                          />
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-slate-900 truncate">
                              {rn.label}
                            </h3>
                            <p className="text-xs text-slate-500 truncate">
                              {opMeta.label}
                            </p>
                            {rn.phoneNumber && (
                              <p className="text-[11px] font-mono font-semibold text-slate-700 truncate mt-0.5">
                                {rn.phoneNumber}
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onEditRechargeNumber(rn)}
                          aria-label={`${rn.label} এডিট করুন`}
                          className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-end justify-between gap-2 pt-2 border-t border-slate-100">
                        <div className="min-w-0">
                          <span className="block text-[11px] font-medium text-slate-500">
                            বর্তমান ব্যালেন্স
                          </span>
                          <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                            {formatMoney(balance, numeralMode)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={onOpenRechargeLoad}
                            className="px-2.5 py-1.5 text-xs font-bold rounded-xl text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 cursor-pointer whitespace-nowrap"
                          >
                            লোড
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onQuickTransaction('recharge', rn.id, 'recharge_number')
                            }
                            className="px-3 py-1.5 text-xs font-bold rounded-xl text-white transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap shadow-xs"
                            style={{ backgroundColor: cardColor }}
                          >
                            লেনদেন
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Tab 3: Banking Accounts */}
        {hubTab === 'banking' && (
          <>
            {bankAccounts.length === 0 ? (
              <div className="bg-teal-50/70 border border-teal-200 rounded-2xl p-6 text-center space-y-3">
                <BankBrandIcon color="#0F766E" className="w-10 h-10 mx-auto" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    এখনো কোনো ব্যাংক অ্যাকাউন্ট যোগ করা হয়নি
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    ইসলামী ব্যাংক, ডাচ-বাংলা ব্যাংক, সোনালী ব্যাংক বা যেকোনো ব্যাংক অ্যাকাউন্ট যোগ করে জমা, উত্তোলন ও ট্রান্সফার হিসাব রাখুন।
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onAddBankAccount}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>নতুন ব্যাংক অ্যাকাউন্ট যোগ করুন</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {bankAccounts.map((bank) => {
                  const balance = liveBalances.bankBalances[bank.id] ?? bank.openingBalance;
                  const cardColor = bank.color || '#0F766E';
                  return (
                    <div
                      key={bank.id}
                      data-testid={`bank-card-${bank.id}`}
                      className="h-full min-w-0 bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-col justify-between gap-4 shadow-xs hover:shadow-sm transition-shadow"
                      style={{ borderTopWidth: '4px', borderTopColor: cardColor }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <BankBrandIcon
                            color={cardColor}
                            className="w-10 h-10 shrink-0 drop-shadow-xs"
                          />
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-slate-900 truncate">
                              {bank.bankName}
                            </h3>
                            {bank.accountHolderName && (
                              <p className="text-xs text-slate-600 truncate">
                                {bank.accountHolderName}
                              </p>
                            )}
                            <p className="text-[11px] font-mono font-semibold text-slate-700 truncate mt-0.5">
                              {bank.accountNumber}
                            </p>
                            {bank.branchOrRouting && (
                              <p className="text-[10px] text-slate-500 truncate">
                                {bank.branchOrRouting}
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onEditBankAccount(bank)}
                          aria-label={`${bank.bankName} এডিট করুন`}
                          className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-end justify-between gap-2 pt-2 border-t border-slate-100">
                        <div className="min-w-0">
                          <span className="block text-[11px] font-medium text-slate-500">
                            বর্তমান ব্যালেন্স
                          </span>
                          <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                            {formatMoney(balance, numeralMode)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onQuickTransaction('bank_deposit', bank.id, 'bank_account')
                          }
                          className="px-3.5 py-1.5 text-xs font-bold rounded-xl text-white transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap shadow-xs"
                          style={{ backgroundColor: cardColor }}
                        >
                          লেনদেন
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>

      {/* Recent Transactions & Today Summary Quick Card */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-4 bg-slate-50/60">
            <div>
              <h2 className="text-base font-bold text-slate-900">সাম্প্রতিক লেনদেন</h2>
              <p className="text-xs text-slate-500">
                আজ মোট {formatCount(todaySummary.totalTransactionCount, numeralMode)} টি এন্ট্রি হয়েছে
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-bold text-indigo-700 hover:text-indigo-800 cursor-pointer whitespace-nowrap"
            >
              সব হিস্ট্রি দেখুন →
            </button>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-slate-600">এখনো কোনো লেনদেন যুক্ত করা হয়নি।</p>
              <button
                type="button"
                onClick={() => onQuickTransaction('cash_in')}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                প্রথম লেনদেন যোগ করুন
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentTransactions.slice(0, 8).map((tx) => {
                const sourceMeta = resolveSourceMeta({
                  walletId: tx.bankId || tx.walletId,
                  sourceKind: tx.sourceKind,
                  paymentMode: tx.paymentMode,
                  paymentMethod: tx.paymentMethod,
                  isOnlinePayment: tx.isOnlinePayment,
                  txType: tx.type,
                  savedName: tx.bankName || tx.walletName,
                  savedNumber: tx.accountNumber || tx.walletNumber,
                  savedCompany: tx.agentCompanyName,
                  wallets,
                  rechargeNumbers,
                  bankAccounts,
                });
                const rn = sourceMeta.rechargeNumber;
                const wallet = sourceMeta.wallet;
                const bank = sourceMeta.bankAccount;
                const tMeta = TRANSACTION_TYPE_META[tx.type];
                const isCash = sourceMeta.isCash;
                return (
                  <div
                    key={tx.id}
                    className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0 flex items-center gap-3">
                      {sourceMeta.isBank ? (
                        <BankBrandIcon
                          color={bank?.color || '#0F766E'}
                          className="w-9 h-9 shrink-0"
                        />
                      ) : rn ? (
                        <SimOperatorIcon
                          operator={rn.operator}
                          className="w-9 h-9 shrink-0"
                        />
                      ) : (
                        <ProviderColorIcon
                          provider={wallet?.provider ?? 'other'}
                          className="w-9 h-9 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900">
                          {tx.type === 'cash_deposit' ? (
                            <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-emerald-600 text-white">
                              ক্যাশ জমা
                            </span>
                          ) : (
                            <span>{tMeta?.label ?? tx.type}</span>
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                              isCash
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            }`}
                          >
                            {sourceMeta.paymentMethodLabel}
                          </span>
                          {sourceMeta.isB2B && sourceMeta.agentCompanyName && (
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-violet-50 text-violet-800 border border-violet-200">
                              এজেন্ট কোম্পানি: {sourceMeta.agentCompanyName}
                            </span>
                          )}
                          <span className="text-xs text-slate-700 font-semibold truncate">
                            {sourceMeta.walletName || (isCash ? 'নগদ ক্যাশ' : '')}
                          </span>
                          {!isCash && sourceMeta.walletNumber && (
                            <span className="font-mono text-[11px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                              {sourceMeta.walletNumber}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>
                            {formatDateLabel(tx.dateStr, numeralMode)} ·{' '}
                            {formatTimeLabel(tx.timestamp, numeralMode)}
                          </span>
                          {!sourceMeta.isB2B && !isCash && sourceMeta.agentCompanyName && (
                            <span className="text-sky-800 font-medium">
                              · {sourceMeta.agentCompanyName}
                            </span>
                          )}
                          {tx.customerPhone && (
                            <span className="font-mono text-slate-700">
                              · গ্রাহক: {tx.customerPhone}
                            </span>
                          )}
                          {tx.customerName && <span>· {tx.customerName}</span>}
                          {tx.isDue && (
                            <span className="text-amber-700 font-semibold">· বাকিতে</span>
                          )}
                          {tx.transactionId && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                              TrxID: {tx.transactionId}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {formatMoney(tx.amount, numeralMode)}
                      </p>
                      {tx.commission > 0 && (
                        <p className="text-[11px] font-mono tabular-nums text-teal-700 font-semibold">
                          +{formatMoney(tx.commission, numeralMode)} কমিশন
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Quick Today Activity Breakdown */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">আজকের সারসংক্ষেপ</h2>
            <button
              type="button"
              onClick={() => onNavigate('summary')}
              className="text-xs font-bold text-sky-700 hover:text-sky-800 cursor-pointer"
            >
              পূর্ণ রিপোর্ট →
            </button>
          </div>

          <dl className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <dt className="text-slate-600">মোট ক্যাশ ইন</dt>
              <dd className="font-mono tabular-nums font-bold text-emerald-700">
                {formatMoney(todaySummary.totalCashIn, numeralMode)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <dt className="text-slate-600">মোট ক্যাশ আউট</dt>
              <dd className="font-mono tabular-nums font-bold text-orange-700">
                {formatMoney(todaySummary.totalCashOut, numeralMode)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <dt className="text-slate-600">সেন্ড মানি ও বিল পে</dt>
              <dd className="font-mono tabular-nums font-bold text-pink-700">
                {formatMoney(
                  todaySummary.totalSendMoney + todaySummary.totalBillPay,
                  numeralMode
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <dt className="text-slate-600">মোবাইল রিচার্জ</dt>
              <dd className="font-mono tabular-nums font-bold text-sky-700">
                {formatMoney(todaySummary.totalRecharge, numeralMode)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <dt className="text-slate-600">ব্যাংক জমা / রিসিভ</dt>
              <dd className="font-mono tabular-nums font-bold text-teal-700">
                {formatMoney(
                  todaySummary.totalBankDeposit + todaySummary.totalBankReceive,
                  numeralMode
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <dt className="text-slate-600">ব্যাংক উত্তোলন / ট্রান্সফার</dt>
              <dd className="font-mono tabular-nums font-bold text-rose-700">
                {formatMoney(
                  todaySummary.totalBankWithdraw + todaySummary.totalBankTransfer,
                  numeralMode
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <dt className="text-slate-600">বিটুবি লোড নেওয়া</dt>
              <dd className="font-mono tabular-nums font-bold text-indigo-700">
                {formatMoney(todaySummary.totalB2BReceive, numeralMode)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1">
              <dt className="text-slate-600">ক্যাপিটাল ম্যাচিং</dt>
              <dd
                data-testid="dashboard-capital-match"
                className="font-bold text-purple-700"
              >
                {Math.abs(todaySummary.capitalDifference) < 0.01
                  ? 'সঠিক (Matched)'
                  : formatMoney(todaySummary.capitalDifference, numeralMode, {
                      showSign: true,
                    })}
              </dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
}
