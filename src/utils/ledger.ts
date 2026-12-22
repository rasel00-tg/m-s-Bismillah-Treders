import type {
  BankAccount,
  BankDailyBreakdown,
  CashDepositRecord,
  CashWithdrawalRecord,
  DailySummary,
  DebtPaymentRecord,
  DueCollectionRecord,
  DueKind,
  DueRecord,
  ExpenseRecord,
  NumeralMode,
  PaymentSourceKind,
  RechargeDailyBreakdown,
  RechargeLoadRecord,
  RechargeNumber,
  Transaction,
  TransactionType,
  Wallet,
  WalletDailyBreakdown,
} from '../types/ledger';
import {
  PROVIDER_META,
  RECHARGE_OPERATOR_META,
  SHOP_BRAND_NAME,
  TRANSACTION_TYPE_META,
} from './defaults';
import {
  formatCount,
  formatDateLabel,
  formatDigits,
  formatMoney,
  resolveRecordDateStr,
} from './format';

/**
 * Converts Taka commission per 1,000 BDT to percentage rate (%).
 * Formula: rate (%) = perThousand / 10
 */
export function perThousandToRate(perThousand: number): number {
  const safe = Number.isFinite(perThousand) ? Math.max(0, perThousand) : 0;
  return Math.round((safe / 10) * 10000) / 10000;
}

/**
 * Converts legacy percentage rate (%) to Taka commission per 1,000 BDT.
 * Formula: perThousand = rate * 10
 */
export function rateToPerThousand(rate: number): number {
  const safe = Number.isFinite(rate) ? Math.max(0, rate) : 0;
  return Math.round(safe * 10 * 100) / 100;
}

/**
 * Safely resolves Taka commission per 1,000 BDT for a wallet or recharge number.
 */
export function getCommissionPerThousand(item?: {
  commissionPerThousand?: number;
  defaultCommissionRate?: number;
  commissionRate?: number;
}): number {
  if (!item) return 0;
  if (
    typeof item.commissionPerThousand === 'number' &&
    Number.isFinite(item.commissionPerThousand)
  ) {
    return Math.max(0, item.commissionPerThousand);
  }
  const legacyRate = item.defaultCommissionRate ?? item.commissionRate ?? 0;
  return rateToPerThousand(legacyRate);
}

/**
 * Calculates total commission for a transaction amount based on per-thousand Taka rate.
 * Formula: totalCommission = (amount / 1000) * perThousand
 */
export function calcCommissionFromPerThousand(
  amount: number,
  perThousand: number
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (!Number.isFinite(perThousand) || perThousand <= 0) return 0;
  return Math.round(((amount / 1000) * perThousand) * 100) / 100;
}

/**
 * Formats auto-calculated percentage rate (%) from per-thousand Taka value (e.g. 4.2 -> ০.৪২%, 20 -> ২.০০%).
 */
export function formatPercentFromPerThousand(
  perThousand: number,
  mode: NumeralMode = 'bn'
): string {
  const pct = perThousandToRate(perThousand);
  return `${formatDigits(pct.toFixed(2), mode)}%`;
}

/**
 * Resolves Taka commission per 1,000 BDT strictly for Agent wallets on Cash-In / Cash-Out.
 * Personal, Cash, Bank, Recharge, and other transaction types always return 0.
 */
export function getAgentCommissionPerThousand(
  wallet: Wallet | undefined,
  txType: TransactionType
): number {
  if (!wallet || wallet.isCashWallet || wallet.accountType !== 'agent') {
    return 0;
  }
  if (txType === 'cash_in') {
    if (
      typeof wallet.cashInCommissionPerThousand === 'number' &&
      Number.isFinite(wallet.cashInCommissionPerThousand)
    ) {
      return Math.max(0, wallet.cashInCommissionPerThousand);
    }
    if (
      typeof wallet.cashInCommissionRate === 'number' &&
      Number.isFinite(wallet.cashInCommissionRate)
    ) {
      return rateToPerThousand(wallet.cashInCommissionRate);
    }
    return getCommissionPerThousand(wallet);
  }
  if (txType === 'cash_out') {
    if (
      typeof wallet.cashOutCommissionPerThousand === 'number' &&
      Number.isFinite(wallet.cashOutCommissionPerThousand)
    ) {
      return Math.max(0, wallet.cashOutCommissionPerThousand);
    }
    if (
      typeof wallet.cashOutCommissionRate === 'number' &&
      Number.isFinite(wallet.cashOutCommissionRate)
    ) {
      return rateToPerThousand(wallet.cashOutCommissionRate);
    }
    return getCommissionPerThousand(wallet);
  }
  return 0;
}

export interface TransactionEffect {
  walletDelta: number; // change to tx.walletId (only if !wallet.isCashWallet)
  cashDelta: number; // change to Cash in Hand
  receivableDelta: number;
  payableDelta: number;
  commissionEarned: number;
  expenseIncurred: number;
  capitalAdded: number;
  capitalWithdrawn: number;
}

/**
 * Pure deterministic accounting effect for a single transaction.
 * Guarantees double-entry consistency so Total Capital Check always balances.
 */
export function getTransactionEffect(
  tx: Transaction,
  isTargetCashWallet: boolean
): TransactionEffect {
  const amt = Number.isFinite(tx.amount) ? Math.max(0, tx.amount) : 0;
  const comm = Number.isFinite(tx.commission) ? Math.max(0, tx.commission) : 0;
  const commToWallet = tx.commissionTo === 'wallet' && !isTargetCashWallet;

  let walletDelta = 0;
  let cashDelta = 0;
  let receivableDelta = 0;
  let payableDelta = 0;
  let commissionEarned = 0;
  let expenseIncurred = 0;
  let capitalAdded = 0;
  let capitalWithdrawn = 0;

  switch (tx.type) {
    case 'cash_in':
    case 'send_money':
    case 'bill_pay':
    case 'recharge': {
      // Digital wallet sends money out; commission goes to wallet (operator) or cash (customer fee)
      walletDelta -= amt;
      if (commToWallet) {
        walletDelta += comm;
      }
      commissionEarned += comm;

      if (tx.isDue) {
        // Only principal amount is added to customer due (commission is NEVER added to due)
        receivableDelta += amt;
        if (!commToWallet) {
          cashDelta += comm;
        }
      } else {
        cashDelta += amt + (!commToWallet ? comm : 0);
      }
      break;
    }

    case 'cash_out': {
      // Digital wallet receives money; shop pays cash to customer
      walletDelta += amt + (commToWallet ? comm : 0);
      cashDelta -= amt;
      if (!commToWallet) {
        cashDelta += comm;
      }
      commissionEarned += comm;
      break;
    }

    case 'b2b_receive': {
      // Distributor loads digital balance into shop wallet
      walletDelta += amt;
      if (tx.b2bPaymentMode === 'credit') {
        payableDelta += amt;
      } else {
        cashDelta -= amt;
      }
      break;
    }

    case 'b2b_send': {
      // Shop sends digital balance back to distributor/bank
      walletDelta -= amt;
      if (tx.b2bPaymentMode === 'credit') {
        receivableDelta += amt;
      } else {
        cashDelta += amt;
      }
      break;
    }

    case 'due_given': {
      // Shop lends money from Cash (or digital wallet if selected)
      if (isTargetCashWallet) {
        cashDelta -= amt;
      } else {
        walletDelta -= amt;
      }
      receivableDelta += amt;
      break;
    }

    case 'due_collected': {
      // Customer repays due into Cash (or digital wallet if selected)
      if (isTargetCashWallet) {
        cashDelta += amt;
      } else {
        walletDelta += amt;
      }
      receivableDelta -= amt;
      break;
    }

    case 'payable_paid': {
      // Shop pays distributor payable from Cash (or digital wallet)
      if (isTargetCashWallet) {
        cashDelta -= amt;
      } else {
        walletDelta -= amt;
      }
      payableDelta -= amt;
      break;
    }

    case 'expense': {
      // Shop expense paid from Cash (or selected wallet)
      if (isTargetCashWallet) {
        cashDelta -= amt;
      } else {
        walletDelta -= amt;
      }
      expenseIncurred += amt;
      break;
    }

    case 'cash_deposit': {
      // Owner injects capital into Cash or selected wallet
      if (isTargetCashWallet) {
        cashDelta += amt;
      } else {
        walletDelta += amt;
      }
      capitalAdded += amt;
      break;
    }

    case 'cash_withdraw': {
      // If withdrawn from a digital wallet -> money moves from wallet into shop Cash in Hand (capital neutral)
      // If withdrawn from Cash in Hand -> owner withdraws cash from shop drawer
      if (isTargetCashWallet) {
        cashDelta -= amt;
        capitalWithdrawn += amt;
      } else {
        walletDelta -= amt;
        cashDelta += amt;
      }
      break;
    }

    case 'bank_deposit': {
      // Cash deposited from shop drawer into bank account (capital neutral)
      walletDelta += amt;
      cashDelta -= amt;
      break;
    }

    case 'bank_withdraw': {
      // Cash withdrawn from bank account into shop drawer (capital neutral)
      walletDelta -= amt;
      cashDelta += amt;
      break;
    }

    case 'bank_transfer': {
      // Shop sends money from bank to customer: bank decreases; cash increases if cash, or receivable increases if due
      walletDelta -= amt;
      if (tx.isDue) {
        receivableDelta += amt;
      } else {
        cashDelta += amt;
      }
      break;
    }

    case 'bank_receive': {
      // Customer pays into shop bank account and shop gives cash out (capital neutral)
      walletDelta += amt;
      cashDelta -= amt;
      break;
    }
  }

  return {
    walletDelta,
    cashDelta,
    receivableDelta,
    payableDelta,
    commissionEarned,
    expenseIncurred,
    capitalAdded,
    capitalWithdrawn,
  };
}

