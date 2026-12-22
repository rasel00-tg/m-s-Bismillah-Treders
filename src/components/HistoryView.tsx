import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import type {
  BankAccount,
  CashWithdrawalRecord,
  DebtPaymentRecord,
  DueCollectionRecord,
  ExpenseRecord,
  NumeralMode,
  RechargeLoadRecord,
  RechargeNumber,
  Transaction,
  Wallet,
} from '../types/ledger';
import { PROVIDER_META, TRANSACTION_TYPE_META } from '../utils/defaults';
import { exportTransactionsToCsv } from '../utils/export';
import {
  formatCount,
  formatDateLabel,
  formatMoney,
  formatTimeLabel,
  getDaysAgoDateStr,
  getTodayDateStr,
} from '../utils/format';
import { filterTransactions, resolveSourceMeta } from '../utils/ledger';
import { BankBrandIcon, ProviderColorIcon, SimOperatorIcon } from './ColorIcons';

type HistoryCategoryTab =
  | 'all'
  | 'wallet_to_cash'
  | 'recharge_loads'
  | 'due_collections'
  | 'expenses'
  | 'debt_payments'
  | 'cash_withdrawals';

interface HistoryViewProps {
  wallets: Wallet[];
  rechargeNumbers: RechargeNumber[];
  bankAccounts: BankAccount[];
  transactions: Transaction[];
  rechargeLoads: RechargeLoadRecord[];
  dueCollections: DueCollectionRecord[];
  expensesLog: ExpenseRecord[];
  debtPayments: DebtPaymentRecord[];
  cashWithdrawals: CashWithdrawalRecord[];
  numeralMode: NumeralMode;
}

