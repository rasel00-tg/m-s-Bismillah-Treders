export type NumeralMode = 'bn' | 'en';

export type WalletProvider =
  | 'bkash'
  | 'nagad'
  | 'rocket'
  | 'upay'
  | 'flexiload'
  | 'cash'
  | 'bank'
  | 'other';

export type WalletAccountType = 'agent' | 'personal' | 'cash' | 'bank' | 'recharge';

export interface Wallet {
  id: string;
  name: string;
  provider: WalletProvider;
  accountType: WalletAccountType;
  accountNumber?: string;
  agentCompanyName?: string;
  openingBalance: number;
  commissionPerThousand?: number; // legacy/fallback Taka per 1,000 BDT
  defaultCommissionRate: number; // legacy/fallback percentage
  cashInCommissionPerThousand?: number; // Agent wallet Cash-In Taka per 1,000 BDT
  cashInCommissionRate?: number; // Agent wallet Cash-In percentage (perThousand / 10)
  cashOutCommissionPerThousand?: number; // Agent wallet Cash-Out Taka per 1,000 BDT
  cashOutCommissionRate?: number; // Agent wallet Cash-Out percentage (perThousand / 10)
  color: string;
  isCashWallet: boolean;
  sortOrder: number;
}

export type TransactionType =
  | 'cash_in'
  | 'cash_out'
  | 'send_money'
  | 'bill_pay'
  | 'recharge'
  | 'b2b_receive'
  | 'b2b_send'
  | 'cash_deposit'
  | 'cash_withdraw'
  | 'due_given'
  | 'due_collected'
  | 'payable_paid'
  | 'expense'
  | 'bank_deposit'
  | 'bank_withdraw'
  | 'bank_transfer'
  | 'bank_receive';

export type CommissionDestination = 'wallet' | 'cash';
export type B2BPaymentMode = 'cash' | 'credit';

export type PaymentSourceKind = 'wallet' | 'recharge_number' | 'bank_account';
export type PaymentMode = 'cash' | 'online';

export interface BankAccount {
  id: string;
  bankName: string;
  accountHolderName?: string;
  accountNumber: string;
  branchOrRouting?: string;
  openingBalance: number;
  color: string;
  sortOrder: number;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  walletId: string;
  walletName?: string;
  walletNumber?: string;
  agentCompanyName?: string;
  bankId?: string;
  bankName?: string;
  accountNumber?: string;
  sourceKind?: PaymentSourceKind;
  paymentMode?: PaymentMode;
  paymentMethod?: string;
  isOnlinePayment?: boolean;
  amount: number;
  commission: number;
  commissionTo: CommissionDestination;
  isDue: boolean;
  b2bPaymentMode: B2BPaymentMode;
  customerPhone?: string;
  customerName?: string;
  transactionId?: string;
  note?: string;
  dateStr: string; // YYYY-MM-DD in local time
  timestamp: number; // epoch ms
  createdAt?: number;
}

export type DueKind = 'receivable' | 'payable';
export type DueStatus = 'open' | 'settled' | 'paid';
export type DueCollectionMethod = 'cash' | 'balance';

export interface DueRecord {
  id: string;
  kind: DueKind;
  personName: string;
  customerName?: string;
  partyName?: string;
  phone?: string;
  customerPhone?: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount?: number;
  isSettled?: boolean;
  status: DueStatus;
  dueType?: string;
  transactionType?: string;
  sourceType?: string;
  walletId?: string;
  simId?: string;
  bankId?: string;
  bankName?: string;
  accountNumber?: string;
  sourceKind?: PaymentSourceKind;
  walletName?: string;
  serviceName?: string;
  walletNumber?: string;
  agentCompanyName?: string;
  paymentMode?: PaymentMode;
  paymentMethod?: string;
  isOnlinePayment?: boolean;
  transactionId?: string;
  note?: string;
  dateStr: string;
  timestamp?: number;
  createdAt?: number;
  settledAt?: number;
  linkedTransactionId?: string;
}

