import * as XLSX from 'xlsx';
import type {
  BankAccount,
  CashDepositRecord,
  CashWithdrawalRecord,
  DailyReconciliation,
  DebtPaymentRecord,
  DueCollectionRecord,
  DueRecord,
  ExpenseRecord,
  NumeralMode,
  RechargeLoadRecord,
  RechargeNumber,
  ShopSettings,
  Transaction,
  Wallet,
} from '../types/ledger';
import { RECHARGE_OPERATOR_META, TRANSACTION_TYPE_META } from './defaults';
import { formatTimeLabel, resolveRecordDateStr } from './format';

export interface ShopBackupPayload {
  version: 1;
  exportedAt: string;
  shopName: string;
  settings: ShopSettings;
  wallets: Wallet[];
  transactions: Transaction[];
  dues: DueRecord[];
  reconciliations: Record<string, DailyReconciliation>;
}

export type ExportFormat = 'xlsx' | 'csv';
export type ExportMode = 'all' | 'range';

export interface AllDataExportInput {
  mode: ExportMode;
  format: ExportFormat;
  fromDate?: string;
  toDate?: string;
  numeralMode?: NumeralMode;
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
}

export interface ExportRow {
  তারিখ: string;
  সময়: string;
  'ক্যাটাগরি / ধরন': string;
  'কাস্টমার / ব্যক্তির নাম': string;
  'মোবাইল নম্বর': string;
  'মাধ্যম / ওয়ালেট ও নম্বর': string;
  'এজেন্ট কোম্পানি': string;
  'পেমেন্ট মোড': string;
  'টাকার পরিমাণ (৳)': number;
  'কমিশন (৳)': number;
  'ট্রানজেকশন আইডি ও নোট': string;
}

export interface ExportSheetData {
  name: string;
  rows: ExportRow[];
}

export interface BuiltExportPayload {
  filename: string;
  baseFilename: string;
  totalRows: number;
  activityRows: ExportRow[];
  sheets: ExportSheetData[];
  csvContent: string;
}

const UNIFIED_HEADERS: Array<keyof ExportRow> = [
  'তারিখ',
  'সময়',
  'ক্যাটাগরি / ধরন',
  'কাস্টমার / ব্যক্তির নাম',
  'মোবাইল নম্বর',
  'মাধ্যম / ওয়ালেট ও নম্বর',
  'এজেন্ট কোম্পানি',
  'পেমেন্ট মোড',
  'টাকার পরিমাণ (৳)',
  'কমিশন (৳)',
  'ট্রানজেকশন আইডি ও নোট',
];

function escapeCsvCell(value: string | number | boolean | undefined): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function joinIdAndNote(txId?: string, note?: string): string {
  const parts: string[] = [];
  if (txId && txId.trim()) parts.push(`ID: ${txId.trim()}`);
  if (note && note.trim()) parts.push(note.trim());
  return parts.join(' | ');
}

function formatPaymentModeLabel(mode?: string, method?: string): string {
  if (mode === 'online') return 'অনলাইন পেমেন্ট';
  if (mode === 'cash') return 'নগদ ক্যাশ';
  if (method === 'wallet') return 'ওয়ালেট / অনলাইন';
  if (method === 'bank') return 'ব্যাংক';
  if (method === 'cash') return 'নগদ ক্যাশ';
  return method || '';
}

function isBankTransaction(tx: Transaction): boolean {
  return (
    tx.type === 'bank_deposit' ||
    tx.type === 'bank_withdraw' ||
    tx.type === 'bank_transfer' ||
    tx.type === 'bank_receive' ||
    tx.sourceKind === 'bank_account'
  );
}

function isDateInExportRange(
  dateStr: string,
  mode: ExportMode,
  fromDate?: string,
  toDate?: string
): boolean {
  if (mode === 'all') return true;
  if (!dateStr) return false;
  const start = (fromDate || '').trim();
  const end = (toDate || '').trim();
  if (start && end) {
    const low = start <= end ? start : end;
    const high = start <= end ? end : start;
    return dateStr >= low && dateStr <= high;
  }
  if (start) return dateStr >= start;
  if (end) return dateStr <= end;
  return true;
}