export function HistoryView({
  wallets,
  rechargeNumbers,
  bankAccounts,
  transactions,
  rechargeLoads,
  dueCollections,
  expensesLog,
  debtPayments,
  cashWithdrawals,
  numeralMode,
}: HistoryViewProps) {
  const todayStr = getTodayDateStr();
  const [categoryTab, setCategoryTab] = useState<HistoryCategoryTab>('all');
  const [startDate, setStartDate] = useState<string>(getDaysAgoDateStr(30));
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [provider, setProvider] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const filteredTxs = useMemo(() => {
    let base = transactions;
    if (categoryTab === 'wallet_to_cash') {
      base = transactions.filter(
        (tx) =>
          ['cash_in', 'bill_pay', 'recharge'].includes(tx.type) ||
          (tx.type === 'b2b_send' && tx.b2bPaymentMode === 'cash')
      );
    }
    return filterTransactions(
      base,
      wallets,
      {
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        provider,
        type: typeFilter,
        searchQuery,
      },
      bankAccounts
    );
  }, [transactions, wallets, bankAccounts, categoryTab, startDate, endDate, provider, typeFilter, searchQuery]);

  const dateMatches = (d: string) =>
    (!startDate || d >= startDate) && (!endDate || d <= endDate);

  const queryLower = searchQuery.trim().toLowerCase();

  const filteredRechargeLoads = useMemo(
    () =>
      rechargeLoads.filter(
        (r) =>
          dateMatches(r.dateStr) &&
          (!queryLower ||
            r.rechargeLabel.toLowerCase().includes(queryLower) ||
            r.rechargePhone.toLowerCase().includes(queryLower) ||
            (r.transactionId ?? '').toLowerCase().includes(queryLower) ||
            (r.note ?? '').toLowerCase().includes(queryLower))
      ),
    [rechargeLoads, startDate, endDate, queryLower]
  );

  const filteredDueCollections = useMemo(
    () =>
      dueCollections.filter((c) => {
        if (!dateMatches(c.dateStr)) return false;
        if (!queryLower) return true;
        const meta = resolveSourceMeta({
          walletId: c.bankId || c.targetWalletId,
          sourceKind: c.sourceKind ?? (c.bankId ? 'bank_account' : undefined),
          method: c.method,
          paymentMode: c.paymentMode,
          paymentMethod: c.paymentMethod,
          isOnlinePayment: c.isOnlinePayment,
          savedName: c.bankName || c.targetWalletName,
          savedNumber: c.accountNumber || c.targetWalletNumber,
          savedCompany: c.agentCompanyName,
          wallets,
          rechargeNumbers,
          bankAccounts,
        });
        return (
          c.personName.toLowerCase().includes(queryLower) ||
          (c.phone ?? '').toLowerCase().includes(queryLower) ||
          meta.walletName.toLowerCase().includes(queryLower) ||
          meta.walletNumber.toLowerCase().includes(queryLower) ||
          meta.agentCompanyName.toLowerCase().includes(queryLower) ||
          (c.transactionId ?? '').toLowerCase().includes(queryLower) ||
          (c.note ?? '').toLowerCase().includes(queryLower)
        );
      }),
    [dueCollections, startDate, endDate, queryLower, wallets, rechargeNumbers, bankAccounts]
  );

  const filteredExpenses = useMemo(
    () =>
      expensesLog.filter((e) => {
        if (!dateMatches(e.dateStr)) return false;
        if (!queryLower) return true;
        const meta = resolveSourceMeta({
          walletId: e.bankId || e.sourceWalletId,
          sourceKind: e.sourceKind ?? (e.bankId ? 'bank_account' : undefined),
          paymentMode: e.paymentMode,
          paymentMethod: e.paymentMethod,
          isOnlinePayment: e.isOnlinePayment,
          isFromCash: e.isFromCash,
          savedName: e.bankName || e.sourceWalletName,
          savedNumber: e.accountNumber || e.sourceWalletNumber,
          savedCompany: e.agentCompanyName,
          wallets,
          rechargeNumbers,
          bankAccounts,
        });
        return (
          meta.walletName.toLowerCase().includes(queryLower) ||
          meta.walletNumber.toLowerCase().includes(queryLower) ||
          meta.agentCompanyName.toLowerCase().includes(queryLower) ||
          (e.transactionId ?? '').toLowerCase().includes(queryLower) ||
          (e.note ?? '').toLowerCase().includes(queryLower)
        );
      }),
    [expensesLog, startDate, endDate, queryLower, wallets, rechargeNumbers, bankAccounts]
  );

  const filteredDebtPayments = useMemo(
    () =>
      debtPayments.filter((d) => {
        if (!dateMatches(d.dateStr)) return false;
        if (!queryLower) return true;
        const meta = resolveSourceMeta({
          walletId: d.bankId || d.sourceWalletId,
          sourceKind: d.sourceKind ?? (d.bankId ? 'bank_account' : undefined),
          paymentMode: d.paymentMode,
          paymentMethod: d.paymentMethod,
          isOnlinePayment: d.isOnlinePayment,
          isFromCash: d.isFromCash,
          savedName: d.bankName || d.sourceWalletName,
          savedNumber: d.accountNumber || d.sourceWalletNumber,
          savedCompany: d.agentCompanyName,
          wallets,
          rechargeNumbers,
          bankAccounts,
        });
        return (
          (d.personName ?? '').toLowerCase().includes(queryLower) ||
          (d.phone ?? '').toLowerCase().includes(queryLower) ||
          meta.walletName.toLowerCase().includes(queryLower) ||
          meta.walletNumber.toLowerCase().includes(queryLower) ||
          meta.agentCompanyName.toLowerCase().includes(queryLower) ||
          (d.transactionId ?? '').toLowerCase().includes(queryLower) ||
          (d.note ?? '').toLowerCase().includes(queryLower)
        );
      }),
    [debtPayments, startDate, endDate, queryLower, wallets, rechargeNumbers, bankAccounts]
  );

  const filteredWithdrawals = useMemo(
    () =>
      cashWithdrawals.filter((w) => {
        if (!dateMatches(w.dateStr)) return false;
        if (!queryLower) return true;
        const meta = resolveSourceMeta({
          walletId: w.bankId || w.sourceWalletId,
          sourceKind: w.sourceKind ?? (w.bankId ? 'bank_account' : undefined),
          paymentMode: w.paymentMode,
          paymentMethod: w.paymentMethod,
          isOnlinePayment: w.isOnlinePayment,
          isFromCash: w.isFromCash,
          savedName: w.bankName || w.sourceWalletName,
          savedNumber: w.accountNumber || w.sourceWalletNumber,
          savedCompany: w.agentCompanyName,
          wallets,
          rechargeNumbers,
          bankAccounts,
        });
        return (
          meta.walletName.toLowerCase().includes(queryLower) ||
          meta.walletNumber.toLowerCase().includes(queryLower) ||
          meta.agentCompanyName.toLowerCase().includes(queryLower) ||
          (w.transactionId ?? '').toLowerCase().includes(queryLower) ||
          (w.note ?? '').toLowerCase().includes(queryLower)
        );
      }),
    [cashWithdrawals, startDate, endDate, queryLower, wallets, rechargeNumbers, bankAccounts]
  );

  const totalAmount = useMemo(
    () => filteredTxs.reduce((acc, tx) => acc + tx.amount, 0),
    [filteredTxs]
  );
  const totalCommission = useMemo(
    () => filteredTxs.reduce((acc, tx) => acc + (tx.commission || 0), 0),
    [filteredTxs]
  );

  const handleResetFilters = () => {
    setStartDate('');
    setEndDate('');
    setProvider('all');
    setTypeFilter('all');
    setSearchQuery('');
  };

  const categoryTabs: { id: HistoryCategoryTab; label: string; activeClass: string }[] = [
    { id: 'all', label: 'সব লেনদেন', activeClass: 'bg-slate-900 text-white' },
    { id: 'wallet_to_cash', label: 'ক্যাশ-ইন/বিল/রিচার্জ/B2B', activeClass: 'bg-emerald-600 text-white' },
    { id: 'recharge_loads', label: 'রিচার্জ লোড', activeClass: 'bg-sky-600 text-white' },
    { id: 'due_collections', label: 'বাকি আদায়', activeClass: 'bg-amber-600 text-white' },
    { id: 'expenses', label: 'দোকানের খরচ', activeClass: 'bg-rose-600 text-white' },
    { id: 'debt_payments', label: 'দেনা পরিশোধ', activeClass: 'bg-pink-700 text-white' },
    { id: 'cash_withdrawals', label: 'ক্যাশ উত্তোলন', activeClass: 'bg-indigo-600 text-white' },
  ];

  const isTransactionListMode = categoryTab === 'all' || categoryTab === 'wallet_to_cash';

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            তারিখ অনুযায়ী হিস্ট্রি ও সার্চ
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            প্রতিটি ক্যাটাগরির আলাদা হিস্ট্রি, তারিখ ফিল্টার ও মোবাইল নম্বর সার্চ
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            exportTransactionsToCsv(
              filteredTxs,
              wallets,
              `bismillah-history-${startDate || 'all'}-to-${endDate || 'now'}`
            )
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-white border border-slate-200 text-slate-800 rounded-xl hover:bg-slate-50 cursor-pointer self-start"
        >
          <Download className="w-4 h-4" />
          <span>Excel / CSV এক্সপোর্ট</span>
        </button>
      </div>

      {/* Category Tabs */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full min-w-0">
        {categoryTabs.map((t, idx) => {
          const isLastOdd = idx === categoryTabs.length - 1 && categoryTabs.length % 2 === 1;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setCategoryTab(t.id)}
              className={`w-full sm:w-auto min-w-0 px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs font-bold rounded-xl transition-all cursor-pointer truncate text-center ${
                isLastOdd ? 'col-span-2 sm:col-span-1' : ''
              } ${
                categoryTab === t.id
                  ? `${t.activeClass} shadow-xs`
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Filters Panel */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <label htmlFor="history-search" className="sr-only">
              মোবাইল নম্বর বা নাম দিয়ে সার্চ
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="history-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="মোবাইল, ওয়ালেট নাম্বার, কোম্পানি, TrxID বা নোট লিখুন..."
              className="w-full h-11 pl-10 pr-3.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          {isTransactionListMode && (
            <>
              <div>
                <label htmlFor="history-provider" className="sr-only">
                  সার্ভিস ফিল্টার
                </label>
                <select
                  id="history-provider"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="all">সকল সার্ভিস</option>
                  {Object.entries(PROVIDER_META).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="history-type" className="sr-only">
                  লেনদেনের ধরন
                </label>
                <select
                  id="history-type"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="all">সকল লেনদেন ধরন</option>
                  {Object.entries(TRANSACTION_TYPE_META).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetFilters}
              className="w-full h-11 px-3 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
            >
              সব দেখুন / রিসেট
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="history-start" className="text-slate-600">
              শুরু:
            </label>
            <input
              id="history-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 px-2.5 border border-slate-200 rounded-lg font-mono text-xs"
            />
            <label htmlFor="history-end" className="text-slate-600 ml-2">
              শেষ:
            </label>
            <input
              id="history-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 px-2.5 border border-slate-200 rounded-lg font-mono text-xs"
            />
          </div>

          {isTransactionListMode && (
            <div className="flex items-center gap-4 text-slate-700">
              <span>
                পাওয়া গেছে:{' '}
                <strong className="font-mono">
                  {formatCount(filteredTxs.length, numeralMode)}
                </strong>{' '}
                টি
              </span>
              <span>
                মোট টাকা:{' '}
                <strong className="font-mono">
                  {formatMoney(totalAmount, numeralMode)}
                </strong>
              </span>
              <span>
                কমিশন:{' '}
                <strong className="font-mono text-emerald-700">
                  {formatMoney(totalCommission, numeralMode)}
                </strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Category Table Output */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        {isTransactionListMode && (
          filteredTxs.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">
                এই ফিল্টারে কোনো লেনদেন পাওয়া যায়নি।
              </p>
              <p className="text-xs text-slate-500">
                তারিখ বা সার্চ শব্দ পরিবর্তন করে আবার চেষ্টা করুন।
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">তারিখ ও সময়</th>
                    <th className="py-3 px-4">ধরন ও ওয়ালেট</th>
                    <th className="py-3 px-4">গ্রাহক / মোবাইল / নোট</th>
                    <th className="py-3 px-4 text-right">পরিমাণ</th>
                    <th className="py-3 px-4 text-right">কমিশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTxs.map((tx) => {
                    const sourceMeta = resolveSourceMeta({
                      walletId: tx.bankId || tx.walletId,
                      sourceKind:
                        tx.sourceKind ?? (tx.bankId ? 'bank_account' : undefined),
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
                    const ba = sourceMeta.bankAccount;
                    const tMeta = TRANSACTION_TYPE_META[tx.type];
                    const isCash = sourceMeta.isCash;
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600">
                          <div className="font-medium text-slate-900">
                            {formatDateLabel(tx.dateStr, numeralMode)}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {formatTimeLabel(tx.timestamp, numeralMode)}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5 font-bold text-slate-900">
                            {sourceMeta.isBank ? (
                              <BankBrandIcon color={ba?.color} className="w-7 h-7 shrink-0" />
                            ) : rn ? (
                              <SimOperatorIcon operator={rn.operator} className="w-7 h-7 shrink-0" />
                            ) : (
                              <ProviderColorIcon
                                provider={wallet?.provider ?? (isCash ? 'cash' : 'other')}
                                className="w-7 h-7 shrink-0"
                              />
                            )}
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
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
                              </div>
                              <div className="text-[11px] font-normal text-slate-600 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                                {!sourceMeta.isB2B && !isCash && sourceMeta.agentCompanyName && (
                                  <span className="font-semibold text-sky-800">
                                    {sourceMeta.agentCompanyName} ·
                                  </span>
                                )}
                                <span className="font-medium text-slate-700">
                                  {sourceMeta.walletName || (isCash ? 'নগদ ক্যাশ' : '')}
                                </span>
                                {!isCash && sourceMeta.walletNumber && (
                                  <span className="font-mono text-[10px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                                    {sourceMeta.walletNumber}
                                  </span>
                                )}
                                {tx.isDue && <span className="text-amber-700 font-semibold">· বাকিতে</span>}
                                {tx.b2bPaymentMode === 'credit' && (
                                  <span className="text-pink-700 font-semibold">· ক্রেডিট</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">
                          {tx.customerPhone && (
                            <div className="font-mono font-medium text-slate-900">
                              {tx.customerPhone}
                            </div>
                          )}
                          {(tx.customerName || tx.note) && (
                            <div className="text-slate-500 truncate max-w-[220px]">
                              {[tx.customerName, tx.note].filter(Boolean).join(' · ')}
                            </div>
                          )}
                          {tx.transactionId && (
                            <div className="mt-1">
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                                TrxID: {tx.transactionId}
                              </span>
                            </div>
                          )}
                          {!tx.customerPhone && !tx.customerName && !tx.note && !tx.transactionId && (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                          {formatMoney(tx.amount, numeralMode)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                          {tx.commission > 0
                            ? formatMoney(tx.commission, numeralMode)
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {categoryTab === 'recharge_loads' && (
          filteredRechargeLoads.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              এই তারিখে কোনো রিচার্জ লোডের রেকর্ড নেই।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredRechargeLoads.map((rl) => (
                <div
                  key={rl.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <SimOperatorIcon operator={rl.operator} className="w-8 h-8 shrink-0" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900">
                        <span className="truncate">{rl.rechargeLabel}</span>
                        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          নগদ ক্যাশ
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span>
                          {formatDateLabel(rl.dateStr, numeralMode)} ·{' '}
                          {formatTimeLabel(rl.timestamp, numeralMode)}
                        </span>
                        {rl.rechargePhone && (
                          <span className="font-mono">· {rl.rechargePhone}</span>
                        )}
                        {rl.transactionId && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                            TrxID: {rl.transactionId}
                          </span>
                        )}
                        {rl.note && <span>· {rl.note}</span>}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-sky-700 shrink-0">
                    {formatMoney(rl.amount, numeralMode)}
                  </span>
                </div>
              ))}
            </div>
          )
        )}

        {categoryTab === 'due_collections' && (
          filteredDueCollections.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              এই তারিখে কোনো বাকি আদায়ের রেকর্ড নেই।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredDueCollections.map((c) => {
                const sourceMeta = resolveSourceMeta({
                  walletId: c.bankId || c.targetWalletId,
                  sourceKind: c.sourceKind ?? (c.bankId ? 'bank_account' : undefined),
                  method: c.method,
                  paymentMode: c.paymentMode,
                  paymentMethod: c.paymentMethod,
                  isOnlinePayment: c.isOnlinePayment,
                  savedName: c.bankName || c.targetWalletName,
                  savedNumber: c.accountNumber || c.targetWalletNumber,
                  savedCompany: c.agentCompanyName,
                  wallets,
                  rechargeNumbers,
                  bankAccounts,
                });
                const rn = sourceMeta.rechargeNumber;
                const w = sourceMeta.wallet;
                const ba = sourceMeta.bankAccount;
                const isCash = sourceMeta.isCash;
                return (
                  <div
                    key={c.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {sourceMeta.isBank ? (
                        <BankBrandIcon color={ba?.color} className="w-8 h-8 shrink-0" />
                      ) : rn ? (
                        <SimOperatorIcon operator={rn.operator} className="w-8 h-8 shrink-0" />
                      ) : (
                        <ProviderColorIcon
                          provider={w?.provider ?? (isCash ? 'cash' : 'bank')}
                          className="w-8 h-8 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900">
                          <span className="truncate">{c.personName}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                              isCash
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            }`}
                          >
                            {sourceMeta.paymentMethodLabel}
                          </span>
                          {!isCash && sourceMeta.agentCompanyName && (
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                              {sourceMeta.agentCompanyName}
                            </span>
                          )}
                          <span className="text-xs font-medium text-slate-600 truncate">
                            {isCash ? 'নগদ ক্যাশ' : sourceMeta.walletName}
                          </span>
                          {!isCash && sourceMeta.walletNumber && (
                            <span className="font-mono text-[11px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                              {sourceMeta.walletNumber}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>
                            {formatDateLabel(c.dateStr, numeralMode)} ·{' '}
                            {formatTimeLabel(c.timestamp, numeralMode)}
                          </span>
                          {c.phone && <span className="font-mono">· গ্রাহক: {c.phone}</span>}
                          {c.transactionId && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                              TrxID: {c.transactionId}
                            </span>
                          )}
                          {c.note && <span>· {c.note}</span>}
                        </p>
                        {((c.noteBreakdown && c.noteBreakdown.length > 0) ||
                          typeof c.totalSubmitted === 'number') && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                            {c.noteBreakdown?.map((nb, idx) => (
                              <span
                                key={`${nb.denomination}-${idx}`}
                                className="px-1.5 py-0.5 rounded bg-violet-50 border border-violet-200 font-mono font-bold text-violet-900"
                              >
                                {formatCount(nb.denomination, numeralMode)}×
                                {formatCount(nb.count, numeralMode)} ={' '}
                                {formatMoney(nb.total, numeralMode)}
                              </span>
                            ))}
                            {typeof c.shortOrExcessAmount === 'number' &&
                              c.shortOrExcessAmount < 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-red-50 border border-red-200 font-bold text-red-700">
                                  কম: {formatMoney(Math.abs(c.shortOrExcessAmount), numeralMode)}
                                </span>
                              )}
                            {typeof c.shortOrExcessAmount === 'number' &&
                              c.shortOrExcessAmount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 font-bold text-emerald-700">
                                  অতিরিক্ত: {formatMoney(c.shortOrExcessAmount, numeralMode)}
                                </span>
                              )}
                          </div>
                        )}
                      </div>
                    </div>
                    <span
                      className={`font-mono font-bold shrink-0 ${
                        c.kind === 'payable' ? 'text-pink-700' : 'text-emerald-700'
                      }`}
                    >
                      {c.kind === 'payable' ? '-' : '+'}
                      {formatMoney(c.amount, numeralMode)}
                    </span>
                  </div>
                );
              })}
            </div>
          )
        )}

        {categoryTab === 'expenses' && (
          filteredExpenses.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              এই তারিখে কোনো খরচের রেকর্ড নেই।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredExpenses.map((ex) => {
                const sourceMeta = resolveSourceMeta({
                  walletId: ex.bankId || ex.sourceWalletId,
                  sourceKind: ex.sourceKind ?? (ex.bankId ? 'bank_account' : undefined),
                  paymentMode: ex.paymentMode,
                  paymentMethod: ex.paymentMethod,
                  isOnlinePayment: ex.isOnlinePayment,
                  isFromCash: ex.isFromCash,
                  savedName: ex.bankName || ex.sourceWalletName,
                  savedNumber: ex.accountNumber || ex.sourceWalletNumber,
                  savedCompany: ex.agentCompanyName,
                  wallets,
                  rechargeNumbers,
                  bankAccounts,
                });
                const rn = sourceMeta.rechargeNumber;
                const w = sourceMeta.wallet;
                const ba = sourceMeta.bankAccount;
                const isCash = sourceMeta.isCash;
                return (
                  <div
                    key={ex.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {sourceMeta.isBank ? (
                        <BankBrandIcon color={ba?.color} className="w-8 h-8 shrink-0" />
                      ) : rn ? (
                        <SimOperatorIcon operator={rn.operator} className="w-8 h-8 shrink-0" />
                      ) : (
                        <ProviderColorIcon
                          provider={w?.provider ?? (isCash ? 'cash' : 'other')}
                          className="w-8 h-8 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900">
                          <span className="truncate">{ex.note || 'দোকানের খরচ'}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                              isCash
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            }`}
                          >
                            {sourceMeta.paymentMethodLabel}
                          </span>
                          {!isCash && sourceMeta.agentCompanyName && (
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                              {sourceMeta.agentCompanyName}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>
                            {formatDateLabel(ex.dateStr, numeralMode)} ·{' '}
                            {formatTimeLabel(ex.timestamp, numeralMode)} · মাধ্যম:{' '}
                            {sourceMeta.walletName}
                          </span>
                          {!isCash && sourceMeta.walletNumber && (
                            <span className="font-mono text-slate-700 font-semibold">
                              ({sourceMeta.walletNumber})
                            </span>
                          )}
                          {ex.transactionId && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                              TrxID: {ex.transactionId}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-rose-700 shrink-0">
                      -{formatMoney(ex.amount, numeralMode)}
                    </span>
                  </div>
                );
              })}
            </div>
          )
        )}

        {categoryTab === 'debt_payments' && (
          filteredDebtPayments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              এই তারিখে কোনো দেনা পরিশোধের রেকর্ড নেই।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredDebtPayments.map((dp) => {
                const sourceMeta = resolveSourceMeta({
                  walletId: dp.bankId || dp.sourceWalletId,
                  sourceKind: dp.sourceKind ?? (dp.bankId ? 'bank_account' : undefined),
                  paymentMode: dp.paymentMode,
                  paymentMethod: dp.paymentMethod,
                  isOnlinePayment: dp.isOnlinePayment,
                  isFromCash: dp.isFromCash,
                  savedName: dp.bankName || dp.sourceWalletName,
                  savedNumber: dp.accountNumber || dp.sourceWalletNumber,
                  savedCompany: dp.agentCompanyName,
                  wallets,
                  rechargeNumbers,
                  bankAccounts,
                });
                const rn = sourceMeta.rechargeNumber;
                const w = sourceMeta.wallet;
                const ba = sourceMeta.bankAccount;
                const isCash = sourceMeta.isCash;
                return (
                  <div
                    key={dp.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {sourceMeta.isBank ? (
                        <BankBrandIcon color={ba?.color} className="w-8 h-8 shrink-0" />
                      ) : rn ? (
                        <SimOperatorIcon operator={rn.operator} className="w-8 h-8 shrink-0" />
                      ) : (
                        <ProviderColorIcon
                          provider={w?.provider ?? (isCash ? 'cash' : 'other')}
                          className="w-8 h-8 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900">
                          <span className="truncate">
                            {dp.personName || dp.note || 'দেনা পরিশোধ'}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                              isCash
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            }`}
                          >
                            {sourceMeta.paymentMethodLabel}
                          </span>
                          {!isCash && sourceMeta.agentCompanyName && (
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                              {sourceMeta.agentCompanyName}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>
                            {formatDateLabel(dp.dateStr, numeralMode)} ·{' '}
                            {formatTimeLabel(dp.timestamp, numeralMode)} · মাধ্যম:{' '}
                            {sourceMeta.walletName}
                          </span>
                          {!isCash && sourceMeta.walletNumber && (
                            <span className="font-mono text-slate-700 font-semibold">
                              ({sourceMeta.walletNumber})
                            </span>
                          )}
                          {dp.phone && <span className="font-mono">· {dp.phone}</span>}
                          {dp.transactionId && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                              TrxID: {dp.transactionId}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-pink-700 shrink-0">
                      -{formatMoney(dp.amount, numeralMode)}
                    </span>
                  </div>
                );
              })}
            </div>
          )
        )}

        {categoryTab === 'cash_withdrawals' && (
          filteredWithdrawals.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              এই তারিখে কোনো ক্যাশ উত্তোলনের রেকর্ড নেই।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredWithdrawals.map((cw) => {
                const sourceMeta = resolveSourceMeta({
                  walletId: cw.bankId || cw.sourceWalletId,
                  sourceKind: cw.sourceKind ?? (cw.bankId ? 'bank_account' : undefined),
                  paymentMode: cw.paymentMode,
                  paymentMethod: cw.paymentMethod,
                  isOnlinePayment: cw.isOnlinePayment,
                  isFromCash: cw.isFromCash,
                  savedName: cw.bankName || cw.sourceWalletName,
                  savedNumber: cw.accountNumber || cw.sourceWalletNumber,
                  savedCompany: cw.agentCompanyName,
                  wallets,
                  rechargeNumbers,
                  bankAccounts,
                });
                const w = sourceMeta.wallet;
                const ba = sourceMeta.bankAccount;
                const isCash = sourceMeta.isCash;
                return (
                  <div
                    key={cw.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {sourceMeta.isBank ? (
                        <BankBrandIcon color={ba?.color} className="w-8 h-8 shrink-0" />
                      ) : (
                        <ProviderColorIcon
                          provider={w?.provider ?? (isCash ? 'cash' : 'other')}
                          className="w-8 h-8 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900">
                          <span className="truncate">
                            {isCash
                              ? 'নগদ ক্যাশ থেকে উত্তোলন'
                              : `${sourceMeta.walletName} → নগদ ক্যাশ`}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                              isCash
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            }`}
                          >
                            {sourceMeta.paymentMethodLabel}
                          </span>
                          {!isCash && sourceMeta.agentCompanyName && (
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                              {sourceMeta.agentCompanyName}
                            </span>
                          )}
                          {!isCash && sourceMeta.walletNumber && (
                            <span className="font-mono text-[11px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                              {sourceMeta.walletNumber}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>
                            {formatDateLabel(cw.dateStr, numeralMode)} ·{' '}
                            {formatTimeLabel(cw.timestamp, numeralMode)}
                          </span>
                          {cw.transactionId && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                              TrxID: {cw.transactionId}
                            </span>
                          )}
                          {cw.note && <span>· {cw.note}</span>}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-indigo-700 shrink-0">
                      {formatMoney(cw.amount, numeralMode)}
                    </span>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>
    </div>
  );
}
