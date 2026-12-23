import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '../firebase.js';
import {
  hashPinSha256,
  normalizeMobileNumber,
  normalizePinDigits,
  resolveLoginEmail,
  type AdminOwnerRecord,
} from '../utils/adminAuth';
import {
  decryptOwnerPinFromVault,
  encryptOwnerPinForVault,
  syncBiometricCredentialsIfEnabled,
} from '../utils/biometricAuth';
import type {
  BankAccount,
  CashDepositRecord,
  CashWithdrawalRecord,
  DailyReconciliation,
  DailySummary,
  DebtPaymentRecord,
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
  SHOP_BRAND_NAME,
} from '../utils/defaults';
import { getTodayDateStr, toEnglishDigits } from '../utils/format';
import {
  computeDailySummary,
  computeLiveBalances,
  getCommissionPerThousand,
  getDueRemainingAmount,
  getDueTypeBadgeLabel,
  isCashPaymentSource,
  isCashWalletEntity,
  perThousandToRate,
  resolveWalletAgentCompanyName,
} from '../utils/ledger';

export type SyncStatus = 'synced' | 'syncing' | 'offline';

export interface CloudLedgerSnapshot {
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
  settings: ShopSettings | null;
  hasWalletsCollectionData: boolean;
}

export function mapAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  if (
    code.includes('api-key-not-valid') ||
    code === 'auth/invalid-api-key'
  ) {
    return 'Firebase প্রজেক্টের Web API Key সঠিক নয় বা সীমাবদ্ধ। Firebase Console → Project Settings থেকে সঠিক apiKey যাচাই করুন।';
  }
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'জিমেইল/নম্বর অথবা ৮ ডিজিটের পিন সঠিক নয়।';
    case 'auth/invalid-email':
      return 'সঠিক জিমেইল (ইমেইল) ঠিকানা লিখুন।';
    case 'auth/email-already-in-use':
      return 'এই জিমেইল দিয়ে আগেই অ্যাডমিন অ্যাকাউন্ট তৈরি করা আছে।';
    case 'auth/weak-password':
      return 'পিন কমপক্ষে ৮ ডিজিটের হতে হবে।';
    case 'auth/operation-not-allowed':
      return 'Firebase Console থেকে Email/Password লগইন চালু (Enable) করুন।';
    case 'auth/network-request-failed':
      return 'ইন্টারনেট সংযোগ পাওয়া যায়নি। নেটওয়ার্ক চেক করুন।';
    case 'auth/too-many-requests':
      return 'অনেকবার ভুল চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।';
    case 'auth/requires-recent-login':
      return 'নিরাপত্তার স্বার্থে দয়া করে আবার লগইন করে চেষ্টা করুন।';
    default:
      return error instanceof Error ? error.message : 'লগইন সম্পন্ন করা যায়নি।';
  }
}

function parseFirestoreTimestampMs(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  if (typeof raw === 'object') {
    const obj = raw as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      const ms = obj.seconds * 1000 + Math.floor((obj.nanoseconds ?? 0) / 1e6);
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
  }
  return null;
}

export async function fetchAdminOwnerStatus(): Promise<AdminOwnerRecord | null> {
  const snap = await getDoc(doc(db, 'admin', 'owner'));
  if (!snap.exists()) {
    return null;
  }
  const data = snap.data();
  if (!data || !data.uid || !data.email) {
    return null;
  }
  const pinUpdatedAt =
    parseFirestoreTimestampMs(data.pinUpdatedAt) ??
    parseFirestoreTimestampMs(data.pinUpdatedAtMs);
  const setupCreatedAt = parseFirestoreTimestampMs(data.createdAt);
  const biometricUpdatedAt =
    parseFirestoreTimestampMs(data.biometricUpdatedAt) ??
    parseFirestoreTimestampMs(data.biometricUpdatedAtMs);
  return {
    uid: String(data.uid),
    email: String(data.email).trim().toLowerCase(),
    phone: normalizeMobileNumber(String(data.phone ?? '')),
    pinHash: String(data.pinHash ?? ''),
    role: 'super_admin',
    shopName: String(data.shopName ?? SHOP_BRAND_NAME),
    isSetupComplete: Boolean(data.isSetupComplete ?? true),
    pinUpdatedAt,
    setupCreatedAt,
    biometricEnabled: Boolean(data.biometricEnabled ?? false),
    biometricUpdatedAt,
  };
}

/**
 * Stores the admin's AES-GCM encrypted 8-digit PIN in the strictly owner-only
 * Firestore document `admin_private/credentials` (never exposed on unauthenticated `admin/owner` reads).
 */
export async function saveEncryptedAdminPin(uid: string, pin: string): Promise<void> {
  const cleanPin = normalizePinDigits(pin);
  if (!/^[0-9]{8}$/.test(cleanPin)) return;
  const encryptedPin = await encryptOwnerPinForVault(uid, cleanPin);
  await setDoc(
    doc(db, 'admin_private', 'credentials'),
    {
      encryptedPin,
      updatedAt: serverTimestamp(),
      updatedAtMs: Date.now(),
    },
    { merge: true }
  );
}

export async function fetchDecryptedAdminPin(uid: string): Promise<string | null> {
  try {
    const snap = await getDoc(doc(db, 'admin_private', 'credentials'));
    if (!snap.exists()) return null;
    const encryptedPin = snap.data()?.encryptedPin;
    if (typeof encryptedPin !== 'string' || !encryptedPin) return null;
    return await decryptOwnerPinFromVault(uid, encryptedPin);
  } catch {
    return null;
  }
}

export async function updateAdminBiometricStatus(enabled: boolean): Promise<{
  biometricEnabled: boolean;
  biometricUpdatedAt: number;
}> {
  const biometricUpdatedAt = Date.now();
  await updateDoc(doc(db, 'admin', 'owner'), {
    biometricEnabled: enabled,
    biometricUpdatedAt: serverTimestamp(),
    biometricUpdatedAtMs: biometricUpdatedAt,
    updatedAt: serverTimestamp(),
  });
  return { biometricEnabled: enabled, biometricUpdatedAt };
}

export async function verifyAdminCurrentPin(user: User, pin: string): Promise<string> {
  if (!user.email) {
    throw new Error('অ্যাডমিন জিমেইল পাওয়া যায়নি।');
  }
  const cleanPin = normalizePinDigits(pin);
  if (!/^[0-9]{8}$/.test(cleanPin)) {
    throw new Error('ঠিক ৮ ডিজিটের পিন (0-9) দিন।');
  }
  const credential = EmailAuthProvider.credential(user.email, cleanPin);
  await reauthenticateWithCredential(user, credential);
  try {
    await saveEncryptedAdminPin(user.uid, cleanPin);
  } catch {
    // Non-fatal if secondary sync fails temporarily.
  }
  return cleanPin;
}

export async function completeOneTimeAdminSetup(params: {
  email: string;
  phone: string;
  pin: string;
}): Promise<AdminOwnerRecord> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanPhone = normalizeMobileNumber(params.phone);

  // Double-check before creating user
  const existing = await getDoc(doc(db, 'admin', 'owner'));
  if (existing.exists()) {
    throw new Error('প্রাথমিক অ্যাডমিন সেটআপ ইতিমধ্যেই সম্পন্ন হয়েছে। লগইন করুন।');
  }

  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.pin);
  const pinHash = await hashPinSha256(params.pin);

  const ownerDoc: AdminOwnerRecord = {
    uid: cred.user.uid,
    email: cleanEmail,
    phone: cleanPhone,
    pinHash,
    role: 'super_admin',
    shopName: SHOP_BRAND_NAME,
    isSetupComplete: true,
    biometricEnabled: false,
  };

  await setDoc(doc(db, 'admin', 'owner'), {
    ...ownerDoc,
    createdAt: serverTimestamp(),
  });

  try {
    await saveEncryptedAdminPin(cred.user.uid, params.pin);
  } catch {
    // Keep setup successful even if vault sync fails temporarily.
  }

  return ownerDoc;
}

export async function loginAdminWithIdentifier(params: {
  identifier: string;
  pin: string;
  owner: AdminOwnerRecord;
}): Promise<User> {
  let latestOwner = params.owner;
  try {
    const fresh = await fetchAdminOwnerStatus();
    if (fresh) {
      latestOwner = fresh;
    }
  } catch {
    // Fall back to cached owner prop if Firestore read fails temporarily.
  }

  const matchedEmail = resolveLoginEmail(params.identifier, latestOwner);
  if (!matchedEmail) {
    throw new Error('জিমেইল/নম্বর অথবা ৮ ডিজিটের পিন সঠিক নয়।');
  }
  const normalizedPin = normalizePinDigits(params.pin);
  const cred = await signInWithEmailAndPassword(auth, matchedEmail, normalizedPin);

  try {
    await saveEncryptedAdminPin(cred.user.uid, normalizedPin);
  } catch {
    // Non-fatal
  }
  try {
    await syncBiometricCredentialsIfEnabled({
      uid: cred.user.uid,
      email: matchedEmail,
      phone: latestOwner.phone,
      pin: normalizedPin,
    });
  } catch {
    // Non-fatal
  }

  return cred.user;
}

export async function sendAdminPinReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function updateAdminCredentials(params: {
  user: User;
  currentPin: string;
  newPhone: string;
  newPin?: string;
}): Promise<{ phone: string; pinHash?: string; pinUpdatedAt?: number; activePin: string }> {
  const { user, currentPin, newPhone, newPin } = params;
  if (!user.email) {
    throw new Error('অ্যাডমিন জিমেইল পাওয়া যায়নি।');
  }

  const cleanCurrentPin = normalizePinDigits(currentPin);
  const credential = EmailAuthProvider.credential(user.email, cleanCurrentPin);
  await reauthenticateWithCredential(user, credential);

  const cleanPhone = normalizeMobileNumber(newPhone);
  const cleanNewPin = newPin ? normalizePinDigits(newPin) : '';
  let pinHash: string | undefined;
  let pinUpdatedAt: number | undefined;

  if (cleanNewPin) {
    await updatePassword(user, cleanNewPin);
    pinHash = await hashPinSha256(cleanNewPin);
    pinUpdatedAt = Date.now();
  }

  await updateDoc(doc(db, 'admin', 'owner'), {
    phone: cleanPhone,
    ...(pinHash
      ? {
          pinHash,
          pinUpdatedAt: serverTimestamp(),
          pinUpdatedAtMs: pinUpdatedAt,
        }
      : {}),
    updatedAt: serverTimestamp(),
  });

  const activePin = cleanNewPin || cleanCurrentPin;
  try {
    await saveEncryptedAdminPin(user.uid, activePin);
  } catch {
    // Non-fatal
  }
  try {
    await syncBiometricCredentialsIfEnabled({
      uid: user.uid,
      email: user.email,
      phone: cleanPhone,
      pin: activePin,
    });
  } catch {
    // Non-fatal
  }

  return {
    phone: cleanPhone,
    activePin,
    ...(pinHash ? { pinHash, pinUpdatedAt } : {}),
  };
}