export function buildExportBaseFilename(
  mode: ExportMode,
  fromDate?: string,
  toDate?: string
): string {
  if (mode === 'all') {
    return 'MS_Bismillah_Traders_All_Data';
  }
  const start = (fromDate || '').trim();
  const end = (toDate || '').trim();
  if (start && end) {
    const low = start <= end ? start : end;
    const high = start <= end ? end : start;
    if (low === high) {
      return `MS_Bismillah_Traders_${low}`;
    }
    return `MS_Bismillah_Traders_${low}_to_${high}`;
  }
  if (start) return `MS_Bismillah_Traders_${start}`;
  if (end) return `MS_Bismillah_Traders_${end}`;
  return 'MS_Bismillah_Traders_All_Data';
}

function buildMediumText(
  name?: string,
  number?: string,
  fallback?: string
): string {
  const n = (name ?? '').trim();
  const num = (number ?? '').trim();
  if (n && num) return `${n} (${num})`;
  return n || num || (fallback ?? '').trim();
}

export function buildAllDataExportPayload(
  input: AllDataExportInput
): BuiltExportPayload {
  const {
    mode,
    format,
    fromDate,
    toDate,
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
  } = input;

  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const simMap = new Map(rechargeNumbers.map((rn) => [rn.id, rn]));
  const bankMap = new Map(bankAccounts.map((b) => [b.id, b]));

  const resolveTxMedium = (tx: Transaction): string => {
    if (tx.bankId && bankMap.has(tx.bankId)) {
      const b = bankMap.get(tx.bankId)!;
      return buildMediumText(b.bankName, b.accountNumber);
    }
    if (tx.sourceKind === 'recharge_number' && simMap.has(tx.walletId)) {
      const s = simMap.get(tx.walletId)!;
      return buildMediumText(
        s.label,
        s.phoneNumber,
        RECHARGE_OPERATOR_META[s.operator]?.label
      );
    }
    if (tx.walletId && walletMap.has(tx.walletId)) {
      const w = walletMap.get(tx.walletId)!;
      return buildMediumText(w.name, w.accountNumber || tx.walletNumber);
    }
    return buildMediumText(
      tx.bankName || tx.walletName,
      tx.accountNumber || tx.walletNumber,
      tx.walletId
    );
  };

  const resolveTxCompany = (tx: Transaction): string => {
    if (tx.agentCompanyName) return tx.agentCompanyName;
    if (tx.sourceKind === 'recharge_number' && simMap.has(tx.walletId)) {
      return RECHARGE_OPERATOR_META[simMap.get(tx.walletId)!.operator]?.label ?? '';
    }
    if (tx.walletId && walletMap.has(tx.walletId)) {
      return walletMap.get(tx.walletId)?.agentCompanyName ?? '';
    }
    return '';
  };

  const txToRow = (tx: Transaction, categoryOverride?: string): ExportRow => {
    const dateStr = resolveRecordDateStr(tx);
    return {
      তারিখ: dateStr,
      সময়: formatTimeLabel(tx.timestamp, 'en'),
      'ক্যাটাগরি / ধরন':
        categoryOverride ?? TRANSACTION_TYPE_META[tx.type]?.label ?? tx.type,
      'কাস্টমার / ব্যক্তির নাম': tx.customerName ?? '',
      'মোবাইল নম্বর': tx.customerPhone ?? '',
      'মাধ্যম / ওয়ালেট ও নম্বর': resolveTxMedium(tx),
      'এজেন্ট কোম্পানি': resolveTxCompany(tx),
      'পেমেন্ট মোড': formatPaymentModeLabel(tx.paymentMode),
      'টাকার পরিমাণ (৳)': Number(tx.amount || 0),
      'কমিশন (৳)': Number(tx.commission || 0),
      'ট্রানজেকশন আইডি ও নোট': joinIdAndNote(tx.transactionId, tx.note),
    };
  };

  const filteredTxs = transactions.filter((tx) =>
    isDateInExportRange(resolveRecordDateStr(tx), mode, fromDate, toDate)
  );
  const mobileCashTxRows = filteredTxs
    .filter((tx) => !isBankTransaction(tx))
    .map((tx) => txToRow(tx));
  const bankTxRows = filteredTxs
    .filter((tx) => isBankTransaction(tx))
    .map((tx) => txToRow(tx));

  const rechargeLoadRows: ExportRow[] = rechargeLoads
    .filter((rl) => isDateInExportRange(resolveRecordDateStr(rl), mode, fromDate, toDate))
    .map((rl) => {
      const sim = simMap.get(rl.rechargeNumberId);
      const medium = sim
        ? buildMediumText(sim.label, sim.phoneNumber)
        : buildMediumText(rl.rechargeLabel, rl.rechargePhone || rl.rechargeNumberId);
      const opLabel = RECHARGE_OPERATOR_META[rl.operator]?.label ?? (sim ? RECHARGE_OPERATOR_META[sim.operator]?.label ?? '' : '');
      return {
        তারিখ: resolveRecordDateStr(rl),
        সময়: formatTimeLabel(rl.timestamp, 'en'),
        'ক্যাটাগরি / ধরন': 'রিচার্জ লোড',
        'কাস্টমার / ব্যক্তির নাম': '',
        'মোবাইল নম্বর': rl.rechargePhone || sim?.phoneNumber || '',
        'মাধ্যম / ওয়ালেট ও নম্বর': medium,
        'এজেন্ট কোম্পানি': opLabel,
        'পেমেন্ট মোড': 'নগদ ক্যাশ',
        'টাকার পরিমাণ (৳)': Number(rl.amount || 0),
        'কমিশন (৳)': 0,
        'ট্রানজেকশন আইডি ও নোট': joinIdAndNote(rl.transactionId, rl.note),
      };
    });

  const dueRows: ExportRow[] = dues
    .filter((d) => isDateInExportRange(resolveRecordDateStr(d), mode, fromDate, toDate))
    .map((d) => {
      const medium = buildMediumText(
        d.walletName || d.serviceName || d.bankName,
        d.walletNumber || d.accountNumber
      );
      const ts = d.timestamp ?? d.createdAt ?? 0;
      const remaining =
        typeof d.remainingAmount === 'number'
          ? Math.max(0, d.remainingAmount)
          : Math.max(0, (d.totalAmount || 0) - (d.paidAmount || 0));
      const statusText =
        d.isSettled || d.status === 'paid' || d.status === 'settled' || remaining <= 0
          ? 'পরিশোধিত'
          : `বাকি ৳${remaining}`;
      return {
        তারিখ: resolveRecordDateStr(d),
        সময়: ts > 0 ? formatTimeLabel(ts, 'en') : '',
        'ক্যাটাগরি / ধরন': d.kind === 'receivable' ? 'বাকি (পাওনা)' : 'দেনা (দিতে হবে)',
        'কাস্টমার / ব্যক্তির নাম': d.personName || d.customerName || d.partyName || '',
        'মোবাইল নম্বর': d.phone || d.customerPhone || '',
        'মাধ্যম / ওয়ালেট ও নম্বর': medium,
        'এজেন্ট কোম্পানি': d.agentCompanyName ?? '',
        'পেমেন্ট মোড': formatPaymentModeLabel(d.paymentMode, d.paymentMethod) || statusText,
        'টাকার পরিমাণ (৳)': Number(d.totalAmount || 0),
        'কমিশন (৳)': 0,
        'ট্রানজেকশন আইডি ও নোট': joinIdAndNote(
          d.transactionId,
          [d.note, statusText].filter(Boolean).join(' • ')
        ),
      };
    });

  const dueCollectionRows: ExportRow[] = dueCollections
    .filter((dc) => isDateInExportRange(resolveRecordDateStr(dc), mode, fromDate, toDate))
    .map((dc) => {
      const medium = buildMediumText(
        dc.targetWalletName || dc.serviceName || dc.bankName,
        dc.targetWalletNumber || dc.accountNumber
      );
      return {
        তারিখ: resolveRecordDateStr(dc),
        সময়: formatTimeLabel(dc.timestamp, 'en'),
        'ক্যাটাগরি / ধরন': dc.kind === 'receivable' ? 'বাকি আদায়' : 'দেনা পরিশোধ (লগ)',
        'কাস্টমার / ব্যক্তির নাম': dc.personName || dc.customerName || dc.partyName || '',
        'মোবাইল নম্বর': dc.phone || dc.customerPhone || '',
        'মাধ্যম / ওয়ালেট ও নম্বর': medium,
        'এজেন্ট কোম্পানি': dc.agentCompanyName ?? '',
        'পেমেন্ট মোড': formatPaymentModeLabel(dc.paymentMode, dc.paymentMethod || dc.method),
        'টাকার পরিমাণ (৳)': Number(dc.amount || 0),
        'কমিশন (৳)': 0,
        'ট্রানজেকশন আইডি ও নোট': joinIdAndNote(dc.transactionId, dc.note),
      };
    });

  const expenseRows: ExportRow[] = expensesLog
    .filter((ex) => isDateInExportRange(resolveRecordDateStr(ex), mode, fromDate, toDate))
    .map((ex) => ({
      তারিখ: resolveRecordDateStr(ex),
      সময়: formatTimeLabel(ex.timestamp, 'en'),
      'ক্যাটাগরি / ধরন': ex.category ? `দোকানের খরচ (${ex.category})` : 'দোকানের খরচ',
      'কাস্টমার / ব্যক্তির নাম': ex.expenseTitle || ex.category || 'দোকানের খরচ',
      'মোবাইল নম্বর': '',
      'মাধ্যম / ওয়ালেট ও নম্বর': buildMediumText(
        ex.sourceWalletName || ex.serviceName || ex.bankName,
        ex.sourceWalletNumber || ex.accountNumber
      ),
      'এজেন্ট কোম্পানি': ex.agentCompanyName ?? '',
      'পেমেন্ট মোড': formatPaymentModeLabel(
        ex.paymentMode,
        ex.isFromCash ? 'cash' : ex.paymentMethod
      ),
      'টাকার পরিমাণ (৳)': Number(ex.amount || 0),
      'কমিশন (৳)': 0,
      'ট্রানজেকশন আইডি ও নোট': joinIdAndNote(ex.transactionId, ex.note || ex.expenseTitle),
    }));

  const debtPaymentRows: ExportRow[] = debtPayments
    .filter((dp) => isDateInExportRange(resolveRecordDateStr(dp), mode, fromDate, toDate))
    .map((dp) => ({
      তারিখ: resolveRecordDateStr(dp),
      সময়: formatTimeLabel(dp.timestamp, 'en'),
      'ক্যাটাগরি / ধরন': 'দেনা পরিশোধ',
      'কাস্টমার / ব্যক্তির নাম': dp.personName || dp.customerName || dp.partyName || '',
      'মোবাইল নম্বর': dp.phone || dp.customerPhone || '',
      'মাধ্যম / ওয়ালেট ও নম্বর': buildMediumText(
        dp.sourceWalletName || dp.serviceName || dp.bankName,
        dp.sourceWalletNumber || dp.accountNumber
      ),
      'এজেন্ট কোম্পানি': dp.agentCompanyName ?? '',
      'পেমেন্ট মোড': formatPaymentModeLabel(
        dp.paymentMode,
        dp.paymentMethod || (dp.isFromCash ? 'cash' : 'wallet')
      ),
      'টাকার পরিমাণ (৳)': Number(dp.amount || 0),
      'কমিশন (৳)': 0,
      'ট্রানজেকশন আইডি ও নোট': joinIdAndNote(dp.transactionId, dp.note),
    }));

  const cashWithdrawalRows: ExportRow[] = cashWithdrawals
    .filter((cw) => isDateInExportRange(resolveRecordDateStr(cw), mode, fromDate, toDate))
    .map((cw) => ({
      তারিখ: resolveRecordDateStr(cw),
      সময়: formatTimeLabel(cw.timestamp, 'en'),
      'ক্যাটাগরি / ধরন': cw.isFromCash ? 'ক্যাশ উত্তোলন (মালিক)' : 'ওয়ালেট থেকে ক্যাশে আনা',
      'কাস্টমার / ব্যক্তির নাম': cw.isFromCash ? 'মালিক উত্তোলন' : cw.sourceWalletName || '',
      'মোবাইল নম্বর': '',
      'মাধ্যম / ওয়ালেট ও নম্বর': buildMediumText(
        cw.sourceWalletName || cw.bankName,
        cw.sourceWalletNumber || cw.accountNumber,
        'নগদ ক্যাশ'
      ),
      'এজেন্ট কোম্পানি': cw.agentCompanyName ?? '',
      'পেমেন্ট মোড': formatPaymentModeLabel(cw.paymentMode, cw.isFromCash ? 'cash' : 'wallet'),
      'টাকার পরিমাণ (৳)': Number(cw.amount || 0),
      'কমিশন (৳)': 0,
      'ট্রানজেকশন আইডি ও নোট': joinIdAndNote(cw.transactionId, cw.note),
    }));

  const cashDepositRows: ExportRow[] = cashDeposits
    .filter((cd) => isDateInExportRange(resolveRecordDateStr(cd), mode, fromDate, toDate))
    .map((cd) => ({
      তারিখ: resolveRecordDateStr(cd),
      সময়: formatTimeLabel(cd.timestamp, 'en'),
      'ক্যাটাগরি / ধরন': 'ক্যাশ জমা',
      'কাস্টমার / ব্যক্তির নাম': cd.sourceName || 'মালিক / ক্যাশ জমা',
      'মোবাইল নম্বর': '',
      'মাধ্যম / ওয়ালেট ও নম্বর': 'নগদ ক্যাশ বক্স',
      'এজেন্ট কোম্পানি': '',
      'পেমেন্ট মোড': 'নগদ ক্যাশ',
      'টাকার পরিমাণ (৳)': Number(cd.amount || 0),
      'কমিশন (৳)': 0,
      'ট্রানজেকশন আইডি ও নোট': joinIdAndNote(cd.id, cd.note),
    }));

  const accountRows: ExportRow[] = [
    ...wallets.map((w) => ({
      তারিখ: '',
      সময়: '',
      'ক্যাটাগরি / ধরন': w.isCashWallet ? 'নগদ ক্যাশ ওয়ালেট' : 'মোবাইল ব্যাংকিং ওয়ালেট',
      'কাস্টমার / ব্যক্তির নাম': w.name,
      'মোবাইল নম্বর': w.accountNumber ?? '',
      'মাধ্যম / ওয়ালেট ও নম্বর': buildMediumText(w.name, w.accountNumber),
      'এজেন্ট কোম্পানি': w.agentCompanyName ?? '',
      'পেমেন্ট মোড': w.accountType === 'agent' ? 'এজেন্ট' : w.accountType === 'personal' ? 'পার্সোনাল' : 'ক্যাশ',
      'টাকার পরিমাণ (৳)': Number(w.openingBalance || 0),
      'কমিশন (৳)': Number(w.cashOutCommissionPerThousand ?? w.defaultCommissionRate ?? 0),
      'ট্রানজেকশন আইডি ও নোট': 'প্রারম্ভিক ব্যালেন্স',
    })),
    ...rechargeNumbers.map((rn) => ({
      তারিখ: '',
      সময়: '',
      'ক্যাটাগরি / ধরন': 'রিচার্জ সিম',
      'কাস্টমার / ব্যক্তির নাম': rn.label,
      'মোবাইল নম্বর': rn.phoneNumber ?? '',
      'মাধ্যম / ওয়ালেট ও নম্বর': buildMediumText(rn.label, rn.phoneNumber),
      'এজেন্ট কোম্পানি': RECHARGE_OPERATOR_META[rn.operator]?.label ?? rn.operator,
      'পেমেন্ট মোড': 'ফ্লেক্সিলোড',
      'টাকার পরিমাণ (৳)': Number(rn.openingBalance || 0),
      'কমিশন (৳)': Number(rn.commissionPerThousand ?? rn.commissionRate ?? 0),
      'ট্রানজেকশন আইডি ও নোট': 'প্রারম্ভিক ব্যালেন্স',
    })),
    ...bankAccounts.map((b) => ({
      তারিখ: '',
      সময়: '',
      'ক্যাটাগরি / ধরন': 'ব্যাংক অ্যাকাউন্ট',
      'কাস্টমার / ব্যক্তির নাম': b.accountHolderName || b.bankName,
      'মোবাইল নম্বর': b.accountNumber,
      'মাধ্যম / ওয়ালেট ও নম্বর': buildMediumText(b.bankName, b.accountNumber),
      'এজেন্ট কোম্পানি': b.branchOrRouting ?? '',
      'পেমেন্ট মোড': 'ব্যাংক',
      'টাকার পরিমাণ (৳)': Number(b.openingBalance || 0),
      'কমিশন (৳)': 0,
      'ট্রানজেকশন আইডি ও নোট': 'প্রারম্ভিক ব্যালেন্স',
    })),
  ];

  // Unified chronological list — exclude transaction rows whose exact linked event is in cashDeposits
  const linkedCashDepositTxIds = new Set(
    cashDeposits
      .map((cd) => cd.linkedTransactionId)
      .filter((id): id is string => Boolean(id))
  );
  const unifiedActivityRows: ExportRow[] = [
    ...filteredTxs
      .filter((tx) => !linkedCashDepositTxIds.has(tx.id))
      .map((tx) => txToRow(tx)),
    ...rechargeLoadRows,
    ...dueRows,
    ...dueCollectionRows,
    ...expenseRows,
    ...debtPaymentRows,
    ...cashWithdrawalRows,
    ...cashDepositRows,
  ].sort((a, b) => {
    const dateCmp = b.তারিখ.localeCompare(a.তারিখ);
    if (dateCmp !== 0) return dateCmp;
    return b.সময়.localeCompare(a.সময়);
  });

  const sheets: ExportSheetData[] = [
    { name: 'সকল লেনদেন', rows: unifiedActivityRows },
    { name: 'মোবাইল ও ক্যাশ', rows: mobileCashTxRows },
    { name: 'ব্যাংক লেনদেন', rows: bankTxRows },
    { name: 'রিচার্জ লোড', rows: rechargeLoadRows },
    { name: 'বাকি হিসাব', rows: dueRows },
    { name: 'বাকি আদায়', rows: dueCollectionRows },
    { name: 'দোকানের খরচ', rows: expenseRows },
    { name: 'দেনা পরিশোধ', rows: debtPaymentRows },
    { name: 'ক্যাশ উত্তোলন', rows: cashWithdrawalRows },
    { name: 'ক্যাশ জমা', rows: cashDepositRows },
    ...(mode === 'all'
      ? [{ name: 'ওয়ালেট ও ব্যাংক', rows: accountRows }]
      : []),
  ];

  const csvRows = mode === 'all'
    ? [...unifiedActivityRows, ...accountRows]
    : unifiedActivityRows;

  const csvContent =
    '\uFEFF' +
    [
      UNIFIED_HEADERS,
      ...csvRows.map((row) => UNIFIED_HEADERS.map((h) => row[h])),
    ]
      .map((r) => r.map((cell) => escapeCsvCell(cell)).join(','))
      .join('\n');

  const baseFilename = buildExportBaseFilename(mode, fromDate, toDate);
  const filename = `${baseFilename}.${format}`;

  return {
    filename,
    baseFilename,
    totalRows: mode === 'all' ? unifiedActivityRows.length + accountRows.length : unifiedActivityRows.length,
    activityRows: unifiedActivityRows,
    sheets,
    csvContent,
  };
}