export interface LiveLedgerState {
  walletBalances: Record<string, number>;
  rechargeBalances: Record<string, number>;
  bankBalances: Record<string, number>;
  cashBalance: number;
  totalDigitalBalance: number;
  totalRechargeBalance: number;
  totalBankBalance: number;
  totalReceivable: number;
  totalPayable: number;
  totalCapital: number;
}

export function computeLiveBalances(
  wallets: Wallet[],
  transactions: Transaction[],
  initialDueReceivable = 0,
  initialPayable = 0,
  rechargeNumbers: RechargeNumber[] = [],
  rechargeLoads: RechargeLoadRecord[] = [],
  bankAccounts: BankAccount[] = []
): LiveLedgerState {
  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const rechargeMap = new Map(rechargeNumbers.map((rn) => [rn.id, rn]));
  const bankMap = new Map(bankAccounts.map((b) => [b.id, b]));
  const balances: Record<string, number> = {};
  const rechargeBalances: Record<string, number> = {};
  const bankBalances: Record<string, number> = {};
  let cashBalance = 0;

  for (const w of wallets) {
    const safeOpening = Number.isFinite(w.openingBalance) ? w.openingBalance : 0;
    if (isCashWalletEntity(w)) {
      cashBalance += safeOpening;
      balances[w.id] = safeOpening;
    } else {
      balances[w.id] = safeOpening;
    }
  }

  for (const rn of rechargeNumbers) {
    rechargeBalances[rn.id] = Number.isFinite(rn.openingBalance) ? rn.openingBalance : 0;
  }

  for (const ba of bankAccounts) {
    bankBalances[ba.id] = Number.isFinite(ba.openingBalance) ? ba.openingBalance : 0;
  }

  let totalReceivable = Number.isFinite(initialDueReceivable) ? initialDueReceivable : 0;
  let totalPayable = Number.isFinite(initialPayable) ? initialPayable : 0;

  for (const tx of transactions) {
    const targetId = tx.bankId || tx.walletId;
    const isBankSource =
      tx.sourceKind === 'bank_account' ||
      tx.type === 'bank_deposit' ||
      tx.type === 'bank_withdraw' ||
      tx.type === 'bank_transfer' ||
      tx.type === 'bank_receive' ||
      (!walletMap.has(tx.walletId) && !rechargeMap.has(tx.walletId) && bankMap.has(targetId));
    const isRechargeSource =
      !isBankSource &&
      (tx.sourceKind === 'recharge_number' ||
        (!walletMap.has(tx.walletId) && rechargeMap.has(tx.walletId)));
    const targetWallet = isRechargeSource || isBankSource ? undefined : walletMap.get(tx.walletId);
    const isCash =
      isRechargeSource || isBankSource
        ? false
        : targetWallet
        ? isCashWalletEntity(targetWallet)
        : true;
    const eff = getTransactionEffect(tx, isCash);

    if (isBankSource) {
      bankBalances[targetId] = (bankBalances[targetId] ?? 0) + eff.walletDelta;
    } else if (isRechargeSource) {
      rechargeBalances[tx.walletId] =
        (rechargeBalances[tx.walletId] ?? 0) + eff.walletDelta;
    } else if (!isCash && targetWallet) {
      balances[targetWallet.id] = (balances[targetWallet.id] ?? 0) + eff.walletDelta;
    }
    cashBalance += eff.cashDelta;
    const cashWallet = wallets.find((w) => isCashWalletEntity(w));
    if (cashWallet) {
      balances[cashWallet.id] = cashBalance;
    }

    totalReceivable += eff.receivableDelta;
    totalPayable += eff.payableDelta;
  }

  // Recharge Load: adds to recharge SIM/number balance and deducts from Cash in Hand
  for (const load of rechargeLoads) {
    const amt = Math.max(0, load.amount);
    rechargeBalances[load.rechargeNumberId] =
      (rechargeBalances[load.rechargeNumberId] ?? 0) + amt;
    cashBalance -= amt;
  }

  const cashWallet = wallets.find((w) => isCashWalletEntity(w));
  if (cashWallet) {
    balances[cashWallet.id] = cashBalance;
  }

  let totalDigitalBalance = 0;
  for (const w of wallets) {
    if (!isCashWalletEntity(w)) {
      totalDigitalBalance += balances[w.id] ?? 0;
    }
  }

  let totalRechargeBalance = 0;
  for (const rn of rechargeNumbers) {
    totalRechargeBalance += rechargeBalances[rn.id] ?? 0;
  }

  let totalBankBalance = 0;
  for (const ba of bankAccounts) {
    totalBankBalance += bankBalances[ba.id] ?? 0;
  }

  const totalCapital =
    totalDigitalBalance +
    totalRechargeBalance +
    totalBankBalance +
    cashBalance +
    totalReceivable -
    totalPayable;

  return {
    walletBalances: balances,
    rechargeBalances,
    bankBalances,
    cashBalance,
    totalDigitalBalance,
    totalRechargeBalance,
    totalBankBalance,
    totalReceivable,
    totalPayable,
    totalCapital,
  };
}

export interface DailySummaryExtraCollections {
  dues?: DueRecord[];
  dueCollections?: DueCollectionRecord[];
  expensesLog?: ExpenseRecord[];
  debtPayments?: DebtPaymentRecord[];
  cashWithdrawals?: CashWithdrawalRecord[];
  cashDeposits?: CashDepositRecord[];
}

