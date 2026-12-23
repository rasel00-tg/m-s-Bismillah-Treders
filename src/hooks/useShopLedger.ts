import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../firebase.js';
import {
  commitBankAccountAtomic,
  commitCashDepositAtomic,
  commitDueRecordAtomic,
  commitRechargeLoadAtomic,
  commitRechargeNumberAtomic,
  commitReconciliationAtomic,
  commitSettingsAtomic,
  commitTransactionAtomic,
  commitWalletAtomic,
  deleteRechargeLoadAtomic,
  deleteRechargeNumberRemote,
  deleteTransactionAtomic,
  ensureCloudSeededIfEmpty,
  executeOneTimeDataReset,
  fetchAdminOwnerStatus,
  fetchDecryptedAdminPin,
  mapAuthErrorMessage,
  seedFullCloudState,
  signOutAdmin,
  subscribeToCloudLedger,
  updateAdminBiometricStatus,
  updateAdminCredentials,
  type SyncStatus,
} from '../services/firestoreLedger';
import { hashPinSha256, type AdminOwnerRecord } from '../utils/adminAuth';
import type {
  BankAccount,
  CashDepositRecord,
  CashWithdrawalRecord,
  DailyReconciliation,
  DebtPaymentRecord,
  DueCollectionMethod,
  DueCollectionRecord,
  DueRecord,
  ExpenseRecord,
  NoteBreakdownItem,
  PaymentSourceKind,
  RechargeLoadRecord,
  RechargeNumber,
  ShopSettings,
  Transaction,
  Wallet,
} from '../types/ledger';
import {
  createDefaultSettings,
  createDefaultWallets,
  createSeedData,
} from '../utils/defaults';
import type { ShopBackupPayload } from '../utils/export';
import { getTodayDateStr, toEnglishDigits } from '../utils/format';
import {
  computeDailySummary,
  computeLiveBalances,
  getDueTypeBadgeLabel,
  isCashPaymentSource,
  isCashWalletEntity,
  resolveWalletAgentCompanyName,
} from '../utils/ledger';