function buildWorksheetWithWidths(rows: ExportRow[]): XLSX.WorkSheet {
  const safeRows = rows.length > 0 ? rows : [
    Object.fromEntries(UNIFIED_HEADERS.map((h) => [h, ''])) as unknown as ExportRow,
  ];
  const ws = XLSX.utils.json_to_sheet(safeRows, { header: UNIFIED_HEADERS as string[] });
  if (rows.length === 0) {
    // Keep only header row when empty
    XLSX.utils.sheet_add_aoa(ws, [UNIFIED_HEADERS as string[]], { origin: 'A1' });
    delete ws['A2'];
  }
  ws['!cols'] = UNIFIED_HEADERS.map((header) => {
    let maxLen = header.length;
    for (const r of rows.slice(0, 200)) {
      const len = String(r[header] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 4, 14), 42) };
  });
  return ws;
}

export function exportAllDataFile(input: AllDataExportInput): {
  count: number;
  filename: string;
  skippedWrite: boolean;
} {
  const payload = buildAllDataExportPayload(input);
  if (payload.totalRows === 0) {
    return {
      count: 0,
      filename: payload.filename,
      skippedWrite: true,
    };
  }

  if (input.format === 'xlsx') {
    const wb = XLSX.utils.book_new();
    for (const sheet of payload.sheets) {
      const ws = buildWorksheetWithWidths(sheet.rows);
      // Sheet names must be <= 31 chars in Excel
      XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
    }
    XLSX.writeFile(wb, payload.filename);
  } else {
    const blob = new Blob([payload.csvContent], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = payload.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return {
    count: payload.totalRows,
    filename: payload.filename,
    skippedWrite: false,
  };
}

export function exportTransactionsToCsv(
  transactions: Transaction[],
  wallets: Wallet[],
  filenamePrefix: string
): void {
  const walletMap = new Map(wallets.map((w) => [w.id, w.name]));
  const headers = [
    'তারিখ',
    'সময়',
    'ধরন',
    'অ্যাকাউন্ট/ওয়ালেট/সিম',
    'পেমেন্ট মাধ্যম',
    'টাকার পরিমাণ (৳)',
    'কমিশন (৳)',
    'কমিশন জমা',
    'বাকি কিনা',
    'ট্রানজেকশন আইডি',
    'মোবাইল নম্বর',
    'গ্রাহকের নাম',
    'নোট',
  ];

  const rows = transactions.map((tx) => [
    resolveRecordDateStr(tx),
    formatTimeLabel(tx.timestamp, 'en'),
    TRANSACTION_TYPE_META[tx.type]?.label ?? tx.type,
    walletMap.get(tx.walletId) ?? tx.walletId,
    tx.paymentMode === 'online' ? 'অনলাইন পেমেন্ট' : tx.paymentMode === 'cash' ? 'ক্যাশ' : '',
    tx.amount,
    tx.commission,
    tx.commissionTo === 'wallet' ? 'ওয়ালেট' : 'নগদ ক্যাশ',
    tx.isDue ? 'হ্যাঁ (বাকি)' : 'না (নগদ)',
    tx.transactionId ?? '',
    tx.customerPhone ?? '',
    tx.customerName ?? '',
    tx.note ?? '',
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filenamePrefix}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportJsonBackup(payload: ShopBackupPayload): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `bismillah-traders-backup-${payload.exportedAt.slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseJsonBackup(rawText: string): ShopBackupPayload {
  const parsed = JSON.parse(rawText) as Partial<ShopBackupPayload>;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.wallets) ||
    !Array.isArray(parsed.transactions)
  ) {
    throw new Error('ব্যাকআপ ফাইলের ফরম্যাট সঠিক নয়।');
  }
  return {
    version: 1,
    exportedAt: parsed.exportedAt ?? new Date().toISOString(),
    shopName: parsed.shopName ?? 'এম.এস বিসমিল্লাহ ট্রেডার্স',
    settings: parsed.settings as ShopSettings,
    wallets: parsed.wallets,
    transactions: parsed.transactions,
    dues: Array.isArray(parsed.dues) ? parsed.dues : [],
    reconciliations:
      parsed.reconciliations && typeof parsed.reconciliations === 'object'
        ? parsed.reconciliations
        : {},
  };
}