export interface NoteBreakdownItem {
  denomination: number;
  count: number;
  total: number;
  isCustom?: boolean;
}

export interface DueCollectionRecord {
  id: string;
  dueId: string;
  kind: DueKind;
  personName: string;
  customerName?: string;
  partyName?: string;
  phone?: string;
  customerPhone?: string;
  transactionType?: string;
  sourceType?: string;
  amount: number;
  method: DueCollectionMethod;
  paymentMode?: PaymentMode;
  paymentMethod?: string;
  isOnlinePayment?: boolean;
  sourceKind?: PaymentSourceKind;
  targetWalletId: string;
  simId?: string;
  bankId?: string;
  bankName?: string;
  accountNumber?: string;
  targetWalletName: string;
  serviceName?: string;
  targetWalletNumber?: string;
  agentCompanyName?: string;
  transactionId?: string;
  note?: string;
  noteBreakdown?: NoteBreakdownItem[];
  totalSubmitted?: number;
  dueAmount?: number;
  shortOrExcessAmount?: number;
  dateStr: string;
  timestamp: number;
  createdAt?: number;
}

export type RechargeOperator =
  | 'gp'
  | 'robi'
  | 'airtel'
  | 'banglalink'
  | 'teletalk'
  | 'skitto'
  | 'all';

export interface RechargeNumber {
  id: string;
  label: string;
  phoneNumber: string;
  operator: RechargeOperator;
  openingBalance: number;
  commissionPerThousand?: number; // Taka per 1,000 BDT
  commissionRate?: number; // percentage = commissionPerThousand / 10
  color: string;
  sortOrder: number;
}

export interface RechargeLoadRecord {
  id: string;
  rechargeNumberId: string;
  rechargeLabel: string;
  rechargePhone: string;
  operator: RechargeOperator;
  amount: number;
  transactionId?: string;
  note?: string;
  dateStr: string;
  timestamp: number;
}

export interface ExpenseRecord {
  id: string;
  linkedTransactionId?: string;
  expenseTitle?: string;
  category?: string;
  transactionType?: string;
  sourceType?: string;
  amount: number;
  sourceWalletId: string;
  simId?: string;
  bankId?: string;
  bankName?: string;
  accountNumber?: string;
  sourceWalletName: string;
  serviceName?: string;
  sourceWalletNumber?: string;
  agentCompanyName?: string;
  sourceKind?: PaymentSourceKind;
  paymentMode?: PaymentMode;
  paymentMethod?: string;
  isOnlinePayment?: boolean;
  isFromCash: boolean;
  transactionId?: string;
  note?: string;
  dateStr: string;
  timestamp: number;
  createdAt?: number;
}

export interface DebtPaymentRecord {
  id: string;
  linkedTransactionId?: string;
  personName?: string;
  customerName?: string;
  partyName?: string;
  phone?: string;
  customerPhone?: string;
  transactionType?: string;
  sourceType?: string;
  amount: number;
  sourceWalletId: string;
  simId?: string;
  bankId?: string;
  bankName?: string;
  accountNumber?: string;
  sourceWalletName: string;
  serviceName?: string;
  sourceWalletNumber?: string;
  agentCompanyName?: string;
  sourceKind?: PaymentSourceKind;
  paymentMode?: PaymentMode;
  paymentMethod?: string;
  isOnlinePayment?: boolean;
  isFromCash: boolean;
  transactionId?: string;
  note?: string;
  dateStr: string;
  timestamp: number;
  createdAt?: number;
}