function safePositive(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function computeDailySummary(
  dateStr: string,
  wallets: Wallet[],
  transactions: Transaction[],
  initialDueReceivable = 0,
  initialPayable = 0,
  rechargeNumbers: RechargeNumber[] = [],
  rechargeLoads: RechargeLoadRecord[] = [],
  bankAccounts: BankAccount[] = [],
  extra?: DailySummaryExtraCollections
): DailySummary {
  const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
  const sortedWallets = [...wallets].sort((a, b) => a.sortOrder - b.sortOrder);
  const sortedSims = [...rechargeNumbers].sort((a, b) => a.sortOrder - b.sortOrder);
  const sortedBanks = [...bankAccounts].sort((a, b) => a.sortOrder - b.sortOrder);
  const walletMap = new Map(sortedWallets.map((w) => [w.id, w]));
  const rechargeMap = new Map(sortedSims.map((rn) => [rn.id, rn]));
  const bankMap = new Map(sortedBanks.map((b) => [b.id, b]));
  const txIdSet = new Set(transactions.map((t) => t.id));

  // Normalize all records against Asia/Dhaka YYYY-MM-DD
  const priorTxs = transactions.filter((t) => {
    const d = resolveRecordDateStr(t);
    return d !== '' && d < dateStr;
  });
  const dayTxs = transactions.filter((t) => resolveRecordDateStr(t) === dateStr);
  const priorLoads = rechargeLoads.filter((l) => {
    const d = resolveRecordDateStr(l);
    return d !== '' && d < dateStr;
  });
  const dayLoads = rechargeLoads.filter((l) => resolveRecordDateStr(l) === dateStr);

  // Deduplicate mirrored collections: only count docs without a matching transaction in `transactions`
  const standaloneDeposits = (extra?.cashDeposits ?? []).filter(
    (d) => !d.linkedTransactionId || !txIdSet.has(d.linkedTransactionId)
  );
  const standaloneExpenses = (extra?.expensesLog ?? []).filter(
    (e) => !e.linkedTransactionId || !txIdSet.has(e.linkedTransactionId)
  );
  const standaloneDebtPayments = (extra?.debtPayments ?? []).filter(
    (dp) => !dp.linkedTransactionId || !txIdSet.has(dp.linkedTransactionId)
  );
  const standaloneWithdrawals = (extra?.cashWithdrawals ?? []).filter(
    (cw) => !cw.linkedTransactionId || !txIdSet.has(cw.linkedTransactionId)
  );
  const standaloneDues = (extra?.dues ?? []).filter(
    (d) => !d.linkedTransactionId || !txIdSet.has(d.linkedTransactionId)
  );

  // Opening balances strictly before dateStr
  const openingBalances: Record<string, number> = {};
  const rechargeOpenings: Record<string, number> = {};
  const bankOpenings: Record<string, number> = {};
  let cashOpeningBalance = 0;

  for (const w of sortedWallets) {
    const safeOpening = Number.isFinite(w.openingBalance) ? w.openingBalance : 0;
    if (isCashWalletEntity(w)) {
      cashOpeningBalance += safeOpening;
    } else {
      openingBalances[w.id] = safeOpening;
    }
  }

  for (const rn of sortedSims) {
    rechargeOpenings[rn.id] = Number.isFinite(rn.openingBalance) ? rn.openingBalance : 0;
  }

  for (const ba of sortedBanks) {
    bankOpenings[ba.id] = Number.isFinite(ba.openingBalance) ? ba.openingBalance : 0;
  }

  let receivableOpen = Number.isFinite(initialDueReceivable) ? initialDueReceivable : 0;
  let payableOpen = Number.isFinite(initialPayable) ? initialPayable : 0;

  const classifyTx = (tx: Transaction) => {
    const targetId = tx.bankId || tx.walletId;
    const isBankSource =
      tx.sourceKind === 'bank_account' ||
      tx.type === 'bank_deposit' ||
      tx.type === 'bank_withdraw' ||
      tx.type === 'bank_transfer' ||
      tx.type === 'bank_receive' ||
      (!walletMap.has(tx.walletId) && !rechargeMap.has(tx.walletId) && bankMap.has(targetId));
    const isRechargeSource =
      !isBankSource &&
      (tx.sourceKind === 'recharge_number' ||
        (!walletMap.has(tx.walletId) && rechargeMap.has(tx.walletId)));
    const targetWallet = isRechargeSource || isBankSource ? undefined : walletMap.get(tx.walletId);
    const isCash =
      isRechargeSource || isBankSource
        ? false
        : targetWallet
        ? isCashWalletEntity(targetWallet)
        : true;
    return { targetId, isBankSource, isRechargeSource, targetWallet, isCash };
  };

  for (const tx of priorTxs) {
    const { targetId, isBankSource, isRechargeSource, targetWallet, isCash } = classifyTx(tx);
    const eff = getTransactionEffect(tx, isCash);

    if (isBankSource) {
      bankOpenings[targetId] = (bankOpenings[targetId] ?? 0) + eff.walletDelta;
    } else if (isRechargeSource) {
      rechargeOpenings[tx.walletId] = (rechargeOpenings[tx.walletId] ?? 0) + eff.walletDelta;
    } else if (!isCash && targetWallet) {
      openingBalances[targetWallet.id] =
        (openingBalances[targetWallet.id] ?? 0) + eff.walletDelta;
    }
    cashOpeningBalance += eff.cashDelta;
    receivableOpen += eff.receivableDelta;
    payableOpen += eff.payableDelta;
  }

  for (const load of priorLoads) {
    const amt = safePositive(load.amount);
    rechargeOpenings[load.rechargeNumberId] =
      (rechargeOpenings[load.rechargeNumberId] ?? 0) + amt;
    cashOpeningBalance -= amt;
  }

  // Standalone prior deposits (legacy records without linkedTransactionId)
  for (const dep of standaloneDeposits) {
    const d = resolveRecordDateStr(dep);
    if (d !== '' && d < dateStr) {
      cashOpeningBalance += safePositive(dep.amount);
    }
  }
  for (const exp of standaloneExpenses) {
    const d = resolveRecordDateStr(exp);
    if (d !== '' && d < dateStr) {
      const amt = safePositive(exp.amount);
      if (exp.isFromCash || exp.paymentMode === 'cash') cashOpeningBalance -= amt;
      else if (exp.bankId && bankMap.has(exp.bankId)) bankOpenings[exp.bankId] = (bankOpenings[exp.bankId] ?? 0) - amt;
      else if (exp.simId && rechargeMap.has(exp.simId)) rechargeOpenings[exp.simId] = (rechargeOpenings[exp.simId] ?? 0) - amt;
      else if (exp.sourceWalletId && walletMap.has(exp.sourceWalletId) && !isCashWalletEntity(walletMap.get(exp.sourceWalletId))) {
        openingBalances[exp.sourceWalletId] = (openingBalances[exp.sourceWalletId] ?? 0) - amt;
      } else cashOpeningBalance -= amt;
    }
  }
  for (const dp of standaloneDebtPayments) {
    const d = resolveRecordDateStr(dp);
    if (d !== '' && d < dateStr) {
      const amt = safePositive(dp.amount);
      payableOpen -= amt;
      if (dp.isFromCash || dp.paymentMode === 'cash') cashOpeningBalance -= amt;
      else if (dp.bankId && bankMap.has(dp.bankId)) bankOpenings[dp.bankId] = (bankOpenings[dp.bankId] ?? 0) - amt;
      else if (dp.simId && rechargeMap.has(dp.simId)) rechargeOpenings[dp.simId] = (rechargeOpenings[dp.simId] ?? 0) - amt;
      else if (dp.sourceWalletId && walletMap.has(dp.sourceWalletId) && !isCashWalletEntity(walletMap.get(dp.sourceWalletId))) {
        openingBalances[dp.sourceWalletId] = (openingBalances[dp.sourceWalletId] ?? 0) - amt;
      } else cashOpeningBalance -= amt;
    }
  }

  const cashWallet = sortedWallets.find((w) => isCashWalletEntity(w));
  if (cashWallet) {
    openingBalances[cashWallet.id] = cashOpeningBalance;
  }

  let totalDigitalOpening = 0;
  for (const w of sortedWallets) {
    if (!isCashWalletEntity(w)) {
      totalDigitalOpening += openingBalances[w.id] ?? 0;
    }
  }

  let totalRechargeOpening = 0;
  for (const rn of sortedSims) {
    totalRechargeOpening += rechargeOpenings[rn.id] ?? 0;
  }
  // Include any unmapped SIM IDs that appeared in priorTxs/priorLoads
  for (const [id, val] of Object.entries(rechargeOpenings)) {
    if (!rechargeMap.has(id)) totalRechargeOpening += val;
  }

  let totalBankOpening = 0;
  for (const ba of sortedBanks) {
    totalBankOpening += bankOpenings[ba.id] ?? 0;
  }
  for (const [id, val] of Object.entries(bankOpenings)) {
    if (!bankMap.has(id)) totalBankOpening += val;
  }

  const openingCapital =
    totalDigitalOpening +
    totalRechargeOpening +
    totalBankOpening +
    cashOpeningBalance +
    receivableOpen -
    payableOpen;

  // Build day breakdowns
  const breakdownMap = new Map<string, WalletDailyBreakdown>();
  for (const w of sortedWallets) {
    const open = round2(openingBalances[w.id] ?? 0);
    breakdownMap.set(w.id, {
      wallet: w,
      openingBalance: open,
      cashInTotal: 0,
      cashOutTotal: 0,
      otherInTotal: 0,
      otherOutTotal: 0,
      totalAdded: 0,
      totalDeducted: 0,
      commissionEarnedInWallet: 0,
      closingBalance: open,
    });
  }

  const rechargeBreakdownMap = new Map<string, RechargeDailyBreakdown>();
  for (const rn of sortedSims) {
    const open = round2(rechargeOpenings[rn.id] ?? 0);
    rechargeBreakdownMap.set(rn.id, {
      rechargeNumber: rn,
      openingBalance: open,
      loadTotal: 0,
      rechargeOutTotal: 0,
      totalAdded: 0,
      totalDeducted: 0,
      closingBalance: open,
    });
  }

  const bankBreakdownMap = new Map<string, BankDailyBreakdown>();
  for (const ba of sortedBanks) {
    const open = round2(bankOpenings[ba.id] ?? 0);
    bankBreakdownMap.set(ba.id, {
      bankAccount: ba,
      openingBalance: open,
      depositTotal: 0,
      withdrawTotal: 0,
      closingBalance: open,
    });
  }

  let cashClosingBalance = cashOpeningBalance;
  let cashAddedTotal = 0;
  let cashDeductedTotal = 0;
  let totalRechargeClosing = totalRechargeOpening;
  let totalRechargeLoad = 0;
  let receivableEnd = receivableOpen;
  let payableEnd = payableOpen;

  let totalCashIn = 0;
  let totalCashOut = 0;
  let totalSendMoney = 0;
  let totalBillPay = 0;
  let totalRecharge = 0;
  let totalB2BReceive = 0;
  let totalB2BSend = 0;
  let totalCashDeposit = 0;
  let totalNewDueGiven = 0;
  let totalDueCollectedCash = 0;
  let totalDueCollectedOnline = 0;
  let totalDebtPaid = 0;
  let totalCashWithdrawOwner = 0;
  let totalWalletToCashTransfer = 0;
  let totalBankDeposit = 0;
  let totalBankWithdraw = 0;
  let totalBankTransfer = 0;
  let totalBankReceive = 0;
  let totalCommission = 0;
  let totalExpenses = 0;
  let capitalAdded = 0;
  let capitalWithdrawn = 0;
  let extraDayCount = 0;

  const trackCashDelta = (delta: number) => {
    if (delta > 0) cashAddedTotal += delta;
    else if (delta < 0) cashDeductedTotal += Math.abs(delta);
    cashClosingBalance += delta;
  };

  for (const tx of dayTxs) {
    const amt = safePositive(tx.amount);
    const { targetId, isBankSource, isRechargeSource, targetWallet, isCash } = classifyTx(tx);
    const eff = getTransactionEffect(tx, isCash);

    if (tx.type === 'cash_in') totalCashIn += amt;
    if (tx.type === 'cash_out') totalCashOut += amt;
    if (tx.type === 'send_money') totalSendMoney += amt;
    if (tx.type === 'bill_pay') totalBillPay += amt;
    if (tx.type === 'recharge') totalRecharge += amt;
    if (tx.type === 'b2b_receive') totalB2BReceive += amt;
    if (tx.type === 'b2b_send') totalB2BSend += amt;
    if (tx.type === 'cash_deposit') totalCashDeposit += amt;
    if (tx.type === 'bank_deposit') totalBankDeposit += amt;
    if (tx.type === 'bank_withdraw') totalBankWithdraw += amt;
    if (tx.type === 'bank_transfer') totalBankTransfer += amt;
    if (tx.type === 'bank_receive') totalBankReceive += amt;
    if (tx.type === 'payable_paid') totalDebtPaid += amt;

    // Principal-only new due given (commission is NEVER added to due)
    if (eff.receivableDelta > 0) {
      totalNewDueGiven += eff.receivableDelta;
    }

    // Due collection split: physical cash vs online account
    if (tx.type === 'due_collected') {
      const txIsCash = isCashPaymentSource({
        wallet: targetWallet,
        walletId: tx.walletId,
        walletName: tx.walletName,
        sourceKind: tx.sourceKind,
        paymentMode: tx.paymentMode,
        paymentMethod: tx.paymentMethod,
        isOnlinePayment: tx.isOnlinePayment,
      });
      if (txIsCash) totalDueCollectedCash += amt;
      else totalDueCollectedOnline += amt;
    }

    // Cash withdrawals: owner drawer withdrawal vs digital wallet -> cash drawer transfer
    if (tx.type === 'cash_withdraw') {
      if (isCash) totalCashWithdrawOwner += amt;
      else totalWalletToCashTransfer += amt;
    }

    totalCommission += eff.commissionEarned;
    totalExpenses += eff.expenseIncurred;
    capitalAdded += eff.capitalAdded;
    capitalWithdrawn += eff.capitalWithdrawn;

    trackCashDelta(eff.cashDelta);
    receivableEnd += eff.receivableDelta;
    payableEnd += eff.payableDelta;

    if (isBankSource) {
      const bbd = bankBreakdownMap.get(targetId);
      if (bbd) {
        if (eff.walletDelta >= 0) bbd.depositTotal += eff.walletDelta;
        else bbd.withdrawTotal += Math.abs(eff.walletDelta);
        bbd.closingBalance += eff.walletDelta;
      }
    } else if (isRechargeSource) {
      totalRechargeClosing += eff.walletDelta;
      const rbd = rechargeBreakdownMap.get(tx.walletId);
      if (rbd) {
        if (tx.type === 'recharge') rbd.rechargeOutTotal += amt;
        if (eff.walletDelta >= 0) rbd.totalAdded += eff.walletDelta;
        else rbd.totalDeducted += Math.abs(eff.walletDelta);
        rbd.closingBalance += eff.walletDelta;
      }
    } else if (!isCash && targetWallet) {
      const bd = breakdownMap.get(targetWallet.id);
      if (bd) {
        if (tx.type === 'cash_in') bd.cashInTotal += amt;
        else if (tx.type === 'cash_out') bd.cashOutTotal += amt;
        else if (eff.walletDelta >= 0) bd.otherInTotal += eff.walletDelta;
        else bd.otherOutTotal += Math.abs(eff.walletDelta);

        if (eff.walletDelta >= 0) bd.totalAdded += eff.walletDelta;
        else bd.totalDeducted += Math.abs(eff.walletDelta);

        if (tx.commissionTo === 'wallet') {
          bd.commissionEarnedInWallet += safePositive(tx.commission);
        }
        bd.closingBalance += eff.walletDelta;
      }
    }
  }

  // Recharge Loads (primary collection, NOT inside transactions)
  for (const load of dayLoads) {
    const amt = safePositive(load.amount);
    totalRechargeLoad += amt;
    totalRechargeClosing += amt;
    trackCashDelta(-amt);
    const rbd = rechargeBreakdownMap.get(load.rechargeNumberId);
    if (rbd) {
      rbd.loadTotal += amt;
      rbd.totalAdded += amt;
      rbd.closingBalance += amt;
    }
  }

  // Include any standalone records not already present in `transactions`
  for (const dep of standaloneDeposits) {
    if (resolveRecordDateStr(dep) === dateStr) {
      const amt = safePositive(dep.amount);
      totalCashDeposit += amt;
      capitalAdded += amt;
      trackCashDelta(amt);
      extraDayCount += 1;
    }
  }
  for (const exp of standaloneExpenses) {
    if (resolveRecordDateStr(exp) === dateStr) {
      const amt = safePositive(exp.amount);
      totalExpenses += amt;
      extraDayCount += 1;
      if (exp.isFromCash || exp.paymentMode === 'cash') {
        trackCashDelta(-amt);
      } else if (exp.bankId && bankBreakdownMap.has(exp.bankId)) {
        const bbd = bankBreakdownMap.get(exp.bankId)!;
        bbd.withdrawTotal += amt;
        bbd.closingBalance -= amt;
      } else if (exp.simId && rechargeBreakdownMap.has(exp.simId)) {
        const rbd = rechargeBreakdownMap.get(exp.simId)!;
        rbd.totalDeducted += amt;
        rbd.closingBalance -= amt;
        totalRechargeClosing -= amt;
      } else if (
        exp.sourceWalletId &&
        breakdownMap.has(exp.sourceWalletId) &&
        !isCashWalletEntity(walletMap.get(exp.sourceWalletId))
      ) {
        const bd = breakdownMap.get(exp.sourceWalletId)!;
        bd.otherOutTotal += amt;
        bd.totalDeducted += amt;
        bd.closingBalance -= amt;
      } else {
        trackCashDelta(-amt);
      }
    }
  }
  for (const dp of standaloneDebtPayments) {
    if (resolveRecordDateStr(dp) === dateStr) {
      const amt = safePositive(dp.amount);
      totalDebtPaid += amt;
      payableEnd -= amt;
      extraDayCount += 1;
      if (dp.isFromCash || dp.paymentMode === 'cash') {
        trackCashDelta(-amt);
      } else if (dp.bankId && bankBreakdownMap.has(dp.bankId)) {
        const bbd = bankBreakdownMap.get(dp.bankId)!;
        bbd.withdrawTotal += amt;
        bbd.closingBalance -= amt;
      } else if (dp.simId && rechargeBreakdownMap.has(dp.simId)) {
        const rbd = rechargeBreakdownMap.get(dp.simId)!;
        rbd.totalDeducted += amt;
        rbd.closingBalance -= amt;
        totalRechargeClosing -= amt;
      } else if (
        dp.sourceWalletId &&
        breakdownMap.has(dp.sourceWalletId) &&
        !isCashWalletEntity(walletMap.get(dp.sourceWalletId))
      ) {
        const bd = breakdownMap.get(dp.sourceWalletId)!;
        bd.otherOutTotal += amt;
        bd.totalDeducted += amt;
        bd.closingBalance -= amt;
      } else {
        trackCashDelta(-amt);
      }
    }
  }
  for (const cw of standaloneWithdrawals) {
    if (resolveRecordDateStr(cw) === dateStr) {
      const amt = safePositive(cw.amount);
      extraDayCount += 1;
      if (cw.isFromCash || cw.paymentMode === 'cash') {
        totalCashWithdrawOwner += amt;
        capitalWithdrawn += amt;
        trackCashDelta(-amt);
      } else {
        totalWalletToCashTransfer += amt;
        trackCashDelta(amt);
      }
    }
  }
  for (const due of standaloneDues) {
    if (resolveRecordDateStr(due) === dateStr && due.kind === 'receivable') {
      totalNewDueGiven += safePositive(due.totalAmount);
    }
  }

  // Sync cash wallet row in walletBreakdowns so Opening + Added - Deducted === Closing
  if (cashWallet) {
    const cashBd = breakdownMap.get(cashWallet.id);
    if (cashBd) {
      cashBd.totalAdded = round2(cashAddedTotal);
      cashBd.totalDeducted = round2(cashDeductedTotal);
      cashBd.otherInTotal = round2(cashAddedTotal);
      cashBd.otherOutTotal = round2(cashDeductedTotal);
      cashBd.closingBalance = round2(cashClosingBalance);
    }
  }

  // Round all breakdown rows cleanly to 2 decimals
  for (const bd of breakdownMap.values()) {
    bd.openingBalance = round2(bd.openingBalance);
    bd.cashInTotal = round2(bd.cashInTotal);
    bd.cashOutTotal = round2(bd.cashOutTotal);
    bd.otherInTotal = round2(bd.otherInTotal);
    bd.otherOutTotal = round2(bd.otherOutTotal);
    bd.totalAdded = round2(bd.totalAdded);
    bd.totalDeducted = round2(bd.totalDeducted);
    bd.commissionEarnedInWallet = round2(bd.commissionEarnedInWallet);
    bd.closingBalance = round2(bd.closingBalance);
  }

  for (const rbd of rechargeBreakdownMap.values()) {
    rbd.openingBalance = round2(rbd.openingBalance);
    rbd.loadTotal = round2(rbd.loadTotal);
    rbd.rechargeOutTotal = round2(rbd.rechargeOutTotal);
    rbd.totalAdded = round2(rbd.totalAdded);
    rbd.totalDeducted = round2(rbd.totalDeducted);
    rbd.closingBalance = round2(rbd.closingBalance);
  }

  for (const bbd of bankBreakdownMap.values()) {
    bbd.openingBalance = round2(bbd.openingBalance);
    bbd.depositTotal = round2(bbd.depositTotal);
    bbd.withdrawTotal = round2(bbd.withdrawTotal);
    bbd.closingBalance = round2(bbd.closingBalance);
  }

  let totalDigitalClosing = 0;
  for (const bd of breakdownMap.values()) {
    if (!isCashWalletEntity(bd.wallet)) {
      totalDigitalClosing += bd.closingBalance;
    }
  }

  let totalBankClosing = 0;
  for (const bbd of bankBreakdownMap.values()) {
    totalBankClosing += bbd.closingBalance;
  }

  const netProfit = round2(totalCommission - totalExpenses);
  const expectedCapital = round2(
    openingCapital + netProfit + capitalAdded - capitalWithdrawn
  );
  const safeReceivableEnd = round2(Math.max(0, receivableEnd));
  const safePayableEnd = round2(Math.max(0, payableEnd));
  const actualCapital = round2(
    totalDigitalClosing +
      totalRechargeClosing +
      totalBankClosing +
      cashClosingBalance +
      receivableEnd -
      payableEnd
  );
  const capitalDifference = round2(actualCapital - expectedCapital);

  return {
    dateStr,
    walletBreakdowns: Array.from(breakdownMap.values()),
    rechargeBreakdowns: Array.from(rechargeBreakdownMap.values()),
    bankBreakdowns: Array.from(bankBreakdownMap.values()),
    cashOpeningBalance: round2(cashOpeningBalance),
    cashAddedTotal: round2(cashAddedTotal),
    cashDeductedTotal: round2(cashDeductedTotal),
    cashClosingBalance: round2(cashClosingBalance),
    totalDigitalOpening: round2(totalDigitalOpening),
    totalDigitalClosing: round2(totalDigitalClosing),
    totalRechargeOpening: round2(totalRechargeOpening),
    totalRechargeClosing: round2(totalRechargeClosing),
    totalRechargeLoad: round2(totalRechargeLoad),
    totalBankOpening: round2(totalBankOpening),
    totalBankClosing: round2(totalBankClosing),
    totalBankDeposit: round2(totalBankDeposit),
    totalBankWithdraw: round2(totalBankWithdraw),
    totalBankTransfer: round2(totalBankTransfer),
    totalBankReceive: round2(totalBankReceive),
    totalCashIn: round2(totalCashIn),
    totalCashOut: round2(totalCashOut),
    totalSendMoney: round2(totalSendMoney),
    totalBillPay: round2(totalBillPay),
    totalRecharge: round2(totalRecharge),
    totalB2BReceive: round2(totalB2BReceive),
    totalB2BSend: round2(totalB2BSend),
    totalCashDeposit: round2(totalCashDeposit),
    totalNewDueGiven: round2(totalNewDueGiven),
    totalDueCollectedCash: round2(totalDueCollectedCash),
    totalDueCollectedOnline: round2(totalDueCollectedOnline),
    totalDueCollected: round2(totalDueCollectedCash + totalDueCollectedOnline),
    totalDebtPaid: round2(totalDebtPaid),
    totalCashWithdrawOwner: round2(totalCashWithdrawOwner),
    totalWalletToCashTransfer: round2(totalWalletToCashTransfer),
    totalCashWithdraw: round2(totalCashWithdrawOwner + totalWalletToCashTransfer),
    totalTransactionCount: dayTxs.length + dayLoads.length + extraDayCount,
    totalCommission: round2(totalCommission),
    totalExpenses: round2(totalExpenses),
    netProfit,
    totalReceivableEnd: safeReceivableEnd,
    totalPayableEnd: safePayableEnd,
    openingCapital: round2(openingCapital),
    expectedCapital,
    actualCapital,
    capitalDifference,
  };
}

export interface TransactionFilter {
  startDate?: string;
  endDate?: string;
  walletId?: string;
  provider?: string;
  type?: string;
  searchQuery?: string;
}

/**
 * Returns the explicit agent company name configured on a wallet, or falls back
 * to the wallet provider's Bangla label (e.g. বিকাশ, নগদ, রকেট, উপায়).
 * Cash wallets always return an empty string.
 */
export function resolveWalletAgentCompanyName(wallet?: Wallet): string {
  if (!wallet || wallet.isCashWallet) return '';
  const custom = wallet.agentCompanyName?.trim();
  if (custom) return custom;
  return PROVIDER_META[wallet.provider]?.label ?? '';
}

export interface ResolvedSourceMeta {
  walletName: string;
  walletNumber: string;
  agentCompanyName: string;
  operatorLabel: string;
  paymentMethodLabel: string;
  isSim: boolean;
  isBank: boolean;
  isCash: boolean;
  isB2B: boolean;
  wallet?: Wallet;
  rechargeNumber?: RechargeNumber;
  bankAccount?: BankAccount;
}

function cleanDisplayStr(value?: string): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return '';
  return trimmed;
}

