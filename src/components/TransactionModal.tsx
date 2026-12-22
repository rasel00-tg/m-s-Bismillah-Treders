import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, Edit3, Plus, Trash2 } from 'lucide-react';
import type {
  B2BPaymentMode,
  BankAccount,
  CommissionDestination,
  InsufficientBalanceInfo,
  NumeralMode,
  PaymentSourceKind,
  RechargeNumber,
  Transaction,
  TransactionType,
  Wallet,
} from '../types/ledger';
import { RECHARGE_OPERATOR_META, TRANSACTION_TYPE_META } from '../utils/defaults';
import {
  formatMoney,
  getTodayDateStr,
  parseFlexibleNumber,
  toEnglishDigits,
} from '../utils/format';
import {
  calcCommissionFromPerThousand,
  checkInsufficientBalance,
  formatPercentFromPerThousand,
  getAgentCommissionPerThousand,
  getCommissionPerThousand,
  getTransactionEffect,
  isCashWalletEntity,
} from '../utils/ledger';
import {
  BankBrandIcon,
  ProviderColorIcon,
  RechargeLoadColorIcon,
  SimOperatorIcon,
} from './ColorIcons';
import { InsufficientBalanceModal } from './InsufficientBalanceModal';
import { RechargeNumberForm } from './RechargeNumberForm';

interface TransactionModalProps {
  wallets: Wallet[];
  rechargeNumbers: RechargeNumber[];
  bankAccounts: BankAccount[];
  liveBalances: Record<string, number>;
  rechargeBalances: Record<string, number>;
  bankBalances: Record<string, number>;
  cashBalance: number;
  numeralMode: NumeralMode;
  editingTx: Transaction | null;
  initialType?: TransactionType;
  initialMode?: 'transaction' | 'recharge_load';
  initialWalletId?: string;
  initialSourceKind?: PaymentSourceKind;
  onSave: (tx: Omit<Transaction, 'id'> & { id?: string }) => Promise<void>;
  onSaveRechargeNumber: (
    rn: Omit<RechargeNumber, 'id' | 'sortOrder'> & { id?: string }
  ) => Promise<RechargeNumber>;
  onDeleteRechargeNumber: (id: string) => Promise<void>;
  onAddRechargeLoad: (params: {
    rechargeNumberId: string;
    amount: number;
    dateStr: string;
    transactionId?: string;
    note?: string;
  }) => Promise<void>;
  onClose: () => void;
}

const PRIMARY_TYPES: TransactionType[] = [
  'cash_in',
  'cash_out',
  'send_money',
  'bill_pay',
  'recharge',
  'bank_deposit',
  'bank_withdraw',
  'bank_transfer',
  'bank_receive',
  'b2b_receive',
  'b2b_send',
  'expense',
  'due_given',
  'due_collected',
  'payable_paid',
  'cash_deposit',
  'cash_withdraw',
];

function isBankTransactionType(t: TransactionType): boolean {
  return (
    t === 'bank_deposit' ||
    t === 'bank_withdraw' ||
    t === 'bank_transfer' ||
    t === 'bank_receive'
  );
}

const QUICK_AMOUNTS = [500, 1000, 2000, 5000, 10000];