interface LedgerState {
  settings: ShopSettings;
  wallets: Wallet[];
  rechargeNumbers: RechargeNumber[];
  bankAccounts: BankAccount[];
  transactions: Transaction[];
  rechargeLoads: RechargeLoadRecord[];
  dues: DueRecord[];
  dueCollections: DueCollectionRecord[];
  expensesLog: ExpenseRecord[];
  debtPayments: DebtPaymentRecord[];
  cashWithdrawals: CashWithdrawalRecord[];
  cashDeposits: CashDepositRecord[];
  reconciliations: Record<string, DailyReconciliation>;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function isBankTxType(type: Transaction['type']): boolean {
  return (
    type === 'bank_deposit' ||
    type === 'bank_withdraw' ||
    type === 'bank_transfer' ||
    type === 'bank_receive'
  );
}

function createEmptyLedgerState(): LedgerState {
  const seed = createSeedData();
  const baseSettings = createDefaultSettings();
  return {
    settings: { ...baseSettings, pinEnabled: false },
    wallets: seed.wallets,
    rechargeNumbers: [],
    bankAccounts: [],
    transactions: [],
    rechargeLoads: [],
    dues: [],
    dueCollections: [],
    expensesLog: [],
    debtPayments: [],
    cashWithdrawals: [],
    cashDeposits: [],
    reconciliations: {},
  };
}

export function useShopLedger() {
  const previewQuery = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return 'autostart';
    const v = params.get('view');
    if (v === 'setup' || v === 'login') return v;
    return null;
  }, []);
  const isAutostartPreview = previewQuery === 'autostart';

  const [state, setState] = useState<LedgerState>(() => createEmptyLedgerState());

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [adminOwner, setAdminOwner] = useState<AdminOwnerRecord | null>(() => {
    if (previewQuery === 'login') {
      return {
        uid: 'preview-owner',
        email: 'bismillah.admin@gmail.com',
        phone: '01712345678',
        pinHash: '',
        role: 'super_admin',
        shopName: 'এম.এস বিসমিল্লাহ ট্রেডার্স',
        isSetupComplete: true,
      };
    }
    return null;
  });
  const [adminCheckLoading, setAdminCheckLoading] = useState(
    () => previewQuery === null
  );
  const [adminCheckError, setAdminCheckError] = useState<string | null>(null);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [activeWriteCount, setActiveWriteCount] = useState(0);
  const pendingBySourceRef = useRef<Record<string, boolean>>({});
  const [hasPendingSnapshots, setHasPendingSnapshots] = useState(false);
  const [isPinLocked, setIsPinLocked] = useState(false);
  const [ownerPin, setOwnerPin] = useState<string | null>(null);
  const settingsRef = useRef<ShopSettings>(state.settings);
  useEffect(() => {
    settingsRef.current = state.settings;
  }, [state.settings]);

  const refreshAdminOwner = useCallback(async () => {
    if (previewQuery !== null) {
      setAdminCheckLoading(false);
      setAdminCheckError(null);
      return;
    }
    setAdminCheckLoading(true);
    setAdminCheckError(null);
    try {
      const owner = await fetchAdminOwnerStatus();
      setAdminOwner(owner);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'অ্যাডমিন স্ট্যাটাস যাচাই করা যায়নি।';
      setAdminCheckError(msg);
    } finally {
      setAdminCheckLoading(false);
    }
  }, [previewQuery]);

  useEffect(() => {
    void refreshAdminOwner();
  }, [refreshAdminOwner]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const syncStatus: SyncStatus = !isOnline
    ? 'offline'
    : activeWriteCount > 0 || hasPendingSnapshots
    ? 'syncing'
    : 'synced';

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setCloudLoading(false);
        setOwnerPin(null);
      }
    });
    return () => unsubAuth();
  }, []);

  // Load owner's encrypted 8-digit PIN from owner-only Firestore vault for Settings show/hide
  useEffect(() => {
    if (!user || !adminOwner?.isSetupComplete || user.uid !== adminOwner.uid) {
      if (!isAutostartPreview) {
        setOwnerPin(null);
      }
      return;
    }
    let cancelled = false;
    void fetchDecryptedAdminPin(user.uid).then((pin) => {
      if (!cancelled) {
        setOwnerPin(pin);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user, adminOwner?.isSetupComplete, adminOwner?.uid, isAutostartPreview]);

  useEffect(() => {
    if (!user || !adminOwner?.isSetupComplete) {
      return;
    }

    let cancelled = false;
    let unsubFirestore: (() => void) | null = null;
    setCloudLoading(true);
    setCloudError(null);

    const startSync = async () => {
      try {
        await ensureCloudSeededIfEmpty(
          user.uid,
          createDefaultWallets(),
          [],
          [],
          { ...createDefaultSettings(), pinEnabled: false }
        );
      } catch (err) {
        if (!cancelled) {
          setCloudError(
            err instanceof Error ? err.message : 'ডাটাবেস সংযোগে সমস্যা হয়েছে'
          );
        }
      }

      if (cancelled) return;

      unsubFirestore = subscribeToCloudLedger(
        (patch) => {
          setState((prev) => ({
            settings:
              patch.settings !== undefined
                ? patch.settings ?? prev.settings
                : prev.settings,
            wallets:
              patch.wallets !== undefined
                ? patch.wallets.length > 0
                  ? patch.wallets
                  : prev.wallets
                : prev.wallets,
            rechargeNumbers:
              patch.rechargeNumbers !== undefined
                ? patch.rechargeNumbers
                : prev.rechargeNumbers,
            bankAccounts:
              patch.bankAccounts !== undefined
                ? patch.bankAccounts
                : prev.bankAccounts,
            transactions:
              patch.transactions !== undefined ? patch.transactions : prev.transactions,
            rechargeLoads:
              patch.rechargeLoads !== undefined
                ? patch.rechargeLoads
                : prev.rechargeLoads,
            dues: patch.dues !== undefined ? patch.dues : prev.dues,
            dueCollections:
              patch.dueCollections !== undefined
                ? patch.dueCollections
                : prev.dueCollections,
            expensesLog:
              patch.expensesLog !== undefined ? patch.expensesLog : prev.expensesLog,
            debtPayments:
              patch.debtPayments !== undefined ? patch.debtPayments : prev.debtPayments,
            cashWithdrawals:
              patch.cashWithdrawals !== undefined
                ? patch.cashWithdrawals
                : prev.cashWithdrawals,
            cashDeposits:
              patch.cashDeposits !== undefined
                ? patch.cashDeposits
                : prev.cashDeposits,
            reconciliations:
              patch.reconciliations !== undefined
                ? patch.reconciliations
                : prev.reconciliations,
          }));
          setCloudLoading(false);
        },
        (source, hasPending) => {
          pendingBySourceRef.current[source] = hasPending;
          setHasPendingSnapshots(
            Object.values(pendingBySourceRef.current).some(Boolean)
          );
        },
        (errMessage) => {
          setCloudError(errMessage);
          setCloudLoading(false);
        }
      );
    };

    void startSync();

    return () => {
      cancelled = true;
      if (unsubFirestore) unsubFirestore();
    };
  }, [user, adminOwner?.isSetupComplete, adminOwner?.uid]);

  const liveBalances = useMemo(
    () =>
      computeLiveBalances(
        state.wallets,
        state.transactions,
        state.settings.initialDueReceivable,
        state.settings.initialPayable,
        state.rechargeNumbers,
        state.rechargeLoads,
        state.bankAccounts
      ),
    [
      state.wallets,
      state.transactions,
      state.settings.initialDueReceivable,
      state.settings.initialPayable,
      state.rechargeNumbers,
      state.rechargeLoads,
      state.bankAccounts,
    ]
  );

  const todayDateStr = getTodayDateStr();
  const extraDailyCollections = useMemo(
    () => ({
      dues: state.dues,
      dueCollections: state.dueCollections,
      expensesLog: state.expensesLog,
      debtPayments: state.debtPayments,
      cashWithdrawals: state.cashWithdrawals,
      cashDeposits: state.cashDeposits,
    }),
    [
      state.dues,
      state.dueCollections,
      state.expensesLog,
      state.debtPayments,
      state.cashWithdrawals,
      state.cashDeposits,
    ]
  );

  const todaySummary = useMemo(
    () =>
      computeDailySummary(
        todayDateStr,
        state.wallets,
        state.transactions,
        state.settings.initialDueReceivable,
        state.settings.initialPayable,
        state.rechargeNumbers,
        state.rechargeLoads,
        state.bankAccounts,
        extraDailyCollections
      ),
    [
      todayDateStr,
      state.wallets,
      state.transactions,
      state.settings.initialDueReceivable,
      state.settings.initialPayable,
      state.rechargeNumbers,
      state.rechargeLoads,
      state.bankAccounts,
      extraDailyCollections,
    ]
  );

  const getSummaryForDate = useCallback(
    (dateStr: string) =>
      computeDailySummary(
        dateStr,
        state.wallets,
        state.transactions,
        state.settings.initialDueReceivable,
        state.settings.initialPayable,
        state.rechargeNumbers,
        state.rechargeLoads,
        state.bankAccounts,
        extraDailyCollections
      ),
    [
      state.wallets,
      state.transactions,
      state.settings.initialDueReceivable,
      state.settings.initialPayable,
      state.rechargeNumbers,
      state.rechargeLoads,
      state.bankAccounts,
      extraDailyCollections,
    ]
  );

  const getAffectedDatesFrom = useCallback(
    (startDateStr: string, txs: Transaction[]): string[] => {
      const dates = new Set<string>([startDateStr, getTodayDateStr()]);
      for (const t of txs) {
        if (t.dateStr >= startDateStr) {
          dates.add(t.dateStr);
        }
      }
      return Array.from(dates);
    },
    []
  );

  const withAtomicWrite = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setActiveWriteCount((c) => c + 1);
    setCloudError(null);
    try {
      return await fn();
    } catch (err) {
      setCloudError(
        err instanceof Error ? err.message : 'সংরক্ষণ করতে সমস্যা হয়েছে'
      );
      throw err;
    } finally {
      setActiveWriteCount((c) => Math.max(0, c - 1));
    }
  }, []);

  const unlockWithPin = useCallback(
    async (enteredPin: string): Promise<boolean> => {
      const latest = settingsRef.current;
      if (!latest.pinEnabled) {
        setIsPinLocked(false);
        return true;
      }
      const normalizedEntered = toEnglishDigits(enteredPin).replace(/[^0-9]/g, '');
      if (!normalizedEntered) {
        return false;
      }
      if (latest.counterQuickPinHash) {
        try {
          const enteredHash = await hashPinSha256(normalizedEntered);
          if (enteredHash === latest.counterQuickPinHash) {
            setIsPinLocked(false);
            return true;
          }
          return false;
        } catch {
          // Fallback to normalized pinCode if Web Crypto unavailable
        }
      }
      const storedPin = toEnglishDigits(latest.pinCode || '').replace(/[^0-9]/g, '');
      if (storedPin && normalizedEntered === storedPin) {
        setIsPinLocked(false);
        return true;
      }
      return false;
    },
    []
  );

  const lockApp = useCallback(() => {
    if (settingsRef.current.pinEnabled && !isAutostartPreview) {
      setIsPinLocked(true);
    }
  }, [isAutostartPreview]);

  const updateSettings = useCallback(
    async (partial: Partial<ShopSettings>) => {
      const base = settingsRef.current;
      let nextPartial: Partial<ShopSettings> = { ...partial };

      if (partial.pinCode !== undefined) {
        const cleanedPin = toEnglishDigits(partial.pinCode).replace(/[^0-9]/g, '');
        nextPartial = { ...nextPartial, pinCode: cleanedPin };
        if (cleanedPin) {
          try {
            nextPartial.counterQuickPinHash = await hashPinSha256(cleanedPin);
          } catch {
            // Keep pinCode even if Web Crypto is unavailable
          }
        }
      }

      const nextSettings: ShopSettings = { ...base, ...nextPartial };
      settingsRef.current = nextSettings;
      setState((prev) => ({ ...prev, settings: nextSettings }));
      if (user) {
        await withAtomicWrite(() =>
          commitSettingsAtomic(user.uid, nextSettings, state.wallets)
        );
      }
    },
    [state.wallets, user, withAtomicWrite]
  );

  const saveWallet = useCallback(
    async (walletInput: Omit<Wallet, 'id' | 'sortOrder'> & { id?: string }) => {
      const isNew = !walletInput.id;
      const wallet: Wallet = {
        ...walletInput,
        id: walletInput.id ?? makeId('wallet'),
        sortOrder: isNew
          ? state.wallets.length + 1
          : state.wallets.find((w) => w.id === walletInput.id)?.sortOrder ??
            state.wallets.length + 1,
      };
      const exists = state.wallets.some((w) => w.id === wallet.id);
      const nextWallets = (
        exists
          ? state.wallets.map((w) => (w.id === wallet.id ? wallet : w))
          : [...state.wallets, wallet]
      ).sort((a, b) => a.sortOrder - b.sortOrder);

      setState((prev) => ({ ...prev, wallets: nextWallets }));

      if (user) {
        await withAtomicWrite(() =>
          commitWalletAtomic({
            uid: user.uid,
            nextWallets,
            wallet,
            isNew,
            transactions: state.transactions,
            rechargeNumbers: state.rechargeNumbers,
            rechargeLoads: state.rechargeLoads,
            bankAccounts: state.bankAccounts,
            settings: state.settings,
            reconciliations: state.reconciliations,
          })
        );
      }
      return wallet;
    },
    [
      state.wallets,
      state.transactions,
      state.rechargeNumbers,
      state.rechargeLoads,
      state.bankAccounts,
      state.settings,
      state.reconciliations,
      user,
      withAtomicWrite,
    ]
  );

  const saveBankAccount = useCallback(
    async (
      bankInput: Omit<BankAccount, 'id' | 'sortOrder'> & { id?: string }
    ): Promise<BankAccount> => {
      const isNew = !bankInput.id;
      const bankAccount: BankAccount = {
        ...bankInput,
        id: bankInput.id ?? makeId('bank'),
        bankName: bankInput.bankName.trim(),
        accountHolderName: bankInput.accountHolderName?.trim() || undefined,
        accountNumber: bankInput.accountNumber.trim(),
        branchOrRouting: bankInput.branchOrRouting?.trim() || undefined,
        openingBalance: Number.isFinite(Number(bankInput.openingBalance))
          ? Number(bankInput.openingBalance)
          : 0,
        sortOrder: isNew
          ? state.bankAccounts.length + 1
          : state.bankAccounts.find((b) => b.id === bankInput.id)?.sortOrder ??
            state.bankAccounts.length + 1,
      };
      const exists = state.bankAccounts.some((b) => b.id === bankAccount.id);
      const nextBankAccounts = (
        exists
          ? state.bankAccounts.map((b) =>
              b.id === bankAccount.id ? bankAccount : b
            )
          : [...state.bankAccounts, bankAccount]
      ).sort((a, b) => a.sortOrder - b.sortOrder);

      setState((prev) => ({ ...prev, bankAccounts: nextBankAccounts }));

      if (user) {
        await withAtomicWrite(() =>
          commitBankAccountAtomic({
            uid: user.uid,
            nextBankAccounts,
            bankAccount,
            isNew,
            wallets: state.wallets,
            transactions: state.transactions,
            rechargeNumbers: state.rechargeNumbers,
            rechargeLoads: state.rechargeLoads,
            settings: state.settings,
            reconciliations: state.reconciliations,
          })
        );
      }
      return bankAccount;
    },
    [
      state.bankAccounts,
      state.wallets,
      state.transactions,
      state.rechargeNumbers,
      state.rechargeLoads,
      state.settings,
      state.reconciliations,
      user,
      withAtomicWrite,
    ]
  );

  const saveRechargeNumber = useCallback(
    async (
      input: Omit<RechargeNumber, 'id' | 'sortOrder'> & { id?: string }
    ): Promise<RechargeNumber> => {
      const isNew = !input.id;
      const rn: RechargeNumber = {
        ...input,
        id: input.id ?? makeId('rnum'),
        sortOrder: isNew
          ? state.rechargeNumbers.length + 1
          : state.rechargeNumbers.find((r) => r.id === input.id)?.sortOrder ??
            state.rechargeNumbers.length + 1,
      };
      const exists = state.rechargeNumbers.some((r) => r.id === rn.id);
      const nextRechargeNumbers = (
        exists
          ? state.rechargeNumbers.map((r) => (r.id === rn.id ? rn : r))
          : [...state.rechargeNumbers, rn]
      ).sort((a, b) => a.sortOrder - b.sortOrder);

      setState((prev) => ({ ...prev, rechargeNumbers: nextRechargeNumbers }));

      if (user) {
        await withAtomicWrite(() =>
          commitRechargeNumberAtomic({
            uid: user.uid,
            rechargeNumber: rn,
            isNew,
            nextRechargeNumbers,
            rechargeLoads: state.rechargeLoads,
            bankAccounts: state.bankAccounts,
            wallets: state.wallets,
            transactions: state.transactions,
            settings: state.settings,
            reconciliations: state.reconciliations,
          })
        );
      }
      return rn;
    },
    [
      state.rechargeNumbers,
      state.rechargeLoads,
      state.bankAccounts,
      state.wallets,
      state.transactions,
      state.settings,
      state.reconciliations,
      user,
      withAtomicWrite,
    ]
  );

  const deleteRechargeNumber = useCallback(
    async (id: string) => {
      setState((prev) => ({
        ...prev,
        rechargeNumbers: prev.rechargeNumbers.filter((r) => r.id !== id),
      }));
      if (user) {
        await withAtomicWrite(() => deleteRechargeNumberRemote(id));
      }
    },
    [user, withAtomicWrite]
  );

  const addRechargeLoad = useCallback(
    async (params: {
      rechargeNumberId: string;
      amount: number;
      dateStr: string;
      transactionId?: string;
      note?: string;
    }) => {
      const target = state.rechargeNumbers.find((r) => r.id === params.rechargeNumberId);
      if (!target || params.amount <= 0) return;

      const load: RechargeLoadRecord = {
        id: makeId('rload'),
        rechargeNumberId: target.id,
        rechargeLabel: target.label,
        rechargePhone: target.phoneNumber,
        operator: target.operator,
        amount: params.amount,
        transactionId: params.transactionId?.trim() || undefined,
        note: params.note?.trim() || undefined,
        dateStr: params.dateStr,
        timestamp:
          params.dateStr === getTodayDateStr()
            ? Date.now()
            : new Date(`${params.dateStr}T12:00:00`).getTime(),
      };

      const nextRechargeLoads = [load, ...state.rechargeLoads];
      setState((prev) => ({ ...prev, rechargeLoads: nextRechargeLoads }));

      if (user) {
        await withAtomicWrite(() =>
          commitRechargeLoadAtomic({
            uid: user.uid,
            load,
            wallets: state.wallets,
            transactions: state.transactions,
            rechargeNumbers: state.rechargeNumbers,
            nextRechargeLoads,
            bankAccounts: state.bankAccounts,
            settings: state.settings,
            reconciliations: state.reconciliations,
          })
        );
      }
    },
    [
      state.rechargeNumbers,
      state.rechargeLoads,
      state.wallets,
      state.transactions,
      state.bankAccounts,
      state.settings,
      state.reconciliations,
      user,
      withAtomicWrite,
    ]
  );

  const deleteRechargeLoad = useCallback(
    async (loadId: string) => {
      const targetLoad = state.rechargeLoads.find((l) => l.id === loadId);
      if (!targetLoad) return;

      const nextRechargeLoads = state.rechargeLoads.filter((l) => l.id !== loadId);
      setState((prev) => ({ ...prev, rechargeLoads: nextRechargeLoads }));

      if (user) {
        await withAtomicWrite(() =>
          deleteRechargeLoadAtomic({
            uid: user.uid,
            deletedLoad: targetLoad,
            wallets: state.wallets,
            transactions: state.transactions,
            rechargeNumbers: state.rechargeNumbers,
            nextRechargeLoads,
            bankAccounts: state.bankAccounts,
            settings: state.settings,
            reconciliations: state.reconciliations,
          })
        );
      }
    },
    [
      state.rechargeLoads,
      state.wallets,
      state.transactions,
      state.rechargeNumbers,
      state.bankAccounts,
      state.settings,
      state.reconciliations,
      user,
      withAtomicWrite,
    ]
  );

  const addOrUpdateTransaction = useCallback(
    async (txInput: Omit<Transaction, 'id'> & { id?: string }) => {
      const isNew = !txInput.id;
      const previousTx = isNew
        ? undefined
        : state.transactions.find((t) => t.id === txInput.id);
      const isBankSource =
        txInput.sourceKind === 'bank_account' ||
        isBankTxType(txInput.type) ||
        Boolean(txInput.bankId);
      const isRechargeSource = !isBankSource && txInput.sourceKind === 'recharge_number';
      const sourceBank = isBankSource
        ? state.bankAccounts.find(
            (b) => b.id === (txInput.bankId || txInput.walletId)
          )
        : undefined;
      const sourceRn = isRechargeSource
        ? state.rechargeNumbers.find((r) => r.id === txInput.walletId)
        : undefined;
      const sourceWallet = !isBankSource && !isRechargeSource
        ? state.wallets.find((w) => w.id === txInput.walletId)
        : undefined;
      const resolvedSourceKind: PaymentSourceKind = isBankSource
        ? 'bank_account'
        : isRechargeSource
        ? 'recharge_number'
        : 'wallet';
      const isFromCash = isBankSource
        ? false
        : isCashPaymentSource({
            wallet: sourceWallet,
            walletId: txInput.walletId,
            walletName: sourceRn?.label ?? sourceWallet?.name,
            sourceKind: resolvedSourceKind,
            paymentMode: txInput.paymentMode,
            paymentMethod: txInput.paymentMethod,
            isOnlinePayment: txInput.isOnlinePayment,
            rechargeNumber: sourceRn,
          });
      const sourceWalletName = isFromCash
        ? 'নগদ ক্যাশ'
        : isBankSource
        ? sourceBank?.bankName || txInput.bankName || txInput.walletName || txInput.walletId
        : sourceRn?.label ?? sourceWallet?.name ?? txInput.walletId;
      const sourceWalletNumber = isFromCash
        ? undefined
        : isBankSource
        ? sourceBank?.accountNumber?.trim() ||
          txInput.accountNumber?.trim() ||
          txInput.walletNumber?.trim() ||
          undefined
        : sourceRn?.phoneNumber?.trim() || sourceWallet?.accountNumber?.trim() || undefined;
      const bankId = isBankSource ? sourceBank?.id || txInput.bankId || txInput.walletId : undefined;
      const bankName = isBankSource ? sourceWalletName : undefined;
      const accountNumber = isBankSource ? sourceWalletNumber : undefined;
      const agentCompanyName =
        isFromCash || isRechargeSource || isBankSource
          ? undefined
          : resolveWalletAgentCompanyName(sourceWallet) || undefined;
      const paymentMode: 'cash' | 'online' = isFromCash ? 'cash' : 'online';
      const paymentMethodLabel = isFromCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট';
      const isOnlinePayment = !isFromCash;
      const cleanedTrxId = txInput.transactionId?.trim() || undefined;

      const tx: Transaction = {
        ...txInput,
        id: txInput.id ?? makeId('tx'),
        walletId: isBankSource ? bankId || txInput.walletId : txInput.walletId,
        walletName: sourceWalletName || undefined,
        walletNumber: sourceWalletNumber,
        bankId,
        bankName,
        accountNumber,
        agentCompanyName,
        sourceKind: resolvedSourceKind,
        paymentMode,
        paymentMethod: paymentMethodLabel,
        isOnlinePayment,
        transactionId: cleanedTrxId,
        createdAt: txInput.createdAt ?? txInput.timestamp,
      };

      let newDue: DueRecord | null = null;
      const baseDueMeta = {
        walletId: tx.walletId,
        simId: isRechargeSource ? tx.walletId : undefined,
        bankId,
        bankName,
        accountNumber,
        sourceKind: resolvedSourceKind,
        walletName: sourceWalletName || undefined,
        serviceName: sourceWalletName || undefined,
        walletNumber: sourceWalletNumber,
        agentCompanyName,
        paymentMode,
        paymentMethod: paymentMethodLabel,
        isOnlinePayment,
        remainingAmount: tx.amount,
        isSettled: false,
        transactionId: cleanedTrxId,
        timestamp: tx.timestamp,
        createdAt: tx.timestamp,
      };

      if (isNew) {
        if (
          tx.isDue &&
          ['cash_in', 'send_money', 'bill_pay', 'recharge', 'bank_transfer'].includes(
            tx.type
          )
        ) {
          const totalDueAmt = tx.amount;
          const pName =
            tx.customerName?.trim() || tx.customerPhone?.trim() || 'বাকি কাস্টমার';
          newDue = {
            id: makeId('due'),
            kind: 'receivable',
            personName: pName,
            customerName: pName,
            partyName: pName,
            phone: tx.customerPhone,
            customerPhone: tx.customerPhone,
            totalAmount: totalDueAmt,
            paidAmount: 0,
            status: 'open',
            dueType: tx.type,
            transactionType: tx.type,
            sourceType: getDueTypeBadgeLabel(tx.type, 'receivable'),
            note: tx.note || 'লেনদেন থেকে বাকি',
            dateStr: tx.dateStr,
            linkedTransactionId: tx.id,
            ...baseDueMeta,
          };
        } else if (tx.type === 'b2b_send' && tx.b2bPaymentMode === 'credit') {
          const pName =
            tx.customerName?.trim() || tx.customerPhone?.trim() || 'ডিস্ট্রিবিউটর (B2B)';
          newDue = {
            id: makeId('due'),
            kind: 'receivable',
            personName: pName,
            customerName: pName,
            partyName: pName,
            phone: tx.customerPhone,
            customerPhone: tx.customerPhone,
            totalAmount: tx.amount,
            paidAmount: 0,
            status: 'open',
            dueType: 'b2b_send',
            transactionType: 'b2b_send',
            sourceType: getDueTypeBadgeLabel('b2b_send', 'receivable'),
            note: tx.note || 'বিটুবি বাকিতে পাঠানো',
            dateStr: tx.dateStr,
            linkedTransactionId: tx.id,
            ...baseDueMeta,
          };
        } else if (tx.type === 'due_given') {
          const pName =
            tx.customerName?.trim() || tx.customerPhone?.trim() || 'বাকি কাস্টমার';
          newDue = {
            id: makeId('due'),
            kind: 'receivable',
            personName: pName,
            customerName: pName,
            partyName: pName,
            phone: tx.customerPhone,
            customerPhone: tx.customerPhone,
            totalAmount: tx.amount,
            paidAmount: 0,
            status: 'open',
            dueType: 'due_given',
            transactionType: 'due_given',
            sourceType: getDueTypeBadgeLabel('due_given', 'receivable'),
            note: tx.note || 'নগদ বাকি',
            dateStr: tx.dateStr,
            linkedTransactionId: tx.id,
            ...baseDueMeta,
          };
        } else if (tx.type === 'b2b_receive' && tx.b2bPaymentMode === 'credit') {
          const pName = tx.customerName?.trim() || 'ডিস্ট্রিবিউটর (B2B)';
          newDue = {
            id: makeId('due'),
            kind: 'payable',
            personName: pName,
            customerName: pName,
            partyName: pName,
            phone: tx.customerPhone,
            customerPhone: tx.customerPhone,
            totalAmount: tx.amount,
            paidAmount: 0,
            status: 'open',
            dueType: 'b2b_receive',
            transactionType: 'b2b_receive',
            sourceType: getDueTypeBadgeLabel('b2b_receive', 'payable'),
            note: tx.note || 'বিটুবি বাকিতে ব্যালেন্স লোড',
            dateStr: tx.dateStr,
            linkedTransactionId: tx.id,
            ...baseDueMeta,
          };
        }
      }

      const nextTransactions = isNew
        ? [tx, ...state.transactions]
        : state.transactions.map((t) => (t.id === tx.id ? tx : t));
      const nextDues = newDue ? [newDue, ...state.dues] : state.dues;

      // Mirror category records locally so separate tabs stay instant even before snapshot
      const nextExpensesLog =
        tx.type === 'expense'
          ? [
              {
                id: `exp-${tx.id}`,
                linkedTransactionId: tx.id,
                expenseTitle: tx.note?.trim() || 'দোকানের খরচ',
                category: 'দোকানের খরচ',
                transactionType: 'expense',
                sourceType: 'দোকানের খরচ',
                amount: tx.amount,
                sourceWalletId: tx.walletId,
                simId: isRechargeSource ? tx.walletId : undefined,
                bankId,
                bankName,
                accountNumber,
                sourceWalletName,
                serviceName: sourceWalletName,
                sourceWalletNumber,
                agentCompanyName,
                sourceKind: tx.sourceKind,
                paymentMode: tx.paymentMode,
                paymentMethod: paymentMethodLabel,
                isOnlinePayment,
                isFromCash,
                transactionId: tx.transactionId,
                note: tx.note,
                dateStr: tx.dateStr,
                timestamp: tx.timestamp,
                createdAt: tx.timestamp,
              },
              ...state.expensesLog.filter((e) => e.id !== `exp-${tx.id}`),
            ]
          : state.expensesLog;

      const nextDebtPayments =
        tx.type === 'payable_paid'
          ? [
              {
                id: `dp-${tx.id}`,
                linkedTransactionId: tx.id,
                personName: tx.customerName,
                customerName: tx.customerName,
                partyName: tx.customerName,
                phone: tx.customerPhone,
                customerPhone: tx.customerPhone,
                transactionType: 'payable_paid',
                sourceType: 'দেনা পরিশোধ',
                amount: tx.amount,
                sourceWalletId: tx.walletId,
                simId: isRechargeSource ? tx.walletId : undefined,
                bankId,
                bankName,
                accountNumber,
                sourceWalletName,
                serviceName: sourceWalletName,
                sourceWalletNumber,
                agentCompanyName,
                sourceKind: tx.sourceKind,
                paymentMode: tx.paymentMode,
                paymentMethod: paymentMethodLabel,
                isOnlinePayment,
                isFromCash,
                transactionId: tx.transactionId,
                note: tx.note,
                dateStr: tx.dateStr,
                timestamp: tx.timestamp,
                createdAt: tx.timestamp,
              },
              ...state.debtPayments.filter((d) => d.id !== `dp-${tx.id}`),
            ]
          : state.debtPayments;

      const nextCashWithdrawals =
        tx.type === 'cash_withdraw'
          ? [
              {
                id: `cw-${tx.id}`,
                linkedTransactionId: tx.id,
                amount: tx.amount,
                sourceWalletId: tx.walletId,
                sourceKind: tx.sourceKind,
                bankId,
                bankName,
                accountNumber,
                sourceWalletName,
                sourceWalletNumber,
                agentCompanyName,
                paymentMode,
                paymentMethod: paymentMethodLabel,
                isOnlinePayment,
                isFromCash,
                transactionId: tx.transactionId,
                note: tx.note,
                dateStr: tx.dateStr,
                timestamp: tx.timestamp,
                createdAt: tx.timestamp,
              },
              ...state.cashWithdrawals.filter((c) => c.id !== `cw-${tx.id}`),
            ]
          : state.cashWithdrawals;

      setState((prev) => ({
        ...prev,
        transactions: nextTransactions,
        dues: nextDues,
        expensesLog: nextExpensesLog,
        debtPayments: nextDebtPayments,
        cashWithdrawals: nextCashWithdrawals,
      }));

      if (user) {
        const earliestDate =
          previousTx && previousTx.dateStr < tx.dateStr
            ? previousTx.dateStr
            : tx.dateStr;
        const affectedDates = getAffectedDatesFrom(earliestDate, nextTransactions);
        await withAtomicWrite(() =>
          commitTransactionAtomic({
            uid: user.uid,
            wallets: state.wallets,
            rechargeNumbers: state.rechargeNumbers,
            rechargeLoads: state.rechargeLoads,
            bankAccounts: state.bankAccounts,
            nextTransactions,
            settings: state.settings,
            reconciliations: state.reconciliations,
            affectedDates,
            tx,
            isNew,
            newDue,
          })
        );
      }
      return tx;
    },
    [
      state.transactions,
      state.dues,
      state.wallets,
      state.rechargeNumbers,
      state.rechargeLoads,
      state.bankAccounts,
      state.expensesLog,
      state.debtPayments,
      state.cashWithdrawals,
      state.settings,
      state.reconciliations,
      user,
      getAffectedDatesFrom,
      withAtomicWrite,
    ]
  );

  const deleteTransaction = useCallback(
    async (txId: string) => {
      const targetTx = state.transactions.find((t) => t.id === txId);
      if (!targetTx) return;

      const nextTransactions = state.transactions.filter((t) => t.id !== txId);
      setState((prev) => ({
        ...prev,
        transactions: nextTransactions,
        expensesLog: prev.expensesLog.filter((e) => e.id !== `exp-${txId}`),
        debtPayments: prev.debtPayments.filter((d) => d.id !== `dp-${txId}`),
        cashWithdrawals: prev.cashWithdrawals.filter((c) => c.id !== `cw-${txId}`),
      }));

      if (user) {
        const affectedDates = getAffectedDatesFrom(
          targetTx.dateStr,
          nextTransactions
        );
        await withAtomicWrite(() =>
          deleteTransactionAtomic({
            uid: user.uid,
            wallets: state.wallets,
            rechargeNumbers: state.rechargeNumbers,
            rechargeLoads: state.rechargeLoads,
            bankAccounts: state.bankAccounts,
            nextTransactions,
            settings: state.settings,
            reconciliations: state.reconciliations,
            affectedDates,
            deletedTx: targetTx,
          })
        );
      }
    },
    [
      state.transactions,
      state.wallets,
      state.rechargeNumbers,
      state.rechargeLoads,
      state.bankAccounts,
      state.settings,
      state.reconciliations,
      user,
      getAffectedDatesFrom,
      withAtomicWrite,
    ]
  );

  const addDueRecord = useCallback(
    async (
      dueInput: Omit<DueRecord, 'id' | 'paidAmount' | 'status'>,
      alsoLogTransaction: boolean
    ) => {
      const dueId = makeId('due');
      const now = Date.now();
      const cashWallet =
        state.wallets.find((w) => isCashWalletEntity(w)) ?? state.wallets[0];
      const defaultType = dueInput.kind === 'receivable' ? 'due_given' : 'b2b_receive';
      const cashWalletIsCash = isCashWalletEntity(cashWallet);
      const due: DueRecord = {
        ...dueInput,
        id: dueId,
        customerName: dueInput.customerName ?? dueInput.personName,
        partyName: dueInput.partyName ?? dueInput.personName,
        customerPhone: dueInput.customerPhone ?? dueInput.phone,
        transactionType: dueInput.transactionType ?? dueInput.dueType ?? defaultType,
        sourceType:
          dueInput.sourceType ??
          getDueTypeBadgeLabel(dueInput.dueType ?? defaultType, dueInput.kind),
        walletId: dueInput.walletId ?? cashWallet?.id,
        walletName: dueInput.walletName ?? (cashWalletIsCash ? 'নগদ ক্যাশ' : cashWallet?.name ?? 'নগদ ক্যাশ'),
        serviceName: dueInput.serviceName ?? dueInput.walletName ?? (cashWalletIsCash ? 'নগদ ক্যাশ' : cashWallet?.name ?? 'নগদ ক্যাশ'),
        paymentMode: dueInput.paymentMode ?? (cashWalletIsCash ? 'cash' : 'online'),
        paymentMethod:
          dueInput.paymentMethod ??
          (cashWalletIsCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট'),
        isOnlinePayment: dueInput.isOnlinePayment ?? !cashWalletIsCash,
        remainingAmount: dueInput.totalAmount,
        isSettled: false,
        timestamp: dueInput.timestamp ?? now,
        createdAt: dueInput.createdAt ?? now,
        paidAmount: 0,
        status: 'open',
      };

      let linkedTx: Transaction | null = null;
      if (alsoLogTransaction && cashWallet) {
        linkedTx = {
          id: makeId('tx'),
          type: due.kind === 'receivable' ? 'due_given' : 'b2b_receive',
          walletId: cashWallet.id,
          walletName: cashWalletIsCash ? 'নগদ ক্যাশ' : cashWallet.name,
          sourceKind: 'wallet',
          paymentMode: cashWalletIsCash ? 'cash' : 'online',
          paymentMethod: cashWalletIsCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট',
          isOnlinePayment: !cashWalletIsCash,
          amount: due.totalAmount,
          commission: 0,
          commissionTo: 'cash',
          isDue: false,
          b2bPaymentMode: due.kind === 'payable' ? 'credit' : 'cash',
          customerName: due.personName,
          customerPhone: due.phone,
          note: due.note,
          dateStr: due.dateStr,
          timestamp: now,
          createdAt: now,
        };
      }

      const nextTransactions = linkedTx
        ? [linkedTx, ...state.transactions]
        : state.transactions;

      setState((prev) => ({
        ...prev,
        dues: [due, ...prev.dues],
        transactions: nextTransactions,
      }));

      if (user) {
        await withAtomicWrite(() =>
          commitDueRecordAtomic({
            uid: user.uid,
            due,
            isNew: true,
            linkedTx,
            wallets: state.wallets,
            rechargeNumbers: state.rechargeNumbers,
            rechargeLoads: state.rechargeLoads,
            bankAccounts: state.bankAccounts,
            nextTransactions,
            settings: state.settings,
            reconciliations: state.reconciliations,
          })
        );
      }
    },
    [
      state.wallets,
      state.rechargeNumbers,
      state.rechargeLoads,
      state.bankAccounts,
      state.transactions,
      state.settings,
      state.reconciliations,
      user,
      withAtomicWrite,
    ]
  );

  const settleDuePayment = useCallback(
    async (
      dueId: string,
      paymentAmount: number,
      method: DueCollectionMethod = 'cash',
      targetWalletId?: string,
      note?: string,
      targetSourceKind: PaymentSourceKind = 'wallet',
      transactionId?: string,
      extra?: {
        noteBreakdown?: NoteBreakdownItem[];
        totalSubmitted?: number;
        dueAmount?: number;
        shortOrExcessAmount?: number;
      }
    ) => {
      const targetDue = state.dues.find((d) => d.id === dueId);
      if (!targetDue || paymentAmount <= 0) return;

      const remaining = Math.max(0, Math.round((targetDue.totalAmount - targetDue.paidAmount) * 100) / 100);
      const applied = Math.min(remaining, paymentAmount);
      if (applied <= 0) return;

      const now = Date.now();
      const today = getTodayDateStr();
      const nextPaid = Math.round((targetDue.paidAmount + applied) * 100) / 100;
      const nextRemaining = Math.max(0, Math.round((targetDue.totalAmount - nextPaid) * 100) / 100);
      const isNowSettled = nextRemaining <= 0;
      const updatedDue: DueRecord = {
        ...targetDue,
        paidAmount: nextPaid,
        remainingAmount: nextRemaining,
        isSettled: isNowSettled,
        status: isNowSettled ? 'paid' : 'open',
        ...(isNowSettled ? { settledAt: now } : {}),
      };

      const fallbackCash =
        state.wallets.find((w) => isCashWalletEntity(w)) ?? state.wallets[0];
      const isBankTarget =
        method === 'balance' &&
        targetSourceKind === 'bank_account' &&
        Boolean(targetWalletId);
      const isRechargeTarget =
        method === 'balance' &&
        targetSourceKind === 'recharge_number' &&
        Boolean(targetWalletId);
      const chosenBank = isBankTarget
        ? state.bankAccounts.find((b) => b.id === targetWalletId)
        : undefined;
      const chosenRn = isRechargeTarget
        ? state.rechargeNumbers.find((r) => r.id === targetWalletId)
        : undefined;
      const chosenWallet =
        !chosenBank && !chosenRn && method === 'balance' && targetWalletId
          ? state.wallets.find((w) => w.id === targetWalletId) ?? fallbackCash
          : fallbackCash;

      const finalSourceKind: PaymentSourceKind = chosenBank
        ? 'bank_account'
        : chosenRn
        ? 'recharge_number'
        : 'wallet';
      const isFromCash = chosenBank
        ? false
        : isCashPaymentSource({
            wallet: chosenWallet,
            walletId: chosenRn?.id || chosenWallet?.id,
            walletName: chosenRn?.label || chosenWallet?.name,
            sourceKind: finalSourceKind,
            method,
            rechargeNumber: chosenRn,
          });
      const paymentMode: 'cash' | 'online' = isFromCash ? 'cash' : 'online';
      const paymentMethodLabel = isFromCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট';
      const isOnlinePayment = !isFromCash;
      const walletId = chosenBank?.id || chosenRn?.id || chosenWallet?.id || 'cash-in-hand';
      const walletName = isFromCash
        ? 'নগদ ক্যাশ'
        : chosenBank?.bankName || chosenRn?.label || chosenWallet?.name || 'অনলাইন অ্যাকাউন্ট';
      const walletNumber = isFromCash
        ? undefined
        : chosenBank?.accountNumber?.trim() ||
          chosenRn?.phoneNumber?.trim() ||
          chosenWallet?.accountNumber?.trim() ||
          undefined;
      const bankId = chosenBank?.id;
      const bankName = chosenBank?.bankName;
      const accountNumber = chosenBank?.accountNumber?.trim() || undefined;
      const agentCompanyName =
        isFromCash || chosenRn || chosenBank
          ? undefined
          : resolveWalletAgentCompanyName(chosenWallet) || undefined;
      const cleanedTrxId = transactionId?.trim() || undefined;

      const paymentTx: Transaction = {
        id: makeId('tx'),
        type: targetDue.kind === 'receivable' ? 'due_collected' : 'payable_paid',
        walletId,
        walletName,
        walletNumber,
        bankId,
        bankName,
        accountNumber,
        agentCompanyName,
        sourceKind: finalSourceKind,
        paymentMode,
        paymentMethod: paymentMethodLabel,
        isOnlinePayment,
        amount: applied,
        commission: 0,
        commissionTo: 'cash',
        isDue: false,
        b2bPaymentMode: 'cash',
        customerName: targetDue.personName,
        customerPhone: targetDue.phone,
        transactionId: cleanedTrxId,
        note:
          note?.trim() ||
          (targetDue.kind === 'receivable'
            ? `বাকি আদায় (${isFromCash ? 'নগদ ক্যাশ' : `অনলাইন পেমেন্ট · ${walletName}`})`
            : `দেনা পরিশোধ (${isFromCash ? 'নগদ ক্যাশ' : `অনলাইন পেমেন্ট · ${walletName}`})`),
        dateStr: today,
        timestamp: now,
        createdAt: now,
      };

      const collectionTypeCode =
        targetDue.kind === 'payable' ? 'payable_paid' : 'due_collected';
      const collectionTypeLabel =
        targetDue.kind === 'payable' ? 'দেনা পরিশোধ' : 'বাকি আদায়';

      const collectionRecord: DueCollectionRecord = {
        id: makeId('dcol'),
        dueId: targetDue.id,
        kind: targetDue.kind,
        personName: targetDue.personName,
        customerName: targetDue.personName,
        partyName: targetDue.personName,
        phone: targetDue.phone,
        customerPhone: targetDue.phone,
        transactionType: collectionTypeCode,
        sourceType: collectionTypeLabel,
        amount: applied,
        method: isFromCash ? 'cash' : 'balance',
        paymentMode,
        paymentMethod: paymentMethodLabel,
        isOnlinePayment,
        sourceKind: finalSourceKind,
        targetWalletId: walletId,
        simId: chosenRn?.id,
        bankId,
        bankName,
        accountNumber,
        targetWalletName: walletName,
        serviceName: walletName,
        targetWalletNumber: walletNumber,
        agentCompanyName,
        transactionId: cleanedTrxId,
        note: note?.trim() || undefined,
        noteBreakdown: extra?.noteBreakdown,
        totalSubmitted: extra?.totalSubmitted,
        dueAmount: extra?.dueAmount,
        shortOrExcessAmount: extra?.shortOrExcessAmount,
        dateStr: today,
        timestamp: now,
        createdAt: now,
      };

      const nextTransactions = [paymentTx, ...state.transactions];
      setState((prev) => ({
        ...prev,
        dues: prev.dues.map((d) => (d.id === dueId ? updatedDue : d)),
        dueCollections: [collectionRecord, ...prev.dueCollections],
        transactions: nextTransactions,
        debtPayments:
          targetDue.kind === 'payable'
            ? [
                {
                  id: `dp-${paymentTx.id}`,
                  linkedTransactionId: paymentTx.id,
                  personName: targetDue.personName,
                  customerName: targetDue.personName,
                  partyName: targetDue.personName,
                  phone: targetDue.phone,
                  customerPhone: targetDue.phone,
                  transactionType: 'payable_paid',
                  sourceType: 'দেনা পরিশোধ',
                  amount: applied,
                  sourceWalletId: walletId,
                  simId: chosenRn?.id,
                  bankId,
                  bankName,
                  accountNumber,
                  sourceWalletName: walletName,
                  serviceName: walletName,
                  sourceWalletNumber: walletNumber,
                  agentCompanyName,
                  sourceKind: finalSourceKind,
                  paymentMode,
                  paymentMethod: paymentMethodLabel,
                  isOnlinePayment,
                  isFromCash,
                  transactionId: cleanedTrxId,
                  note: paymentTx.note,
                  dateStr: today,
                  timestamp: now,
                  createdAt: now,
                },
                ...prev.debtPayments,
              ]
            : prev.debtPayments,
      }));

      if (user) {
        await withAtomicWrite(() =>
          commitDueRecordAtomic({
            uid: user.uid,
            due: updatedDue,
            isNew: false,
            linkedTx: paymentTx,
            dueCollection: collectionRecord,
            wallets: state.wallets,
            rechargeNumbers: state.rechargeNumbers,
            rechargeLoads: state.rechargeLoads,
            bankAccounts: state.bankAccounts,
            nextTransactions,
            settings: state.settings,
            reconciliations: state.reconciliations,
          })
        );
      }
    },
    [
      state.dues,
      state.wallets,
      state.rechargeNumbers,
      state.rechargeLoads,
      state.bankAccounts,
      state.transactions,
      state.settings,
      state.reconciliations,
      user,
      withAtomicWrite,
    ]
  );


  const saveDailyReconciliation = useCallback(
    async (rec: DailyReconciliation) => {
      setState((prev) => ({
        ...prev,
        reconciliations: { ...prev.reconciliations, [rec.dateStr]: rec },
      }));
      if (user) {
        await withAtomicWrite(() =>
          commitReconciliationAtomic({
            uid: user.uid,
            rec,
            wallets: state.wallets,
            transactions: state.transactions,
            rechargeNumbers: state.rechargeNumbers,
            rechargeLoads: state.rechargeLoads,
            bankAccounts: state.bankAccounts,
            settings: state.settings,
          })
        );
      }
    },
    [
      state.wallets,
      state.transactions,
      state.rechargeNumbers,
      state.rechargeLoads,
      state.bankAccounts,
      state.settings,
      user,
      withAtomicWrite,
    ]
  );

  const restoreFromBackup = useCallback(
    async (payload: ShopBackupPayload) => {
      const nextState: LedgerState = {
        ...createEmptyLedgerState(),
        settings: { ...createDefaultSettings(), ...(payload.settings ?? {}) },
        wallets: payload.wallets.sort((a, b) => a.sortOrder - b.sortOrder),
        transactions: payload.transactions.sort((a, b) => b.timestamp - a.timestamp),
        dues: payload.dues ?? [],
        reconciliations: payload.reconciliations ?? {},
      };
      setState(nextState);
      if (user) {
        await withAtomicWrite(() =>
          seedFullCloudState(
            user.uid,
            nextState.settings,
            nextState.wallets,
            nextState.transactions,
            nextState.dues,
            nextState.reconciliations,
            nextState.rechargeNumbers,
            nextState.rechargeLoads,
            nextState.bankAccounts
          )
        );
      }
    },
    [user, withAtomicWrite]
  );

  const handleSetupComplete = useCallback((owner: AdminOwnerRecord) => {
    setAdminOwner(owner);
    setAdminCheckError(null);
  }, []);

  const updateAdminSecurity = useCallback(
    async (params: { currentPin: string; newPhone: string; newPin?: string }) => {
      if (!user) {
        throw new Error('অ্যাডমিন লগইন সেশন পাওয়া যায়নি।');
      }
      try {
        const result = await updateAdminCredentials({
          user,
          currentPin: params.currentPin,
          newPhone: params.newPhone,
          newPin: params.newPin,
        });
        setOwnerPin(result.activePin);
        setAdminOwner((prev) =>
          prev
            ? {
                ...prev,
                phone: result.phone,
                ...(result.pinHash ? { pinHash: result.pinHash } : {}),
                ...(result.pinUpdatedAt !== undefined
                  ? { pinUpdatedAt: result.pinUpdatedAt }
                  : {}),
              }
            : prev
        );
      } catch (err) {
        throw new Error(mapAuthErrorMessage(err));
      }
    },
    [user]
  );

  const setAdminBiometricStatus = useCallback(async (enabled: boolean) => {
    if (!user) return;
    const res = await updateAdminBiometricStatus(enabled);
    setAdminOwner((prev) =>
      prev
        ? {
            ...prev,
            biometricEnabled: res.biometricEnabled,
            biometricUpdatedAt: res.biometricUpdatedAt,
          }
        : prev
    );
  }, [user]);

  const performOneTimeDataReset = useCallback(
    async (currentPin: string) => {
      if (!user) {
        throw new Error('অ্যাডমিন লগইন সেশন পাওয়া যায়নি।');
      }
      const { resetAtMs } = await withAtomicWrite(() =>
        executeOneTimeDataReset({
          user,
          owner: adminOwner,
          currentPin,
        })
      );

      const nextSettings: ShopSettings = {
        ...settingsRef.current,
        initialDueReceivable: 0,
        initialPayable: 0,
        oneTimeDataResetCompleted: true,
        oneTimeDataResetAt: resetAtMs,
      };
      settingsRef.current = nextSettings;

      setState((prev) => ({
        settings: nextSettings,
        wallets: prev.wallets.map((w) => ({ ...w, openingBalance: 0 })),
        rechargeNumbers: prev.rechargeNumbers.map((rn) => ({ ...rn, openingBalance: 0 })),
        bankAccounts: prev.bankAccounts.map((ba) => ({ ...ba, openingBalance: 0 })),
        transactions: [],
        rechargeLoads: [],
        dues: [],
        dueCollections: [],
        expensesLog: [],
        debtPayments: [],
        cashWithdrawals: [],
        cashDeposits: [],
        reconciliations: {},
      }));
    },
    [user, adminOwner, withAtomicWrite]
  );

  const logout = useCallback(async () => {
    setIsPinLocked(false);
    setOwnerPin(null);
    await signOutAdmin();
  }, []);

  const isAuthenticated =
    (Boolean(user) && Boolean(adminOwner?.isSetupComplete)) || isAutostartPreview;

  const addCashDeposit = useCallback(
    async (params: {
      amount: number;
      sourceName?: string;
      note?: string;
      dateStr?: string;
    }) => {
      const amt = Math.round(Number(params.amount) * 100) / 100;
      if (!Number.isFinite(amt) || amt <= 0) {
        throw new Error('সঠিক টাকার পরিমাণ লিখুন।');
      }
      const now = Date.now();
      const dateStr = params.dateStr || getTodayDateStr();
      const prevCash = liveBalances.cashBalance;
      const newCash = Math.round((prevCash + amt) * 100) / 100;
      const cashWallet =
        state.wallets.find((w) => isCashWalletEntity(w)) ?? state.wallets[0];
      const sourceName = params.sourceName?.trim() || undefined;
      const note = params.note?.trim() || undefined;
      const txId = makeId('tx');
      const depId = makeId('cdep');

      const linkedTx: Transaction = {
        id: txId,
        type: 'cash_deposit',
        walletId: cashWallet?.id ?? 'cash-in-hand',
        walletName: 'নগদ ক্যাশ',
        sourceKind: 'wallet',
        paymentMode: 'cash',
        paymentMethod: 'নগদ ক্যাশ',
        isOnlinePayment: false,
        amount: amt,
        commission: 0,
        commissionTo: 'cash',
        isDue: false,
        b2bPaymentMode: 'cash',
        customerName: sourceName,
        note: note || (sourceName ? `ক্যাশ জমা (${sourceName})` : 'নগদ ক্যাশ জমা'),
        dateStr,
        timestamp: now,
        createdAt: now,
      };

      const depositRecord: CashDepositRecord = {
        id: depId,
        linkedTransactionId: txId,
        amount: amt,
        sourceName,
        note,
        previousCashBalance: prevCash,
        newCashBalance: newCash,
        date: dateStr,
        dateStr,
        timestamp: now,
        createdAt: now,
      };

      const nextTransactions = [linkedTx, ...state.transactions];
      setState((prev) => ({
        ...prev,
        transactions: nextTransactions,
        cashDeposits: [depositRecord, ...prev.cashDeposits],
      }));

      if (user) {
        await withAtomicWrite(() =>
          commitCashDepositAtomic({
            uid: user.uid,
            deposit: depositRecord,
            linkedTx,
            wallets: state.wallets,
            rechargeNumbers: state.rechargeNumbers,
            rechargeLoads: state.rechargeLoads,
            bankAccounts: state.bankAccounts,
            nextTransactions,
            settings: state.settings,
            reconciliations: state.reconciliations,
          })
        );
      }
      return depositRecord;
    },
    [
      liveBalances.cashBalance,
      state.bankAccounts,
      state.rechargeLoads,
      state.rechargeNumbers,
      state.reconciliations,
      state.settings,
      state.transactions,
      state.wallets,
      user,
      withAtomicWrite,
    ]
  );

  return {
    settings: state.settings,
    wallets: state.wallets,
    rechargeNumbers: state.rechargeNumbers,
    bankAccounts: state.bankAccounts,
    transactions: state.transactions,
    rechargeLoads: state.rechargeLoads,
    dues: state.dues,
    dueCollections: state.dueCollections,
    expensesLog: state.expensesLog,
    debtPayments: state.debtPayments,
    cashWithdrawals: state.cashWithdrawals,
    cashDeposits: state.cashDeposits,
    reconciliations: state.reconciliations,
    liveBalances,
    todaySummary,
    getSummaryForDate,
    user,
    authReady,
    adminOwner,
    adminCheckLoading,
    adminCheckError,
    refreshAdminOwner,
    handleSetupComplete,
    updateAdminSecurity,
    ownerPin,
    setOwnerPin,
    setAdminBiometricStatus,
    performOneTimeDataReset,
    isAuthenticated,
    isPinLocked,
    cloudLoading,
    cloudError,
    syncStatus,
    unlockWithPin,
    lockApp,
    updateSettings,
    saveWallet,
    saveBankAccount,
    saveRechargeNumber,
    deleteRechargeNumber,
    addRechargeLoad,
    deleteRechargeLoad,
    addOrUpdateTransaction,
    deleteTransaction,
    addDueRecord,
    settleDuePayment,
    addCashDeposit,
    saveDailyReconciliation,
    restoreFromBackup,
    logout,
  };
}