/**
 * Returns a clear Bengali label describing what kind of due / ledger entry a record is.
 * Supports transaction type codes as well as already-localized Bengali strings.
 */
export function getDueTypeBadgeLabel(
  rawType?: string,
  kind?: DueKind
): string {
  const t = cleanDisplayStr(rawType);
  switch (t) {
    case 'cash_in':
      return 'ক্যাশ-ইন (বাকি)';
    case 'cash_out':
      return 'ক্যাশ-আউট (বাকি)';
    case 'send_money':
      return 'সেন্ড মানি (বাকি)';
    case 'bill_pay':
      return 'বিল পে (বাকি)';
    case 'recharge':
      return 'মোবাইল রিচার্জ (বাকি)';
    case 'b2b_send':
      return 'বিটুবি (বাকি)';
    case 'b2b_receive':
      return kind === 'payable' ? 'বিটুবি লোড (দেনা)' : 'বিটুবি (বাকি)';
    case 'due_given':
      return 'নগদ বাকি';
    case 'due_collected':
      return 'বাকি আদায়';
    case 'payable_paid':
      return 'দেনা পরিশোধ';
    case 'expense':
      return 'দোকানের খরচ';
    case 'cash_withdraw':
      return 'ক্যাশ উত্তোলন';
    case 'bank_deposit':
      return 'ব্যাংক জমা / লোড';
    case 'bank_withdraw':
      return 'ব্যাংক উত্তোলন';
    case 'bank_transfer':
      return kind === 'receivable' ? 'ব্যাংক ট্রান্সফার (বাকি)' : 'ব্যাংক ট্রান্সফার';
    case 'bank_receive':
      return 'ব্যাংক রিসিভ';
    default:
      if (t) return t;
      return kind === 'payable' ? 'দেনা' : 'বাকি';
  }
}