export function TransactionModal({
  wallets,
  rechargeNumbers,
  bankAccounts,
  liveBalances,
  rechargeBalances,
  bankBalances,
  cashBalance,
  numeralMode,
  editingTx,
  initialType,
  initialMode = 'transaction',
  initialWalletId,
  initialSourceKind,
  onSave,
  onSaveRechargeNumber,
  onDeleteRechargeNumber,
  onAddRechargeLoad,
  onClose,
}: TransactionModalProps) {
  const digitalWallets = useMemo(
    () => wallets.filter((w) => !isCashWalletEntity(w)),
    [wallets]
  );
  const cashWallet = useMemo(
    () => wallets.find((w) => isCashWalletEntity(w)) ?? wallets[0],
    [wallets]
  );

  const agentWallets = useMemo(
    () => wallets.filter((w) => !isCashWalletEntity(w) && w.accountType === 'agent'),
    [wallets]
  );

  const [mode, setMode] = useState<'transaction' | 'recharge_load'>(
    editingTx ? 'transaction' : initialMode
  );

  const defaultType: TransactionType = editingTx?.type ?? initialType ?? 'cash_in';
  const defaultSourceKind: PaymentSourceKind = editingTx?.sourceKind
    ? editingTx.sourceKind
    : initialSourceKind
    ? initialSourceKind
    : isBankTransactionType(defaultType)
    ? 'bank_account'
    : defaultType === 'recharge'
    ? 'recharge_number'
    : 'wallet';

  const resolveDefaultSourceId = (t: TransactionType): { id: string; kind: PaymentSourceKind } => {
    if (isBankTransactionType(t)) {
      return { id: bankAccounts[0]?.id ?? '', kind: 'bank_account' };
    }
    if (t === 'recharge') {
      return { id: rechargeNumbers[0]?.id ?? '', kind: 'recharge_number' };
    }
    if (t === 'b2b_receive' || t === 'b2b_send') {
      return { id: agentWallets[0]?.id ?? '', kind: 'wallet' };
    }
    if (t === 'expense' || t === 'payable_paid' || t === 'due_collected') {
      return { id: cashWallet?.id ?? digitalWallets[0]?.id ?? '', kind: 'wallet' };
    }
    if (TRANSACTION_TYPE_META[t].requiresDigitalWallet) {
      return { id: digitalWallets[0]?.id ?? cashWallet?.id ?? '', kind: 'wallet' };
    }
    return { id: cashWallet?.id ?? digitalWallets[0]?.id ?? '', kind: 'wallet' };
  };

  const initialSource = editingTx
    ? { id: editingTx.bankId || editingTx.walletId, kind: defaultSourceKind }
    : initialWalletId &&
      !(
        (defaultType === 'b2b_receive' || defaultType === 'b2b_send') &&
        !agentWallets.some((w) => w.id === initialWalletId)
      )
    ? {
        id: initialWalletId,
        kind: defaultSourceKind,
      }
    : resolveDefaultSourceId(defaultType);

  const [type, setType] = useState<TransactionType>(defaultType);
  const [sourceKind, setSourceKind] = useState<PaymentSourceKind>(initialSource.kind);
  const [walletId, setWalletId] = useState<string>(initialSource.id);
  const [amountStr, setAmountStr] = useState<string>(
    editingTx ? String(editingTx.amount) : ''
  );
  const [commissionTo, setCommissionTo] = useState<CommissionDestination>(
    editingTx?.commissionTo ?? TRANSACTION_TYPE_META[defaultType].defaultCommissionTo
  );
  const [isDue, setIsDue] = useState<boolean>(editingTx?.isDue ?? false);
  const [b2bPaymentMode, setB2bPaymentMode] = useState<B2BPaymentMode>(
    editingTx?.b2bPaymentMode ?? 'cash'
  );
  const [customerPhone, setCustomerPhone] = useState<string>(
    editingTx?.customerPhone ?? ''
  );
  const [customerName, setCustomerName] = useState<string>(
    editingTx?.customerName ?? ''
  );
  const [transactionId, setTransactionId] = useState<string>(
    editingTx?.transactionId ?? ''
  );
  const [note, setNote] = useState<string>(editingTx?.note ?? '');
  const [dateStr, setDateStr] = useState<string>(
    editingTx?.dateStr ?? getTodayDateStr()
  );

  // Recharge Load & inline SIM creation states
  const [selectedRechargeId, setSelectedRechargeId] = useState<string>(
    rechargeNumbers[0]?.id ?? ''
  );
  const [showAddSim, setShowAddSim] = useState<boolean>(
    rechargeNumbers.length === 0
  );
  const [editingSim, setEditingSim] = useState<RechargeNumber | null>(null);

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [insufficientInfo, setInsufficientInfo] =
    useState<InsufficientBalanceInfo | null>(null);

  const typeMeta = TRANSACTION_TYPE_META[type];
  const isBankType = isBankTransactionType(type);
  const isRechargeType = type === 'recharge';
  const isB2BType = type === 'b2b_receive' || type === 'b2b_send';
  const isUnifiedSourceType =
    type === 'expense' ||
    type === 'payable_paid' ||
    type === 'due_collected' ||
    type === 'cash_withdraw';

  const availableWallets = isB2BType
    ? agentWallets
    : isUnifiedSourceType
    ? wallets
    : typeMeta.requiresDigitalWallet
    ? digitalWallets
    : wallets;

  const selectedBankForTx =
    isBankType || sourceKind === 'bank_account'
      ? bankAccounts.find((b) => b.id === walletId) ??
        (isBankType ? bankAccounts[0] : undefined)
      : undefined;

  const selectedSimForTx =
    !selectedBankForTx && sourceKind === 'recharge_number'
      ? rechargeNumbers.find((r) => r.id === walletId) ??
        (isRechargeType ? rechargeNumbers[0] : undefined)
      : undefined;

  const selectedWallet =
    selectedBankForTx || selectedSimForTx
      ? undefined
      : isB2BType
      ? agentWallets.find((w) => w.id === walletId) ?? agentWallets[0]
      : wallets.find((w) => w.id === walletId) ?? availableWallets[0];

  const amountVal = parseFlexibleNumber(amountStr);
  const isAgentWallet =
    selectedWallet !== undefined &&
    !isCashWalletEntity(selectedWallet) &&
    selectedWallet.accountType === 'agent';
  const isAgentCommissionTx =
    !selectedBankForTx &&
    !selectedSimForTx &&
    isAgentWallet &&
    (type === 'cash_in' || type === 'cash_out');
  const selectedWalletPerThousand = getAgentCommissionPerThousand(selectedWallet, type);
  const commissionVal = isAgentCommissionTx
    ? calcCommissionFromPerThousand(amountVal, selectedWalletPerThousand)
    : 0;

  const handleTypeChange = (nextType: TransactionType) => {
    setMode('transaction');
    setType(nextType);
    setError('');
    if (successMsg) setSuccessMsg('');
    const meta = TRANSACTION_TYPE_META[nextType];
    setCommissionTo(meta.defaultCommissionTo);
    if (!meta.supportsDueToggle) setIsDue(false);

    if (isBankTransactionType(nextType)) {
      setSourceKind('bank_account');
      setWalletId(bankAccounts[0]?.id ?? '');
    } else if (nextType === 'recharge') {
      setSourceKind('recharge_number');
      setWalletId(rechargeNumbers[0]?.id ?? '');
      if (rechargeNumbers.length === 0) setShowAddSim(true);
    } else if (nextType === 'b2b_receive' || nextType === 'b2b_send') {
      setSourceKind('wallet');
      setWalletId(agentWallets[0]?.id ?? '');
    } else if (
      nextType === 'expense' ||
      nextType === 'payable_paid' ||
      nextType === 'due_collected'
    ) {
      setSourceKind('wallet');
      setWalletId(cashWallet?.id ?? digitalWallets[0]?.id ?? '');
    } else if (meta.requiresDigitalWallet) {
      setSourceKind('wallet');
      setWalletId(digitalWallets[0]?.id ?? cashWallet?.id ?? '');
    } else {
      setSourceKind('wallet');
      setWalletId(cashWallet?.id ?? digitalWallets[0]?.id ?? '');
    }
  };

  const handleWalletChange = (nextId: string, nextKind: PaymentSourceKind = 'wallet') => {
    setSourceKind(nextKind);
    setWalletId(nextId);
    if (error) setError('');
  };

  const handleAmountChange = (val: string) => {
    setAmountStr(val);
    if (error) setError('');
    if (successMsg) setSuccessMsg('');
  };

  const previewEffect = useMemo(() => {
    if (mode !== 'transaction' || amountVal <= 0) return null;
    if (selectedBankForTx) {
      const mockTx: Transaction = {
        id: 'preview',
        type,
        walletId: selectedBankForTx.id,
        bankId: selectedBankForTx.id,
        sourceKind: 'bank_account',
        paymentMode: 'online',
        amount: amountVal,
        commission: 0,
        commissionTo: 'cash',
        isDue,
        b2bPaymentMode,
        dateStr,
        timestamp: Date.now(),
      };
      return getTransactionEffect(mockTx, false);
    }
    if (selectedSimForTx) {
      const mockTx: Transaction = {
        id: 'preview',
        type,
        walletId: selectedSimForTx.id,
        sourceKind: 'recharge_number',
        paymentMode: 'online',
        amount: amountVal,
        commission: 0,
        commissionTo: 'cash',
        isDue,
        b2bPaymentMode,
        dateStr,
        timestamp: Date.now(),
      };
      return getTransactionEffect(mockTx, false);
    }
    if (!selectedWallet) return null;
    const selectedIsCash = isCashWalletEntity(selectedWallet);
    const mockTx: Transaction = {
      id: 'preview',
      type,
      walletId: selectedWallet.id,
      sourceKind: 'wallet',
      paymentMode: selectedIsCash ? 'cash' : 'online',
      amount: amountVal,
      commission: commissionVal,
      commissionTo,
      isDue,
      b2bPaymentMode,
      dateStr,
      timestamp: Date.now(),
    };
    return getTransactionEffect(mockTx, selectedIsCash);
  }, [
    mode,
    amountVal,
    selectedBankForTx,
    selectedSimForTx,
    selectedWallet,
    type,
    commissionVal,
    commissionTo,
    isDue,
    b2bPaymentMode,
    dateStr,
  ]);

  const selectedRechargeSim = rechargeNumbers.find(
    (r) => r.id === selectedRechargeId
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (amountVal <= 0) {
      setError('সঠিক টাকার পরিমাণ লিখুন (শূন্যের বেশি হতে হবে)।');
      return;
    }

    if (mode === 'recharge_load') {
      if (!selectedRechargeSim) {
        setError('একটি রিচার্জ সিম / নম্বর নির্বাচন করুন বা নতুন যোগ করুন।');
        return;
      }
      const shortfall = checkInsufficientBalance({
        txType: 'recharge_load',
        amount: amountVal,
        isFromCash: true,
        sourceName: 'নগদ ক্যাশ (হাতে টাকা)',
        sourceBalance: cashBalance,
        cashBalance,
      });
      if (shortfall) {
        setInsufficientInfo(shortfall);
        return;
      }
      setSaving(true);
      try {
        await onAddRechargeLoad({
          rechargeNumberId: selectedRechargeSim.id,
          amount: amountVal,
          dateStr,
          transactionId: transactionId.trim() || undefined,
          note: note.trim() || undefined,
        });
        setSuccessMsg(
          `${selectedRechargeSim.label}-এ ${formatMoney(amountVal, numeralMode)} রিচার্জ লোড সফলভাবে সেভ হয়েছে!`
        );
        setAmountStr('');
        setTransactionId('');
        setNote('');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'রিচার্জ লোড সেভ করা যায়নি।');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (isBankType && !selectedBankForTx) {
      setError('একটি ব্যাংক অ্যাকাউন্ট নির্বাচন করুন অথবা ড্যাশবোর্ডের ব্যাংকিং ট্যাব থেকে নতুন ব্যাংক যোগ করুন।');
      return;
    }

    if (isRechargeType && !selectedSimForTx) {
      setError('একটি রিচার্জ সিম / নম্বর নির্বাচন করুন বা নতুন যোগ করুন।');
      return;
    }

    if (isB2BType && !selectedWallet) {
      setError('একটি এজেন্ট ওয়ালেট নির্বাচন করুন বা আগে এজেন্ট ওয়ালেট যোগ করুন।');
      return;
    }

    if (!selectedBankForTx && !selectedSimForTx && !selectedWallet) {
      setError('সঠিক অ্যাকাউন্ট নির্বাচন করুন।');
      return;
    }

    const finalSourceKind: PaymentSourceKind = selectedBankForTx
      ? 'bank_account'
      : selectedSimForTx
      ? 'recharge_number'
      : 'wallet';
    const finalSourceId =
      selectedBankForTx?.id ?? selectedSimForTx?.id ?? selectedWallet!.id;
    const isCashSelected =
      !selectedBankForTx && !selectedSimForTx && isCashWalletEntity(selectedWallet);
    const finalPaymentMode = isCashSelected ? 'cash' : 'online';
    const finalPaymentMethod = isCashSelected ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট';

    // Strict balance check before saving any deducting transaction
    if (!editingTx) {
      const selectedSourceName = isCashSelected
        ? 'নগদ ক্যাশ (হাতে টাকা)'
        : selectedBankForTx?.bankName ??
          selectedSimForTx?.label ??
          selectedWallet?.name ??
          'নির্বাচিত অ্যাকাউন্ট';
      const selectedSourceBalance = selectedBankForTx
        ? bankBalances[selectedBankForTx.id] ?? selectedBankForTx.openingBalance
        : selectedSimForTx
        ? rechargeBalances[selectedSimForTx.id] ?? selectedSimForTx.openingBalance
        : selectedWallet
        ? liveBalances[selectedWallet.id] ?? selectedWallet.openingBalance
        : 0;
      const shortfall = checkInsufficientBalance({
        txType: type,
        amount: amountVal,
        isFromCash: isCashSelected,
        b2bPaymentMode,
        isDue,
        sourceName: selectedSourceName,
        sourceBalance: selectedSourceBalance,
        cashBalance,
      });
      if (shortfall) {
        setInsufficientInfo(shortfall);
        return;
      }
    }

    setSaving(true);
    try {
      const now = Date.now();
      const normalizedPhone = toEnglishDigits(customerPhone.trim());
      await onSave({
        id: editingTx?.id,
        type,
        walletId: finalSourceId,
        walletName: selectedBankForTx?.bankName ?? selectedSimForTx?.label ?? selectedWallet?.name,
        walletNumber:
          selectedBankForTx?.accountNumber ??
          selectedSimForTx?.phoneNumber ??
          selectedWallet?.accountNumber,
        bankId: selectedBankForTx?.id,
        bankName: selectedBankForTx?.bankName,
        accountNumber: selectedBankForTx?.accountNumber,
        sourceKind: finalSourceKind,
        paymentMode: finalPaymentMode,
        paymentMethod: finalPaymentMethod,
        isOnlinePayment: !isCashSelected,
        amount: amountVal,
        commission: commissionVal,
        commissionTo,
        isDue,
        b2bPaymentMode,
        customerPhone: normalizedPhone || undefined,
        customerName: customerName.trim() || undefined,
        transactionId: transactionId.trim() || undefined,
        note: note.trim() || undefined,
        dateStr,
        timestamp: editingTx
          ? editingTx.dateStr === dateStr
            ? editingTx.timestamp
            : new Date(`${dateStr}T12:00:00`).getTime()
          : dateStr === getTodayDateStr()
          ? now
          : new Date(`${dateStr}T12:00:00`).getTime(),
      });

      if (editingTx) {
        onClose();
      } else {
        setSuccessMsg(
          `${typeMeta.label} (${formatMoney(amountVal, numeralMode)}) সফলভাবে সংরক্ষিত হয়েছে!`
        );
        setAmountStr('');
        setCustomerPhone('');
        setCustomerName('');
        setTransactionId('');
        setNote('');
        setIsDue(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লেনদেন সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-linear-to-br from-slate-50 via-emerald-50/30 to-sky-50/40 text-slate-900 flex flex-col pb-12">
      {/* Clean Sticky Full-Page Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs">
        <div className="w-full max-w-none px-3 sm:px-5 lg:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>ফিরে যান</span>
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {mode === 'recharge_load'
                  ? 'রিচার্জ লোড এন্ট্রি'
                  : editingTx
                  ? 'লেনদেন সংশোধন করুন'
                  : 'দ্রুত নতুন লেনদেন এন্ট্রি'}
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                {mode === 'recharge_load'
                  ? 'নির্বাচিত রিচার্জ সিম/নম্বরের ব্যালেন্স বাড়বে ও নগদ ক্যাশ কমবে'
                  : typeMeta.description}
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-none px-3 sm:px-5 lg:px-6 py-4 sm:py-6 min-w-0">
        {successMsg && (
          <div
            role="status"
            className="mb-5 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-emerald-800">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
              <span className="text-sm font-bold">{successMsg}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl cursor-pointer self-start sm:self-auto shrink-0"
            >
              ড্যাশবোর্ডে ফিরে যান
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-7 space-y-6 shadow-xs"
        >
          {/* Transaction Type Selector (including Recharge Load) */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-600">
              লেনদেনের ধরন নির্বাচন করুন
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PRIMARY_TYPES.map((t) => {
                const active = mode === 'transaction' && type === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTypeChange(t)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap min-h-[38px] ${
                      active
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {TRANSACTION_TYPE_META[t].label}
                  </button>
                );
              })}

              {!editingTx && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('recharge_load');
                    setError('');
                    if (!selectedRechargeId && rechargeNumbers[0]) {
                      setSelectedRechargeId(rechargeNumbers[0].id);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap min-h-[38px] ${
                    mode === 'recharge_load'
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100'
                  }`}
                >
                  <RechargeLoadColorIcon className="w-4 h-4" />
                  <span>রিচার্জ লোড</span>
                </button>
              )}
            </div>
          </div>

          {mode === 'recharge_load' ? (
            <>
              {/* Recharge SIM Selector */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    রিচার্জ সিম / নম্বর নির্বাচন করুন
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSim(null);
                      setShowAddSim((v) => !v);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {showAddSim && !editingSim
                        ? 'ফর্ম বন্ধ করুন'
                        : 'নতুন রিচার্জ নম্বর যোগ করুন'}
                    </span>
                  </button>
                </div>

                {rechargeNumbers.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {rechargeNumbers.map((rn) => {
                      const active = selectedRechargeId === rn.id;
                      const bal = rechargeBalances[rn.id] ?? rn.openingBalance;
                      const perThousand = getCommissionPerThousand(rn);
                      return (
                        <div
                          key={rn.id}
                          className={`p-3 rounded-xl border-2 flex items-center justify-between gap-2 transition-all ${
                            active
                              ? 'border-sky-600 bg-sky-50 ring-1 ring-sky-600'
                              : 'border-slate-200 bg-white hover:border-sky-300'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedRechargeId(rn.id)}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <SimOperatorIcon operator={rn.operator} className="w-9 h-9 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {rn.label}
                              </p>
                              <p className="text-[11px] font-mono text-slate-500 truncate">
                                {rn.phoneNumber || RECHARGE_OPERATOR_META[rn.operator].label}
                              </p>
                              <p className="text-[11px] font-semibold text-teal-700 truncate">
                                প্রতি হাজারে {formatMoney(perThousand, numeralMode)} (
                                {formatPercentFromPerThousand(perThousand, numeralMode)})
                              </p>
                            </div>
                          </button>

                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className="text-xs font-bold font-mono text-sky-800">
                              {formatMoney(bal, numeralMode)}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setShowAddSim(false);
                                  setEditingSim(rn);
                                }}
                                aria-label={`${rn.label} এডিট`}
                                className="p-1 text-slate-500 hover:text-sky-700 hover:bg-sky-100 rounded-md cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (editingSim?.id === rn.id) setEditingSim(null);
                                  void onDeleteRechargeNumber(rn.id);
                                }}
                                aria-label={`${rn.label} মুছুন`}
                                className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {(showAddSim || editingSim) && (
                  <RechargeNumberForm
                    key={editingSim?.id ?? 'tx-new-sim'}
                    initial={editingSim}
                    numeralMode={numeralMode}
                    compact
                    onSave={onSaveRechargeNumber}
                    onSaved={(saved) => {
                      setSelectedRechargeId(saved.id);
                      if (editingSim) {
                        setEditingSim(null);
                      } else {
                        setShowAddSim(false);
                      }
                    }}
                    onCancel={() => {
                      setEditingSim(null);
                      setShowAddSim(false);
                    }}
                  />
                )}
              </div>

              {/* Amount & Date for Recharge Load */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="rload-amount"
                    className="block text-sm font-semibold text-slate-700"
                  >
                    লোডের পরিমাণ (৳) *
                  </label>
                  <input
                    id="rload-amount"
                    type="text"
                    inputMode="decimal"
                    autoFocus
                    value={amountStr}
                    onChange={(e) => handleAmountChange(e.target.value)}
                    placeholder="এখানে টাকার পরিমাণ লিখুন"
                    className="w-full h-12 px-4 text-lg font-mono font-bold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {QUICK_AMOUNTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleAmountChange(String(q))}
                        className="px-2.5 py-1 text-xs font-mono bg-sky-50 hover:bg-sky-100 text-sky-800 rounded-md cursor-pointer"
                      >
                        +{formatMoney(q, numeralMode)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="rload-date"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      তারিখ
                    </label>
                    <input
                      id="rload-date"
                      type="date"
                      value={dateStr}
                      onChange={(e) => setDateStr(e.target.value)}
                      className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="rload-trx-id"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      ট্রানজেকশন আইডি (ঐচ্ছিক)
                    </label>
                    <input
                      id="rload-trx-id"
                      type="text"
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value)}
                      placeholder="ট্রানজেকশন আইডি লিখুন (যদি থাকে)"
                      className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="rload-note"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      নোট (ঐচ্ছিক)
                    </label>
                    <input
                      id="rload-note"
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="যেমন: ডিস্ট্রিবিউটর থেকে লোড"
                      className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </div>
              </div>

              {/* Recharge Load Preview */}
              {amountVal > 0 && selectedRechargeSim && (
                <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-slate-600">{selectedRechargeSim.label}: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {formatMoney(
                        (rechargeBalances[selectedRechargeSim.id] ??
                          selectedRechargeSim.openingBalance) + amountVal,
                        numeralMode
                      )}
                    </span>
                    <span className="ml-1.5 font-mono text-emerald-700 font-semibold">
                      (+{formatMoney(amountVal, numeralMode)})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-600">নগদ ক্যাশ: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {formatMoney(cashBalance - amountVal, numeralMode)}
                    </span>
                    <span className="ml-1.5 font-mono text-rose-700 font-semibold">
                      (-{formatMoney(amountVal, numeralMode)})
                    </span>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              {/* Account / SIM / Unified Source Selector */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="block text-xs font-semibold text-slate-700">
                    {isBankType
                      ? 'কোন ব্যাংক অ্যাকাউন্টে লেনদেন হবে?'
                      : isRechargeType
                      ? 'কোন রিচার্জ সিম / নম্বর থেকে রিচার্জ করবেন?'
                      : isB2BType
                      ? 'এজেন্ট অ্যাকাউন্ট / ওয়ালেট নির্বাচন করুন (শুধুমাত্র এজেন্ট)'
                      : isUnifiedSourceType
                      ? 'পেমেন্ট মাধ্যম নির্বাচন করুন (ক্যাশ / অনলাইন ওয়ালেট / রিচার্জ সিম / ব্যাংক)'
                      : 'অ্যাকাউন্ট / ওয়ালেট'}
                  </span>
                  {isRechargeType && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSim(null);
                        setShowAddSim((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        {showAddSim && !editingSim
                          ? 'ফর্ম বন্ধ করুন'
                          : 'নতুন রিচার্জ নম্বর যোগ করুন'}
                      </span>
                    </button>
                  )}
                </div>

                {isBankType ? (
                  <>
                    {bankAccounts.length === 0 ? (
                      <div className="p-4 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900">
                        এখনো কোনো ব্যাংক অ্যাকাউন্ট যোগ করা হয়নি। ব্যাংক লেনদেন করতে ড্যাশবোর্ডের &ldquo;ব্যাংকিং লেনদেন&rdquo; ট্যাব থেকে প্রথমে একটি ব্যাংক অ্যাকাউন্ট যোগ করুন।
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {bankAccounts.map((bank) => {
                          const isSelected = selectedBankForTx?.id === bank.id;
                          const bal = bankBalances[bank.id] ?? bank.openingBalance;
                          return (
                            <button
                              key={bank.id}
                              type="button"
                              onClick={() => handleWalletChange(bank.id, 'bank_account')}
                              className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                                isSelected
                                  ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600'
                                  : 'border-slate-200 bg-white hover:border-teal-300'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <BankBrandIcon
                                  color={bank.color || '#0F766E'}
                                  className="w-9 h-9 shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 truncate">
                                    {bank.bankName}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500 truncate">
                                    {bank.accountNumber}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-xs font-bold font-mono tabular-nums text-teal-800">
                                  {formatMoney(bal, numeralMode)}
                                </div>
                                <div className="text-[10px] font-semibold text-teal-600">
                                  ব্যাংক ব্যালেন্স
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <p className="text-xs font-medium text-teal-900 bg-teal-50 border border-teal-200 rounded-xl px-3 py-2">
                      {type === 'bank_deposit'
                        ? 'ব্যাংক জমা / লোড: নির্বাচিত ব্যাংক ব্যালেন্স বাড়বে (+) এবং হাতে নগদ ক্যাশ কমবে (-)।'
                        : type === 'bank_withdraw'
                        ? 'ব্যাংক উত্তোলন: নির্বাচিত ব্যাংক ব্যালেন্স কমবে (-) এবং হাতে নগদ ক্যাশ বাড়বে (+)।'
                        : type === 'bank_transfer'
                        ? isDue
                          ? 'বাকিতে ব্যাংক ট্রান্সফার / পেমেন্ট: নির্বাচিত ব্যাংক ব্যালেন্স কমবে (-) এবং মূল টাকা কাস্টমারের বাকির খাতায় যোগ হবে (নগদ ক্যাশে যাবে না)।'
                          : 'ব্যাংক ট্রান্সফার / পেমেন্ট: নির্বাচিত ব্যাংক ব্যালেন্স কমবে (-) এবং হাতে নগদ ক্যাশ বাড়বে (+)।'
                        : 'ব্যাংক রিসিভ: নির্বাচিত ব্যাংক ব্যালেন্স বাড়বে (+) এবং হাতে নগদ ক্যাশ কমবে (-)।'}
                    </p>
                  </>
                ) : isRechargeType ? (
                  <>
                    {rechargeNumbers.length === 0 ? (
                      <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
                        এখনো কোনো রিচার্জ সিম / নম্বর যোগ করা হয়নি। নিচের ফর্ম থেকে প্রথমে একটি রিচার্জ সিম যোগ করুন।
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {rechargeNumbers.map((rn) => {
                          const isSelected = selectedSimForTx?.id === rn.id;
                          const bal = rechargeBalances[rn.id] ?? rn.openingBalance;
                          return (
                            <button
                              key={rn.id}
                              type="button"
                              onClick={() => handleWalletChange(rn.id, 'recharge_number')}
                              className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                                isSelected
                                  ? 'border-sky-600 bg-sky-50 ring-1 ring-sky-600'
                                  : 'border-slate-200 bg-white hover:border-sky-300'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <SimOperatorIcon operator={rn.operator} className="w-9 h-9 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 truncate">
                                    {rn.label}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500 truncate">
                                    {rn.phoneNumber || RECHARGE_OPERATOR_META[rn.operator].label}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-xs font-bold font-mono tabular-nums text-sky-800">
                                  {formatMoney(bal, numeralMode)}
                                </div>
                                <div className="text-[10px] font-semibold text-sky-600">
                                  সিম ব্যালেন্স
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {(showAddSim || editingSim) && (
                      <RechargeNumberForm
                        key={editingSim?.id ?? 'tx-recharge-new-sim'}
                        initial={editingSim}
                        numeralMode={numeralMode}
                        compact
                        onSave={onSaveRechargeNumber}
                        onSaved={(saved) => {
                          setSourceKind('recharge_number');
                          setWalletId(saved.id);
                          setSelectedRechargeId(saved.id);
                          setEditingSim(null);
                          setShowAddSim(false);
                        }}
                        onCancel={() => {
                          setEditingSim(null);
                          setShowAddSim(false);
                        }}
                      />
                    )}
                    <p className="text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">
                      {isDue
                        ? 'বাকিতে মোবাইল রিচার্জ: নির্বাচিত সিম ব্যালেন্স কমবে এবং মূল টাকা কাস্টমারের বাকির খাতায় যোগ হবে (নগদ ক্যাশে যাবে না)।'
                        : 'নগদ মোবাইল রিচার্জ: নির্বাচিত সিম ব্যালেন্স কমবে এবং সমপরিমাণ টাকা নগদ ক্যাশে যোগ হবে।'}
                    </p>
                  </>
                ) : isB2BType ? (
                  <>
                    {agentWallets.length === 0 ? (
                      <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                        কোনো এজেন্ট অ্যাকাউন্ট পাওয়া যায়নি। বিটুবি লেনদেনের জন্য প্রথমে একটি এজেন্ট ওয়ালেট যোগ করুন।
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {agentWallets.map((w) => {
                          const isSelected = selectedWallet?.id === w.id;
                          const bal = liveBalances[w.id] ?? w.openingBalance;
                          return (
                            <button
                              key={w.id}
                              type="button"
                              onClick={() => handleWalletChange(w.id, 'wallet')}
                              className={`p-2.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                                isSelected
                                  ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                                  : 'border-slate-200 bg-white hover:border-slate-300'
                              }`}
                            >
                              <ProviderColorIcon
                                provider={w.provider}
                                className="w-8 h-8 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  {w.name}
                                </div>
                                <div className="text-[11px] font-mono tabular-nums text-slate-600">
                                  {formatMoney(bal, numeralMode)}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <p className="text-xs font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2">
                      {type === 'b2b_receive'
                        ? b2bPaymentMode === 'credit'
                          ? 'বিটুবি লোড (বাকিতে): নির্বাচিত এজেন্ট ওয়ালেট ব্যালেন্স বাড়বে এবং ডিস্ট্রিবিউটর দেনা বাড়বে।'
                          : 'বিটুবি লোড (নগদ): নির্বাচিত এজেন্ট ওয়ালেট ব্যালেন্স বাড়বে এবং হাতে নগদ ক্যাশ কমবে।'
                        : b2bPaymentMode === 'credit'
                        ? 'বিটুবি ব্যালেন্স দেওয়া (বাকিতে): নির্বাচিত এজেন্ট ওয়ালেট ব্যালেন্স কমবে এবং পাওনা বাড়বে।'
                        : 'বিটুবি ব্যালেন্স দেওয়া (নগদ): নির্বাচিত এজেন্ট ওয়ালেট ব্যালেন্স কমবে এবং হাতে নগদ ক্যাশ বাড়বে।'}
                    </p>
                  </>
                ) : isUnifiedSourceType ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {wallets.map((w) => {
                        const isSelected =
                          sourceKind === 'wallet' && selectedWallet?.id === w.id;
                        const bal = liveBalances[w.id] ?? w.openingBalance;
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => handleWalletChange(w.id, 'wallet')}
                            className={`p-2.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                              isSelected
                                ? isCashWalletEntity(w)
                                  ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                                  : 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <ProviderColorIcon
                              provider={w.provider}
                              className="w-8 h-8 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 truncate">
                                {w.name}
                              </div>
                              <div className="text-[10px] font-semibold text-slate-500">
                                {isCashWalletEntity(w) ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট'}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-slate-700">
                                {formatMoney(bal, numeralMode)}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {rechargeNumbers.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-semibold text-sky-800">
                          রিচার্জ সিম / নম্বরসমূহ (অনলাইন পেমেন্ট · সিম)
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {rechargeNumbers.map((rn) => {
                            const isSelected =
                              sourceKind === 'recharge_number' &&
                              selectedSimForTx?.id === rn.id;
                            const bal = rechargeBalances[rn.id] ?? rn.openingBalance;
                            return (
                              <button
                                key={rn.id}
                                type="button"
                                onClick={() => handleWalletChange(rn.id, 'recharge_number')}
                                className={`p-2.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                                  isSelected
                                    ? 'border-sky-600 bg-sky-50 ring-1 ring-sky-600'
                                    : 'border-slate-200 bg-white hover:border-sky-300'
                                }`}
                              >
                                <SimOperatorIcon
                                  operator={rn.operator}
                                  className="w-8 h-8 shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 truncate">
                                    {rn.label}
                                  </div>
                                  <div className="text-[10px] font-semibold text-sky-700">
                                    অনলাইন পেমেন্ট · সিম
                                  </div>
                                  <div className="text-[11px] font-mono tabular-nums text-slate-700">
                                    {formatMoney(bal, numeralMode)}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {bankAccounts.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-semibold text-teal-800">
                          ব্যাংক অ্যাকাউন্টসমূহ (অনলাইন পেমেন্ট · ব্যাংক)
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {bankAccounts.map((bank) => {
                            const isSelected =
                              sourceKind === 'bank_account' &&
                              selectedBankForTx?.id === bank.id;
                            const bal = bankBalances[bank.id] ?? bank.openingBalance;
                            return (
                              <button
                                key={bank.id}
                                type="button"
                                onClick={() => handleWalletChange(bank.id, 'bank_account')}
                                className={`p-2.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                                  isSelected
                                    ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600'
                                    : 'border-slate-200 bg-white hover:border-teal-300'
                                }`}
                              >
                                <BankBrandIcon
                                  color={bank.color || '#0F766E'}
                                  className="w-8 h-8 shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 truncate">
                                    {bank.bankName}
                                  </div>
                                  <div className="text-[10px] font-semibold text-teal-700 truncate">
                                    অনলাইন পেমেন্ট · {bank.accountNumber}
                                  </div>
                                  <div className="text-[11px] font-mono tabular-nums text-slate-700">
                                    {formatMoney(bal, numeralMode)}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {availableWallets.map((w) => {
                      const isSelected =
                        sourceKind === 'wallet' && selectedWallet?.id === w.id;
                      const bal = liveBalances[w.id] ?? w.openingBalance;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => handleWalletChange(w.id, 'wallet')}
                          className={`p-2.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                            isSelected
                              ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <ProviderColorIcon
                            provider={w.provider}
                            className="w-8 h-8 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {w.name}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-600">
                              {formatMoney(bal, numeralMode)}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {type === 'cash_withdraw' &&
                  (selectedBankForTx ||
                    selectedSimForTx ||
                    (selectedWallet && !isCashWalletEntity(selectedWallet))) && (
                    <p className="text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2">
                      অ্যাকাউন্ট থেকে উত্তোলন:{' '}
                      <strong>
                        {selectedBankForTx?.bankName ??
                          selectedSimForTx?.label ??
                          selectedWallet?.name}
                      </strong>{' '}
                      ব্যালেন্স কমবে এবং <strong>হাতে নগদ ক্যাশ</strong> সমপরিমাণ বাড়বে।
                    </p>
                  )}
              </div>

              {/* Amount & Quick Chips */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="tx-amount"
                    className="block text-sm font-medium text-slate-700"
                  >
                    টাকার পরিমাণ (৳) *
                  </label>
                  <input
                    id="tx-amount"
                    type="text"
                    inputMode="decimal"
                    autoFocus
                    value={amountStr}
                    onChange={(e) => handleAmountChange(e.target.value)}
                    placeholder="এখানে টাকার পরিমাণ লিখুন"
                    className="w-full h-12 px-4 text-lg font-mono font-semibold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {QUICK_AMOUNTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleAmountChange(String(q))}
                        className="px-2.5 py-1 text-xs font-mono bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md cursor-pointer"
                      >
                        +{formatMoney(q, numeralMode)}
                      </button>
                    ))}
                  </div>
                </div>

                {typeMeta.supportsCommission ? (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="block text-sm font-medium text-slate-700">
                        অটো হিসাবকৃত কমিশন (রিড-অনলি)
                      </span>
                      {isAgentCommissionTx ? (
                        <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-0.5 font-mono">
                          {type === 'cash_in' ? 'ক্যাশ-ইন' : 'ক্যাশ-আউট'} রেট: প্রতি হাজারে{' '}
                          {formatMoney(selectedWalletPerThousand, numeralMode)} (
                          {formatPercentFromPerThousand(selectedWalletPerThousand, numeralMode)})
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-slate-500 bg-slate-100 border border-slate-200 rounded-lg px-2 py-0.5">
                          নন-এজেন্ট / কমিশন ০
                        </span>
                      )}
                    </div>
                    <div
                      data-testid="tx-commission-readonly"
                      className={`w-full min-h-12 px-4 py-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                        isAgentCommissionTx
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <span className="text-lg font-mono font-bold tabular-nums">
                        {formatMoney(commissionVal, numeralMode)}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">
                        স্বয়ংক্রিয় হিসাব (পরিবর্তনযোগ্য নয়)
                      </span>
                    </div>
                    {isAgentCommissionTx ? (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setCommissionTo('wallet')}
                          className={`px-2.5 py-1 text-xs rounded-md cursor-pointer ${
                            commissionTo === 'wallet'
                              ? 'bg-emerald-700 text-white font-medium'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          কমিশন ওয়ালেটে যোগ
                        </button>
                        <button
                          type="button"
                          onClick={() => setCommissionTo('cash')}
                          className={`px-2.5 py-1 text-xs rounded-md cursor-pointer ${
                            commissionTo === 'cash'
                              ? 'bg-emerald-700 text-white font-medium'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          কমিশন নগদ ক্যাশে
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        শুধুমাত্র এজেন্ট অ্যাকাউন্টের ক্যাশ-ইন ও ক্যাশ-আউটে কমিশন স্বয়ংক্রিয়ভাবে হিসাব হয়।
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="tx-date"
                      className="block text-sm font-medium text-slate-700"
                    >
                      লেনদেনের তারিখ
                    </label>
                    <input
                      id="tx-date"
                      type="date"
                      value={dateStr}
                      onChange={(e) => setDateStr(e.target.value)}
                      className="w-full h-12 px-3.5 text-sm font-mono border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                )}
              </div>

              {/* Optional Toggles for Due / B2B Mode */}
              {typeMeta.supportsDueToggle && (
                <div className="flex items-center justify-between p-3.5 rounded-xl bg-amber-50/80 border border-amber-200">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      বাকিতে লেনদেন (Due / Baki)
                    </p>
                    <p className="text-xs text-slate-600">
                      চালু করলে শুধুমাত্র মেইন টাকা কাস্টমারের বাকির খাতায় যোগ হবে — কমিশন কখনোই বাকিতে যোগ হবে না।
                    </p>
                  </div>
                  <input
                    id="tx-due-toggle"
                    type="checkbox"
                    checked={isDue}
                    onChange={(e) => setIsDue(e.target.checked)}
                    aria-label="বাকিতে লেনদেন"
                    className="w-5 h-5 accent-amber-600 cursor-pointer"
                  />
                </div>
              )}

              {typeMeta.supportsB2BMode && (
                <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-sm font-semibold text-slate-900">
                    বিটুবি পেমেন্ট মাধ্যম
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setB2bPaymentMode('cash')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                        b2bPaymentMode === 'cash'
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      নগদ ক্যাশে
                    </button>
                    <button
                      type="button"
                      onClick={() => setB2bPaymentMode('credit')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                        b2bPaymentMode === 'credit'
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      বাকিতে (দেনা/পাওনা)
                    </button>
                  </div>
                </div>
              )}

              {/* Customer Info, Date & Note */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="tx-phone"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    কাস্টমার মোবাইল (ঐচ্ছিক)
                  </label>
                  <input
                    id="tx-phone"
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="tx-cname"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    নাম / বিবরণ (ঐচ্ছিক)
                  </label>
                  <input
                    id="tx-cname"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="কাস্টমারের নাম"
                    className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                {typeMeta.supportsCommission ? (
                  <div>
                    <label
                      htmlFor="tx-date-comm"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      তারিখ
                    </label>
                    <input
                      id="tx-date-comm"
                      type="date"
                      value={dateStr}
                      onChange={(e) => setDateStr(e.target.value)}
                      className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="tx-note"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      নোট (ঐচ্ছিক)
                    </label>
                    <input
                      id="tx-note"
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="অতিরিক্ত তথ্য"
                      className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="tx-trx-id"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    ট্রানজেকশন আইডি (ঐচ্ছিক)
                  </label>
                  <input
                    id="tx-trx-id"
                    type="text"
                    value={transactionId}
                    onChange={(e) => setTransactionId(e.target.value)}
                    placeholder="ট্রানজেকশন আইডি লিখুন (যদি থাকে)"
                    className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                {typeMeta.supportsCommission && (
                  <div>
                    <label
                      htmlFor="tx-note-full"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      নোট (ঐচ্ছিক)
                    </label>
                    <input
                      id="tx-note-full"
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="লেনদেন সংক্রান্ত কোনো নোট থাকলে লিখুন"
                      className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                )}
              </div>

              {/* Live Auto-Calculation Preview */}
              {previewEffect && (selectedBankForTx || selectedSimForTx || selectedWallet) && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-3">
                  {selectedBankForTx ? (
                    <div>
                      <span className="text-slate-500">
                        {selectedBankForTx.bankName} (ব্যাংক):{' '}
                      </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatMoney(
                          (bankBalances[selectedBankForTx.id] ??
                            selectedBankForTx.openingBalance) +
                            (editingTx ? 0 : previewEffect.walletDelta),
                          numeralMode
                        )}
                      </span>
                      {!editingTx && previewEffect.walletDelta !== 0 && (
                        <span
                          className={`ml-1.5 font-mono ${
                            previewEffect.walletDelta > 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          ({formatMoney(previewEffect.walletDelta, numeralMode, { showSign: true })})
                        </span>
                      )}
                    </div>
                  ) : selectedSimForTx ? (
                    <div>
                      <span className="text-slate-500">{selectedSimForTx.label} (সিম): </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatMoney(
                          (rechargeBalances[selectedSimForTx.id] ??
                            selectedSimForTx.openingBalance) +
                            (editingTx ? 0 : previewEffect.walletDelta),
                          numeralMode
                        )}
                      </span>
                      {!editingTx && previewEffect.walletDelta !== 0 && (
                        <span
                          className={`ml-1.5 font-mono ${
                            previewEffect.walletDelta > 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          ({formatMoney(previewEffect.walletDelta, numeralMode, { showSign: true })})
                        </span>
                      )}
                    </div>
                  ) : (
                    selectedWallet &&
                    !isCashWalletEntity(selectedWallet) && (
                      <div>
                        <span className="text-slate-500">{selectedWallet.name}: </span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatMoney(
                            (liveBalances[selectedWallet.id] ?? selectedWallet.openingBalance) +
                              (editingTx ? 0 : previewEffect.walletDelta),
                            numeralMode
                          )}
                        </span>
                        {!editingTx && previewEffect.walletDelta !== 0 && (
                          <span
                            className={`ml-1.5 font-mono ${
                              previewEffect.walletDelta > 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            ({formatMoney(previewEffect.walletDelta, numeralMode, { showSign: true })})
                          </span>
                        )}
                      </div>
                    )
                  )}
                  <div>
                    <span className="text-slate-500">নগদ ক্যাশ: </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatMoney(
                        cashBalance + (editingTx ? 0 : previewEffect.cashDelta),
                        numeralMode
                      )}
                    </span>
                    {!editingTx && previewEffect.cashDelta !== 0 && (
                      <span
                        className={`ml-1.5 font-mono ${
                          previewEffect.cashDelta > 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        ({formatMoney(previewEffect.cashDelta, numeralMode, { showSign: true })})
                      </span>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {error && (
            <p className="text-xs font-medium text-red-600" role="alert">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
            >
              ড্যাশবোর্ডে ফিরে যান
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`px-7 py-3 text-sm font-bold text-white rounded-xl transition-colors cursor-pointer disabled:opacity-50 ${
                mode === 'recharge_load'
                  ? 'bg-sky-600 hover:bg-sky-700'
                  : 'bg-emerald-700 hover:bg-emerald-800'
              }`}
            >
              {saving
                ? 'সেভ হচ্ছে...'
                : mode === 'recharge_load'
                ? 'রিচার্জ লোড সেভ করুন'
                : editingTx
                ? 'আপডেট করুন'
                : 'লেনদেন সেভ করুন'}
            </button>
          </div>
        </form>
      </main>

      {insufficientInfo && (
        <InsufficientBalanceModal
          info={insufficientInfo}
          numeralMode={numeralMode}
          onClose={() => setInsufficientInfo(null)}
        />
      )}
    </div>
  );
}
