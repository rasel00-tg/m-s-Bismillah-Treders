import { useMemo, useState } from 'react';
import { CheckCircle2, Edit3, Plus, Trash2 } from 'lucide-react';
import type {
  BankAccount,
  CashWithdrawalRecord,
  DebtPaymentRecord,
  DueCollectionMethod,
  DueCollectionRecord,
  DueRecord,
  ExpenseRecord,
  NoteBreakdownItem,
  NumeralMode,
  PaymentSourceKind,
  RechargeLoadRecord,
  RechargeNumber,
  Transaction,
  TransactionType,
  Wallet,
} from '../types/ledger';
import { RECHARGE_OPERATOR_META } from '../utils/defaults';
import {
  formatCount,
  formatDateLabel,
  formatMoney,
  formatTimeLabel,
} from '../utils/format';
import {
  computeActiveDueTotals,
  formatPercentFromPerThousand,
  getCommissionPerThousand,
  getDueRemainingAmount,
  getDueTypeBadgeLabel,
  isB2BDueRecord,
  isCashWalletEntity,
  isDueActive,
  resolveDueRecordMeta,
  resolveSourceMeta,
  sortDuesPendingFirst,
} from '../utils/ledger';
import {
  BankBrandIcon,
  DebtPayColorIcon,
  DueBookColorIcon,
  ExpenseColorIcon,
  ProviderColorIcon,
  RechargeLoadColorIcon,
  SimOperatorIcon,
  WithdrawColorIcon,
} from './ColorIcons';
import { DueCollectionModal } from './DueCollectionModal';
import { RechargeNumberForm } from './RechargeNumberForm';

type DuesTabId =
  | 'dues'
  | 'due_collect'
  | 'collections'
  | 'expenses'
  | 'debt_payments'
  | 'withdrawals'
  | 'recharge';

interface DuesAndExpensesViewProps {
  dues: DueRecord[];
  dueCollections: DueCollectionRecord[];
  expensesLog: ExpenseRecord[];
  debtPayments: DebtPaymentRecord[];
  cashWithdrawals: CashWithdrawalRecord[];
  rechargeNumbers: RechargeNumber[];
  rechargeLoads: RechargeLoadRecord[];
  wallets: Wallet[];
  bankAccounts: BankAccount[];
  transactions?: Transaction[];
  liveBalances: Record<string, number>;
  rechargeBalances: Record<string, number>;
  bankBalances: Record<string, number>;
  cashBalance: number;
  totalReceivableLive: number;
  totalPayableLive: number;
  numeralMode: NumeralMode;
  onSettleDue: (
    dueId: string,
    amount: number,
    method: DueCollectionMethod,
    targetWalletId?: string,
    note?: string,
    targetSourceKind?: PaymentSourceKind,
    transactionId?: string,
    extra?: {
      noteBreakdown?: NoteBreakdownItem[];
      totalSubmitted?: number;
      dueAmount?: number;
      shortOrExcessAmount?: number;
    }
  ) => Promise<void>;
  onSaveRechargeNumber: (
    rn: Omit<RechargeNumber, 'id' | 'sortOrder'> & { id?: string }
  ) => Promise<RechargeNumber>;
  onDeleteRechargeNumber: (id: string) => Promise<void>;
  onOpenRechargeLoad: () => void;
  onQuickTransaction: (type: TransactionType) => void;
}