/**
 * Detects whether a wallet object represents a physical Cash-in-Hand wallet.
 * Intentionally avoids matching digital Nagad wallets like "নগদ (এজেন্ট)" or "নগদ (পার্সোনাল)".
 */
export function isCashWalletEntity(wallet?: Partial<Wallet> | null): boolean {
  if (!wallet) return false;
  if (wallet.isCashWallet) return true;
  if (wallet.accountType === 'cash' || wallet.provider === 'cash') return true;
  const idLower = cleanDisplayStr(wallet.id).toLowerCase();
  if (idLower === 'cash' || idLower === 'cash-in-hand' || idLower === 'cash_in_hand') {
    return true;
  }
  const nameLower = cleanDisplayStr(wallet.name).toLowerCase();
  if (
    nameLower === 'cash' ||
    nameLower === 'cash in hand' ||
    nameLower === 'নগদ ক্যাশ' ||
    nameLower === 'ক্যাশ' ||
    nameLower.includes('নগদ ক্যাশ')
  ) {
    return true;
  }
  return false;
}

/**
 * Determines whether a payment/record used physical Cash ("নগদ ক্যাশ") rather than
 * an online mobile-banking wallet or recharge SIM.
 * Correctly overrides older Firestore documents that mistakenly stored paymentMode: 'online'
 * for a cash wallet ID, cash account type, method: 'cash', or "নগদ ক্যাশ" wallet name.
 */