export async function signInAdmin(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function registerAdmin(email: string, password: string): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signOutAdmin(): Promise<void> {
  await signOut(auth);
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function buildDailySummaryDocPayload(
  summary: DailySummary,
  uid: string,
  reconciliation?: DailyReconciliation
) {
  const openingBalances: Record<string, number> = {};
  const closingBalances: Record<string, number> = {};
  for (const bd of summary.walletBreakdowns) {
    openingBalances[bd.wallet.id] = bd.openingBalance;
    closingBalances[bd.wallet.id] = bd.closingBalance;
  }

  const bankOpenings: Record<string, number> = {};
  const bankClosings: Record<string, number> = {};
  for (const bbd of summary.bankBreakdowns) {
    bankOpenings[bbd.bankAccount.id] = bbd.openingBalance;
    bankClosings[bbd.bankAccount.id] = bbd.closingBalance;
  }

  return {
    dateStr: summary.dateStr,
    ownerUid: uid,
    openingBalances,
    closingBalances,
    bankOpenings,
    bankClosings,
    cashOpeningBalance: summary.cashOpeningBalance,
    cashClosingBalance: summary.cashClosingBalance,
    totalDigitalOpening: summary.totalDigitalOpening,
    totalDigitalClosing: summary.totalDigitalClosing,
    totalRechargeOpening: summary.totalRechargeOpening,
    totalRechargeClosing: summary.totalRechargeClosing,
    totalBankOpening: summary.totalBankOpening,
    totalBankClosing: summary.totalBankClosing,
    totalBankDeposit: summary.totalBankDeposit,
    totalBankWithdraw: summary.totalBankWithdraw,
    totalBankTransfer: summary.totalBankTransfer,
    totalBankReceive: summary.totalBankReceive,
    totalRechargeLoad: summary.totalRechargeLoad,
    totalCashIn: summary.totalCashIn,
    totalCashOut: summary.totalCashOut,
    totalSendMoney: summary.totalSendMoney,
    totalBillPay: summary.totalBillPay,
    totalRecharge: summary.totalRecharge,
    totalB2BReceive: summary.totalB2BReceive,
    totalB2BSend: summary.totalB2BSend,
    totalTransactionCount: summary.totalTransactionCount,
    totalCommission: summary.totalCommission,
    totalExpenses: summary.totalExpenses,
    netProfit: summary.netProfit,
    totalReceivableEnd: summary.totalReceivableEnd,
    totalPayableEnd: summary.totalPayableEnd,
    openingCapital: summary.openingCapital,
    expectedCapital: summary.expectedCapital,
    actualCapital: summary.actualCapital,
    capitalDifference: summary.capitalDifference,
    ...(reconciliation !== undefined
      ? {
          physicalCashCounted: reconciliation.physicalCashCounted,
          ...(reconciliation.note ? { note: reconciliation.note } : {}),
        }
      : {}),
    updatedAt: serverTimestamp(),
  };
}

function buildWalletDocPayload(wallet: Wallet, currentBalance: number, uid: string) {
  const isAgent = !wallet.isCashWallet && wallet.accountType === 'agent';
  const fallbackPerThousand = isAgent ? getCommissionPerThousand(wallet) : 0;

  const cashInPerThousand = isAgent
    ? typeof wallet.cashInCommissionPerThousand === 'number' &&
      Number.isFinite(wallet.cashInCommissionPerThousand)
      ? Math.max(0, wallet.cashInCommissionPerThousand)
      : fallbackPerThousand
    : 0;
  const cashOutPerThousand = isAgent
    ? typeof wallet.cashOutCommissionPerThousand === 'number' &&
      Number.isFinite(wallet.cashOutCommissionPerThousand)
      ? Math.max(0, wallet.cashOutCommissionPerThousand)
      : fallbackPerThousand
    : 0;

  const cashInRate = perThousandToRate(cashInPerThousand);
  const cashOutRate = perThousandToRate(cashOutPerThousand);

  return {
    id: sanitizeId(wallet.id),
    ownerUid: uid,
    name: String(wallet.name ?? '').trim(),
    provider: wallet.provider,
    accountType: wallet.accountType,
    accountNumber: String(wallet.accountNumber ?? '').trim(),
    agentCompanyName: isAgent
      ? wallet.agentCompanyName?.trim() || resolveWalletAgentCompanyName(wallet)
      : '',
    openingBalance: Number.isFinite(Number(wallet.openingBalance))
      ? Number(wallet.openingBalance)
      : 0,
    currentBalance: Number.isFinite(Number(currentBalance))
      ? Number(currentBalance)
      : 0,
    cashInCommissionPerThousand: cashInPerThousand,
    cashInCommissionRate: cashInRate,
    cashOutCommissionPerThousand: cashOutPerThousand,
    cashOutCommissionRate: cashOutRate,
    commissionPerThousand: cashInPerThousand,
    commissionRate: cashInRate,
    defaultCommissionRate: cashInRate,
    color: String(wallet.color ?? '#059669'),
    isCashWallet: Boolean(wallet.isCashWallet),
    sortOrder: Number.isFinite(Number(wallet.sortOrder))
      ? Number(wallet.sortOrder)
      : 0,
    updatedAt: serverTimestamp(),
  };
}

function buildRechargeNumberDocPayload(
  rn: RechargeNumber,
  currentBalance: number,
  uid: string
) {
  const perThousand = getCommissionPerThousand(rn);
  const rate = perThousandToRate(perThousand);
  return {
    id: sanitizeId(rn.id),
    ownerUid: uid,
    label: String(rn.label ?? '').trim(),
    phoneNumber: String(rn.phoneNumber ?? '').trim(),
    operator: rn.operator ?? 'all',
    openingBalance: Number.isFinite(Number(rn.openingBalance))
      ? Number(rn.openingBalance)
      : 0,
    currentBalance: Number.isFinite(Number(currentBalance))
      ? Number(currentBalance)
      : 0,
    commissionPerThousand: perThousand,
    commissionRate: rate,
    color: String(rn.color ?? '#0284C7'),
    sortOrder: Number.isFinite(Number(rn.sortOrder)) ? Number(rn.sortOrder) : 0,
    updatedAt: serverTimestamp(),
  };
}

function buildBankAccountDocPayload(
  bank: BankAccount,
  currentBalance: number,
  uid: string
) {
  return {
    id: sanitizeId(bank.id),
    ownerUid: uid,
    bankName: String(bank.bankName ?? '').trim(),
    accountHolderName: String(bank.accountHolderName ?? '').trim(),
    accountNumber: String(bank.accountNumber ?? '').trim(),
    branchOrRouting: String(bank.branchOrRouting ?? '').trim(),
    openingBalance: Number.isFinite(Number(bank.openingBalance))
      ? Number(bank.openingBalance)
      : 0,
    currentBalance: Number.isFinite(Number(currentBalance))
      ? Number(currentBalance)
      : 0,
    color: String(bank.color ?? '#0F766E'),
    sortOrder: Number.isFinite(Number(bank.sortOrder))
      ? Number(bank.sortOrder)
      : 0,
    updatedAt: serverTimestamp(),
  };
}

function isBankTxType(type: Transaction['type']): boolean {
  return (
    type === 'bank_deposit' ||
    type === 'bank_withdraw' ||
    type === 'bank_transfer' ||
    type === 'bank_receive'
  );
}

function normalizeSourceKind(raw: unknown, hasSimId: boolean, isBank: boolean): PaymentSourceKind {
  if (isBank || raw === 'bank_account') return 'bank_account';
  if (raw === 'recharge_number' || hasSimId) return 'recharge_number';
  return 'wallet';
}

function buildTransactionDocPayload(tx: Transaction, uid: string) {
  const isBankSource = tx.sourceKind === 'bank_account' || isBankTxType(tx.type) || Boolean(tx.bankId);
  const isRechargeSource = !isBankSource && tx.sourceKind === 'recharge_number';
  const sourceKind: PaymentSourceKind = isBankSource
    ? 'bank_account'
    : isRechargeSource
    ? 'recharge_number'
    : 'wallet';
  const isCash = isBankSource
    ? false
    : isCashPaymentSource({
        walletId: tx.walletId,
        walletName: tx.walletName,
        sourceKind,
        paymentMode: tx.paymentMode,
        paymentMethod: tx.paymentMethod,
        isOnlinePayment: tx.isOnlinePayment,
      });
  const paymentMode = isCash ? 'cash' : 'online';
  const paymentMethod = isCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট';
  const effectiveBankId = isBankSource ? sanitizeId(tx.bankId || tx.walletId) : '';
  return {
    id: sanitizeId(tx.id),
    ownerUid: uid,
    type: tx.type,
    walletId: sanitizeId(tx.walletId),
    walletName: tx.walletName ? String(tx.walletName).trim() : '',
    walletNumber: tx.walletNumber ? String(tx.walletNumber).trim() : '',
    bankId: effectiveBankId,
    bankName: isBankSource ? String(tx.bankName || tx.walletName || '').trim() : '',
    accountNumber: isBankSource
      ? String(tx.accountNumber || tx.walletNumber || '').trim()
      : '',
    agentCompanyName: tx.agentCompanyName ? String(tx.agentCompanyName).trim() : '',
    sourceKind,
    paymentMode,
    paymentMethod,
    isOnlinePayment: !isCash,
    amount: Number(tx.amount),
    commission: Number(tx.commission || 0),
    commissionTo: tx.commissionTo,
    isDue: Boolean(tx.isDue),
    b2bPaymentMode: tx.b2bPaymentMode,
    customerPhone: tx.customerPhone ?? '',
    customerName: tx.customerName ?? '',
    transactionId: tx.transactionId ? String(tx.transactionId).trim() : '',
    note: tx.note ?? '',
    dateStr: tx.dateStr,
    timestamp: Number(tx.timestamp),
    createdAt: Number(tx.createdAt ?? tx.timestamp),
    updatedAt: serverTimestamp(),
  };
}

function pickFirstString(...values: unknown[]): string {
  for (const val of values) {
    if (val === null || val === undefined) continue;
    const str = String(val).trim();
    if (str && str !== 'undefined' && str !== 'null') {
      return str;
    }
  }
  return '';
}

function buildDueDocPayload(due: DueRecord, uid: string) {
  const personName = pickFirstString(due.personName, due.customerName, due.partyName);
  const phone = pickFirstString(due.phone, due.customerPhone);
  const typeCode = pickFirstString(due.transactionType, due.dueType);
  const sourceTypeLabel = pickFirstString(
    due.sourceType,
    getDueTypeBadgeLabel(typeCode, due.kind)
  );
  const walletId = pickFirstString(due.bankId, due.walletId, due.simId);
  const isBankSource = due.sourceKind === 'bank_account' || Boolean(due.bankId);
  const isRechargeSource = !isBankSource && (due.sourceKind === 'recharge_number' || Boolean(due.simId));
  const sourceKind: PaymentSourceKind | '' = isBankSource
    ? 'bank_account'
    : isRechargeSource
    ? 'recharge_number'
    : walletId
    ? 'wallet'
    : '';
  const walletName = pickFirstString(due.bankName, due.walletName, due.serviceName);
  const hasSourceInfo = Boolean(
    walletId || walletName || due.paymentMode || due.paymentMethod || due.isOnlinePayment !== undefined
  );
  const isCash = isBankSource
    ? false
    : isCashPaymentSource({
        walletId,
        walletName,
        sourceKind: isRechargeSource ? 'recharge_number' : 'wallet',
        paymentMode: due.paymentMode,
        paymentMethod: due.paymentMethod,
        isOnlinePayment: due.isOnlinePayment,
      });
  const paymentMode = hasSourceInfo ? (isCash ? 'cash' : 'online') : '';
  const paymentMethod = hasSourceInfo
    ? isCash
      ? 'নগদ ক্যাশ'
      : 'অনলাইন পেমেন্ট'
    : '';
  const timestampNum = Number(due.timestamp);
  const hasTimestamp = Number.isFinite(timestampNum) && timestampNum > 0;
  const createdAtNum = Number(due.createdAt ?? due.timestamp);
  const hasCreatedAt = Number.isFinite(createdAtNum) && createdAtNum > 0;
  const totalAmount = Number(due.totalAmount);
  const paidAmount = Number(due.paidAmount);
  const remainingAmount = getDueRemainingAmount({
    ...due,
    totalAmount,
    paidAmount,
  });
  const isSettled =
    due.status === 'paid' ||
    due.status === 'settled' ||
    due.isSettled === true ||
    remainingAmount <= 0;
  const status = isSettled ? 'paid' : 'open';
  const settledAtNum = Number(due.settledAt);
  const hasSettledAt = isSettled && Number.isFinite(settledAtNum) && settledAtNum > 0;

  return {
    id: sanitizeId(due.id),
    ownerUid: uid,
    kind: due.kind,
    personName,
    customerName: personName,
    partyName: personName,
    phone,
    customerPhone: phone,
    totalAmount,
    paidAmount,
    remainingAmount: isSettled ? 0 : remainingAmount,
    isSettled,
    status,
    dueType: typeCode,
    transactionType: typeCode,
    sourceType: sourceTypeLabel,
    walletId: walletId ? sanitizeId(walletId) : '',
    simId: isRechargeSource && walletId ? sanitizeId(walletId) : '',
    bankId: isBankSource && walletId ? sanitizeId(walletId) : '',
    bankName: isBankSource ? pickFirstString(due.bankName, walletName) : '',
    accountNumber: isBankSource ? pickFirstString(due.accountNumber, due.walletNumber) : '',
    sourceKind,
    walletName: isCash && hasSourceInfo ? 'নগদ ক্যাশ' : walletName,
    serviceName: isCash && hasSourceInfo ? 'নগদ ক্যাশ' : walletName,
    walletNumber: isCash ? '' : pickFirstString(due.accountNumber, due.walletNumber),
    agentCompanyName: isCash ? '' : pickFirstString(due.agentCompanyName),
    paymentMode,
    paymentMethod,
    ...(hasSourceInfo ? { isOnlinePayment: !isCash } : {}),
    transactionId: pickFirstString(due.transactionId),
    note: pickFirstString(due.note),
    dateStr: due.dateStr,
    ...(hasTimestamp ? { timestamp: timestampNum } : {}),
    ...(hasCreatedAt ? { createdAt: createdAtNum } : {}),
    ...(hasSettledAt ? { settledAt: settledAtNum } : {}),
    linkedTransactionId: pickFirstString(due.linkedTransactionId),
    updatedAt: serverTimestamp(),
  };
}

function buildDueCollectionPayload(col: DueCollectionRecord, uid: string) {
  const personName = pickFirstString(col.personName, col.customerName, col.partyName);
  const phone = pickFirstString(col.phone, col.customerPhone);
  const isBankSource = col.sourceKind === 'bank_account' || Boolean(col.bankId);
  const isRechargeSource = !isBankSource && (col.sourceKind === 'recharge_number' || Boolean(col.simId));
  const sourceKind: PaymentSourceKind = isBankSource
    ? 'bank_account'
    : isRechargeSource
    ? 'recharge_number'
    : 'wallet';
  const targetWalletId = pickFirstString(col.bankId, col.targetWalletId, col.simId);
  const rawWalletName = pickFirstString(col.bankName, col.targetWalletName, col.serviceName);
  const isCash = isBankSource
    ? false
    : isCashPaymentSource({
        walletId: targetWalletId,
        walletName: rawWalletName,
        sourceKind,
        method: col.method,
        paymentMode: col.paymentMode,
        paymentMethod: col.paymentMethod,
        isOnlinePayment: col.isOnlinePayment,
      });
  const paymentMode = isCash ? 'cash' : 'online';
  const paymentMethod = isCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট';
  const targetWalletName = isCash ? 'নগদ ক্যাশ' : rawWalletName;
  const transactionType =
    pickFirstString(col.transactionType) ||
    (col.kind === 'payable' ? 'payable_paid' : 'due_collected');
  const sourceType =
    pickFirstString(col.sourceType) ||
    (col.kind === 'payable' ? 'দেনা পরিশোধ' : 'বাকি আদায়');

  return {
    id: sanitizeId(col.id),
    ownerUid: uid,
    dueId: sanitizeId(col.dueId),
    kind: col.kind,
    personName,
    customerName: personName,
    partyName: personName,
    phone,
    customerPhone: phone,
    transactionType,
    sourceType,
    amount: Number(col.amount),
    method: isCash ? 'cash' : 'balance',
    paymentMode,
    paymentMethod,
    isOnlinePayment: !isCash,
    sourceKind,
    targetWalletId: targetWalletId ? sanitizeId(targetWalletId) : '',
    simId: isRechargeSource && targetWalletId ? sanitizeId(targetWalletId) : '',
    bankId: isBankSource && targetWalletId ? sanitizeId(targetWalletId) : '',
    bankName: isBankSource ? pickFirstString(col.bankName, targetWalletName) : '',
    accountNumber: isBankSource ? pickFirstString(col.accountNumber, col.targetWalletNumber) : '',
    targetWalletName,
    serviceName: targetWalletName,
    targetWalletNumber: isCash ? '' : pickFirstString(col.accountNumber, col.targetWalletNumber),
    agentCompanyName: isCash ? '' : pickFirstString(col.agentCompanyName),
    transactionId: pickFirstString(col.transactionId),
    note: pickFirstString(col.note),
    noteBreakdown: Array.isArray(col.noteBreakdown)
      ? col.noteBreakdown.map((item) => ({
          denomination: Number(item.denomination),
          count: Number(item.count),
          total: Number(item.total),
          ...(item.isCustom ? { isCustom: true } : {}),
        }))
      : [],
    ...(typeof col.totalSubmitted === 'number' && Number.isFinite(col.totalSubmitted)
      ? { totalSubmitted: col.totalSubmitted }
      : {}),
    ...(typeof col.dueAmount === 'number' && Number.isFinite(col.dueAmount)
      ? { dueAmount: col.dueAmount }
      : {}),
    ...(typeof col.shortOrExcessAmount === 'number' &&
    Number.isFinite(col.shortOrExcessAmount)
      ? { shortOrExcessAmount: col.shortOrExcessAmount }
      : {}),
    dateStr: col.dateStr,
    timestamp: Number(col.timestamp),
    createdAt: Number(col.createdAt ?? col.timestamp),
    updatedAt: serverTimestamp(),
  };
}

function buildCashDepositPayload(dep: CashDepositRecord, uid: string) {
  return {
    id: sanitizeId(dep.id),
    ownerUid: uid,
    linkedTransactionId: pickFirstString(dep.linkedTransactionId),
    amount: Number(dep.amount),
    sourceName: pickFirstString(dep.sourceName),
    note: pickFirstString(dep.note),
    previousCashBalance: Number(dep.previousCashBalance),
    newCashBalance: Number(dep.newCashBalance),
    date: dep.date || dep.dateStr,
    dateStr: dep.dateStr,
    timestamp: Number(dep.timestamp),
    createdAt: Number(dep.createdAt ?? dep.timestamp),
    updatedAt: serverTimestamp(),
  };
}

function buildRechargeLoadPayload(load: RechargeLoadRecord, uid: string) {
  return {
    id: sanitizeId(load.id),
    ownerUid: uid,
    rechargeNumberId: sanitizeId(load.rechargeNumberId),
    rechargeLabel: load.rechargeLabel,
    rechargePhone: load.rechargePhone,
    operator: load.operator,
    amount: Number(load.amount),
    transactionId: load.transactionId ? String(load.transactionId).trim() : '',
    note: load.note ?? '',
    dateStr: load.dateStr,
    timestamp: Number(load.timestamp),
    updatedAt: serverTimestamp(),
  };
}

function writeMirroredCategoryDoc(
  batch: ReturnType<typeof writeBatch>,
  tx: Transaction,
  wallets: Wallet[],
  rechargeNumbers: RechargeNumber[],
  bankAccounts: BankAccount[],
  uid: string,
  isNew: boolean
) {
  const tid = sanitizeId(tx.id);
  const isBankSource =
    tx.sourceKind === 'bank_account' || isBankTxType(tx.type) || Boolean(tx.bankId);
  const isRechargeSource = !isBankSource && tx.sourceKind === 'recharge_number';
  const bank = isBankSource
    ? bankAccounts.find((item) => item.id === (tx.bankId || tx.walletId))
    : undefined;
  const rn = isRechargeSource
    ? rechargeNumbers.find((item) => item.id === tx.walletId)
    : undefined;
  const w = !isBankSource && !isRechargeSource
    ? wallets.find((item) => item.id === tx.walletId)
    : undefined;
  const rawWalletName =
    (isBankSource
      ? tx.bankName?.trim() || bank?.bankName || tx.walletName?.trim()
      : tx.walletName?.trim() || rn?.label || w?.name) || tx.walletId;
  const sourceKind: PaymentSourceKind = isBankSource
    ? 'bank_account'
    : isRechargeSource
    ? 'recharge_number'
    : 'wallet';
  const isFromCash = isBankSource
    ? false
    : isCashPaymentSource({
        wallet: w,
        walletId: tx.walletId,
        walletName: rawWalletName,
        sourceKind,
        paymentMode: tx.paymentMode,
        paymentMethod: tx.paymentMethod,
        isOnlinePayment: tx.isOnlinePayment,
        rechargeNumber: rn,
      });
  const sourceWalletName = isFromCash ? 'নগদ ক্যাশ' : rawWalletName;
  const sourceWalletNumber = isFromCash
    ? ''
    : (isBankSource
        ? tx.accountNumber?.trim() || bank?.accountNumber || tx.walletNumber?.trim()
        : tx.walletNumber?.trim() || rn?.phoneNumber || w?.accountNumber) || '';
  const agentCompanyName = isFromCash
    ? ''
    : tx.agentCompanyName?.trim() ||
      (isRechargeSource || isBankSource ? '' : resolveWalletAgentCompanyName(w));
  const paymentMode = isFromCash ? 'cash' : 'online';
  const paymentMethod = isFromCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট';
  const isOnlinePayment = !isFromCash;
  const transactionId = tx.transactionId ? String(tx.transactionId).trim() : '';
  const simId = isRechargeSource ? sanitizeId(tx.walletId) : '';
  const bankId = isBankSource ? sanitizeId(tx.bankId || tx.walletId) : '';
  const bankName = isBankSource ? sourceWalletName : '';
  const accountNumber = isBankSource ? sourceWalletNumber : '';
  const partyName = pickFirstString(tx.customerName);
  const partyPhone = pickFirstString(tx.customerPhone);
  const cleanedNote = pickFirstString(tx.note);

  if (isBankSource) {
    batch.set(
      doc(db, 'bank_transactions', tid),
      {
        id: tid,
        ownerUid: uid,
        linkedTransactionId: tid,
        type: tx.type,
        bankId,
        bankName,
        accountNumber,
        amount: Number(tx.amount),
        isDue: Boolean(tx.isDue),
        paymentMode,
        paymentMethod,
        isOnlinePayment: true,
        customerName: partyName,
        customerPhone: partyPhone,
        transactionId,
        note: cleanedNote,
        dateStr: tx.dateStr,
        timestamp: Number(tx.timestamp),
        ...(isNew ? { createdAt: Number(tx.createdAt ?? tx.timestamp) } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  if (tx.type === 'expense') {
    batch.set(
      doc(db, 'expenses', `exp-${tid}`),
      {
        id: `exp-${tid}`,
        ownerUid: uid,
        linkedTransactionId: tid,
        transactionType: 'expense',
        sourceType: 'দোকানের খরচ',
        expenseTitle: cleanedNote || 'দোকানের খরচ',
        category: 'দোকানের খরচ',
        amount: Number(tx.amount),
        sourceWalletId: sanitizeId(tx.walletId),
        simId,
        bankId,
        bankName,
        accountNumber,
        sourceWalletName,
        serviceName: sourceWalletName,
        sourceWalletNumber,
        agentCompanyName,
        sourceKind,
        paymentMode,
        paymentMethod,
        isOnlinePayment,
        isFromCash,
        transactionId,
        note: cleanedNote,
        dateStr: tx.dateStr,
        timestamp: Number(tx.timestamp),
        ...(isNew ? { createdAt: Number(tx.createdAt ?? tx.timestamp) } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } else if (tx.type === 'payable_paid') {
    batch.set(
      doc(db, 'debt_payments', `dp-${tid}`),
      {
        id: `dp-${tid}`,
        ownerUid: uid,
        linkedTransactionId: tid,
        transactionType: 'payable_paid',
        sourceType: 'দেনা পরিশোধ',
        personName: partyName,
        customerName: partyName,
        partyName,
        phone: partyPhone,
        customerPhone: partyPhone,
        amount: Number(tx.amount),
        sourceWalletId: sanitizeId(tx.walletId),
        simId,
        bankId,
        bankName,
        accountNumber,
        sourceWalletName,
        serviceName: sourceWalletName,
        sourceWalletNumber,
        agentCompanyName,
        sourceKind,
        paymentMode,
        paymentMethod,
        isOnlinePayment,
        isFromCash,
        transactionId,
        note: cleanedNote,
        dateStr: tx.dateStr,
        timestamp: Number(tx.timestamp),
        ...(isNew ? { createdAt: Number(tx.createdAt ?? tx.timestamp) } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } else if (tx.type === 'cash_withdraw') {
    batch.set(
      doc(db, 'cash_withdrawals', `cw-${tid}`),
      {
        id: `cw-${tid}`,
        ownerUid: uid,
        linkedTransactionId: tid,
        amount: Number(tx.amount),
        sourceWalletId: sanitizeId(tx.walletId),
        sourceKind,
        bankId,
        bankName,
        accountNumber,
        sourceWalletName,
        sourceWalletNumber,
        agentCompanyName,
        paymentMode,
        paymentMethod,
        isOnlinePayment,
        isFromCash,
        transactionId,
        note: cleanedNote,
        dateStr: tx.dateStr,
        timestamp: Number(tx.timestamp),
        ...(isNew ? { createdAt: Number(tx.createdAt ?? tx.timestamp) } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }
}

export function subscribeToCloudLedger(
  onData: (patch: Partial<CloudLedgerSnapshot>) => void,
  onSyncPendingChange: (source: string, hasPendingWrites: boolean) => void,
  onError: (message: string) => void
): Unsubscribe {
  const unsubWallets = onSnapshot(
    query(collection(db, 'wallets'), limit(100)),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('wallets', snap.metadata.hasPendingWrites);
      const wallets: Wallet[] = snap.docs
        .map((d) => {
          const data = d.data();
          const isCash =
            Boolean(data.isCashWallet) ||
            isCashWalletEntity({
              id: String(data.id ?? d.id),
              name: String(data.name ?? ''),
              provider: data.provider,
              accountType: data.accountType,
            });
          const isAgent = !isCash && data.accountType === 'agent';
          const legacyRate = Number(
            data.commissionRate ?? data.defaultCommissionRate ?? 0
          );
          const legacyPerThousand = getCommissionPerThousand({
            commissionPerThousand:
              typeof data.commissionPerThousand === 'number'
                ? data.commissionPerThousand
                : undefined,
            defaultCommissionRate: Number.isFinite(legacyRate) ? legacyRate : 0,
          });
          const cashInPerThousand = isAgent
            ? typeof data.cashInCommissionPerThousand === 'number' &&
              Number.isFinite(data.cashInCommissionPerThousand)
              ? Math.max(0, data.cashInCommissionPerThousand)
              : typeof data.cashInCommissionRate === 'number' &&
                Number.isFinite(data.cashInCommissionRate)
              ? Math.max(0, data.cashInCommissionRate * 10)
              : legacyPerThousand
            : 0;
          const cashOutPerThousand = isAgent
            ? typeof data.cashOutCommissionPerThousand === 'number' &&
              Number.isFinite(data.cashOutCommissionPerThousand)
              ? Math.max(0, data.cashOutCommissionPerThousand)
              : typeof data.cashOutCommissionRate === 'number' &&
                Number.isFinite(data.cashOutCommissionRate)
              ? Math.max(0, data.cashOutCommissionRate * 10)
              : legacyPerThousand
            : 0;
          const cashInRate = perThousandToRate(cashInPerThousand);
          const cashOutRate = perThousandToRate(cashOutPerThousand);

          return {
            id: String(data.id ?? d.id),
            name: String(data.name ?? ''),
            provider: data.provider,
            accountType: data.accountType,
            accountNumber: data.accountNumber ? String(data.accountNumber) : undefined,
            agentCompanyName: data.agentCompanyName
              ? String(data.agentCompanyName)
              : undefined,
            openingBalance: Number(data.openingBalance ?? 0),
            cashInCommissionPerThousand: cashInPerThousand,
            cashInCommissionRate: cashInRate,
            cashOutCommissionPerThousand: cashOutPerThousand,
            cashOutCommissionRate: cashOutRate,
            commissionPerThousand: cashInPerThousand,
            defaultCommissionRate: cashInRate,
            color: String(data.color ?? '#059669'),
            isCashWallet: isCash,
            sortOrder: Number(data.sortOrder ?? 0),
          };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder);

      onData({ wallets, hasWalletsCollectionData: !snap.empty });
    },
    (err) => onError(err.message)
  );

  const unsubRechargeNumbers = onSnapshot(
    query(collection(db, 'recharge_numbers'), limit(100)),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('recharge_numbers', snap.metadata.hasPendingWrites);
      const rechargeNumbers: RechargeNumber[] = snap.docs
        .map((d): RechargeNumber => {
          const data = d.data();
          const legacyRate = Number(data.commissionRate ?? 0);
          const perThousand = getCommissionPerThousand({
            commissionPerThousand:
              typeof data.commissionPerThousand === 'number'
                ? data.commissionPerThousand
                : undefined,
            commissionRate: Number.isFinite(legacyRate) ? legacyRate : 0,
          });
          return {
            id: String(data.id ?? d.id),
            label: String(data.label ?? ''),
            phoneNumber: String(data.phoneNumber ?? ''),
            operator: data.operator ?? 'all',
            openingBalance: Number(data.openingBalance ?? 0),
            commissionPerThousand: perThousand,
            commissionRate: perThousandToRate(perThousand),
            color: String(data.color ?? '#0284C7'),
            sortOrder: Number(data.sortOrder ?? 0),
          };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder);

      onData({ rechargeNumbers });
    },
    (err) => onError(err.message)
  );

  const unsubBankAccounts = onSnapshot(
    query(collection(db, 'bank_accounts'), limit(100)),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('bank_accounts', snap.metadata.hasPendingWrites);
      const bankAccounts: BankAccount[] = snap.docs
        .map((d): BankAccount => {
          const data = d.data();
          return {
            id: String(data.id ?? d.id),
            bankName: String(data.bankName ?? ''),
            accountHolderName: data.accountHolderName
              ? String(data.accountHolderName)
              : undefined,
            accountNumber: String(data.accountNumber ?? ''),
            branchOrRouting: data.branchOrRouting
              ? String(data.branchOrRouting)
              : undefined,
            openingBalance: Number(data.openingBalance ?? 0),
            color: String(data.color ?? '#0F766E'),
            sortOrder: Number(data.sortOrder ?? 0),
          };
        })
        .sort((a, b) => a.sortOrder - b.sortOrder);

      onData({ bankAccounts });
    },
    (err) => onError(err.message)
  );

  const unsubTransactions = onSnapshot(
    query(collection(db, 'transactions'), limit(2500)),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('transactions', snap.metadata.hasPendingWrites);
      const transactions: Transaction[] = snap.docs
        .map((d): Transaction => {
          const data = d.data();
          const isBank =
            data.sourceKind === 'bank_account' ||
            isBankTxType(data.type) ||
            Boolean(data.bankId);
          return {
            id: String(data.id ?? d.id),
            type: data.type,
            walletId: String(data.walletId ?? data.bankId ?? ''),
            walletName: data.walletName ? String(data.walletName) : undefined,
            walletNumber: data.walletNumber ? String(data.walletNumber) : undefined,
            bankId: data.bankId ? String(data.bankId) : undefined,
            bankName: data.bankName ? String(data.bankName) : undefined,
            accountNumber: data.accountNumber ? String(data.accountNumber) : undefined,
            agentCompanyName: data.agentCompanyName
              ? String(data.agentCompanyName)
              : undefined,
            sourceKind: normalizeSourceKind(data.sourceKind, false, isBank),
            paymentMode:
              data.paymentMode === 'online' || data.paymentMode === 'cash'
                ? data.paymentMode
                : undefined,
            paymentMethod: data.paymentMethod ? String(data.paymentMethod) : undefined,
            isOnlinePayment:
              typeof data.isOnlinePayment === 'boolean'
                ? data.isOnlinePayment
                : undefined,
            amount: Number(data.amount ?? 0),
            commission: Number(data.commission ?? 0),
            commissionTo: data.commissionTo === 'wallet' ? 'wallet' : 'cash',
            isDue: Boolean(data.isDue),
            b2bPaymentMode: data.b2bPaymentMode === 'credit' ? 'credit' : 'cash',
            customerPhone: data.customerPhone ? String(data.customerPhone) : undefined,
            customerName: data.customerName ? String(data.customerName) : undefined,
            transactionId: data.transactionId ? String(data.transactionId) : undefined,
            note: data.note ? String(data.note) : undefined,
            dateStr: String(data.dateStr ?? getTodayDateStr()),
            timestamp: Number(data.timestamp ?? Date.now()),
          };
        })
        .sort((a, b) => b.timestamp - a.timestamp);

      onData({ transactions });
    },
    (err) => onError(err.message)
  );

  const unsubRechargeLoads = onSnapshot(
    query(collection(db, 'recharge_loads'), limit(1500)),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('recharge_loads', snap.metadata.hasPendingWrites);
      const rechargeLoads: RechargeLoadRecord[] = snap.docs
        .map((d): RechargeLoadRecord => {
          const data = d.data();
          return {
            id: String(data.id ?? d.id),
            rechargeNumberId: String(data.rechargeNumberId ?? ''),
            rechargeLabel: String(data.rechargeLabel ?? ''),
            rechargePhone: String(data.rechargePhone ?? ''),
            operator: data.operator ?? 'all',
            amount: Number(data.amount ?? 0),
            transactionId: data.transactionId ? String(data.transactionId) : undefined,
            note: data.note ? String(data.note) : undefined,
            dateStr: String(data.dateStr ?? getTodayDateStr()),
            timestamp: Number(data.timestamp ?? Date.now()),
          };
        })
        .sort((a, b) => b.timestamp - a.timestamp);

      onData({ rechargeLoads });
    },
    (err) => onError(err.message)
  );

  const unsubDues = onSnapshot(
    query(collection(db, 'dues'), limit(1500)),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('dues', snap.metadata.hasPendingWrites);
      const dues: DueRecord[] = snap.docs.map((d): DueRecord => {
        const data = d.data();
        const personName = pickFirstString(
          data.personName,
          data.customerName,
          data.partyName,
          data.name
        );
        const phone = pickFirstString(data.phone, data.customerPhone);
        const typeCode = pickFirstString(
          data.transactionType,
          data.dueType,
          data.type,
          data.sourceType
        );
        const simId = pickFirstString(data.simId);
        const bankId = pickFirstString(data.bankId);
        const isBank = data.sourceKind === 'bank_account' || Boolean(bankId);
        const resolvedSourceKind = normalizeSourceKind(data.sourceKind, Boolean(simId), isBank);
        const walletId = pickFirstString(bankId, data.walletId, simId);
        const walletName = pickFirstString(
          data.bankName,
          data.walletName,
          data.serviceName,
          data.accountName,
          data.provider
        );
        const paymentMethod = pickFirstString(data.paymentMethod);
        const hasSource = Boolean(
          walletId || walletName || data.paymentMode || paymentMethod || data.isOnlinePayment !== undefined || data.method
        );
        const isCash = isBank
          ? false
          : isCashPaymentSource({
              walletId,
              walletName,
              sourceKind: resolvedSourceKind,
              method: typeof data.method === 'string' ? data.method : undefined,
              paymentMode: typeof data.paymentMode === 'string' ? data.paymentMode : undefined,
              paymentMethod,
              isOnlinePayment:
                typeof data.isOnlinePayment === 'boolean' ? data.isOnlinePayment : undefined,
            });
        const paymentMode = hasSource ? (isCash ? 'cash' : 'online') : undefined;
        const tsNum = Number(data.timestamp);
        const createdAtNum = Number(data.createdAt);
        const settledAtNum = Number(data.settledAt);
        const kind = data.kind === 'payable' ? 'payable' : 'receivable';
        const totalAmount = Number(data.totalAmount ?? 0);
        const paidAmount = Number(data.paidAmount ?? 0);
        const hasExplicitRemaining =
          typeof data.remainingAmount === 'number' &&
          Number.isFinite(data.remainingAmount);
        const computedRemaining = Math.max(
          0,
          Math.round((totalAmount - paidAmount) * 100) / 100
        );
        const remainingAmount = hasExplicitRemaining
          ? Math.max(0, Math.round(Math.min(computedRemaining, data.remainingAmount) * 100) / 100)
          : computedRemaining;
        const isSettled =
          data.status === 'paid' ||
          data.status === 'settled' ||
          data.isSettled === true ||
          (hasExplicitRemaining && data.remainingAmount <= 0) ||
          remainingAmount <= 0;
        return {
          id: String(data.id ?? d.id),
          kind,
          personName,
          customerName: pickFirstString(data.customerName) || undefined,
          partyName: pickFirstString(data.partyName) || undefined,
          phone: phone || undefined,
          customerPhone: pickFirstString(data.customerPhone) || undefined,
          totalAmount,
          paidAmount,
          remainingAmount: isSettled ? 0 : remainingAmount,
          isSettled,
          status: isSettled ? 'paid' : 'open',
          dueType: typeCode || undefined,
          transactionType: pickFirstString(data.transactionType, data.type) || undefined,
          sourceType: pickFirstString(data.sourceType) || undefined,
          walletId: walletId || undefined,
          simId: simId || undefined,
          bankId: bankId || undefined,
          bankName: pickFirstString(data.bankName) || undefined,
          accountNumber: pickFirstString(data.accountNumber) || undefined,
          sourceKind: hasSource ? resolvedSourceKind : undefined,
          walletName: hasSource && isCash ? 'নগদ ক্যাশ' : walletName || undefined,
          serviceName:
            hasSource && isCash
              ? 'নগদ ক্যাশ'
              : pickFirstString(data.serviceName, data.bankName, data.accountName, data.provider) || undefined,
          walletNumber: isCash
            ? undefined
            : pickFirstString(data.accountNumber, data.walletNumber, data.sourceWalletNumber) || undefined,
          agentCompanyName: isCash
            ? undefined
            : pickFirstString(data.agentCompanyName, data.companyName) || undefined,
          paymentMode,
          paymentMethod: hasSource ? (isCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট') : undefined,
          isOnlinePayment: hasSource ? !isCash : undefined,
          transactionId: pickFirstString(data.transactionId, data.trxId) || undefined,
          note: pickFirstString(data.note, data.description) || undefined,
          dateStr: String(data.dateStr ?? getTodayDateStr()),
          timestamp: Number.isFinite(tsNum) && tsNum > 0 ? tsNum : undefined,
          createdAt: Number.isFinite(createdAtNum) && createdAtNum > 0 ? createdAtNum : undefined,
          settledAt: Number.isFinite(settledAtNum) && settledAtNum > 0 ? settledAtNum : undefined,
          linkedTransactionId: pickFirstString(data.linkedTransactionId) || undefined,
        };
      });

      onData({ dues });
    },
    (err) => onError(err.message)
  );

  const unsubDueCollections = onSnapshot(
    query(collection(db, 'due_collections'), limit(1500)),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('due_collections', snap.metadata.hasPendingWrites);
      const dueCollections: DueCollectionRecord[] = snap.docs
        .map((d): DueCollectionRecord => {
          const data = d.data();
          const personName = pickFirstString(
            data.personName,
            data.customerName,
            data.partyName,
            data.name
          );
          const phone = pickFirstString(data.phone, data.customerPhone);
          const simId = pickFirstString(data.simId);
          const bankId = pickFirstString(data.bankId);
          const isBank = data.sourceKind === 'bank_account' || Boolean(bankId);
          const resolvedSourceKind = normalizeSourceKind(data.sourceKind, Boolean(simId), isBank);
          const targetWalletId = pickFirstString(
            bankId,
            data.targetWalletId,
            data.walletId,
            data.sourceWalletId,
            simId
          );
          const rawWalletName = pickFirstString(
            data.bankName,
            data.targetWalletName,
            data.serviceName,
            data.walletName,
            data.accountName,
            data.provider
          );
          const paymentMethod = pickFirstString(data.paymentMethod);
          const isCash = isBank
            ? false
            : isCashPaymentSource({
                walletId: targetWalletId,
                walletName: rawWalletName,
                sourceKind: resolvedSourceKind,
                method: typeof data.method === 'string' ? data.method : undefined,
                paymentMode: typeof data.paymentMode === 'string' ? data.paymentMode : undefined,
                paymentMethod,
                isOnlinePayment:
                  typeof data.isOnlinePayment === 'boolean' ? data.isOnlinePayment : undefined,
              });
          const paymentMode = isCash ? 'cash' : 'online';
          const targetWalletName = isCash ? 'নগদ ক্যাশ' : rawWalletName;
          const createdAtNum = Number(data.createdAt);
          return {
            id: String(data.id ?? d.id),
            dueId: String(data.dueId ?? ''),
            kind: data.kind === 'payable' ? 'payable' : 'receivable',
            personName,
            customerName: pickFirstString(data.customerName) || undefined,
            partyName: pickFirstString(data.partyName) || undefined,
            phone: phone || undefined,
            customerPhone: pickFirstString(data.customerPhone) || undefined,
            transactionType: pickFirstString(data.transactionType, data.type) || undefined,
            sourceType: pickFirstString(data.sourceType) || undefined,
            amount: Number(data.amount ?? 0),
            method: isCash ? 'cash' : 'balance',
            paymentMode,
            paymentMethod: isCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট',
            isOnlinePayment: !isCash,
            sourceKind: resolvedSourceKind,
            targetWalletId,
            simId: simId || undefined,
            bankId: bankId || undefined,
            bankName: pickFirstString(data.bankName) || undefined,
            accountNumber: pickFirstString(data.accountNumber) || undefined,
            targetWalletName,
            serviceName: isCash
              ? 'নগদ ক্যাশ'
              : pickFirstString(data.serviceName, data.bankName, data.accountName, data.provider) || undefined,
            targetWalletNumber: isCash
              ? undefined
              : pickFirstString(data.accountNumber, data.targetWalletNumber, data.walletNumber, data.sourceWalletNumber) ||
                undefined,
            agentCompanyName: isCash
              ? undefined
              : pickFirstString(data.agentCompanyName, data.companyName) || undefined,
            transactionId: pickFirstString(data.transactionId, data.trxId) || undefined,
            note: pickFirstString(data.note, data.description) || undefined,
            noteBreakdown: Array.isArray(data.noteBreakdown)
              ? data.noteBreakdown
                  .filter(
                    (it): it is Record<string, unknown> =>
                      Boolean(it) && typeof it === 'object'
                  )
                  .map(
                    (it): NoteBreakdownItem => ({
                      denomination: Number(it.denomination ?? 0),
                      count: Number(it.count ?? 0),
                      total: Number(it.total ?? 0),
                      ...(it.isCustom ? { isCustom: true } : {}),
                    })
                  )
                  .filter((it) => it.denomination > 0 && it.count > 0)
              : undefined,
            totalSubmitted:
              typeof data.totalSubmitted === 'number' && Number.isFinite(data.totalSubmitted)
                ? data.totalSubmitted
                : undefined,
            dueAmount:
              typeof data.dueAmount === 'number' && Number.isFinite(data.dueAmount)
                ? data.dueAmount
                : undefined,
            shortOrExcessAmount:
              typeof data.shortOrExcessAmount === 'number' &&
              Number.isFinite(data.shortOrExcessAmount)
                ? data.shortOrExcessAmount
                : undefined,
            dateStr: String(data.dateStr ?? getTodayDateStr()),
            timestamp: Number(data.timestamp ?? Date.now()),
            createdAt: Number.isFinite(createdAtNum) && createdAtNum > 0 ? createdAtNum : undefined,
          };
        })
        .sort((a, b) => b.timestamp - a.timestamp);

      onData({ dueCollections });
    },
    (err) => onError(err.message)
  );

  const unsubExpenses = onSnapshot(
    query(collection(db, 'expenses'), limit(1500)),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('expenses', snap.metadata.hasPendingWrites);
      const expensesLog: ExpenseRecord[] = snap.docs
        .map((d): ExpenseRecord => {
          const data = d.data();
          const paymentMethod = pickFirstString(data.paymentMethod);
          const simId = pickFirstString(data.simId);
          const bankId = pickFirstString(data.bankId);
          const isBank = data.sourceKind === 'bank_account' || Boolean(bankId);
          const resolvedSourceKind = normalizeSourceKind(data.sourceKind, Boolean(simId), isBank);
          const sourceWalletId = pickFirstString(
            bankId,
            data.sourceWalletId,
            data.walletId,
            simId
          );
          const rawWalletName = pickFirstString(
            data.bankName,
            data.sourceWalletName,
            data.serviceName,
            data.walletName,
            data.accountName,
            data.provider
          );
          const isFromCash = isBank
            ? false
            : isCashPaymentSource({
                walletId: sourceWalletId,
                walletName: rawWalletName,
                sourceKind: resolvedSourceKind,
                method: typeof data.method === 'string' ? data.method : undefined,
                paymentMode: typeof data.paymentMode === 'string' ? data.paymentMode : undefined,
                paymentMethod,
                isOnlinePayment:
                  typeof data.isOnlinePayment === 'boolean' ? data.isOnlinePayment : undefined,
                isFromCash:
                  data.isFromCash !== undefined ? Boolean(data.isFromCash) : undefined,
              });
          const sourceWalletName = isFromCash ? 'নগদ ক্যাশ' : rawWalletName;
          const expenseTitle = pickFirstString(
            data.expenseTitle,
            data.title,
            data.category
          );
          const createdAtNum = Number(data.createdAt);
          return {
            id: String(data.id ?? d.id),
            linkedTransactionId: pickFirstString(data.linkedTransactionId) || undefined,
            expenseTitle: expenseTitle || undefined,
            category: pickFirstString(data.category) || undefined,
            transactionType: pickFirstString(data.transactionType, data.type) || undefined,
            sourceType: pickFirstString(data.sourceType) || undefined,
            amount: Number(data.amount ?? 0),
            sourceWalletId,
            simId: simId || undefined,
            bankId: bankId || undefined,
            bankName: pickFirstString(data.bankName) || undefined,
            accountNumber: pickFirstString(data.accountNumber) || undefined,
            sourceWalletName,
            serviceName: isFromCash
              ? 'নগদ ক্যাশ'
              : pickFirstString(data.serviceName, data.bankName, data.accountName, data.provider) || undefined,
            sourceWalletNumber: isFromCash
              ? undefined
              : pickFirstString(data.accountNumber, data.sourceWalletNumber, data.walletNumber) || undefined,
            agentCompanyName: isFromCash
              ? undefined
              : pickFirstString(data.agentCompanyName, data.companyName) || undefined,
            sourceKind: resolvedSourceKind,
            paymentMode: isFromCash ? 'cash' : 'online',
            paymentMethod: isFromCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট',
            isOnlinePayment: !isFromCash,
            isFromCash,
            transactionId: pickFirstString(data.transactionId, data.trxId) || undefined,
            note: pickFirstString(data.note, data.description) || undefined,
            dateStr: String(data.dateStr ?? getTodayDateStr()),
            timestamp: Number(data.timestamp ?? Date.now()),
            createdAt: Number.isFinite(createdAtNum) && createdAtNum > 0 ? createdAtNum : undefined,
          };
        })
        .sort((a, b) => b.timestamp - a.timestamp);

      onData({ expensesLog });
    },
    (err) => onError(err.message)
  );

  const unsubDebtPayments = onSnapshot(
    query(collection(db, 'debt_payments'), limit(1500)),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('debt_payments', snap.metadata.hasPendingWrites);
      const debtPayments: DebtPaymentRecord[] = snap.docs
        .map((d): DebtPaymentRecord => {
          const data = d.data();
          const paymentMethod = pickFirstString(data.paymentMethod);
          const personName = pickFirstString(
            data.personName,
            data.customerName,
            data.partyName,
            data.name
          );
          const phone = pickFirstString(data.phone, data.customerPhone);
          const simId = pickFirstString(data.simId);
          const bankId = pickFirstString(data.bankId);
          const isBank = data.sourceKind === 'bank_account' || Boolean(bankId);
          const resolvedSourceKind = normalizeSourceKind(data.sourceKind, Boolean(simId), isBank);
          const sourceWalletId = pickFirstString(
            bankId,
            data.sourceWalletId,
            data.walletId,
            simId
          );
          const rawWalletName = pickFirstString(
            data.bankName,
            data.sourceWalletName,
            data.serviceName,
            data.walletName,
            data.accountName,
            data.provider
          );
          const isFromCash = isBank
            ? false
            : isCashPaymentSource({
                walletId: sourceWalletId,
                walletName: rawWalletName,
                sourceKind: resolvedSourceKind,
                method: typeof data.method === 'string' ? data.method : undefined,
                paymentMode: typeof data.paymentMode === 'string' ? data.paymentMode : undefined,
                paymentMethod,
                isOnlinePayment:
                  typeof data.isOnlinePayment === 'boolean' ? data.isOnlinePayment : undefined,
                isFromCash:
                  data.isFromCash !== undefined ? Boolean(data.isFromCash) : undefined,
              });
          const sourceWalletName = isFromCash ? 'নগদ ক্যাশ' : rawWalletName;
          const createdAtNum = Number(data.createdAt);
          return {
            id: String(data.id ?? d.id),
            linkedTransactionId: pickFirstString(data.linkedTransactionId) || undefined,
            personName: personName || undefined,
            customerName: pickFirstString(data.customerName) || undefined,
            partyName: pickFirstString(data.partyName) || undefined,
            phone: phone || undefined,
            customerPhone: pickFirstString(data.customerPhone) || undefined,
            transactionType: pickFirstString(data.transactionType, data.type) || undefined,
            sourceType: pickFirstString(data.sourceType) || undefined,
            amount: Number(data.amount ?? 0),
            sourceWalletId,
            simId: simId || undefined,
            bankId: bankId || undefined,
            bankName: pickFirstString(data.bankName) || undefined,
            accountNumber: pickFirstString(data.accountNumber) || undefined,
            sourceWalletName,
            serviceName: isFromCash
              ? 'নগদ ক্যাশ'
              : pickFirstString(data.serviceName, data.bankName, data.accountName, data.provider) || undefined,
            sourceWalletNumber: isFromCash
              ? undefined
              : pickFirstString(data.accountNumber, data.sourceWalletNumber, data.walletNumber) || undefined,
            agentCompanyName: isFromCash
              ? undefined
              : pickFirstString(data.agentCompanyName, data.companyName) || undefined,
            sourceKind: resolvedSourceKind,
            paymentMode: isFromCash ? 'cash' : 'online',
            paymentMethod: isFromCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট',
            isOnlinePayment: !isFromCash,
            isFromCash,
            transactionId: pickFirstString(data.transactionId, data.trxId) || undefined,
            note: pickFirstString(data.note, data.description) || undefined,
            dateStr: String(data.dateStr ?? getTodayDateStr()),
            timestamp: Number(data.timestamp ?? Date.now()),
            createdAt: Number.isFinite(createdAtNum) && createdAtNum > 0 ? createdAtNum : undefined,
          };
        })
        .sort((a, b) => b.timestamp - a.timestamp);

      onData({ debtPayments });
    },
    (err) => onError(err.message)
  );

  const unsubCashWithdrawals = onSnapshot(
    query(collection(db, 'cash_withdrawals'), limit(1500)),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('cash_withdrawals', snap.metadata.hasPendingWrites);
      const cashWithdrawals: CashWithdrawalRecord[] = snap.docs
        .map((d): CashWithdrawalRecord => {
          const data = d.data();
          const bankId = pickFirstString(data.bankId);
          const isBank = data.sourceKind === 'bank_account' || Boolean(bankId);
          const resolvedSourceKind = normalizeSourceKind(data.sourceKind, false, isBank);
          const sourceWalletId = pickFirstString(bankId, data.sourceWalletId, data.walletId);
          const rawWalletName = pickFirstString(
            data.bankName,
            data.sourceWalletName,
            data.serviceName,
            data.walletName,
            data.accountName,
            data.provider
          );
          const isFromCash = isBank
            ? false
            : isCashPaymentSource({
                walletId: sourceWalletId,
                walletName: rawWalletName,
                sourceKind: resolvedSourceKind,
                paymentMode: typeof data.paymentMode === 'string' ? data.paymentMode : undefined,
                paymentMethod: pickFirstString(data.paymentMethod),
                isOnlinePayment:
                  typeof data.isOnlinePayment === 'boolean' ? data.isOnlinePayment : undefined,
                isFromCash:
                  data.isFromCash !== undefined ? Boolean(data.isFromCash) : undefined,
              });
          const createdAtNum = Number(data.createdAt);
          return {
            id: String(data.id ?? d.id),
            linkedTransactionId: pickFirstString(data.linkedTransactionId) || undefined,
            amount: Number(data.amount ?? 0),
            sourceWalletId,
            sourceKind: resolvedSourceKind,
            bankId: bankId || undefined,
            bankName: pickFirstString(data.bankName) || undefined,
            accountNumber: pickFirstString(data.accountNumber) || undefined,
            sourceWalletName: isFromCash ? 'নগদ ক্যাশ' : rawWalletName,
            sourceWalletNumber: isFromCash
              ? undefined
              : pickFirstString(data.accountNumber, data.sourceWalletNumber, data.walletNumber) || undefined,
            agentCompanyName: isFromCash
              ? undefined
              : pickFirstString(data.agentCompanyName, data.companyName) || undefined,
            paymentMode: isFromCash ? 'cash' : 'online',
            paymentMethod: isFromCash ? 'নগদ ক্যাশ' : 'অনলাইন পেমেন্ট',
            isOnlinePayment: !isFromCash,
            isFromCash,
            transactionId: pickFirstString(data.transactionId, data.trxId) || undefined,
            note: pickFirstString(data.note, data.description) || undefined,
            dateStr: String(data.dateStr ?? getTodayDateStr()),
            timestamp: Number(data.timestamp ?? Date.now()),
            createdAt: Number.isFinite(createdAtNum) && createdAtNum > 0 ? createdAtNum : undefined,
          };
        })
        .sort((a, b) => b.timestamp - a.timestamp);

      onData({ cashWithdrawals });
    },
    (err) => onError(err.message)
  );

  const unsubSummaries = onSnapshot(
    query(collection(db, 'daily_summaries'), limit(365)),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('summaries', snap.metadata.hasPendingWrites);
      const reconciliations: Record<string, DailyReconciliation> = {};
      for (const d of snap.docs) {
        const data = d.data();
        if (typeof data.physicalCashCounted === 'number') {
          const key = String(data.dateStr ?? d.id);
          reconciliations[key] = {
            dateStr: key,
            physicalCashCounted: Number(data.physicalCashCounted),
            note: data.note ? String(data.note) : undefined,
          };
        }
      }
      onData({ reconciliations });
    },
    (err) => onError(err.message)
  );

  const unsubSettings = onSnapshot(
    doc(db, 'settings', 'shop'),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('settings', snap.metadata.hasPendingWrites);
      if (!snap.exists()) {
        onData({ settings: null });
        return;
      }
      const data = snap.data();
      onData({
        settings: {
          shopName: String(data.shopName ?? SHOP_BRAND_NAME),
          pinEnabled: Boolean(data.pinEnabled ?? false),
          pinCode: toEnglishDigits(String(data.pinCode ?? '')).replace(/[^0-9]/g, ''),
          counterQuickPinHash:
            typeof data.counterQuickPinHash === 'string' && data.counterQuickPinHash.trim()
              ? data.counterQuickPinHash.trim()
              : undefined,
          numeralMode: data.numeralMode === 'en' ? 'en' : 'bn',
          initialDueReceivable: Number(data.initialDueReceivable ?? 0),
          initialPayable: Number(data.initialPayable ?? 0),
          oneTimeDataResetCompleted: Boolean(data.oneTimeDataResetCompleted ?? false),
          oneTimeDataResetAt:
            parseFirestoreTimestampMs(data.oneTimeDataResetAt) ??
            parseFirestoreTimestampMs(data.oneTimeDataResetAtMs),
        },
      });
    },
    (err) => onError(err.message)
  );

  const unsubCashDeposits = onSnapshot(
    query(collection(db, 'cash_deposits'), limit(1500)),
    { includeMetadataChanges: true },
    (snap) => {
      onSyncPendingChange('cash_deposits', snap.metadata.hasPendingWrites);
      const cashDeposits: CashDepositRecord[] = snap.docs
        .map((d): CashDepositRecord => {
          const data = d.data();
          const dateStr = String(data.dateStr ?? data.date ?? getTodayDateStr());
          const createdAtNum = Number(data.createdAt);
          return {
            id: String(data.id ?? d.id),
            linkedTransactionId: pickFirstString(data.linkedTransactionId) || undefined,
            amount: Number(data.amount ?? 0),
            sourceName: pickFirstString(data.sourceName) || undefined,
            note: pickFirstString(data.note, data.description) || undefined,
            previousCashBalance: Number(data.previousCashBalance ?? 0),
            newCashBalance: Number(data.newCashBalance ?? 0),
            date: String(data.date ?? dateStr),
            dateStr,
            timestamp: Number(data.timestamp ?? (Number.isFinite(createdAtNum) ? createdAtNum : Date.now())),
            createdAt: Number.isFinite(createdAtNum) && createdAtNum > 0 ? createdAtNum : undefined,
          };
        })
        .sort((a, b) => b.timestamp - a.timestamp);
      onData({ cashDeposits });
    },
    (err) => onError(err.message)
  );

  return () => {
    unsubWallets();
    unsubRechargeNumbers();
    unsubBankAccounts();
    unsubTransactions();
    unsubRechargeLoads();
    unsubDues();
    unsubDueCollections();
    unsubExpenses();
    unsubDebtPayments();
    unsubCashWithdrawals();
    unsubCashDeposits();
    unsubSummaries();
    unsubSettings();
  };
}

export async function ensureCloudSeededIfEmpty(
  uid: string,
  fallbackWallets: Wallet[],
  fallbackTransactions: Transaction[],
  fallbackDues: DueRecord[],
  fallbackSettings: ShopSettings
): Promise<boolean> {
  const existingWallets = await getDocs(query(collection(db, 'wallets'), limit(1)));
  if (!existingWallets.empty) {
    return false;
  }

  const walletsToSeed =
    fallbackWallets.length > 0 ? fallbackWallets : createDefaultWallets();
  const settingsToSeed = fallbackSettings ?? createDefaultSettings();

  await seedFullCloudState(
    uid,
    settingsToSeed,
    walletsToSeed,
    fallbackTransactions,
    fallbackDues,
    {}
  );
  return true;
}

export async function seedFullCloudState(
  uid: string,
  settings: ShopSettings,
  wallets: Wallet[],
  transactions: Transaction[],
  dues: DueRecord[],
  reconciliations: Record<string, DailyReconciliation>,
  rechargeNumbers: RechargeNumber[] = [],
  rechargeLoads: RechargeLoadRecord[] = [],
  bankAccounts: BankAccount[] = []
): Promise<void> {
  const batch = writeBatch(db);
  const live = computeLiveBalances(
    wallets,
    transactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts
  );

  batch.set(doc(db, 'settings', 'shop'), {
    ownerUid: uid,
    shopName: settings.shopName,
    pinEnabled: Boolean(settings.pinEnabled),
    pinCode: toEnglishDigits(settings.pinCode || '').replace(/[^0-9]/g, ''),
    ...(settings.counterQuickPinHash
      ? { counterQuickPinHash: settings.counterQuickPinHash }
      : {}),
    numeralMode: settings.numeralMode,
    initialDueReceivable: Number(settings.initialDueReceivable || 0),
    initialPayable: Number(settings.initialPayable || 0),
    defaultCommissionRates: Object.fromEntries(
      wallets.map((w) => [w.id, w.defaultCommissionRate])
    ),
    updatedAt: serverTimestamp(),
  });

  for (const w of wallets) {
    const wid = sanitizeId(w.id);
    const bal = live.walletBalances[w.id] ?? w.openingBalance;
    batch.set(doc(db, 'wallets', wid), {
      ...buildWalletDocPayload(w, bal, uid),
      createdAt: serverTimestamp(),
    });
  }

  for (const rn of rechargeNumbers) {
    const rid = sanitizeId(rn.id);
    const bal = live.rechargeBalances[rn.id] ?? rn.openingBalance;
    batch.set(doc(db, 'recharge_numbers', rid), {
      ...buildRechargeNumberDocPayload(rn, bal, uid),
      createdAt: serverTimestamp(),
    });
  }

  for (const b of bankAccounts) {
    const bid = sanitizeId(b.id);
    const bal = live.bankBalances[b.id] ?? b.openingBalance;
    batch.set(doc(db, 'bank_accounts', bid), {
      ...buildBankAccountDocPayload(b, bal, uid),
      createdAt: serverTimestamp(),
    });
  }

  const affectedDates = new Set<string>([getTodayDateStr()]);
  for (const tx of transactions) {
    const tid = sanitizeId(tx.id);
    affectedDates.add(tx.dateStr);
    batch.set(doc(db, 'transactions', tid), {
      ...buildTransactionDocPayload(tx, uid),
      createdAt: serverTimestamp(),
    });
    writeMirroredCategoryDoc(batch, tx, wallets, rechargeNumbers, bankAccounts, uid, true);
  }

  for (const due of dues) {
    const did = sanitizeId(due.id);
    batch.set(doc(db, 'dues', did), {
      ...buildDueDocPayload(due, uid),
      createdAt: serverTimestamp(),
    });
  }

  for (const load of rechargeLoads) {
    const lid = sanitizeId(load.id);
    affectedDates.add(load.dateStr);
    batch.set(doc(db, 'recharge_loads', lid), {
      ...buildRechargeLoadPayload(load, uid),
      createdAt: serverTimestamp(),
    });
  }

  for (const dateStr of affectedDates) {
    const summary = computeDailySummary(
      dateStr,
      wallets,
      transactions,
      settings.initialDueReceivable,
      settings.initialPayable,
      rechargeNumbers,
      rechargeLoads,
      bankAccounts
    );
    batch.set(
      doc(db, 'daily_summaries', dateStr),
      buildDailySummaryDocPayload(summary, uid, reconciliations[dateStr])
    );
  }

  await batch.commit();
}

export async function commitTransactionAtomic(params: {
  uid: string;
  wallets: Wallet[];
  rechargeNumbers: RechargeNumber[];
  rechargeLoads: RechargeLoadRecord[];
  bankAccounts?: BankAccount[];
  nextTransactions: Transaction[];
  settings: ShopSettings;
  reconciliations: Record<string, DailyReconciliation>;
  affectedDates: string[];
  tx: Transaction;
  isNew: boolean;
  newDue?: DueRecord | null;
}): Promise<void> {
  const {
    uid,
    wallets,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts = [],
    nextTransactions,
    settings,
    reconciliations,
    affectedDates,
    tx,
    isNew,
    newDue,
  } = params;

  const batch = writeBatch(db);
  const tid = sanitizeId(tx.id);
  const live = computeLiveBalances(
    wallets,
    nextTransactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts
  );

  // 1. Write transaction
  batch.set(
    doc(db, 'transactions', tid),
    {
      ...buildTransactionDocPayload(tx, uid),
      ...(isNew ? { createdAt: serverTimestamp() } : {}),
    },
    { merge: true }
  );

  // 2. Write mirrored category doc (bank_transactions / expenses / debt_payments / cash_withdrawals)
  writeMirroredCategoryDoc(batch, tx, wallets, rechargeNumbers, bankAccounts, uid, isNew);

  // 3. Atomically update currentBalance on every wallet
  for (const w of wallets) {
    const wid = sanitizeId(w.id);
    const bal = live.walletBalances[w.id] ?? w.openingBalance;
    batch.set(
      doc(db, 'wallets', wid),
      buildWalletDocPayload(w, bal, uid),
      { merge: true }
    );
  }

  // 3b. Atomically update currentBalance on every recharge SIM/number
  for (const rn of rechargeNumbers) {
    const rid = sanitizeId(rn.id);
    const bal = live.rechargeBalances[rn.id] ?? rn.openingBalance;
    batch.set(
      doc(db, 'recharge_numbers', rid),
      buildRechargeNumberDocPayload(rn, bal, uid),
      { merge: true }
    );
  }

  // 3c. Atomically update currentBalance on every bank account
  for (const b of bankAccounts) {
    const bid = sanitizeId(b.id);
    const bal = live.bankBalances[b.id] ?? b.openingBalance;
    batch.set(
      doc(db, 'bank_accounts', bid),
      buildBankAccountDocPayload(b, bal, uid),
      { merge: true }
    );
  }

  // 4. Atomically update affected daily_summaries/{YYYY-MM-DD}
  for (const dateStr of Array.from(new Set(affectedDates))) {
    const summary = computeDailySummary(
      dateStr,
      wallets,
      nextTransactions,
      settings.initialDueReceivable,
      settings.initialPayable,
      rechargeNumbers,
      rechargeLoads,
      bankAccounts
    );
    batch.set(
      doc(db, 'daily_summaries', dateStr),
      buildDailySummaryDocPayload(summary, uid, reconciliations[dateStr]),
      { merge: true }
    );
  }

  // 5. Write linked due record into `dues`
  if (newDue) {
    const did = sanitizeId(newDue.id);
    batch.set(doc(db, 'dues', did), {
      ...buildDueDocPayload(newDue, uid),
      createdAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

export async function deleteTransactionAtomic(params: {
  uid: string;
  wallets: Wallet[];
  rechargeNumbers: RechargeNumber[];
  rechargeLoads: RechargeLoadRecord[];
  bankAccounts?: BankAccount[];
  nextTransactions: Transaction[];
  settings: ShopSettings;
  reconciliations: Record<string, DailyReconciliation>;
  affectedDates: string[];
  deletedTx: Transaction;
}): Promise<void> {
  const {
    uid,
    wallets,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts = [],
    nextTransactions,
    settings,
    reconciliations,
    affectedDates,
    deletedTx,
  } = params;

  const batch = writeBatch(db);
  const tid = sanitizeId(deletedTx.id);
  const live = computeLiveBalances(
    wallets,
    nextTransactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts
  );

  // 1. Delete transaction doc & mirrored category doc
  batch.delete(doc(db, 'transactions', tid));
  if (
    deletedTx.sourceKind === 'bank_account' ||
    isBankTxType(deletedTx.type) ||
    Boolean(deletedTx.bankId)
  ) {
    batch.delete(doc(db, 'bank_transactions', tid));
  }
  if (deletedTx.type === 'expense') {
    batch.delete(doc(db, 'expenses', `exp-${tid}`));
  } else if (deletedTx.type === 'payable_paid') {
    batch.delete(doc(db, 'debt_payments', `dp-${tid}`));
  } else if (deletedTx.type === 'cash_withdraw') {
    batch.delete(doc(db, 'cash_withdrawals', `cw-${tid}`));
  }

  // 2. Recalculate wallet balances
  for (const w of wallets) {
    const wid = sanitizeId(w.id);
    const bal = live.walletBalances[w.id] ?? w.openingBalance;
    batch.set(
      doc(db, 'wallets', wid),
      buildWalletDocPayload(w, bal, uid),
      { merge: true }
    );
  }

  // 2b. Recalculate recharge SIM balances
  for (const rn of rechargeNumbers) {
    const rid = sanitizeId(rn.id);
    const bal = live.rechargeBalances[rn.id] ?? rn.openingBalance;
    batch.set(
      doc(db, 'recharge_numbers', rid),
      buildRechargeNumberDocPayload(rn, bal, uid),
      { merge: true }
    );
  }

  // 2c. Recalculate bank account balances
  for (const b of bankAccounts) {
    const bid = sanitizeId(b.id);
    const bal = live.bankBalances[b.id] ?? b.openingBalance;
    batch.set(
      doc(db, 'bank_accounts', bid),
      buildBankAccountDocPayload(b, bal, uid),
      { merge: true }
    );
  }

  // 3. Update daily_summaries
  for (const dateStr of Array.from(new Set(affectedDates))) {
    const summary = computeDailySummary(
      dateStr,
      wallets,
      nextTransactions,
      settings.initialDueReceivable,
      settings.initialPayable,
      rechargeNumbers,
      rechargeLoads,
      bankAccounts
    );
    batch.set(
      doc(db, 'daily_summaries', dateStr),
      buildDailySummaryDocPayload(summary, uid, reconciliations[dateStr]),
      { merge: true }
    );
  }

  await batch.commit();
}

export async function commitWalletAtomic(params: {
  uid: string;
  nextWallets: Wallet[];
  wallet: Wallet;
  isNew: boolean;
  transactions: Transaction[];
  rechargeNumbers: RechargeNumber[];
  rechargeLoads: RechargeLoadRecord[];
  bankAccounts?: BankAccount[];
  settings: ShopSettings;
  reconciliations: Record<string, DailyReconciliation>;
}): Promise<void> {
  const {
    uid,
    nextWallets,
    wallet,
    isNew,
    transactions,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts = [],
    settings,
    reconciliations,
  } = params;

  const batch = writeBatch(db);
  const live = computeLiveBalances(
    nextWallets,
    transactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts
  );
  const wid = sanitizeId(wallet.id);
  const bal = live.walletBalances[wallet.id] ?? wallet.openingBalance;

  batch.set(
    doc(db, 'wallets', wid),
    {
      ...buildWalletDocPayload(wallet, bal, uid),
      ...(isNew ? { createdAt: serverTimestamp() } : {}),
    },
    { merge: true }
  );

  const today = getTodayDateStr();
  const summary = computeDailySummary(
    today,
    nextWallets,
    transactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts
  );
  batch.set(
    doc(db, 'daily_summaries', today),
    buildDailySummaryDocPayload(summary, uid, reconciliations[today]),
    { merge: true }
  );

  await batch.commit();
}

export async function commitBankAccountAtomic(params: {
  uid: string;
  nextBankAccounts: BankAccount[];
  bankAccount: BankAccount;
  isNew: boolean;
  wallets: Wallet[];
  transactions: Transaction[];
  rechargeNumbers: RechargeNumber[];
  rechargeLoads: RechargeLoadRecord[];
  settings: ShopSettings;
  reconciliations: Record<string, DailyReconciliation>;
}): Promise<void> {
  const {
    uid,
    nextBankAccounts,
    bankAccount,
    isNew,
    wallets,
    transactions,
    rechargeNumbers,
    rechargeLoads,
    settings,
    reconciliations,
  } = params;

  const batch = writeBatch(db);
  const live = computeLiveBalances(
    wallets,
    transactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    rechargeNumbers,
    rechargeLoads,
    nextBankAccounts
  );
  const bid = sanitizeId(bankAccount.id);
  const bal = live.bankBalances[bankAccount.id] ?? bankAccount.openingBalance;

  batch.set(
    doc(db, 'bank_accounts', bid),
    {
      ...buildBankAccountDocPayload(bankAccount, bal, uid),
      ...(isNew ? { createdAt: serverTimestamp() } : {}),
    },
    { merge: true }
  );

  const today = getTodayDateStr();
  const summary = computeDailySummary(
    today,
    wallets,
    transactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    rechargeNumbers,
    rechargeLoads,
    nextBankAccounts
  );
  batch.set(
    doc(db, 'daily_summaries', today),
    buildDailySummaryDocPayload(summary, uid, reconciliations[today]),
    { merge: true }
  );

  await batch.commit();
}

export async function commitRechargeNumberAtomic(params: {
  uid: string;
  rechargeNumber: RechargeNumber;
  isNew: boolean;
  nextRechargeNumbers: RechargeNumber[];
  rechargeLoads: RechargeLoadRecord[];
  bankAccounts?: BankAccount[];
  wallets: Wallet[];
  transactions: Transaction[];
  settings: ShopSettings;
  reconciliations: Record<string, DailyReconciliation>;
}): Promise<void> {
  const {
    uid,
    rechargeNumber,
    isNew,
    nextRechargeNumbers,
    rechargeLoads,
    bankAccounts = [],
    wallets,
    transactions,
    settings,
    reconciliations,
  } = params;

  const batch = writeBatch(db);
  const live = computeLiveBalances(
    wallets,
    transactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    nextRechargeNumbers,
    rechargeLoads,
    bankAccounts
  );
  const rid = sanitizeId(rechargeNumber.id);
  const bal = live.rechargeBalances[rechargeNumber.id] ?? rechargeNumber.openingBalance;

  batch.set(
    doc(db, 'recharge_numbers', rid),
    {
      ...buildRechargeNumberDocPayload(rechargeNumber, bal, uid),
      ...(isNew ? { createdAt: serverTimestamp() } : {}),
    },
    { merge: true }
  );

  const today = getTodayDateStr();
  const summary = computeDailySummary(
    today,
    wallets,
    transactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    nextRechargeNumbers,
    rechargeLoads,
    bankAccounts
  );
  batch.set(
    doc(db, 'daily_summaries', today),
    buildDailySummaryDocPayload(summary, uid, reconciliations[today]),
    { merge: true }
  );

  await batch.commit();
}

export async function deleteRechargeNumberRemote(id: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'recharge_numbers', sanitizeId(id)));
  await batch.commit();
}

export async function commitRechargeLoadAtomic(params: {
  uid: string;
  load: RechargeLoadRecord;
  wallets: Wallet[];
  transactions: Transaction[];
  rechargeNumbers: RechargeNumber[];
  nextRechargeLoads: RechargeLoadRecord[];
  bankAccounts?: BankAccount[];
  settings: ShopSettings;
  reconciliations: Record<string, DailyReconciliation>;
}): Promise<void> {
  const {
    uid,
    load,
    wallets,
    transactions,
    rechargeNumbers,
    nextRechargeLoads,
    bankAccounts = [],
    settings,
    reconciliations,
  } = params;

  const batch = writeBatch(db);
  const live = computeLiveBalances(
    wallets,
    transactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    rechargeNumbers,
    nextRechargeLoads,
    bankAccounts
  );

  batch.set(doc(db, 'recharge_loads', sanitizeId(load.id)), {
    ...buildRechargeLoadPayload(load, uid),
    createdAt: serverTimestamp(),
  });

  const targetRn = rechargeNumbers.find((r) => r.id === load.rechargeNumberId);
  if (targetRn) {
    batch.set(
      doc(db, 'recharge_numbers', sanitizeId(targetRn.id)),
      buildRechargeNumberDocPayload(
        targetRn,
        live.rechargeBalances[targetRn.id] ?? targetRn.openingBalance,
        uid
      ),
      { merge: true }
    );
  }

  for (const w of wallets) {
    if (w.isCashWallet) {
      batch.set(
        doc(db, 'wallets', sanitizeId(w.id)),
        buildWalletDocPayload(w, live.walletBalances[w.id] ?? w.openingBalance, uid),
        { merge: true }
      );
    }
  }

  const dates = Array.from(new Set([load.dateStr, getTodayDateStr()]));
  for (const dateStr of dates) {
    const summary = computeDailySummary(
      dateStr,
      wallets,
      transactions,
      settings.initialDueReceivable,
      settings.initialPayable,
      rechargeNumbers,
      nextRechargeLoads,
      bankAccounts
    );
    batch.set(
      doc(db, 'daily_summaries', dateStr),
      buildDailySummaryDocPayload(summary, uid, reconciliations[dateStr]),
      { merge: true }
    );
  }

  await batch.commit();
}

export async function deleteRechargeLoadAtomic(params: {
  uid: string;
  deletedLoad: RechargeLoadRecord;
  wallets: Wallet[];
  transactions: Transaction[];
  rechargeNumbers: RechargeNumber[];
  nextRechargeLoads: RechargeLoadRecord[];
  bankAccounts?: BankAccount[];
  settings: ShopSettings;
  reconciliations: Record<string, DailyReconciliation>;
}): Promise<void> {
  const {
    uid,
    deletedLoad,
    wallets,
    transactions,
    rechargeNumbers,
    nextRechargeLoads,
    bankAccounts = [],
    settings,
    reconciliations,
  } = params;

  const batch = writeBatch(db);
  batch.delete(doc(db, 'recharge_loads', sanitizeId(deletedLoad.id)));

  const live = computeLiveBalances(
    wallets,
    transactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    rechargeNumbers,
    nextRechargeLoads,
    bankAccounts
  );

  const targetRn = rechargeNumbers.find((r) => r.id === deletedLoad.rechargeNumberId);
  if (targetRn) {
    batch.set(
      doc(db, 'recharge_numbers', sanitizeId(targetRn.id)),
      buildRechargeNumberDocPayload(
        targetRn,
        live.rechargeBalances[targetRn.id] ?? targetRn.openingBalance,
        uid
      ),
      { merge: true }
    );
  }

  for (const w of wallets) {
    if (w.isCashWallet) {
      batch.set(
        doc(db, 'wallets', sanitizeId(w.id)),
        buildWalletDocPayload(w, live.walletBalances[w.id] ?? w.openingBalance, uid),
        { merge: true }
      );
    }
  }

  const dates = Array.from(new Set([deletedLoad.dateStr, getTodayDateStr()]));
  for (const dateStr of dates) {
    const summary = computeDailySummary(
      dateStr,
      wallets,
      transactions,
      settings.initialDueReceivable,
      settings.initialPayable,
      rechargeNumbers,
      nextRechargeLoads,
      bankAccounts
    );
    batch.set(
      doc(db, 'daily_summaries', dateStr),
      buildDailySummaryDocPayload(summary, uid, reconciliations[dateStr]),
      { merge: true }
    );
  }

  await batch.commit();
}

export async function commitDueRecordAtomic(params: {
  uid: string;
  due: DueRecord;
  isNew: boolean;
  linkedTx?: Transaction | null;
  dueCollection?: DueCollectionRecord | null;
  wallets: Wallet[];
  rechargeNumbers: RechargeNumber[];
  rechargeLoads: RechargeLoadRecord[];
  bankAccounts?: BankAccount[];
  nextTransactions: Transaction[];
  settings: ShopSettings;
  reconciliations: Record<string, DailyReconciliation>;
}): Promise<void> {
  const {
    uid,
    due,
    isNew,
    linkedTx,
    dueCollection,
    wallets,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts = [],
    nextTransactions,
    settings,
    reconciliations,
  } = params;

  const batch = writeBatch(db);
  const did = sanitizeId(due.id);
  batch.set(
    doc(db, 'dues', did),
    {
      ...buildDueDocPayload(due, uid),
      ...(isNew ? { createdAt: serverTimestamp() } : {}),
    },
    { merge: true }
  );

  if (dueCollection) {
    batch.set(doc(db, 'due_collections', sanitizeId(dueCollection.id)), {
      ...buildDueCollectionPayload(dueCollection, uid),
      createdAt: serverTimestamp(),
    });
  }

  if (linkedTx) {
    const tid = sanitizeId(linkedTx.id);
    batch.set(doc(db, 'transactions', tid), {
      ...buildTransactionDocPayload(linkedTx, uid),
      createdAt: serverTimestamp(),
    });
    writeMirroredCategoryDoc(batch, linkedTx, wallets, rechargeNumbers, bankAccounts, uid, true);

    const live = computeLiveBalances(
      wallets,
      nextTransactions,
      settings.initialDueReceivable,
      settings.initialPayable,
      rechargeNumbers,
      rechargeLoads,
      bankAccounts
    );
    for (const w of wallets) {
      const wid = sanitizeId(w.id);
      const bal = live.walletBalances[w.id] ?? w.openingBalance;
      batch.set(
        doc(db, 'wallets', wid),
        buildWalletDocPayload(w, bal, uid),
        { merge: true }
      );
    }
    for (const rn of rechargeNumbers) {
      const rid = sanitizeId(rn.id);
      const bal = live.rechargeBalances[rn.id] ?? rn.openingBalance;
      batch.set(
        doc(db, 'recharge_numbers', rid),
        buildRechargeNumberDocPayload(rn, bal, uid),
        { merge: true }
      );
    }
    for (const b of bankAccounts) {
      const bid = sanitizeId(b.id);
      const bal = live.bankBalances[b.id] ?? b.openingBalance;
      batch.set(
        doc(db, 'bank_accounts', bid),
        buildBankAccountDocPayload(b, bal, uid),
        { merge: true }
      );
    }

    const summary = computeDailySummary(
      linkedTx.dateStr,
      wallets,
      nextTransactions,
      settings.initialDueReceivable,
      settings.initialPayable,
      rechargeNumbers,
      rechargeLoads,
      bankAccounts
    );
    batch.set(
      doc(db, 'daily_summaries', linkedTx.dateStr),
      buildDailySummaryDocPayload(summary, uid, reconciliations[linkedTx.dateStr]),
      { merge: true }
    );
  }

  await batch.commit();
}

export async function commitCashDepositAtomic(params: {
  uid: string;
  deposit: CashDepositRecord;
  linkedTx: Transaction;
  wallets: Wallet[];
  rechargeNumbers: RechargeNumber[];
  rechargeLoads: RechargeLoadRecord[];
  bankAccounts?: BankAccount[];
  nextTransactions: Transaction[];
  settings: ShopSettings;
  reconciliations: Record<string, DailyReconciliation>;
}): Promise<void> {
  const {
    uid,
    deposit,
    linkedTx,
    wallets,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts = [],
    nextTransactions,
    settings,
    reconciliations,
  } = params;

  const batch = writeBatch(db);
  batch.set(doc(db, 'cash_deposits', sanitizeId(deposit.id)), {
    ...buildCashDepositPayload(deposit, uid),
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'transactions', sanitizeId(linkedTx.id)), {
    ...buildTransactionDocPayload(linkedTx, uid),
    createdAt: serverTimestamp(),
  });

  const live = computeLiveBalances(
    wallets,
    nextTransactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts
  );
  for (const w of wallets) {
    if (!isCashWalletEntity(w)) continue;
    const wid = sanitizeId(w.id);
    const bal = live.walletBalances[w.id] ?? live.cashBalance;
    batch.set(doc(db, 'wallets', wid), buildWalletDocPayload(w, bal, uid), {
      merge: true,
    });
  }

  const summary = computeDailySummary(
    linkedTx.dateStr,
    wallets,
    nextTransactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts
  );
  batch.set(
    doc(db, 'daily_summaries', linkedTx.dateStr),
    buildDailySummaryDocPayload(summary, uid, reconciliations[linkedTx.dateStr]),
    { merge: true }
  );

  await batch.commit();
}


export async function commitReconciliationAtomic(params: {
  uid: string;
  rec: DailyReconciliation;
  wallets: Wallet[];
  transactions: Transaction[];
  rechargeNumbers: RechargeNumber[];
  rechargeLoads: RechargeLoadRecord[];
  bankAccounts?: BankAccount[];
  settings: ShopSettings;
}): Promise<void> {
  const { uid, rec, wallets, transactions, rechargeNumbers, rechargeLoads, bankAccounts = [], settings } =
    params;
  const summary = computeDailySummary(
    rec.dateStr,
    wallets,
    transactions,
    settings.initialDueReceivable,
    settings.initialPayable,
    rechargeNumbers,
    rechargeLoads,
    bankAccounts
  );
  const batch = writeBatch(db);
  batch.set(
    doc(db, 'daily_summaries', rec.dateStr),
    buildDailySummaryDocPayload(summary, uid, rec),
    { merge: true }
  );
  await batch.commit();
}

export async function commitSettingsAtomic(
  uid: string,
  settings: ShopSettings,
  wallets: Wallet[]
): Promise<void> {
  const normalizedPin = toEnglishDigits(settings.pinCode || '').replace(/[^0-9]/g, '');
  const batch = writeBatch(db);
  batch.set(
    doc(db, 'settings', 'shop'),
    {
      ownerUid: uid,
      shopName: settings.shopName,
      pinEnabled: Boolean(settings.pinEnabled),
      pinCode: normalizedPin,
      ...(settings.counterQuickPinHash
        ? { counterQuickPinHash: settings.counterQuickPinHash }
        : {}),
      numeralMode: settings.numeralMode,
      initialDueReceivable: Number(settings.initialDueReceivable || 0),
      initialPayable: Number(settings.initialPayable || 0),
      defaultCommissionRates: Object.fromEntries(
        wallets.map((w) => [w.id, w.defaultCommissionRate])
      ),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  await batch.commit();
}

const HISTORY_COLLECTIONS_TO_CLEAR = [
  'transactions',
  'bank_transactions',
  'recharge_loads',
  'dues',
  'due_collections',
  'expenses',
  'debt_payments',
  'cash_withdrawals',
  'cash_deposits',
  'daily_summaries',
] as const;

const ACCOUNT_COLLECTIONS_TO_ZERO = [
  'wallets',
  'recharge_numbers',
  'bank_accounts',
] as const;

const MAX_BATCH_OPS = 400;

type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;

async function commitChunkedBatchOps(ops: BatchOp[]): Promise<void> {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      op(batch);
    }
    await batch.commit();
  }
}

/**
 * Strictly one-time data reset:
 * 1. Verifies the current 8-digit Admin PIN via Firebase Auth reauthentication (and pinHash if present).
 * 2. Refuses to run if `settings/shop.oneTimeDataResetCompleted === true`.
 * 3. Zeroes balances on all wallets, recharge_numbers, and bank_accounts without deleting accounts or commissions.
 * 4. Deletes every document in all 10 history/transaction collections via chunked writeBatch (max 400 ops/batch).
 * 5. Permanently locks itself by setting `oneTimeDataResetCompleted: true` on `settings/shop`.
 */
export async function executeOneTimeDataReset(params: {
  user: User;
  owner: AdminOwnerRecord | null;
  currentPin: string;
}): Promise<{ resetAtMs: number }> {
  const { user, owner, currentPin } = params;
  if (!user.email) {
    throw new Error('অ্যাডমিন লগইন সেশন পাওয়া যায়নি।');
  }

  const cleanPin = normalizePinDigits(currentPin).replace(/[^0-9]/g, '');
  if (!/^[0-9]{8}$/.test(cleanPin)) {
    throw new Error('সঠিক ৮ ডিজিটের অ্যাডমিন পিন দিন।');
  }

  // Strict one-time check directly against Firestore
  const settingsRef = doc(db, 'settings', 'shop');
  const settingsSnap = await getDoc(settingsRef);
  if (settingsSnap.exists() && settingsSnap.data()?.oneTimeDataResetCompleted === true) {
    throw new Error(
      'ওয়ান-টাইম ডাটা রিসেট ইতিমধ্যেই একবার সম্পন্ন হয়েছে। এটি পুনরায় ব্যবহার করা যাবে না।'
    );
  }

  // Strict Admin PIN verification via Firebase Auth reauthentication
  try {
    const credential = EmailAuthProvider.credential(user.email, cleanPin);
    await reauthenticateWithCredential(user, credential);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-mismatch'
    ) {
      throw new Error('বর্তমান ৮ ডিজিটের অ্যাডমিন পিন সঠিক নয়।');
    }
    throw new Error(mapAuthErrorMessage(err));
  }

  // Additional SHA-256 hash cross-check when present on admin/owner
  if (owner?.pinHash) {
    const enteredHash = await hashPinSha256(cleanPin);
    if (enteredHash !== owner.pinHash) {
      throw new Error('বর্তমান ৮ ডিজিটের অ্যাডমিন পিন সঠিক নয়।');
    }
  }

  const ops: BatchOp[] = [];

  // 1. Zero balances on wallets, recharge_numbers, bank_accounts (preserve metadata & commissions)
  for (const colName of ACCOUNT_COLLECTIONS_TO_ZERO) {
    const snap = await getDocs(collection(db, colName));
    for (const d of snap.docs) {
      const data = d.data();
      const zeroPatch: Record<string, unknown> = {
        balance: 0,
        openingBalance: 0,
        updatedAt: serverTimestamp(),
      };
      if (data && 'initialBalance' in data) {
        zeroPatch.initialBalance = 0;
      }
      if (data && 'currentBalance' in data) {
        zeroPatch.currentBalance = 0;
      }
      ops.push((batch) => {
        batch.update(d.ref, zeroPatch);
      });
    }
  }

  // 2. Delete all history / transaction documents across all 10 collections
  for (const colName of HISTORY_COLLECTIONS_TO_CLEAR) {
    const snap = await getDocs(collection(db, colName));
    for (const d of snap.docs) {
      ops.push((batch) => {
        batch.delete(d.ref);
      });
    }
  }

  // Commit zeroing & deletions in safe chunks (<= 400 ops each)
  if (ops.length > 0) {
    await commitChunkedBatchOps(ops);
  }

  // 3. Permanently mark one-time reset completed on settings/shop (zero initial due/payable)
  const resetAtMs = Date.now();
  await setDoc(
    settingsRef,
    {
      ownerUid: user.uid,
      initialDueReceivable: 0,
      initialPayable: 0,
      oneTimeDataResetCompleted: true,
      oneTimeDataResetAt: serverTimestamp(),
      oneTimeDataResetAtMs: resetAtMs,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  return { resetAtMs };
}

