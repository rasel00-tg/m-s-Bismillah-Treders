import { useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import type {
  BankAccount,
  DueCollectionMethod,
  DueRecord,
  InsufficientBalanceInfo,
  NoteBreakdownItem,
  NumeralMode,
  PaymentSourceKind,
  RechargeNumber,
  Transaction,
  Wallet,
} from '../types/ledger';
import {
  formatCount,
  formatDateLabel,
  formatMoney,
  parseFlexibleNumber,
} from '../utils/format';
import {
  STANDARD_NOTE_DENOMINATIONS,
  checkInsufficientBalance,
  computeNoteBreakdownTotal,
  isB2BDueRecord,
  isCashWalletEntity,
} from '../utils/ledger';
import {
  BankBrandIcon,
  DueBookColorIcon,
  ProviderColorIcon,
  SimOperatorIcon,
} from './ColorIcons';
import { InsufficientBalanceModal } from './InsufficientBalanceModal';

interface CustomNoteRow {
  id: string;
  denomStr: string;
  countStr: string;
}

interface DueCollectionModalProps {
  due: DueRecord;
  wallets: Wallet[];
  rechargeNumbers: RechargeNumber[];
  bankAccounts: BankAccount[];
  transactions?: Transaction[];
  isB2B?: boolean;
  liveBalances: Record<string, number>;
  rechargeBalances: Record<string, number>;
  bankBalances: Record<string, number>;
  cashBalance: number;
  numeralMode: NumeralMode;
  onConfirm: (params: {
    dueId: string;
    amount: number;
    method: DueCollectionMethod;
    targetWalletId?: string;
    targetSourceKind?: PaymentSourceKind;
    transactionId?: string;
    note?: string;
    noteBreakdown?: NoteBreakdownItem[];
    totalSubmitted?: number;
    dueAmount?: number;
    shortOrExcessAmount?: number;
  }) => Promise<void>;
  onClose: () => void;
}

export function DueCollectionModal({
  due,
  wallets,
  rechargeNumbers,
  bankAccounts,
  transactions = [],
  isB2B,
  liveBalances,
  rechargeBalances,
  bankBalances,
  cashBalance,
  numeralMode,
  onConfirm,
  onClose,
}: DueCollectionModalProps) {
  const remaining = Math.max(0, Math.round((due.totalAmount - due.paidAmount) * 100) / 100);
  const digitalWallets = useMemo(
    () => wallets.filter((w) => !isCashWalletEntity(w)),
    [wallets]
  );

  const isReceivable = due.kind === 'receivable';
  const isB2BCollect = isReceivable && (isB2B ?? isB2BDueRecord(due, transactions));

  const [amountStr, setAmountStr] = useState<string>('');
  const [noteCounts, setNoteCounts] = useState<Record<number, string>>({});
  const [customRows, setCustomRows] = useState<CustomNoteRow[]>([]);
  const [method, setMethod] = useState<DueCollectionMethod>('cash');
  const [selectedSourceKind, setSelectedSourceKind] = useState<PaymentSourceKind>(
    digitalWallets.length > 0
      ? 'wallet'
      : bankAccounts.length > 0
      ? 'bank_account'
      : 'recharge_number'
  );
  const [selectedWalletId, setSelectedWalletId] = useState<string>(
    digitalWallets[0]?.id ?? bankAccounts[0]?.id ?? rechargeNumbers[0]?.id ?? ''
  );
  const [transactionId, setTransactionId] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [insufficientInfo, setInsufficientInfo] =
    useState<InsufficientBalanceInfo | null>(null);

  const activeNoteBreakdown = useMemo<NoteBreakdownItem[]>(() => {
    if (!isB2BCollect) return [];
    const items: NoteBreakdownItem[] = [];
    for (const denom of STANDARD_NOTE_DENOMINATIONS) {
      const count = parseFlexibleNumber(noteCounts[denom] ?? '');
      if (count > 0) {
        items.push({
          denomination: denom,
          count,
          total: Math.round(denom * count * 100) / 100,
        });
      }
    }
    for (const row of customRows) {
      const denom = parseFlexibleNumber(row.denomStr);
      const count = parseFlexibleNumber(row.countStr);
      if (denom > 0 && count > 0) {
        items.push({
          denomination: denom,
          count,
          total: Math.round(denom * count * 100) / 100,
        });
      }
    }
    return items;
  }, [isB2BCollect, noteCounts, customRows]);

  const noteTotal = useMemo(
    () => computeNoteBreakdownTotal(activeNoteBreakdown),
    [activeNoteBreakdown]
  );

  const hasNoteInput = useMemo(() => {
    if (!isB2BCollect) return false;
    const presetHasAny = STANDARD_NOTE_DENOMINATIONS.some(
      (d) => (noteCounts[d] ?? '').trim() !== ''
    );
    const customHasAny = customRows.some(
      (r) => r.denomStr.trim() !== '' || r.countStr.trim() !== ''
    );
    return presetHasAny || customHasAny;
  }, [isB2BCollect, noteCounts, customRows]);

  const manualAmountVal = parseFlexibleNumber(amountStr);
  const effectiveAmount = isB2BCollect
    ? hasNoteInput
      ? noteTotal
      : manualAmountVal
    : manualAmountVal;
  const appliedVal = Math.min(remaining, Math.max(0, effectiveAmount));
  const diffVal = Math.round((effectiveAmount - remaining) * 100) / 100;

  const selectedBank =
    selectedSourceKind === 'bank_account'
      ? bankAccounts.find((b) => b.id === selectedWalletId)
      : undefined;
  const selectedSim =
    selectedSourceKind === 'recharge_number'
      ? rechargeNumbers.find((rn) => rn.id === selectedWalletId)
      : undefined;
  const selectedWallet =
    selectedSourceKind === 'wallet'
      ? digitalWallets.find((w) => w.id === selectedWalletId)
      : undefined;
  const selectedTargetName =
    selectedBank?.bankName ?? selectedSim?.label ?? selectedWallet?.name ?? 'অ্যাকাউন্ট';
  const selectedTargetBalance = selectedBank
    ? bankBalances[selectedBank.id] ?? selectedBank.openingBalance
    : selectedSim
    ? rechargeBalances[selectedSim.id] ?? selectedSim.openingBalance
    : liveBalances[selectedWalletId] ?? 0;

  const handleAddCustomRow = () => {
    setCustomRows((prev) => [
      ...prev,
      {
        id: `cn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        denomStr: '',
        countStr: '',
      },
    ]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (effectiveAmount <= 0) {
      setError('সঠিক টাকার পরিমাণ লিখুন।');
      return;
    }
    if (!isB2BCollect && effectiveAmount > remaining) {
      setError(`সর্বোচ্চ বকেয়া পরিমাণ ${formatMoney(remaining, numeralMode)}।`);
      return;
    }
    if (method === 'balance' && !selectedWallet && !selectedSim && !selectedBank) {
      setError('একটি ডিজিটাল অ্যাকাউন্ট, ব্যাংক অথবা রিচার্জ সিম নির্বাচন করুন।');
      return;
    }

    // Strict balance check for payable settlement (never blocks receivable collection)
    if (!isReceivable) {
      const shortfall = checkInsufficientBalance({
        txType: 'payable_paid',
        amount: effectiveAmount,
        isFromCash: method === 'cash',
        sourceName: method === 'cash' ? 'নগদ ক্যাশ (হাতে টাকা)' : selectedTargetName,
        sourceBalance: selectedTargetBalance,
        cashBalance,
      });
      if (shortfall) {
        setInsufficientInfo(shortfall);
        return;
      }
    }

    setSaving(true);
    setError('');
    try {
      await onConfirm({
        dueId: due.id,
        amount: effectiveAmount,
        method,
        targetWalletId:
          method === 'balance'
            ? selectedBank?.id ?? selectedSim?.id ?? selectedWallet?.id
            : undefined,
        targetSourceKind: method === 'balance' ? selectedSourceKind : 'wallet',
        transactionId: transactionId.trim() || undefined,
        note: note.trim() || undefined,
        ...(isB2BCollect
          ? {
              noteBreakdown:
                activeNoteBreakdown.length > 0 ? activeNoteBreakdown : undefined,
              totalSubmitted: effectiveAmount,
              dueAmount: remaining,
              shortOrExcessAmount: diffVal,
            }
          : {}),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="due-collect-title"
      >
        <div
          className={`w-full max-w-[95vw] ${
            isB2BCollect ? 'sm:max-w-xl' : 'sm:max-w-lg'
          } bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden shadow-xl`}
        >
          <div
            className={`px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 ${
              isB2BCollect ? 'bg-violet-50/80' : 'bg-amber-50/70'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <DueBookColorIcon className="w-9 h-9 shrink-0" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2
                    id="due-collect-title"
                    className="text-base font-bold text-slate-900 truncate"
                  >
                    {isReceivable ? 'বাকি আদায় করুন' : 'দেনা পরিশোধ করুন'}
                  </h2>
                  {isB2BCollect && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-600 text-white">
                      বিটুবি (B2B)
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 truncate">
                  {due.personName} · {formatDateLabel(due.dateStr, numeralMode)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col flex-1 min-h-0">
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {/* Due Summary Strip */}
              <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-xl p-3 border border-slate-200/80">
                <div>
                  <p className="text-[11px] text-slate-500">মোট</p>
                  <p className="text-xs sm:text-sm font-bold font-mono text-slate-900">
                    {formatMoney(due.totalAmount, numeralMode)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">
                    {isReceivable ? 'আদায় হয়েছে' : 'পরিশোধিত'}
                  </p>
                  <p className="text-xs sm:text-sm font-bold font-mono text-emerald-700">
                    {formatMoney(due.paidAmount, numeralMode)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">বর্তমান বাকি</p>
                  <p className="text-xs sm:text-sm font-bold font-mono text-amber-700">
                    {formatMoney(remaining, numeralMode)}
                  </p>
                </div>
              </div>

              {/* B2B Denomination / Note Counter */}
              {isB2BCollect && (
                <div
                  className="rounded-2xl border border-violet-200 bg-violet-50/40 p-3.5 sm:p-4 space-y-3"
                  data-testid="b2b-note-counter"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-bold text-violet-950">
                      আলাদা আলাদা টাকা গণনা (নোট/ভাংতি হিসাব)
                    </h3>
                    <button
                      type="button"
                      onClick={handleAddCustomRow}
                      data-testid="add-custom-note-row"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold bg-violet-600 hover:bg-violet-700 text-white rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>আলাদা টাকা যোগ করুন</span>
                    </button>
                  </div>

                  <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                    {STANDARD_NOTE_DENOMINATIONS.map((denom) => {
                      const rawCount = noteCounts[denom] ?? '';
                      const count = parseFlexibleNumber(rawCount);
                      const rowTotal = Math.round(denom * count * 100) / 100;
                      return (
                        <div
                          key={denom}
                          className="grid grid-cols-[64px_16px_1fr_16px_minmax(76px,auto)] sm:grid-cols-[76px_18px_1fr_18px_96px] items-center gap-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-slate-200"
                        >
                          <span className="font-mono text-xs sm:text-sm font-bold text-slate-900">
                            {formatCount(denom, numeralMode)} ৳
                          </span>
                          <span className="text-center text-xs font-bold text-slate-400">
                            ×
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            data-testid={`note-count-${denom}`}
                            aria-label={`${denom} টাকার নোট সংখ্যা`}
                            value={rawCount}
                            onChange={(e) => {
                              setNoteCounts((prev) => ({
                                ...prev,
                                [denom]: e.target.value,
                              }));
                              if (error) setError('');
                            }}
                            placeholder="কয়টা"
                            className="w-full h-9 px-2.5 text-sm font-mono font-semibold border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
                          />
                          <span className="text-center text-xs font-bold text-slate-400">
                            =
                          </span>
                          <span
                            className={`font-mono text-xs sm:text-sm font-bold text-right tabular-nums ${
                              rowTotal > 0 ? 'text-violet-800' : 'text-slate-400'
                            }`}
                          >
                            {formatMoney(rowTotal, numeralMode)}
                          </span>
                        </div>
                      );
                    })}

                    {customRows.map((row, idx) => {
                      const denom = parseFlexibleNumber(row.denomStr);
                      const count = parseFlexibleNumber(row.countStr);
                      const rowTotal = Math.round(denom * count * 100) / 100;
                      return (
                        <div
                          key={row.id}
                          className="flex items-center gap-1.5 bg-violet-50/80 px-2.5 py-1.5 rounded-xl border border-violet-200"
                        >
                          <input
                            type="text"
                            inputMode="decimal"
                            data-testid={`custom-note-denom-${idx}`}
                            aria-label="কাস্টম টাকার মান"
                            value={row.denomStr}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCustomRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, denomStr: val } : r
                                )
                              );
                              if (error) setError('');
                            }}
                            placeholder="এখানে টাকার পরিমাণ লিখুন"
                            className="w-full min-w-0 h-9 px-2 text-xs font-mono font-semibold bg-white border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
                          />
                          <span className="text-xs font-bold text-violet-500 shrink-0">
                            ×
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            data-testid={`custom-note-count-${idx}`}
                            aria-label="কাস্টম নোট সংখ্যা"
                            value={row.countStr}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCustomRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, countStr: val } : r
                                )
                              );
                              if (error) setError('');
                            }}
                            placeholder="কয়টা"
                            className="w-20 shrink-0 h-9 px-2 text-xs font-mono font-semibold bg-white border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
                          />
                          <span className="text-xs font-bold text-violet-500 shrink-0">
                            =
                          </span>
                          <span className="font-mono text-xs font-bold text-violet-900 min-w-[64px] text-right tabular-nums shrink-0">
                            {formatMoney(rowTotal, numeralMode)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setCustomRows((prev) =>
                                prev.filter((r) => r.id !== row.id)
                              )
                            }
                            aria-label="সারি মুছুন"
                            className="p-1 text-slate-400 hover:text-red-600 rounded-md cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Grand Total of Note Counter */}
                  <div className="flex items-center justify-between bg-white border border-violet-200 rounded-xl px-3.5 py-2.5">
                    <span className="text-xs sm:text-sm font-bold text-slate-800">
                      সর্বমোট হিসাব (মোট টাকা)
                    </span>
                    <span
                      data-testid="b2b-note-total"
                      className="text-base sm:text-lg font-bold font-mono tabular-nums text-violet-800"
                    >
                      {formatMoney(effectiveAmount, numeralMode)}
                    </span>
                  </div>

                  {/* Live Red / Green / Emerald Comparison Alert */}
                  {effectiveAmount > 0 && diffVal < 0 && (
                    <div
                      role="alert"
                      data-testid="b2b-short-alert"
                      className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-300 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-red-700"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                      <span>
                        বাকির চেয়ে {formatMoney(Math.abs(diffVal), numeralMode)} কম
                        হয়েছে! (আরও {formatMoney(Math.abs(diffVal), numeralMode)} বাকি
                        থাকবে)
                      </span>
                    </div>
                  )}

                  {effectiveAmount > 0 && diffVal > 0 && (
                    <div
                      role="status"
                      data-testid="b2b-excess-alert"
                      className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-400 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-emerald-800"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                      <span>
                        বাকির চেয়ে {formatMoney(diffVal, numeralMode)} বেশি হয়েছে!
                        (অতিরিক্ত / ফেরত: {formatMoney(diffVal, numeralMode)})
                      </span>
                    </div>
                  )}

                  {effectiveAmount > 0 && diffVal === 0 && (
                    <div
                      role="status"
                      data-testid="b2b-exact-alert"
                      className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-300 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-emerald-700"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                      <span>বাকি টাকার সাথে হিসাব শতভাগ মিলে গেছে</span>
                    </div>
                  )}
                </div>
              )}

              {/* Direct Amount Input (primary for non-B2B, optional fallback when note counter is empty for B2B) */}
              {(!isB2BCollect || !hasNoteInput) && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="collect-amount"
                      className="text-sm font-semibold text-slate-800"
                    >
                      {isB2BCollect
                        ? 'অথবা সরাসরি টাকার পরিমাণ লিখুন (৳)'
                        : isReceivable
                        ? 'আদায়ের পরিমাণ (৳)'
                        : 'পরিশোধের পরিমাণ (৳)'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setAmountStr(String(remaining))}
                      className="text-xs font-bold text-amber-700 hover:text-amber-800 cursor-pointer"
                    >
                      সম্পূর্ণ বাকি ({formatMoney(remaining, numeralMode)})
                    </button>
                  </div>
                  <input
                    id="collect-amount"
                    type="text"
                    inputMode="decimal"
                    autoFocus={!isB2BCollect}
                    value={amountStr}
                    onChange={(e) => {
                      setAmountStr(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="এখানে টাকার পরিমাণ লিখুন"
                    className="w-full h-11 px-4 text-lg font-mono font-bold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              )}

              {/* Collection Method Choice: Cash vs Balance (Account) */}
              <div className="space-y-2">
                <span className="block text-sm font-semibold text-slate-800">
                  {isReceivable
                    ? 'টাকা কীভাবে গ্রহণ করবেন?'
                    : 'কোন মাধ্যম থেকে পরিশোধ করবেন?'}
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setMethod('cash')}
                    className={`p-2.5 rounded-xl border-2 flex items-center gap-2.5 text-left transition-all cursor-pointer ${
                      method === 'cash'
                        ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <ProviderColorIcon provider="cash" className="w-8 h-8 shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-slate-900">ক্যাশ (নগদ)</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {formatMoney(cashBalance, numeralMode)}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMethod('balance')}
                    className={`p-2.5 rounded-xl border-2 flex items-center gap-2.5 text-left transition-all cursor-pointer ${
                      method === 'balance'
                        ? 'border-indigo-600 bg-indigo-50 ring-1 ring-indigo-600'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <ProviderColorIcon provider="bkash" className="w-8 h-8 shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-slate-900">অনলাইন পেমেন্ট</p>
                      <p className="text-[11px] text-slate-500">
                        অ্যাকাউন্ট / রিচার্জ সিম
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Account / Recharge SIM Picker when method === 'balance' */}
              {method === 'balance' && (
                <div className="space-y-3">
                  <span className="block text-xs font-semibold text-slate-600">
                    অনলাইন অ্যাকাউন্ট, ব্যাংক বা রিচার্জ সিম নির্বাচন করুন
                  </span>
                  {digitalWallets.length === 0 &&
                  bankAccounts.length === 0 &&
                  rechargeNumbers.length === 0 ? (
                    <p className="text-xs text-rose-600 bg-rose-50 rounded-xl p-3">
                      কোনো ডিজিটাল অ্যাকাউন্ট, ব্যাংক বা রিচার্জ সিম যোগ করা নেই। ক্যাশ (নগদ) নির্বাচন করুন অথবা আগে অ্যাকাউন্ট যোগ করুন।
                    </p>
                  ) : (
                    <div className="space-y-2.5 max-h-48 overflow-y-auto pr-0.5">
                      {digitalWallets.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {digitalWallets.map((w) => {
                            const active =
                              selectedSourceKind === 'wallet' &&
                              selectedWalletId === w.id;
                            const bal = liveBalances[w.id] ?? w.openingBalance;
                            return (
                              <button
                                key={w.id}
                                type="button"
                                onClick={() => {
                                  setSelectedSourceKind('wallet');
                                  setSelectedWalletId(w.id);
                                }}
                                className={`p-2 rounded-xl border flex items-center gap-2.5 text-left transition-all cursor-pointer ${
                                  active
                                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                                    : 'border-slate-200 bg-white hover:border-slate-300'
                                }`}
                              >
                                <ProviderColorIcon
                                  provider={w.provider}
                                  className="w-7 h-7 shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 truncate">
                                    {w.name}
                                  </p>
                                  <p className="text-[11px] font-mono text-slate-500">
                                    {formatMoney(bal, numeralMode)}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {bankAccounts.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="block text-[11px] font-semibold text-teal-800">
                            ব্যাংক অ্যাকাউন্টসমূহ (অনলাইন পেমেন্ট · ব্যাংক)
                          </span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {bankAccounts.map((bank) => {
                              const active =
                                selectedSourceKind === 'bank_account' &&
                                selectedWalletId === bank.id;
                              const bal =
                                bankBalances[bank.id] ?? bank.openingBalance;
                              return (
                                <button
                                  key={bank.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedSourceKind('bank_account');
                                    setSelectedWalletId(bank.id);
                                  }}
                                  className={`p-2 rounded-xl border flex items-center gap-2.5 text-left transition-all cursor-pointer ${
                                    active
                                      ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600'
                                      : 'border-slate-200 bg-white hover:border-teal-300'
                                  }`}
                                >
                                  <BankBrandIcon
                                    color={bank.color || '#0F766E'}
                                    className="w-7 h-7 shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 truncate">
                                      {bank.bankName}
                                    </p>
                                    <p className="text-[10px] font-mono text-teal-700 truncate">
                                      {bank.accountNumber} ·{' '}
                                      {formatMoney(bal, numeralMode)}
                                    </p>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {rechargeNumbers.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="block text-[11px] font-semibold text-sky-800">
                            রিচার্জ সিম / নম্বরসমূহ (অনলাইন পেমেন্ট · সিম)
                          </span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {rechargeNumbers.map((rn) => {
                              const active =
                                selectedSourceKind === 'recharge_number' &&
                                selectedWalletId === rn.id;
                              const bal =
                                rechargeBalances[rn.id] ?? rn.openingBalance;
                              return (
                                <button
                                  key={rn.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedSourceKind('recharge_number');
                                    setSelectedWalletId(rn.id);
                                  }}
                                  className={`p-2 rounded-xl border flex items-center gap-2.5 text-left transition-all cursor-pointer ${
                                    active
                                      ? 'border-sky-600 bg-sky-50 ring-1 ring-sky-600'
                                      : 'border-slate-200 bg-white hover:border-sky-300'
                                  }`}
                                >
                                  <SimOperatorIcon
                                    operator={rn.operator}
                                    className="w-7 h-7 shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 truncate">
                                      {rn.label}
                                    </p>
                                    <p className="text-[11px] font-mono text-sky-700">
                                      {formatMoney(bal, numeralMode)}
                                    </p>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Optional Transaction ID */}
              <div>
                <label
                  htmlFor="collect-trx-id"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  ট্রানজেকশন আইডি (ঐচ্ছিক)
                </label>
                <input
                  id="collect-trx-id"
                  type="text"
                  value={transactionId}
                  onChange={(e) => setTransactionId(e.target.value)}
                  placeholder="ট্রানজেকশন আইডি লিখুন (যদি থাকে)"
                  className="w-full h-10 px-3 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {/* Optional Note */}
              <div>
                <label
                  htmlFor="collect-note"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  নোট (ঐচ্ছিক)
                </label>
                <input
                  id="collect-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="যেমন: আংশিক পরিশোধ / বিকাশে পেমেন্ট"
                  className="w-full h-10 px-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {/* Live Calculation Preview */}
              {appliedVal > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-600">
                      {method === 'cash'
                        ? 'হাতে নগদ ক্যাশ হবে:'
                        : `${selectedTargetName} হবে:`}
                    </span>
                    <span className="font-mono font-bold text-emerald-700">
                      {formatMoney(
                        (method === 'cash' ? cashBalance : selectedTargetBalance) +
                          (isReceivable ? appliedVal : -appliedVal),
                        numeralMode
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">অবশিষ্ট বাকি থাকবে:</span>
                    <span className="font-mono font-bold text-amber-700">
                      {formatMoney(Math.max(0, remaining - appliedVal), numeralMode)}
                    </span>
                  </div>
                  {isB2BCollect && diffVal > 0 && (
                    <div className="flex justify-between pt-1 border-t border-slate-200">
                      <span className="text-emerald-700 font-semibold">
                        অতিরিক্ত / ফেরত:
                      </span>
                      <span className="font-mono font-bold text-emerald-700">
                        {formatMoney(diffVal, numeralMode)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {error && (
                <p className="text-xs font-semibold text-red-600" role="alert">
                  {error}
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={saving}
                data-testid="due-collect-submit"
                className="px-5 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl cursor-pointer disabled:opacity-50"
              >
                {saving
                  ? 'সেভ হচ্ছে...'
                  : isReceivable
                  ? 'আদায় নিশ্চিত করুন'
                  : 'পরিশোধ নিশ্চিত করুন'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {insufficientInfo && (
        <InsufficientBalanceModal
          info={insufficientInfo}
          numeralMode={numeralMode}
          onClose={() => setInsufficientInfo(null)}
        />
      )}
    </>
  );
}