export function isCashPaymentSource(params: {
  wallet?: Partial<Wallet> | null;
  walletId?: string;
  walletName?: string;
  sourceKind?: PaymentSourceKind;
  method?: string;
  paymentMode?: string;
  paymentMethod?: string;
  isOnlinePayment?: boolean;
  isFromCash?: boolean;
  rechargeNumber?: Partial<RechargeNumber> | null;
  bankAccount?: Partial<BankAccount> | null;
}): boolean {
  if (
    params.sourceKind === 'recharge_number' ||
    Boolean(params.rechargeNumber) ||
    params.sourceKind === 'bank_account' ||
    Boolean(params.bankAccount)
  ) {
    return false;
  }
  if (isCashWalletEntity(params.wallet)) {
    return true;
  }
  const idLower = cleanDisplayStr(params.walletId).toLowerCase();
  if (idLower === 'cash' || idLower === 'cash-in-hand' || idLower === 'cash_in_hand') {
    return true;
  }
  const methodLower = cleanDisplayStr(params.method).toLowerCase();
  if (
    methodLower === 'cash' ||
    methodLower === 'নগদ ক্যাশ' ||
    methodLower === 'ক্যাশ'
  ) {
    return true;
  }
  const nameLower = cleanDisplayStr(params.walletName).toLowerCase();
  if (
    nameLower === 'cash' ||
    nameLower === 'cash in hand' ||
    nameLower === 'নগদ ক্যাশ' ||
    nameLower === 'ক্যাশ' ||
    nameLower.includes('নগদ ক্যাশ')
  ) {
    return true;
  }
  // If wallet is explicitly a digital wallet (bkash/nagad/rocket/upay/bank/flexiload),
  // it is online payment unless the method itself explicitly indicated cash above.
  if (params.wallet && !isCashWalletEntity(params.wallet)) {
    return false;
  }
  if (params.paymentMode === 'cash') return true;
  const pmLower = cleanDisplayStr(params.paymentMethod).toLowerCase();
  if (pmLower === 'cash' || pmLower === 'নগদ ক্যাশ' || pmLower === 'ক্যাশ') {
    return true;
  }
  if (params.isOnlinePayment === false) return true;
  if (params.isFromCash === true) return true;
  return false;
}

/**
 * Returns the unpaid remaining balance for a due/payable record (rounded to 2 decimals).
 * Settled/paid items always return 0.
 */
export function getDueRemainingAmount(due: DueRecord): number {
  if (
    due.status === 'paid' ||
    due.status === 'settled' ||
    due.isSettled === true
  ) {
    return 0;
  }
  const total = Number.isFinite(Number(due.totalAmount)) ? Number(due.totalAmount) : 0;
  const paid = Number.isFinite(Number(due.paidAmount)) ? Number(due.paidAmount) : 0;
  const computed = Math.max(0, Math.round((total - paid) * 100) / 100);
  if (
    typeof due.remainingAmount === 'number' &&
    Number.isFinite(due.remainingAmount)
  ) {
    return Math.max(0, Math.round(Math.min(computed, due.remainingAmount) * 100) / 100);
  }
  return computed;
}

/**
 * True only for active/unpaid dues and payables that belong in "চলমান বাকি / দেনা".
 */
export function isDueActive(due: DueRecord): boolean {
  return (
    due.status !== 'paid' &&
    due.status !== 'settled' &&
    due.isSettled !== true &&
    getDueRemainingAmount(due) > 0
  );
}

/**
 * Computes total active receivable (পাওনা) and payable (দেনা) summing ONLY unpaid items.
 */
export function computeActiveDueTotals(dues: DueRecord[]): {
  totalReceivable: number;
  totalPayable: number;
} {
  let totalReceivable = 0;
  let totalPayable = 0;
  for (const due of dues) {
    if (!isDueActive(due)) continue;
    const rem = getDueRemainingAmount(due);
    if (due.kind === 'payable') {
      totalPayable += rem;
    } else {
      totalReceivable += rem;
    }
  }
  return {
    totalReceivable: Math.round(totalReceivable * 100) / 100,
    totalPayable: Math.round(totalPayable * 100) / 100,
  };
}

/**
 * Resolves display metadata (wallet/SIM name, number, agent company name) for any
 * transaction or mirrored ledger record. Uses saved fields when present, and falls
 * back to looking up `wallets` / `rechargeNumbers` by ID for older records.
 * Never returns `undefined` or `null` strings.
 */
export function resolveSourceMeta(params: {
  walletId: string;
  sourceKind?: PaymentSourceKind;
  method?: string;
  paymentMode?: 'cash' | 'online';
  paymentMethod?: string;
  isOnlinePayment?: boolean;
  isFromCash?: boolean;
  txType?: TransactionType | string;
  savedName?: string;
  savedNumber?: string;
  savedCompany?: string;
  wallets: Wallet[];
  rechargeNumbers: RechargeNumber[];
  bankAccounts?: BankAccount[];
}): ResolvedSourceMeta {
  const walletId = cleanDisplayStr(params.walletId);
  const bankAccounts = params.bankAccounts ?? [];
  const walletMap = new Map(params.wallets.map((w) => [w.id, w]));
  const rechargeMap = new Map(params.rechargeNumbers.map((rn) => [rn.id, rn]));
  const bankMap = new Map(bankAccounts.map((b) => [b.id, b]));
  const isBankTxType =
    params.txType === 'bank_deposit' ||
    params.txType === 'bank_withdraw' ||
    params.txType === 'bank_transfer' ||
    params.txType === 'bank_receive';
  const isBank =
    params.sourceKind === 'bank_account' ||
    isBankTxType ||
    (Boolean(walletId) &&
      !walletMap.has(walletId) &&
      !rechargeMap.has(walletId) &&
      bankMap.has(walletId));
  const isSim =
    !isBank &&
    (params.sourceKind === 'recharge_number' ||
      (Boolean(walletId) && !walletMap.has(walletId) && rechargeMap.has(walletId)));
  const bankAccount = isBank ? bankMap.get(walletId) : undefined;
  const rn = isSim ? rechargeMap.get(walletId) : undefined;
  const wallet = !isSim && !isBank ? walletMap.get(walletId) : undefined;

  const isCash = isCashPaymentSource({
    wallet,
    walletId,
    walletName: params.savedName,
    sourceKind: isBank ? 'bank_account' : isSim ? 'recharge_number' : params.sourceKind,
    method: params.method,
    paymentMode: params.paymentMode,
    paymentMethod: params.paymentMethod,
    isOnlinePayment: params.isOnlinePayment,
    isFromCash: params.isFromCash,
    rechargeNumber: rn,
    bankAccount,
  });

  const walletName =
    cleanDisplayStr(params.savedName) ||
    cleanDisplayStr(bankAccount?.bankName) ||
    cleanDisplayStr(rn?.label) ||
    cleanDisplayStr(wallet?.name) ||
    (isCash ? 'নগদ ক্যাশ' : '');

  const walletNumber = isCash
    ? ''
    : cleanDisplayStr(params.savedNumber) ||
      cleanDisplayStr(bankAccount?.accountNumber) ||
      cleanDisplayStr(rn?.phoneNumber) ||
      cleanDisplayStr(wallet?.accountNumber) ||
      '';

  const operatorLabel = rn
    ? cleanDisplayStr(RECHARGE_OPERATOR_META[rn.operator]?.label)
    : '';

  const fallbackCompany = isBank
    ? cleanDisplayStr(bankAccount?.accountHolderName)
    : rn
    ? operatorLabel
    : resolveWalletAgentCompanyName(wallet);

  const agentCompanyName = isCash
    ? ''
    : cleanDisplayStr(params.savedCompany) || fallbackCompany;

  const isB2B =
    params.txType === 'b2b_receive' || params.txType === 'b2b_send';

  return {
    walletName: isCash ? 'নগদ ক্যাশ' : walletName,
    walletNumber,
    agentCompanyName,
    operatorLabel,
    paymentMethodLabel: isCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট',
    isSim,
    isBank,
    isCash,
    isB2B,
    wallet,
    rechargeNumber: rn,
    bankAccount,
  };
}

export interface ResolvedDueMeta {
  partyName: string;
  phone: string;
  typeCode: string;
  typeLabel: string;
  hasSource: boolean;
  sourceMeta: ResolvedSourceMeta;
  transactionId: string;
  note: string;
  timestamp?: number;
}