export function DuesAndExpensesView({
  dues,
  dueCollections,
  expensesLog,
  debtPayments,
  cashWithdrawals,
  rechargeNumbers,
  rechargeLoads,
  wallets,
  bankAccounts,
  transactions = [],
  liveBalances,
  rechargeBalances,
  bankBalances,
  cashBalance,
  numeralMode,
  onSettleDue,
  onSaveRechargeNumber,
  onDeleteRechargeNumber,
  onOpenRechargeLoad,
  onQuickTransaction,
}: DuesAndExpensesViewProps) {
  const [subTab, setSubTab] = useState<DuesTabId>('dues');
  const [activeDueModal, setActiveDueModal] = useState<DueRecord | null>(null);
  const [duesFilter, setDuesFilter] = useState<string>('all');
  const [collectFilter, setCollectFilter] = useState<string>('all');

  // Recharge Number Edit State
  const [editingSim, setEditingSim] = useState<RechargeNumber | null>(null);

  const digitalWallets = useMemo(
    () => wallets.filter((w) => !isCashWalletEntity(w)),
    [wallets]
  );

  const sortedAllDues = useMemo(() => sortDuesPendingFirst(dues), [dues]);
  const receivableDues = useMemo(
    () => sortedAllDues.filter((d) => d.kind === 'receivable'),
    [sortedAllDues]
  );
  const activeDueTotals = useMemo(() => computeActiveDueTotals(dues), [dues]);

  const matchesDueFilter = (due: DueRecord, filterKey: string): boolean => {
    if (filterKey === 'all') return true;
    const meta = resolveDueRecordMeta(
      due,
      wallets,
      rechargeNumbers,
      transactions,
      bankAccounts
    );
    const isB2B = isB2BDueRecord(due, transactions) || meta.sourceMeta.isB2B;
    if (filterKey === 'b2b') return isB2B;
    if (filterKey === 'flexiload') {
      return meta.sourceMeta.isSim || meta.typeCode === 'recharge';
    }
    if (filterKey === 'banking') {
      return meta.sourceMeta.isBank || meta.typeCode.startsWith('bank_');
    }
    if (filterKey === 'cash_due') {
      return (
        due.kind === 'receivable' &&
        (meta.typeCode === 'due_given' || meta.sourceMeta.isCash)
      );
    }
    if (filterKey === 'payable') {
      return due.kind === 'payable';
    }
    if (filterKey.startsWith('wallet:')) {
      const targetId = filterKey.slice('wallet:'.length);
      return meta.sourceMeta.wallet?.id === targetId || due.walletId === targetId;
    }
    if (filterKey.startsWith('sim:')) {
      const targetId = filterKey.slice('sim:'.length);
      return (
        meta.sourceMeta.rechargeNumber?.id === targetId || due.simId === targetId
      );
    }
    if (filterKey.startsWith('bank:')) {
      const targetId = filterKey.slice('bank:'.length);
      return (
        meta.sourceMeta.bankAccount?.id === targetId || due.bankId === targetId
      );
    }
    return true;
  };

  const filteredAllDues = useMemo(
    () => sortedAllDues.filter((d) => matchesDueFilter(d, duesFilter)),
    [sortedAllDues, duesFilter, wallets, rechargeNumbers, transactions, bankAccounts]
  );

  const filteredReceivableDues = useMemo(
    () => receivableDues.filter((d) => matchesDueFilter(d, collectFilter)),
    [receivableDues, collectFilter, wallets, rechargeNumbers, transactions, bankAccounts]
  );

  const filteredCollectStats = useMemo(() => {
    let pendingSum = 0;
    let paidSum = 0;
    for (const d of filteredReceivableDues) {
      pendingSum += getDueRemainingAmount(d);
      paidSum += Number.isFinite(d.paidAmount) ? d.paidAmount : 0;
    }
    return {
      pendingSum: Math.round(pendingSum * 100) / 100,
      paidSum: Math.round(paidSum * 100) / 100,
    };
  }, [filteredReceivableDues]);

  const duesFilterChips = useMemo(() => {
    const chips: { key: string; label: string; activeClass: string }[] = [
      { key: 'all', label: 'সব', activeClass: 'bg-slate-900 text-white' },
      { key: 'b2b', label: 'বিটুবি (B2B)', activeClass: 'bg-violet-600 text-white' },
      ...digitalWallets.map((w) => ({
        key: `wallet:${w.id}`,
        label: w.name,
        activeClass: 'bg-indigo-600 text-white',
      })),
      { key: 'flexiload', label: 'ফ্লেক্সিলোড', activeClass: 'bg-sky-600 text-white' },
      { key: 'banking', label: 'ব্যাংকিং', activeClass: 'bg-teal-700 text-white' },
      { key: 'cash_due', label: 'নগদ বাকি', activeClass: 'bg-emerald-600 text-white' },
      { key: 'payable', label: 'দেনা', activeClass: 'bg-pink-700 text-white' },
    ];
    return chips;
  }, [digitalWallets]);

  const collectFilterChips = useMemo(() => {
    const chips: { key: string; label: string; activeClass: string }[] = [
      { key: 'all', label: 'সব ওয়ালেট', activeClass: 'bg-slate-900 text-white' },
      { key: 'b2b', label: 'বিটুবি (B2B)', activeClass: 'bg-violet-600 text-white' },
      ...digitalWallets.map((w) => ({
        key: `wallet:${w.id}`,
        label: w.name,
        activeClass: 'bg-indigo-600 text-white',
      })),
      ...rechargeNumbers.map((rn) => ({
        key: `sim:${rn.id}`,
        label: rn.label,
        activeClass: 'bg-sky-600 text-white',
      })),
      ...bankAccounts.map((ba) => ({
        key: `bank:${ba.id}`,
        label: ba.bankName,
        activeClass: 'bg-teal-700 text-white',
      })),
      { key: 'cash_due', label: 'নগদ ক্যাশ', activeClass: 'bg-emerald-600 text-white' },
    ];
    return chips;
  }, [digitalWallets, rechargeNumbers, bankAccounts]);

  const tabs: { id: DuesTabId; label: string; colorClass: string }[] = [
    { id: 'dues', label: 'চলমান বাকি / দেনা', colorClass: 'bg-amber-600 text-white' },
    { id: 'due_collect', label: 'বাকি আদায়', colorClass: 'bg-violet-600 text-white' },
    { id: 'collections', label: 'বাকি আদায় হিস্ট্রি', colorClass: 'bg-emerald-600 text-white' },
    { id: 'expenses', label: 'দোকানের খরচ', colorClass: 'bg-rose-600 text-white' },
    { id: 'debt_payments', label: 'দেনা পরিশোধ', colorClass: 'bg-pink-700 text-white' },
    { id: 'withdrawals', label: 'ক্যাশ উত্তোলন', colorClass: 'bg-indigo-600 text-white' },
    { id: 'recharge', label: 'রিচার্জ সিম ও লোড', colorClass: 'bg-sky-600 text-white' },
  ];

  const renderDueCard = (due: DueRecord) => {
    const active = isDueActive(due);
    const remaining = getDueRemainingAmount(due);
    const meta = resolveDueRecordMeta(
      due,
      wallets,
      rechargeNumbers,
      transactions,
      bankAccounts
    );
    const rn = meta.sourceMeta.rechargeNumber;
    const w = meta.sourceMeta.wallet;
    const ba = meta.sourceMeta.bankAccount;
    const isCash = meta.sourceMeta.isCash;
    const isB2B = isB2BDueRecord(due, transactions) || meta.sourceMeta.isB2B;
    const displayWalletName = isCash ? 'নগদ ক্যাশ' : meta.sourceMeta.walletName;
    const hasPaymentBadge =
      meta.hasSource || Boolean(due.paymentMethod || due.paymentMode);

    return (
      <div
        key={due.id}
        data-testid={`due-row-${due.id}`}
        data-due-active={active ? 'true' : 'false'}
        className={`p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
          active ? 'bg-white hover:bg-slate-50/70' : 'bg-slate-50/70 opacity-85'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          {meta.sourceMeta.isBank ? (
            <BankBrandIcon color={ba?.color} className="w-9 h-9 shrink-0 mt-0.5" />
          ) : rn ? (
            <SimOperatorIcon operator={rn.operator} className="w-9 h-9 shrink-0 mt-0.5" />
          ) : meta.hasSource ? (
            <ProviderColorIcon
              provider={w?.provider ?? (isCash ? 'cash' : 'bank')}
              className="w-9 h-9 shrink-0 mt-0.5"
            />
          ) : (
            <DueBookColorIcon className="w-9 h-9 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-sm sm:text-base text-slate-900 break-words">
                {meta.partyName}
              </span>
              {meta.phone && (
                <span className="font-mono text-xs font-medium text-slate-600">
                  ({meta.phone})
                </span>
              )}
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                  isB2B
                    ? 'bg-violet-50 text-violet-800 border-violet-200'
                    : due.kind === 'receivable'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-pink-50 text-pink-800 border-pink-200'
                }`}
              >
                {meta.typeLabel}
              </span>
              <span
                className={`text-xs font-semibold ${
                  due.kind === 'receivable' ? 'text-amber-700' : 'text-pink-700'
                }`}
              >
                {due.kind === 'receivable' ? 'পাওনা' : 'দেনা'}
              </span>
              {!active && (
                <span
                  data-testid={`due-status-badge-${due.id}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {due.kind === 'receivable' ? 'আদায় সম্পন্ন' : 'পরিশোধিত'}
                </span>
              )}
            </div>

            {(meta.hasSource || hasPaymentBadge) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {hasPaymentBadge && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                      isCash
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    }`}
                  >
                    {meta.sourceMeta.paymentMethodLabel}
                  </span>
                )}
                {meta.sourceMeta.isSim && meta.sourceMeta.operatorLabel && (
                  <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                    {meta.sourceMeta.operatorLabel}
                  </span>
                )}
                {!isCash &&
                  meta.sourceMeta.agentCompanyName &&
                  meta.sourceMeta.agentCompanyName !== meta.sourceMeta.operatorLabel && (
                    <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-violet-50 text-violet-800 border border-violet-200">
                      {isB2B
                        ? `এজেন্ট কোম্পানি: ${meta.sourceMeta.agentCompanyName}`
                        : meta.sourceMeta.agentCompanyName}
                    </span>
                  )}
                {displayWalletName && (
                  <span className="text-xs font-semibold text-slate-700">
                    {displayWalletName}
                  </span>
                )}
                {!isCash && meta.sourceMeta.walletNumber && (
                  <span className="font-mono text-[11px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                    {meta.sourceMeta.walletNumber}
                  </span>
                )}
              </div>
            )}

            <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>
                {formatDateLabel(due.dateStr, numeralMode)}
                {meta.timestamp
                  ? ` · ${formatTimeLabel(meta.timestamp, numeralMode)}`
                  : ''}
              </span>
              {meta.transactionId && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                  TrxID: {meta.transactionId}
                </span>
              )}
              {meta.note && <span className="break-words">· {meta.note}</span>}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
          <div className="text-right">
            <p
              className={`text-sm font-bold font-mono tabular-nums ${
                active ? 'text-slate-900' : 'text-emerald-700'
              }`}
            >
              {active
                ? `বাকি: ${formatMoney(remaining, numeralMode)}`
                : due.kind === 'receivable'
                ? 'আদায় সম্পন্ন'
                : 'পরিশোধিত'}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-slate-500">
              মোট {formatMoney(due.totalAmount, numeralMode)} ·{' '}
              {due.kind === 'receivable' ? 'আদায়' : 'পরিশোধ'}{' '}
              {formatMoney(due.paidAmount, numeralMode)}
            </p>
          </div>

          {active && (
            <button
              type="button"
              data-testid={`settle-due-btn-${due.id}`}
              onClick={() => setActiveDueModal(due)}
              className={`px-3.5 py-2 text-xs font-bold text-white rounded-xl cursor-pointer whitespace-nowrap ${
                isB2B
                  ? 'bg-violet-600 hover:bg-violet-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {due.kind === 'receivable' ? 'বাকি আদায়' : 'দেনা পরিশোধ'}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            বাকি, খরচ, উত্তোলন ও রিচার্জ
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            বাকি আদায়, দোকানের খরচ, দেনা পরিশোধ, ক্যাশ উত্তোলন ও রিচার্জ সিম পরিচালনা করুন
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => onQuickTransaction('expense')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-rose-600 text-white rounded-xl hover:bg-rose-700 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>খরচ এন্ট্রি</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickTransaction('cash_withdraw')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ক্যাশ উত্তোলন</span>
          </button>
          <button
            type="button"
            onClick={onOpenRechargeLoad}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-sky-600 text-white rounded-xl hover:bg-sky-700 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>রিচার্জ লোড</span>
          </button>
        </div>
      </div>

      {/* Colorful Totals Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
        <div className="h-full flex flex-col justify-between min-w-0 rounded-2xl p-3.5 sm:p-4 bg-linear-to-br from-amber-500 to-orange-600 text-white shadow-xs">
          <p className="text-xs font-medium text-amber-50">মোট বাকি (পাওনা)</p>
          <p className="text-lg sm:text-2xl font-bold font-mono tabular-nums mt-1 truncate">
            {formatMoney(activeDueTotals.totalReceivable, numeralMode)}
          </p>
        </div>
        <div className="h-full flex flex-col justify-between min-w-0 rounded-2xl p-3.5 sm:p-4 bg-linear-to-br from-pink-600 to-rose-700 text-white shadow-xs">
          <p className="text-xs font-medium text-pink-50">মোট দেনা</p>
          <p className="text-lg sm:text-2xl font-bold font-mono tabular-nums mt-1 truncate">
            {formatMoney(activeDueTotals.totalPayable, numeralMode)}
          </p>
        </div>
        <div className="h-full flex flex-col justify-between min-w-0 rounded-2xl p-3.5 sm:p-4 bg-linear-to-br from-rose-500 to-red-700 text-white shadow-xs">
          <p className="text-xs font-medium text-rose-50">মোট খরচ রেকর্ড</p>
          <p className="text-lg sm:text-2xl font-bold font-mono tabular-nums mt-1 truncate">
            {formatMoney(
              expensesLog.reduce((s, e) => s + e.amount, 0),
              numeralMode
            )}
          </p>
        </div>
        <div className="h-full flex flex-col justify-between min-w-0 rounded-2xl p-3.5 sm:p-4 bg-linear-to-br from-sky-500 to-blue-700 text-white shadow-xs">
          <p className="text-xs font-medium text-sky-50">মোট রিচার্জ লোড</p>
          <p className="text-lg sm:text-2xl font-bold font-mono tabular-nums mt-1 truncate">
            {formatMoney(
              rechargeLoads.reduce((s, r) => s + r.amount, 0),
              numeralMode
            )}
          </p>
        </div>
      </div>

      {/* Category Sub-Tabs */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full min-w-0">
        {tabs.map((tab, idx) => {
          const active = subTab === tab.id;
          const isLastOdd = idx === tabs.length - 1 && tabs.length % 2 === 1;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`w-full sm:w-auto min-w-0 px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs font-bold rounded-xl transition-all cursor-pointer truncate text-center ${
                isLastOdd ? 'col-span-2 sm:col-span-1' : ''
              } ${
                active
                  ? `${tab.colorClass} shadow-xs`
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Active & Paid Dues/Payables (Pending always top, Paid bottom, Read-Only except Settle) */}
      {subTab === 'dues' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-100 bg-amber-50/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                চলমান বাকি ও দেনার তালিকা
              </h2>
              <span className="text-xs font-medium text-slate-500">
                মোট {formatCount(filteredAllDues.length, numeralMode)} টি রেকর্ড
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="বাকি ও দেনা ক্যাটাগরি ফিল্টার">
              {duesFilterChips.map((chip) => {
                const active = duesFilter === chip.key;
                return (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setDuesFilter(chip.key)}
                    className={`px-3 py-1.5 text-[11px] font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? `${chip.activeClass} shadow-xs`
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredAllDues.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              এই ফিল্টারে কোনো বাকি বা দেনা পাওয়া যায়নি।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredAllDues.map(renderDueCard)}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Dedicated Due Collection Hub (All Receivables including B2B + Wallet Filters) */}
      {subTab === 'due_collect' && (
        <div className="bg-white border border-violet-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-violet-100 bg-violet-50/50 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  বাকি আদায় (বিটুবিসহ সকল বাকি হিসাব)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  বিটুবি বাকি আদায়ে আলাদা নোট/ভাংতি গণনা ও কম/বেশি অ্যালার্ট চালু থাকবে
                </p>
              </div>
              <span className="text-xs font-medium text-violet-800">
                মোট {formatCount(filteredReceivableDues.length, numeralMode)} টি রেকর্ড
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="ওয়ালেট ক্যাটাগরি ফিল্টার">
              {collectFilterChips.map((chip) => {
                const active = collectFilter === chip.key;
                return (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setCollectFilter(chip.key)}
                    className={`px-3 py-1.5 text-[11px] font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? `${chip.activeClass} shadow-xs`
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="bg-white border border-amber-200 rounded-xl px-3.5 py-2.5">
                <p className="text-[11px] text-slate-500">ফিল্টারকৃত মোট বাকি</p>
                <p className="text-sm sm:text-base font-bold font-mono text-amber-700">
                  {formatMoney(filteredCollectStats.pendingSum, numeralMode)}
                </p>
              </div>
              <div className="bg-white border border-emerald-200 rounded-xl px-3.5 py-2.5">
                <p className="text-[11px] text-slate-500">ফিল্টারকৃত মোট আদায়</p>
                <p className="text-sm sm:text-base font-bold font-mono text-emerald-700">
                  {formatMoney(filteredCollectStats.paidSum, numeralMode)}
                </p>
              </div>
            </div>
          </div>

          {filteredReceivableDues.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              এই ক্যাটাগরিতে কোনো পাওনা / বাকি নেই।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredReceivableDues.map(renderDueCard)}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Due Collections History */}
      {subTab === 'collections' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-100 bg-emerald-50/50 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              বাকি আদায় হিস্ট্রি
            </h2>
            <span className="text-xs font-mono font-bold text-emerald-700">
              মোট:{' '}
              {formatMoney(
                dueCollections.reduce((s, c) => s + c.amount, 0),
                numeralMode
              )}
            </span>
          </div>
          {dueCollections.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              এখনো কোনো বাকি আদায়ের রেকর্ড নেই।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dueCollections.map((c) => {
                const partyName =
                  c.personName ||
                  c.customerName ||
                  c.partyName ||
                  (c.kind === 'payable' ? 'পাওনাদার / ডিস্ট্রিবিউটর' : 'কাস্টমার');
                const partyPhone = c.phone || c.customerPhone || '';
                const typeLabel =
                  c.sourceType ||
                  getDueTypeBadgeLabel(
                    c.transactionType ||
                      (c.kind === 'payable' ? 'payable_paid' : 'due_collected'),
                    c.kind
                  );
                const sourceMeta = resolveSourceMeta({
                  walletId: c.bankId || c.targetWalletId || c.simId || '',
                  sourceKind:
                    c.sourceKind ??
                    (c.bankId
                      ? 'bank_account'
                      : c.simId
                      ? 'recharge_number'
                      : undefined),
                  method: c.method,
                  paymentMode: c.paymentMode,
                  paymentMethod: c.paymentMethod,
                  isOnlinePayment: c.isOnlinePayment,
                  savedName: c.bankName || c.targetWalletName || c.serviceName,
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
                const displayWalletName = isCash
                  ? 'নগদ ক্যাশ'
                  : sourceMeta.walletName;
                return (
                  <div
                    key={c.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {sourceMeta.isBank ? (
                        <BankBrandIcon
                          color={ba?.color}
                          className="w-8 h-8 shrink-0 mt-0.5"
                        />
                      ) : rn ? (
                        <SimOperatorIcon
                          operator={rn.operator}
                          className="w-8 h-8 shrink-0 mt-0.5"
                        />
                      ) : (
                        <ProviderColorIcon
                          provider={w?.provider ?? (isCash ? 'cash' : 'bank')}
                          className="w-8 h-8 shrink-0 mt-0.5"
                        />
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-slate-900 break-words">
                            {partyName}
                          </span>
                          {partyPhone && (
                            <span className="font-mono text-xs font-medium text-slate-600">
                              ({partyPhone})
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                              c.kind === 'payable'
                                ? 'bg-pink-50 text-pink-800 border-pink-200'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {typeLabel}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                              isCash
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            }`}
                          >
                            {sourceMeta.paymentMethodLabel}
                          </span>
                          {sourceMeta.isSim && sourceMeta.operatorLabel && (
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                              {sourceMeta.operatorLabel}
                            </span>
                          )}
                          {!isCash &&
                            sourceMeta.agentCompanyName &&
                            sourceMeta.agentCompanyName !==
                              sourceMeta.operatorLabel && (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                                {c.kind === 'payable'
                                  ? `এজেন্ট কোম্পানি: ${sourceMeta.agentCompanyName}`
                                  : sourceMeta.agentCompanyName}
                              </span>
                            )}
                          {displayWalletName && (
                            <span className="text-xs font-semibold text-slate-700">
                              {displayWalletName}
                            </span>
                          )}
                          {!isCash && sourceMeta.walletNumber && (
                            <span className="font-mono text-[11px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                              {sourceMeta.walletNumber}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>
                            {formatDateLabel(c.dateStr, numeralMode)} ·{' '}
                            {formatTimeLabel(c.timestamp, numeralMode)}
                          </span>
                          {c.transactionId && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                              TrxID: {c.transactionId}
                            </span>
                          )}
                          {c.note && <span className="break-words">· {c.note}</span>}
                        </p>
                        {((c.noteBreakdown && c.noteBreakdown.length > 0) ||
                          typeof c.totalSubmitted === 'number') && (
                          <div className="mt-1.5 p-2 rounded-xl bg-violet-50/70 border border-violet-200 space-y-1.5">
                            {c.noteBreakdown && c.noteBreakdown.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {c.noteBreakdown.map((nb, idx) => (
                                  <span
                                    key={`${nb.denomination}-${idx}`}
                                    className="px-2 py-0.5 rounded-md bg-white border border-violet-200 font-mono text-[10px] font-bold text-violet-900"
                                  >
                                    {formatCount(nb.denomination, numeralMode)}×
                                    {formatCount(nb.count, numeralMode)} ={' '}
                                    {formatMoney(nb.total, numeralMode)}
                                  </span>
                                ))}
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              {typeof c.totalSubmitted === 'number' && (
                                <span className="text-slate-700 font-semibold">
                                  মোট জমা:{' '}
                                  <strong className="font-mono">
                                    {formatMoney(c.totalSubmitted, numeralMode)}
                                  </strong>
                                </span>
                              )}
                              {typeof c.dueAmount === 'number' && (
                                <span className="text-slate-600">
                                  বাকি ছিল:{' '}
                                  <strong className="font-mono">
                                    {formatMoney(c.dueAmount, numeralMode)}
                                  </strong>
                                </span>
                              )}
                              {typeof c.shortOrExcessAmount === 'number' &&
                                c.shortOrExcessAmount < 0 && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-red-50 border border-red-200 font-bold text-red-700">
                                    কম: {formatMoney(Math.abs(c.shortOrExcessAmount), numeralMode)}
                                  </span>
                                )}
                              {typeof c.shortOrExcessAmount === 'number' &&
                                c.shortOrExcessAmount > 0 && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 font-bold text-emerald-700">
                                    অতিরিক্ত / ফেরত:{' '}
                                    {formatMoney(c.shortOrExcessAmount, numeralMode)}
                                  </span>
                                )}
                              {typeof c.shortOrExcessAmount === 'number' &&
                                c.shortOrExcessAmount === 0 && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 font-bold text-emerald-700">
                                    শতভাগ মিলে গেছে
                                  </span>
                                )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                    <span
                      className={`font-mono font-bold shrink-0 self-end sm:self-center ${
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
          )}
        </div>
      )}

      {/* Tab 3: Shop Expenses */}
      {subTab === 'expenses' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-100 bg-rose-50/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ExpenseColorIcon className="w-7 h-7" />
              <h2 className="text-base font-bold text-slate-900">দোকানের খরচের তালিকা</h2>
            </div>
            <span className="text-xs font-mono font-bold text-rose-700">
              মোট:{' '}
              {formatMoney(
                expensesLog.reduce((s, e) => s + e.amount, 0),
                numeralMode
              )}
            </span>
          </div>
          {expensesLog.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              কোনো খরচ এন্ট্রি নেই।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {expensesLog.map((ex) => {
                const expenseHeading =
                  ex.expenseTitle || ex.note || ex.category || 'দোকানের খরচ';
                const extraNote =
                  ex.note && ex.note.trim() !== expenseHeading.trim()
                    ? ex.note.trim()
                    : '';
                const sourceMeta = resolveSourceMeta({
                  walletId: ex.bankId || ex.sourceWalletId || ex.simId || '',
                  sourceKind:
                    ex.sourceKind ??
                    (ex.bankId
                      ? 'bank_account'
                      : ex.simId
                      ? 'recharge_number'
                      : undefined),
                  paymentMode: ex.paymentMode,
                  paymentMethod: ex.paymentMethod,
                  isOnlinePayment: ex.isOnlinePayment,
                  isFromCash: ex.isFromCash,
                  savedName: ex.bankName || ex.sourceWalletName || ex.serviceName,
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
                const displayWalletName = isCash
                  ? 'নগদ ক্যাশ'
                  : sourceMeta.walletName;
                return (
                  <div
                    key={ex.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {sourceMeta.isBank ? (
                        <BankBrandIcon
                          color={ba?.color}
                          className="w-8 h-8 shrink-0 mt-0.5"
                        />
                      ) : rn ? (
                        <SimOperatorIcon
                          operator={rn.operator}
                          className="w-8 h-8 shrink-0 mt-0.5"
                        />
                      ) : (
                        <ProviderColorIcon
                          provider={w?.provider ?? (isCash ? 'cash' : 'other')}
                          className="w-8 h-8 shrink-0 mt-0.5"
                        />
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-slate-900 break-words">
                            {expenseHeading}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
                            {ex.sourceType || 'দোকানের খরচ'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                              isCash
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            }`}
                          >
                            {sourceMeta.paymentMethodLabel}
                          </span>
                          {sourceMeta.isSim && sourceMeta.operatorLabel && (
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                              {sourceMeta.operatorLabel}
                            </span>
                          )}
                          {!isCash &&
                            sourceMeta.agentCompanyName &&
                            sourceMeta.agentCompanyName !==
                              sourceMeta.operatorLabel && (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                                {sourceMeta.agentCompanyName}
                              </span>
                            )}
                          {displayWalletName && (
                            <span className="text-xs font-semibold text-slate-700">
                              {displayWalletName}
                            </span>
                          )}
                          {!isCash && sourceMeta.walletNumber && (
                            <span className="font-mono text-[11px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                              {sourceMeta.walletNumber}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>
                            {formatDateLabel(ex.dateStr, numeralMode)} ·{' '}
                            {formatTimeLabel(ex.timestamp, numeralMode)}
                          </span>
                          {ex.transactionId && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                              TrxID: {ex.transactionId}
                            </span>
                          )}
                          {extraNote && (
                            <span className="break-words">· {extraNote}</span>
                          )}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-rose-700 shrink-0 self-end sm:self-center">
                      -{formatMoney(ex.amount, numeralMode)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Debt Payments */}
      {subTab === 'debt_payments' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-100 bg-pink-50/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <DebtPayColorIcon className="w-7 h-7" />
              <h2 className="text-base font-bold text-slate-900">দেনা পরিশোধের হিস্ট্রি</h2>
            </div>
            <span className="text-xs font-mono font-bold text-pink-700">
              মোট:{' '}
              {formatMoney(
                debtPayments.reduce((s, d) => s + d.amount, 0),
                numeralMode
              )}
            </span>
          </div>
          {debtPayments.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              কোনো দেনা পরিশোধের রেকর্ড নেই।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {debtPayments.map((dp) => {
                const partyName =
                  dp.personName ||
                  dp.customerName ||
                  dp.partyName ||
                  dp.note ||
                  'দেনা পরিশোধ';
                const partyPhone = dp.phone || dp.customerPhone || '';
                const extraNote =
                  dp.note && dp.note.trim() !== partyName.trim()
                    ? dp.note.trim()
                    : '';
                const sourceMeta = resolveSourceMeta({
                  walletId: dp.bankId || dp.sourceWalletId || dp.simId || '',
                  sourceKind:
                    dp.sourceKind ??
                    (dp.bankId
                      ? 'bank_account'
                      : dp.simId
                      ? 'recharge_number'
                      : undefined),
                  paymentMode: dp.paymentMode,
                  paymentMethod: dp.paymentMethod,
                  isOnlinePayment: dp.isOnlinePayment,
                  isFromCash: dp.isFromCash,
                  savedName: dp.bankName || dp.sourceWalletName || dp.serviceName,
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
                const displayWalletName = isCash
                  ? 'নগদ ক্যাশ'
                  : sourceMeta.walletName;
                return (
                  <div
                    key={dp.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {sourceMeta.isBank ? (
                        <BankBrandIcon
                          color={ba?.color}
                          className="w-8 h-8 shrink-0 mt-0.5"
                        />
                      ) : rn ? (
                        <SimOperatorIcon
                          operator={rn.operator}
                          className="w-8 h-8 shrink-0 mt-0.5"
                        />
                      ) : (
                        <ProviderColorIcon
                          provider={w?.provider ?? (isCash ? 'cash' : 'other')}
                          className="w-8 h-8 shrink-0 mt-0.5"
                        />
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-slate-900 break-words">
                            {partyName}
                          </span>
                          {partyPhone && (
                            <span className="font-mono text-xs font-medium text-slate-600">
                              ({partyPhone})
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-pink-50 text-pink-800 border border-pink-200">
                            {dp.sourceType || 'দেনা পরিশোধ'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                              isCash
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            }`}
                          >
                            {sourceMeta.paymentMethodLabel}
                          </span>
                          {sourceMeta.isSim && sourceMeta.operatorLabel && (
                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                              {sourceMeta.operatorLabel}
                            </span>
                          )}
                          {!isCash &&
                            sourceMeta.agentCompanyName &&
                            sourceMeta.agentCompanyName !==
                              sourceMeta.operatorLabel && (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                                এজেন্ট কোম্পানি: {sourceMeta.agentCompanyName}
                              </span>
                            )}
                          {displayWalletName && (
                            <span className="text-xs font-semibold text-slate-700">
                              {displayWalletName}
                            </span>
                          )}
                          {!isCash && sourceMeta.walletNumber && (
                            <span className="font-mono text-[11px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                              {sourceMeta.walletNumber}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>
                            {formatDateLabel(dp.dateStr, numeralMode)} ·{' '}
                            {formatTimeLabel(dp.timestamp, numeralMode)}
                          </span>
                          {dp.transactionId && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                              TrxID: {dp.transactionId}
                            </span>
                          )}
                          {extraNote && (
                            <span className="break-words">· {extraNote}</span>
                          )}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-pink-700 shrink-0 self-end sm:self-center">
                      -{formatMoney(dp.amount, numeralMode)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 5: Cash Withdrawals */}
      {subTab === 'withdrawals' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-100 bg-indigo-50/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <WithdrawColorIcon className="w-7 h-7" />
              <h2 className="text-base font-bold text-slate-900">ক্যাশ উত্তোলনের হিস্ট্রি</h2>
            </div>
            <span className="text-xs font-mono font-bold text-indigo-700">
              মোট:{' '}
              {formatMoney(
                cashWithdrawals.reduce((s, c) => s + c.amount, 0),
                numeralMode
              )}
            </span>
          </div>
          {cashWithdrawals.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              কোনো ক্যাশ উত্তোলনের রেকর্ড নেই।
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {cashWithdrawals.map((cw) => {
                const sourceMeta = resolveSourceMeta({
                  walletId: cw.bankId || cw.sourceWalletId,
                  sourceKind:
                    cw.sourceKind ?? (cw.bankId ? 'bank_account' : undefined),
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
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {sourceMeta.isBank ? (
                        <BankBrandIcon
                          color={ba?.color}
                          className="w-8 h-8 shrink-0 mt-0.5"
                        />
                      ) : (
                        <ProviderColorIcon
                          provider={w?.provider ?? (isCash ? 'cash' : 'other')}
                          className="w-8 h-8 shrink-0 mt-0.5"
                        />
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-slate-900 break-words">
                            {isCash
                              ? 'নগদ ক্যাশ থেকে উত্তোলন'
                              : `${sourceMeta.walletName} → নগদ ক্যাশ`}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                            ক্যাশ উত্তোলন
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                              isCash
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-200'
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
                        <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span>
                            {formatDateLabel(cw.dateStr, numeralMode)} ·{' '}
                            {formatTimeLabel(cw.timestamp, numeralMode)}
                          </span>
                          {cw.transactionId && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700">
                              TrxID: {cw.transactionId}
                            </span>
                          )}
                          {cw.note && <span className="break-words">· {cw.note}</span>}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-indigo-700 shrink-0 self-end sm:self-center">
                      {formatMoney(cw.amount, numeralMode)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 6: Recharge SIM Numbers & Load History */}
      {subTab === 'recharge' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <div className="bg-white border border-sky-200 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center gap-2.5 pb-1 border-b border-sky-100">
              <RechargeLoadColorIcon className="w-7 h-7 shrink-0" />
              <span className="text-xs font-semibold text-sky-800">
                + নতুন রিচার্জ নম্বর যোগ বা এডিট
              </span>
            </div>
            <RechargeNumberForm
              key={editingSim?.id ?? 'new-dues-sim'}
              initial={editingSim}
              numeralMode={numeralMode}
              onSave={onSaveRechargeNumber}
              onSaved={() => {
                if (editingSim) setEditingSim(null);
              }}
              onCancel={editingSim ? () => setEditingSim(null) : undefined}
            />
          </div>

          <div className="lg:col-span-2 space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="px-5 py-4 border-b border-slate-100 bg-sky-50/50 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  সংরক্ষিত রিচার্জ সিম / নম্বরসমূহ
                </h2>
                <button
                  type="button"
                  onClick={onOpenRechargeLoad}
                  className="px-3 py-1.5 text-xs font-bold bg-sky-600 text-white rounded-lg hover:bg-sky-700 cursor-pointer"
                >
                  + রিচার্জ লোড করুন
                </button>
              </div>
              {rechargeNumbers.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  কোনো রিচার্জ সিম/নম্বর যোগ করা হয়নি। বামের ফর্ম থেকে নতুন নম্বর যোগ করুন।
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {rechargeNumbers.map((rn) => {
                    const bal = rechargeBalances[rn.id] ?? rn.openingBalance;
                    const perThousand = getCommissionPerThousand(rn);
                    return (
                      <div
                        key={rn.id}
                        className="px-5 py-3.5 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <SimOperatorIcon operator={rn.operator} className="w-9 h-9 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">
                              {rn.label}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              <span className="font-mono">
                                {rn.phoneNumber || RECHARGE_OPERATOR_META[rn.operator].label}
                              </span>
                              {' · '}প্রতি হাজারে{' '}
                              <span className="font-mono font-semibold text-teal-700">
                                {formatMoney(perThousand, numeralMode)} (
                                {formatPercentFromPerThousand(perThousand, numeralMode)})
                              </span>
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-sky-800 mr-1">
                            {formatMoney(bal, numeralMode)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingSim(rn)}
                            aria-label={`${rn.label} এডিট`}
                            className="p-2 text-slate-500 hover:text-sky-700 rounded-lg hover:bg-sky-50 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (editingSim?.id === rn.id) setEditingSim(null);
                              void onDeleteRechargeNumber(rn.id);
                            }}
                            aria-label={`${rn.label} মুছুন`}
                            className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">রিচার্জ লোড হিস্ট্রি</h2>
                <span className="text-xs font-mono font-bold text-sky-700">
                  মোট:{' '}
                  {formatMoney(
                    rechargeLoads.reduce((s, r) => s + r.amount, 0),
                    numeralMode
                  )}
                </span>
              </div>
              {rechargeLoads.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  কোনো রিচার্জ লোডের রেকর্ড নেই।
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {rechargeLoads.map((rl) => (
                    <div
                      key={rl.id}
                      className="px-5 py-3 flex items-center justify-between gap-4"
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
                      <span className="font-mono font-bold text-sky-800 shrink-0">
                        {formatMoney(rl.amount, numeralMode)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Due Collection Modal Popup */}
      {activeDueModal && (
        <DueCollectionModal
          due={activeDueModal}
          wallets={wallets}
          rechargeNumbers={rechargeNumbers}
          bankAccounts={bankAccounts}
          transactions={transactions}
          liveBalances={liveBalances}
          rechargeBalances={rechargeBalances}
          bankBalances={bankBalances}
          cashBalance={cashBalance}
          numeralMode={numeralMode}
          onConfirm={async ({
            dueId,
            amount,
            method,
            targetWalletId,
            targetSourceKind,
            transactionId,
            note,
            noteBreakdown,
            totalSubmitted,
            dueAmount,
            shortOrExcessAmount,
          }) => {
            await onSettleDue(
              dueId,
              amount,
              method,
              targetWalletId,
              note,
              targetSourceKind,
              transactionId,
              noteBreakdown !== undefined ||
                totalSubmitted !== undefined ||
                dueAmount !== undefined ||
                shortOrExcessAmount !== undefined
                ? {
                    noteBreakdown,
                    totalSubmitted,
                    dueAmount,
                    shortOrExcessAmount,
                  }
                : undefined
            );
          }}
          onClose={() => setActiveDueModal(null)}
        />
      )}
    </div>
  );
}