export interface CashWithdrawalRecord {
  id: string;
  linkedTransactionId?: string;
  amount: number;
  sourceWalletId: string;
  bankId?: string;
  bankName?: string;
  accountNumber?: string;
  sourceKind?: PaymentSourceKind;
  sourceWalletName: string;
  sourceWalletNumber?: string;
  agentCompanyName?: string;
  paymentMode?: PaymentMode;
  paymentMethod?: string;
  isOnlinePayment?: boolean;
  isFromCash: boolean; // false = wallet -> cash drawer, true = cash owner withdrawal
  transactionId?: string;
  note?: string;
  dateStr: string;
  timestamp: number;
  createdAt?: number;
}

export interface CashDepositRecord {
  id: string;
  linkedTransactionId?: string;
  amount: number;
  sourceName?: string;
  note?: string;
  previousCashBalance: number;
  newCashBalance: number;
  date: string;
  dateStr: string;
  timestamp: number;
  createdAt?: number;
}

export interface InsufficientBalanceInfo {
  sourceName: string;
  currentBalance: number;
  requiredAmount: number;
}

export interface DailyReconciliation {
  dateStr: string;
  physicalCashCounted: number;
  note?: string;
}

export interface ShopSettings {
  shopName: string;
  pinEnabled: boolean;
  pinCode: string; // 4-6 digit PIN stored normalized in EN digits
  counterQuickPinHash?: string; // SHA-256 hash of latest Counter Quick PIN
  numeralMode: NumeralMode;
  initialDueReceivable: number;
  initialPayable: number;
  oneTimeDataResetCompleted?: boolean;
  oneTimeDataResetAt?: number | null;
}

export interface WalletDailyBreakdown {
  wallet: Wallet;
  openingBalance: number;
  cashInTotal: number;
  cashOutTotal: number;
  otherInTotal: number;
  otherOutTotal: number;
  totalAdded: number;
  totalDeducted: number;
  commissionEarnedInWallet: number;
  closingBalance: number;
}

export interface RechargeDailyBreakdown {
  rechargeNumber: RechargeNumber;
  openingBalance: number;
  loadTotal: number;
  rechargeOutTotal: number;
  totalAdded: number;
  totalDeducted: number;
  closingBalance: number;
}

export interface BankDailyBreakdown {
  bankAccount: BankAccount;
  openingBalance: number;
  depositTotal: number;
  withdrawTotal: number;
  closingBalance: number;
}

export interface DailySummary {
  dateStr: string;
  walletBreakdowns: WalletDailyBreakdown[];
  rechargeBreakdowns: RechargeDailyBreakdown[];
  bankBreakdowns: BankDailyBreakdown[];
  cashOpeningBalance: number;
  cashAddedTotal: number;
  cashDeductedTotal: number;
  cashClosingBalance: number;
  totalDigitalOpening: number;
  totalDigitalClosing: number;
  totalRechargeOpening: number;
  totalRechargeClosing: number;
  totalRechargeLoad: number;
  totalBankOpening: number;
  totalBankClosing: number;
  totalBankDeposit: number;
  totalBankWithdraw: number;
  totalBankTransfer: number;
  totalBankReceive: number;
  totalCashIn: number;
  totalCashOut: number;
  totalSendMoney: number;
  totalBillPay: number;
  totalRecharge: number;
  totalB2BReceive: number;
  totalB2BSend: number;
  totalCashDeposit: number;
  totalNewDueGiven: number;
  totalDueCollectedCash: number;
  totalDueCollectedOnline: number;
  totalDueCollected: number;
  totalDebtPaid: number;
  totalCashWithdrawOwner: number;
  totalWalletToCashTransfer: number;
  totalCashWithdraw: number;
  totalTransactionCount: number;
  totalCommission: number;
  totalExpenses: number;
  netProfit: number;
  totalReceivableEnd: number;
  totalPayableEnd: number;
  openingCapital: number;
  expectedCapital: number;
  actualCapital: number;
  capitalDifference: number; // actualCapital - expectedCapital (0 means matched)
}

export type AppTab =
  | 'dashboard'
  | 'summary'
  | 'history'
  | 'dues'
  | 'cash_deposit'
  | 'settings';