/**
 * Resolves full display metadata for a DueRecord, seamlessly falling back to the
 * linked Transaction (for older records missing wallet/type/timestamp metadata)
 * as well as `wallets` and `rechargeNumbers`.
 */
export function resolveDueRecordMeta(
  due: DueRecord,
  wallets: Wallet[],
  rechargeNumbers: RechargeNumber[],
  transactions: Transaction[] = [],
  bankAccounts: BankAccount[] = []
): ResolvedDueMeta {
  const linkedTx = due.linkedTransactionId
    ? transactions.find((t) => t.id === due.linkedTransactionId)
    : undefined;

  const partyName =
    cleanDisplayStr(due.personName) ||
    cleanDisplayStr(due.customerName) ||
    cleanDisplayStr(due.partyName) ||
    cleanDisplayStr(linkedTx?.customerName) ||
    (due.kind === 'payable' ? 'পাওনাদার / ডিস্ট্রিবিউটর' : 'কাস্টমার');

  const phone =
    cleanDisplayStr(due.phone) ||
    cleanDisplayStr(due.customerPhone) ||
    cleanDisplayStr(linkedTx?.customerPhone);

  const typeCode =
    cleanDisplayStr(due.transactionType) ||
    cleanDisplayStr(due.dueType) ||
    cleanDisplayStr(due.sourceType) ||
    cleanDisplayStr(linkedTx?.type);

  const typeLabel = getDueTypeBadgeLabel(typeCode, due.kind);

  const resolvedWalletId =
    cleanDisplayStr(due.bankId) ||
    cleanDisplayStr(due.walletId) ||
    cleanDisplayStr(due.simId) ||
    cleanDisplayStr(linkedTx?.bankId) ||
    cleanDisplayStr(linkedTx?.walletId);

  const resolvedSourceKind =
    due.sourceKind ??
    (due.bankId ? 'bank_account' : due.simId ? 'recharge_number' : undefined) ??
    linkedTx?.sourceKind;

  const resolvedPaymentMode =
    due.paymentMode ??
    (due.paymentMethod === 'ক্যাশ' || due.paymentMethod === 'নগদ ক্যাশ'
      ? 'cash'
      : due.paymentMethod === 'অনলাইন পেমেন্ট'
      ? 'online'
      : linkedTx?.paymentMode);

  const sourceMeta = resolveSourceMeta({
    walletId: resolvedWalletId,
    sourceKind: resolvedSourceKind,
    paymentMode: resolvedPaymentMode,
    paymentMethod: due.paymentMethod,
    isOnlinePayment: due.isOnlinePayment,
    txType: typeCode,
    savedName:
      cleanDisplayStr(due.bankName) ||
      cleanDisplayStr(due.walletName) ||
      cleanDisplayStr(due.serviceName) ||
      cleanDisplayStr(linkedTx?.bankName) ||
      cleanDisplayStr(linkedTx?.walletName),
    savedNumber:
      cleanDisplayStr(due.accountNumber) ||
      cleanDisplayStr(due.walletNumber) ||
      cleanDisplayStr(linkedTx?.accountNumber) ||
      cleanDisplayStr(linkedTx?.walletNumber),
    savedCompany:
      cleanDisplayStr(due.agentCompanyName) ||
      cleanDisplayStr(linkedTx?.agentCompanyName),
    wallets,
    rechargeNumbers,
    bankAccounts,
  });

  const hasSource = Boolean(
    resolvedWalletId ||
      sourceMeta.walletName ||
      sourceMeta.walletNumber ||
      sourceMeta.agentCompanyName
  );

  const transactionId =
    cleanDisplayStr(due.transactionId) ||
    cleanDisplayStr(linkedTx?.transactionId);

  const note = cleanDisplayStr(due.note) || cleanDisplayStr(linkedTx?.note);
  const timestamp = due.timestamp ?? linkedTx?.timestamp;

  return {
    partyName,
    phone,
    typeCode,
    typeLabel,
    hasSource,
    sourceMeta,
    transactionId,
    note,
    timestamp,
  };
}

export function filterTransactions(
  transactions: Transaction[],
  wallets: Wallet[],
  filter: TransactionFilter,
  bankAccounts: BankAccount[] = []
): Transaction[] {
  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const bankMap = new Map(bankAccounts.map((b) => [b.id, b]));
  const query = (filter.searchQuery ?? '').trim().toLowerCase();

  return transactions
    .filter((tx) => {
      if (filter.startDate && tx.dateStr < filter.startDate) return false;
      if (filter.endDate && tx.dateStr > filter.endDate) return false;
      if (filter.walletId && filter.walletId !== 'all' && tx.walletId !== filter.walletId) {
        return false;
      }
      if (filter.provider && filter.provider !== 'all') {
        if (filter.provider === 'bank') {
          const isBank =
            tx.sourceKind === 'bank_account' ||
            tx.type === 'bank_deposit' ||
            tx.type === 'bank_withdraw' ||
            tx.type === 'bank_transfer' ||
            tx.type === 'bank_receive' ||
            bankMap.has(tx.bankId || tx.walletId);
          if (!isBank) return false;
        } else {
          const w = walletMap.get(tx.walletId);
          if (!w || w.provider !== filter.provider) return false;
        }
      }
      if (filter.type && filter.type !== 'all' && tx.type !== filter.type) {
        return false;
      }
      if (query) {
        const w = walletMap.get(tx.walletId);
        const ba = bankMap.get(tx.bankId || tx.walletId);
        const wName = (tx.bankName || tx.walletName || ba?.bankName || w?.name || '').toLowerCase();
        const wNumber = (tx.accountNumber || tx.walletNumber || ba?.accountNumber || w?.accountNumber || '').toLowerCase();
        const companyName = (
          tx.agentCompanyName || ba?.accountHolderName || resolveWalletAgentCompanyName(w)
        ).toLowerCase();
        const typeLabel = TRANSACTION_TYPE_META[tx.type]?.label.toLowerCase() ?? '';
        const phone = (tx.customerPhone ?? '').toLowerCase();
        const name = (tx.customerName ?? '').toLowerCase();
        const note = (tx.note ?? '').toLowerCase();
        const trxId = (tx.transactionId ?? '').toLowerCase();
        const amountStr = String(tx.amount);
        if (
          !phone.includes(query) &&
          !name.includes(query) &&
          !note.includes(query) &&
          !trxId.includes(query) &&
          !wName.includes(query) &&
          !wNumber.includes(query) &&
          !companyName.includes(query) &&
          !typeLabel.includes(query) &&
          !amountStr.includes(query)
        ) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => b.timestamp - a.timestamp);
}

export function generateWhatsAppSummaryText(
  summary: DailySummary,
  shopName: string = SHOP_BRAND_NAME,
  mode: NumeralMode = 'bn'
): string {
  const lines: string[] = [
    `*${shopName}*`,
    `দৈনিক হিসাব রিপোর্ট (${formatDateLabel(summary.dateStr, mode)})`,
    `--------------------------------`,
    `*মোট লেনদেন সামারি:*`,
    `মোট লেনদেন: ${formatCount(summary.totalTransactionCount, mode)} টি`,
    `ক্যাশ ইন: ${formatMoney(summary.totalCashIn, mode)}`,
    `ক্যাশ আউট: ${formatMoney(summary.totalCashOut, mode)}`,
    `সেন্ড মানি: ${formatMoney(summary.totalSendMoney, mode)}`,
    `বিল পে: ${formatMoney(summary.totalBillPay, mode)}`,
    `মোবাইল রিচার্জ: ${formatMoney(summary.totalRecharge, mode)}`,
    `রিচার্জ লোড: ${formatMoney(summary.totalRechargeLoad, mode)}`,
    `বিটুবি লোড নেওয়া: ${formatMoney(summary.totalB2BReceive, mode)}`,
    `বিটুবি ব্যালেন্স দেওয়া: ${formatMoney(summary.totalB2BSend, mode)}`,
    `ক্যাশ জমা: ${formatMoney(summary.totalCashDeposit, mode)}`,
  ];

  if (
    summary.totalBankDeposit > 0 ||
    summary.totalBankWithdraw > 0 ||
    summary.totalBankTransfer > 0 ||
    summary.totalBankReceive > 0 ||
    summary.bankBreakdowns.length > 0
  ) {
    lines.push(`ব্যাংক জমা / লোড: ${formatMoney(summary.totalBankDeposit, mode)}`);
    lines.push(`ব্যাংক উত্তোলন: ${formatMoney(summary.totalBankWithdraw, mode)}`);
    lines.push(`ব্যাংক ট্রান্সফার: ${formatMoney(summary.totalBankTransfer, mode)}`);
    lines.push(`ব্যাংক রিসিভ: ${formatMoney(summary.totalBankReceive, mode)}`);
  }

  lines.push(`--------------------------------`);
  lines.push(`*বাকি, দেনা ও খরচ সামারি:*`);
  lines.push(`নতুন বাকি দেওয়া (মূল টাকা): ${formatMoney(summary.totalNewDueGiven, mode)}`);
  lines.push(
    `বাকি আদায় মোট: ${formatMoney(summary.totalDueCollected, mode)} (নগদ ক্যাশ: ${formatMoney(
      summary.totalDueCollectedCash,
      mode
    )}, অনলাইন: ${formatMoney(summary.totalDueCollectedOnline, mode)})`
  );
  lines.push(`দেনা পরিশোধ: ${formatMoney(summary.totalDebtPaid, mode)}`);
  lines.push(`দোকানের খরচ: ${formatMoney(summary.totalExpenses, mode)}`);
  lines.push(`ক্যাশ উত্তোলন: ${formatMoney(summary.totalCashWithdraw, mode)}`);

  lines.push(`--------------------------------`);
  lines.push(`*ওয়ালেট ও নগদ ক্যাশ ব্যালেন্স:*`);

  for (const bd of summary.walletBreakdowns) {
    lines.push(
      `• ${bd.wallet.name}: ওপেনিং ${formatMoney(bd.openingBalance, mode)} | +${formatMoney(
        bd.totalAdded,
        mode
      )} | −${formatMoney(bd.totalDeducted, mode)} | ক্লোজিং ${formatMoney(
        bd.closingBalance,
        mode
      )}`
    );
  }

  if (summary.rechargeBreakdowns.length > 0) {
    lines.push(`*ফ্লেক্সিলোড সিম ব্যালেন্স:*`);
    for (const rbd of summary.rechargeBreakdowns) {
      lines.push(
        `• ${rbd.rechargeNumber.label}: ওপেনিং ${formatMoney(
          rbd.openingBalance,
          mode
        )} | +${formatMoney(rbd.totalAdded, mode)} | −${formatMoney(
          rbd.totalDeducted,
          mode
        )} | ক্লোজিং ${formatMoney(rbd.closingBalance, mode)}`
      );
    }
    lines.push(`মোট সিম ব্যালেন্স: ${formatMoney(summary.totalRechargeClosing, mode)}`);
  }

  if (summary.bankBreakdowns.length > 0) {
    lines.push(`*ব্যাংক অ্যাকাউন্ট ব্যালেন্স:*`);
    for (const bbd of summary.bankBreakdowns) {
      lines.push(
        `• ${bbd.bankAccount.bankName} (${bbd.bankAccount.accountNumber}): ওপেনিং ${formatMoney(
          bbd.openingBalance,
          mode
        )} | +${formatMoney(bbd.depositTotal, mode)} | −${formatMoney(
          bbd.withdrawTotal,
          mode
        )} | ক্লোজিং ${formatMoney(bbd.closingBalance, mode)}`
      );
    }
    lines.push(`মোট ব্যাংক ব্যালেন্স: ${formatMoney(summary.totalBankClosing, mode)}`);
  }

  lines.push(`--------------------------------`);
  lines.push(`মোট কমিশন/আয়: ${formatMoney(summary.totalCommission, mode)}`);
  lines.push(`দোকানের খরচ: ${formatMoney(summary.totalExpenses, mode)}`);
  lines.push(`*নিট লাভ: ${formatMoney(summary.netProfit, mode)}*`);
  lines.push(`--------------------------------`);
  lines.push(`মোট পেন্ডিং পাওনা (বাকি): ${formatMoney(summary.totalReceivableEnd, mode)}`);
  lines.push(`মোট পেন্ডিং দেনা: ${formatMoney(summary.totalPayableEnd, mode)}`);
  lines.push(`*মোট পুঁজি (Actual): ${formatMoney(summary.actualCapital, mode)}*`);

  const diffStatus =
    Math.abs(summary.capitalDifference) < 0.01
      ? 'সঠিক (Matched)'
      : summary.capitalDifference > 0
      ? `বেশি (+${formatMoney(summary.capitalDifference, mode)})`
      : `কম (${formatMoney(summary.capitalDifference, mode)})`;
  lines.push(`পুঁজি ম্যাচিং: ${diffStatus}`);

  return lines.join('\n');
}

export const STANDARD_NOTE_DENOMINATIONS = [
  1000, 500, 200, 100, 50, 20, 10, 5, 2, 1,
] as const;

/**
 * Sorts dues so active/pending items (remainingAmount > 0 and not paid/settled)
 * ALWAYS appear at the top, and completed/paid items appear below.
 */
export function sortDuesPendingFirst(dues: DueRecord[]): DueRecord[] {
  return [...dues].sort((a, b) => {
    const aActive = isDueActive(a) ? 0 : 1;
    const bActive = isDueActive(b) ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    const aTime = aActive === 0 ? a.timestamp ?? a.createdAt ?? 0 : a.settledAt ?? a.timestamp ?? 0;
    const bTime = bActive === 0 ? b.timestamp ?? b.createdAt ?? 0 : b.settledAt ?? b.timestamp ?? 0;
    return bTime - aTime;
  });
}

/**
 * Identifies whether a DueRecord originated from a B2B receivable transaction.
 */
export function isB2BDueRecord(
  due: DueRecord,
  transactions: Transaction[] = []
): boolean {
  if (due.kind !== 'receivable') return false;
  const rawType = (due.transactionType || due.dueType || '').trim().toLowerCase();
  if (rawType === 'b2b_send') return true;
  const sourceLabel = (due.sourceType || '').toLowerCase();
  if (sourceLabel.includes('বিটুবি') || sourceLabel.includes('b2b')) return true;
  if (due.linkedTransactionId) {
    const linked = transactions.find((t) => t.id === due.linkedTransactionId);
    if (linked?.type === 'b2b_send') return true;
  }
  return false;
}

/**
 * Computes rounded total from denomination rows (denomination * count).
 */
export function computeNoteBreakdownTotal(
  items: { denomination: number; count: number }[]
): number {
  let sum = 0;
  for (const item of items) {
    const d = Number.isFinite(item.denomination) ? Math.max(0, item.denomination) : 0;
    const c = Number.isFinite(item.count) ? Math.max(0, item.count) : 0;
    sum += d * c;
  }
  return Math.round(sum * 100) / 100;
}

/**
 * Checks whether a transaction or cash/account deduction lacks sufficient balance.
 * Returns null when the operation is safe (either addition-only or balance >= amount).
 * Returns structured shortfall info when balance <= 0 or balance < amount.
 */
export function checkInsufficientBalance(params: {
  txType: TransactionType | 'recharge_load';
  amount: number;
  isFromCash: boolean;
  b2bPaymentMode?: 'cash' | 'credit';
  isDue?: boolean;
  sourceName: string;
  sourceBalance: number;
  cashBalance: number;
}): { sourceName: string; currentBalance: number; requiredAmount: number } | null {
  const amt = Number.isFinite(params.amount) ? params.amount : 0;
  if (amt <= 0) return null;

  // Additions only are NEVER blocked
  if (params.txType === 'cash_deposit' || params.txType === 'due_collected') {
    return null;
  }

  // Recharge Load always deducts from Cash in Hand
  if (params.txType === 'recharge_load') {
    const bal = Number.isFinite(params.cashBalance) ? params.cashBalance : 0;
    if (bal <= 0 || bal < amt) {
      return {
        sourceName: 'নগদ ক্যাশ (হাতে টাকা)',
        currentBalance: bal,
        requiredAmount: amt,
      };
    }
    return null;
  }

  const dummyTx: Transaction = {
    id: 'check',
    type: params.txType,
    walletId: params.isFromCash ? 'cash-in-hand' : 'source',
    amount: amt,
    commission: 0,
    commissionTo: 'cash',
    isDue: Boolean(params.isDue),
    b2bPaymentMode: params.b2bPaymentMode ?? 'cash',
    dateStr: '',
    timestamp: 0,
  };

  const eff = getTransactionEffect(dummyTx, params.isFromCash);

  // Check digital wallet / SIM / bank deduction first
  if (!params.isFromCash && eff.walletDelta < 0) {
    const required = Math.round(Math.abs(eff.walletDelta) * 100) / 100;
    const bal = Number.isFinite(params.sourceBalance) ? params.sourceBalance : 0;
    if (bal <= 0 || bal < required) {
      return {
        sourceName: params.sourceName || 'নির্বাচিত অ্যাকাউন্ট',
        currentBalance: bal,
        requiredAmount: required,
      };
    }
  }

  // Check Cash in Hand deduction
  if (eff.cashDelta < 0) {
    const required = Math.round(Math.abs(eff.cashDelta) * 100) / 100;
    const bal = Number.isFinite(params.cashBalance) ? params.cashBalance : 0;
    if (bal <= 0 || bal < required) {
      return {
        sourceName: 'নগদ ক্যাশ (হাতে টাকা)',
        currentBalance: bal,
        requiredAmount: required,
      };
    }
  }

  return null;
}

