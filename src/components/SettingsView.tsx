import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Clock,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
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
import {
  validateAdminUpdateInput,
  type AdminOwnerRecord,
} from '../utils/adminAuth';
import { RECHARGE_OPERATOR_META } from '../utils/defaults';
import {
  exportJsonBackup,
  parseJsonBackup,
  type ShopBackupPayload,
} from '../utils/export';
import {
  formatDateTimeDhaka,
  formatMoney,
  toEnglishDigits,
} from '../utils/format';
import {
  formatPercentFromPerThousand,
  getAgentCommissionPerThousand,
  getCommissionPerThousand,
} from '../utils/ledger';
import { ProviderColorIcon, SimOperatorIcon } from './ColorIcons';
import { ExportDataModal } from './ExportDataModal';
import { RechargeNumberForm } from './RechargeNumberForm';

interface SettingsViewProps {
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
  user: User | null;
  adminOwner: AdminOwnerRecord | null;
  cloudError: string | null;
  onUpdateSettings: (partial: Partial<ShopSettings>) => Promise<void>;
  onUpdateAdminSecurity: (params: {
    currentPin: string;
    newPhone: string;
    newPin?: string;
  }) => Promise<void>;
  onAddWallet: () => void;
  onEditWallet: (w: Wallet) => void;
  onSaveRechargeNumber: (
    rn: Omit<RechargeNumber, 'id' | 'sortOrder'> & { id?: string }
  ) => Promise<RechargeNumber>;
  onDeleteRechargeNumber: (id: string) => Promise<void>;
  onRestoreBackup: (payload: ShopBackupPayload) => Promise<void>;
  onLockNow: () => void;
  onLogout: () => Promise<void>;
}

export function SettingsView({
  settings,
  wallets,
  rechargeNumbers,
  bankAccounts,
  transactions,
  rechargeLoads,
  dues,
  dueCollections,
  expensesLog,
  debtPayments,
  cashWithdrawals,
  cashDeposits,
  reconciliations,
  user,
  adminOwner,
  cloudError,
  onUpdateSettings,
  onUpdateAdminSecurity,
  onAddWallet,
  onEditWallet,
  onSaveRechargeNumber,
  onDeleteRechargeNumber,
  onRestoreBackup,
  onLockNow,
  onLogout,
}: SettingsViewProps) {
  const [shopName, setShopName] = useState(settings.shopName);
  const [pinEnabled, setPinEnabled] = useState(settings.pinEnabled);
  const [pinCode, setPinCode] = useState(settings.pinCode);
  const [showCounterPin, setShowCounterPin] = useState(false);
  const [numeralMode, setNumeralMode] = useState<NumeralMode>(settings.numeralMode);
  const [generalSaving, setGeneralSaving] = useState(false);
  const [generalError, setGeneralError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [restoreError, setRestoreError] = useState('');
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [currentAdminPin, setCurrentAdminPin] = useState('');
  const [adminPhone, setAdminPhone] = useState(adminOwner?.phone ?? '');
  const [newAdminPin, setNewAdminPin] = useState('');
  const [confirmNewAdminPin, setConfirmNewAdminPin] = useState('');
  const [showAdminPins, setShowAdminPins] = useState(false);
  const [adminSecLoading, setAdminSecLoading] = useState(false);
  const [adminSecError, setAdminSecError] = useState('');
  const [adminSecSuccess, setAdminSecSuccess] = useState('');

  const [showAddRechargeForm, setShowAddRechargeForm] = useState(false);
  const [editingRecharge, setEditingRecharge] = useState<RechargeNumber | null>(null);

  // Sync local form fields whenever live settings/adminOwner arrive from Firestore
  useEffect(() => {
    setShopName(settings.shopName);
    setPinEnabled(settings.pinEnabled);
    setPinCode(toEnglishDigits(settings.pinCode || '').replace(/[^0-9]/g, ''));
    setNumeralMode(settings.numeralMode);
  }, [settings.shopName, settings.pinEnabled, settings.pinCode, settings.numeralMode]);

  useEffect(() => {
    if (adminOwner?.phone !== undefined) {
      setAdminPhone(adminOwner.phone);
    }
  }, [adminOwner?.phone]);

  const handleSaveGeneral = async (e: FormEvent) => {
    e.preventDefault();
    setGeneralError('');
    setStatusMsg('');

    const cleanedPin = toEnglishDigits(pinCode.trim()).replace(/[^0-9]/g, '');
    if (pinEnabled && (cleanedPin.length < 4 || cleanedPin.length > 6)) {
      setGeneralError('কাউন্টার কুইক পিন অবশ্যই ৪ থেকে ৬ সংখ্যার হতে হবে।');
      return;
    }

    setGeneralSaving(true);
    try {
      await onUpdateSettings({
        shopName: shopName.trim() || 'এম.এস বিসমিল্লাহ ট্রেডার্স',
        pinEnabled,
        pinCode: cleanedPin || settings.pinCode,
        numeralMode,
      });
      setPinCode(cleanedPin || settings.pinCode);
      setStatusMsg(
        pinEnabled
          ? 'কাউন্টার কুইক পিন ও সেটিংস সফলভাবে সংরক্ষিত হয়েছে!'
          : 'সেটিংস সফলভাবে সংরক্ষিত হয়েছে!'
      );
      setTimeout(() => setStatusMsg(''), 4000);
    } catch (err) {
      setGeneralError(
        err instanceof Error
          ? err.message
          : 'সেটিংস সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।'
      );
    } finally {
      setGeneralSaving(false);
    }
  };

  const handleDownloadJson = () => {
    exportJsonBackup({
      version: 1,
      exportedAt: new Date().toISOString(),
      shopName: settings.shopName,
      settings,
      wallets,
      transactions,
      dues,
      reconciliations,
    });
  };

  const handleRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreError('');
    try {
      const text = await file.text();
      const payload = parseJsonBackup(text);
      await onRestoreBackup(payload);
      setStatusMsg('ব্যাকআপ থেকে সকল ডেটা সফলভাবে রিস্টোর সম্পন্ন হয়েছে!');
      setTimeout(() => setStatusMsg(''), 3500);
    } catch (err) {
      setRestoreError(
        err instanceof Error ? err.message : 'ব্যাকআপ ফাইল পড়া যায়নি।'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleUpdateAdminSecurity = async (e: FormEvent) => {
    e.preventDefault();
    setAdminSecError('');
    setAdminSecSuccess('');

    const validated = validateAdminUpdateInput({
      currentPin: currentAdminPin,
      phone: adminPhone,
      newPin: newAdminPin,
      confirmNewPin: confirmNewAdminPin,
    });

    if (!validated.ok) {
      setAdminSecError(validated.error);
      return;
    }

    setAdminSecLoading(true);
    try {
      await onUpdateAdminSecurity({
        currentPin: validated.currentPin,
        newPhone: validated.phone,
        newPin: validated.newPin,
      });
      setCurrentAdminPin('');
      setNewAdminPin('');
      setConfirmNewAdminPin('');
      setAdminPhone(validated.phone);
      setAdminSecSuccess(
        validated.newPin
          ? 'অ্যাডমিনের মোবাইল নম্বর ও ৮ ডিজিটের পিন সফলভাবে আপডেট হয়েছে!'
          : 'অ্যাডমিনের মোবাইল নম্বর সফলভাবে আপডেট হয়েছে!'
      );
      setTimeout(() => setAdminSecSuccess(''), 5000);
    } catch (err) {
      setAdminSecError(
        err instanceof Error ? err.message : 'অ্যাডমিন তথ্য আপডেট করা যায়নি।'
      );
    } finally {
      setAdminSecLoading(false);
    }
  };

  const lastPinChangeText = adminOwner?.pinUpdatedAt
    ? formatDateTimeDhaka(adminOwner.pinUpdatedAt, settings.numeralMode)
    : 'এখনো পরিবর্তন করা হয়নি';

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-8 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 font-serif">
            সেটিংস, ওয়ালেট ও ব্যাকআপ
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            সংখ্যা ফরম্যাট, অ্যাডমিন সেশন, পিন লক এবং ডেটা ব্যাকআপ নিয়ন্ত্রণ করুন
          </p>
        </div>

        <div className="flex items-center gap-2 self-start">
          {settings.pinEnabled && (
            <button
              type="button"
              onClick={onLockNow}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-white border border-slate-200 text-slate-800 rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>স্ক্রিন লক</span>
            </button>
          )}
          {user && (
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-xl hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>লগআউট</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* General & Counter Quick PIN Settings */}
        <form
          onSubmit={(e) => void handleSaveGeneral(e)}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900 font-serif">
            দোকান, ভাষা ও নিরাপত্তা সেটিংস
          </h2>

          <div>
            <label
              htmlFor="set-shop-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              দোকানের নাম
            </label>
            <input
              id="set-shop-name"
              type="text"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="w-full h-11 px-3.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700">
              সংখ্যার ধরন (বাংলা / ইংরেজি)
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setNumeralMode('bn');
                  void onUpdateSettings({ numeralMode: 'bn' });
                }}
                className={`py-2.5 text-xs font-semibold rounded-xl cursor-pointer ${
                  numeralMode === 'bn'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                বাংলা সংখ্যা (১২৩)
              </button>
              <button
                type="button"
                onClick={() => {
                  setNumeralMode('en');
                  void onUpdateSettings({ numeralMode: 'en' });
                }}
                className={`py-2.5 text-xs font-semibold rounded-xl cursor-pointer ${
                  numeralMode === 'en'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                English Digits (123)
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  কাউন্টার কুইক পিন লক
                </p>
                <p className="text-xs text-slate-500">
                  দোকানের কাউন্টার থেকে উঠলে দ্রুত স্ক্রিন লক করার সুবিধা
                </p>
              </div>
              <input
                type="checkbox"
                checked={pinEnabled}
                onChange={(e) => {
                  setPinEnabled(e.target.checked);
                  setGeneralError('');
                }}
                aria-label="পিন লক চালু করুন"
                className="w-5 h-5 accent-emerald-700 cursor-pointer shrink-0"
              />
            </div>

            {pinEnabled && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="set-pin"
                    className="block text-xs font-medium text-slate-700"
                  >
                    নিরাপত্তা পিন (৪–৬ সংখ্যা)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCounterPin((prev) => !prev)}
                    aria-label={showCounterPin ? 'কুইক পিন লুকান' : 'কুইক পিন দেখুন'}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    {showCounterPin ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>লুকান</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>দেখুন</span>
                      </>
                    )}
                  </button>
                </div>
                <input
                  id="set-pin"
                  type={showCounterPin ? 'text' : 'password'}
                  inputMode="numeric"
                  value={pinCode}
                  onChange={(e) => {
                    const cleaned = toEnglishDigits(e.target.value)
                      .replace(/[^0-9]/g, '')
                      .slice(0, 6);
                    setPinCode(cleaned);
                    setGeneralError('');
                  }}
                  placeholder="৪–৬ ডিজিটের পিন দিন"
                  maxLength={6}
                  className="w-full h-10 px-3 border border-slate-200 rounded-xl text-sm tabular-nums tracking-widest bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            )}
          </div>

          {generalError && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700"
            >
              {generalError}
            </div>
          )}

          {statusMsg && (
            <div
              role="status"
              className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800"
            >
              {statusMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={generalSaving}
            className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl cursor-pointer disabled:opacity-50"
          >
            {generalSaving ? 'সংরক্ষণ হচ্ছে...' : 'পরিবর্তন সংরক্ষণ করুন'}
          </button>
        </form>

        {/* Admin Security & Data Backup */}
        <div className="space-y-6">
          {cloudError && (
            <div
              className="bg-red-50 border border-red-200 rounded-2xl p-4 text-xs text-red-700"
              role="alert"
            >
              {cloudError}
            </div>
          )}

          {/* Admin 8-Digit PIN & Phone Update */}
          <form
            onSubmit={(e) => void handleUpdateAdminSecurity(e)}
            className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <KeyRound className="w-5 h-5 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900 font-serif">
                    অ্যাডমিন পিন ও মোবাইল নম্বর পরিবর্তন
                  </h2>
                  <p className="text-xs text-slate-500 break-all">
                    {adminOwner?.email
                      ? `নিবন্ধিত জিমেইল: ${adminOwner.email}`
                      : 'বর্তমান ৮ ডিজিটের পিন যাচাই করে তথ্য আপডেট করুন'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAdminPins((prev) => !prev)}
                aria-label={showAdminPins ? 'পিন লুকান' : 'পিন দেখুন'}
                className="p-2 text-slate-500 hover:text-slate-900 cursor-pointer rounded-lg hover:bg-slate-100 shrink-0"
              >
                {showAdminPins ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>

            <div>
              <label
                htmlFor="admin-current-pin"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                বর্তমান ৮ ডিজিটের পিন (বাধ্যতামূলক)
              </label>
              <input
                id="admin-current-pin"
                type={showAdminPins ? 'text' : 'password'}
                inputMode="numeric"
                maxLength={8}
                value={currentAdminPin}
                onChange={(e) =>
                  setCurrentAdminPin(
                    toEnglishDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 8)
                  )
                }
                placeholder="বর্তমান ৮ ডিজিটের পিন দিন"
                className="w-full h-10 px-3 border border-slate-200 rounded-xl text-sm tabular-nums tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label
                htmlFor="admin-phone-update"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                অ্যাডমিন মোবাইল নম্বর (১১ ডিজিট)
              </label>
              <input
                id="admin-phone-update"
                type="tel"
                inputMode="tel"
                value={adminPhone}
                onChange={(e) =>
                  setAdminPhone(
                    toEnglishDigits(e.target.value).replace(/[^\d]/g, '').slice(0, 11)
                  )
                }
                placeholder="017XXXXXXXX"
                className="w-full h-10 px-3 border border-slate-200 rounded-xl text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="admin-new-pin"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  নতুন ৮ ডিজিটের পিন (ঐচ্ছিক)
                </label>
                <input
                  id="admin-new-pin"
                  type={showAdminPins ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={8}
                  value={newAdminPin}
                  onChange={(e) =>
                    setNewAdminPin(
                      toEnglishDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 8)
                    )
                  }
                  placeholder="নতুন ৮ সংখ্যা"
                  className="w-full h-10 px-3 border border-slate-200 rounded-xl text-sm tabular-nums tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-confirm-new-pin"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  নতুন পিন নিশ্চিত করুন
                </label>
                <input
                  id="admin-confirm-new-pin"
                  type={showAdminPins ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={8}
                  value={confirmNewAdminPin}
                  onChange={(e) =>
                    setConfirmNewAdminPin(
                      toEnglishDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 8)
                    )
                  }
                  placeholder="পুনরায় দিন"
                  className="w-full h-10 px-3 border border-slate-200 rounded-xl text-sm tabular-nums tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            {/* Last PIN Change Timestamp */}
            <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs text-slate-700">
              <Clock className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="leading-snug">
                <strong className="font-semibold text-slate-900">
                  সর্বশেষ পিন পরিবর্তন:
                </strong>{' '}
                {lastPinChangeText}
              </span>
            </div>

            {adminSecError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700"
              >
                {adminSecError}
              </div>
            )}
            {adminSecSuccess && (
              <div
                role="status"
                className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800"
              >
                {adminSecSuccess}
              </div>
            )}

            <button
              type="submit"
              disabled={adminSecLoading || !user}
              className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
            >
              {adminSecLoading ? 'আপডেট হচ্ছে...' : 'অ্যাডমিন পিন ও নম্বর আপডেট করুন'}
            </button>
          </form>

          {/* Data Export & Backup */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 font-serif">
                ব্যাকআপ ও এক্সপোর্ট (Excel / CSV / JSON)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                তারিখ অনুযায়ী বা সকল ডাটা Excel (.xlsx) / CSV (.csv) ফাইলে সেভ এবং JSON
                ব্যাকআপ ডাউনলোড বা রিস্টোর করুন
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => setExportModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl hover:bg-emerald-100 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>সকল ডাটা Excel / CSV ফাইলে সেভ</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-white border border-slate-200 text-slate-800 rounded-xl hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>JSON ব্যাকআপ ডাউনলোড</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-emerald-700 text-white rounded-xl hover:bg-emerald-800 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>JSON রিস্টোর করুন</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleRestoreFile(e)}
                className="hidden"
              />
            </div>

            {restoreError && (
              <p className="text-xs font-medium text-red-600" role="alert">
                {restoreError}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Wallets Management Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif">
              মোবাইল ব্যাংকিং ও অ্যাকাউন্ট তালিকা
            </h2>
            <p className="text-xs text-slate-500">
              নতুন ওয়ালেট বা ব্যাংক অ্যাকাউন্ট যোগ অথবা প্রারম্ভিক ব্যালেন্স এডিট করুন
            </p>
          </div>
          <button
            type="button"
            onClick={onAddWallet}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-xl hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন ওয়ালেট যোগ</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {wallets.map((w) => {
            const isAgent = !w.isCashWallet && w.accountType === 'agent';
            const cashInPT = getAgentCommissionPerThousand(w, 'cash_in');
            const cashOutPT = getAgentCommissionPerThousand(w, 'cash_out');
            return (
              <div
                key={w.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ProviderColorIcon provider={w.provider} className="w-8 h-8 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {w.name}
                    </p>
                    <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span>
                        শুরুর ব্যালেন্স:{' '}
                        {formatMoney(w.openingBalance, settings.numeralMode)}
                      </span>
                      {isAgent ? (
                        <>
                          <span>·</span>
                          <span className="font-semibold text-emerald-700 tabular-nums">
                            ক্যাশ-ইন: {formatMoney(cashInPT, settings.numeralMode)} (
                            {formatPercentFromPerThousand(cashInPT, settings.numeralMode)})
                          </span>
                          <span>·</span>
                          <span className="font-semibold text-orange-700 tabular-nums">
                            ক্যাশ-আউট: {formatMoney(cashOutPT, settings.numeralMode)} (
                            {formatPercentFromPerThousand(cashOutPT, settings.numeralMode)})
                          </span>
                        </>
                      ) : (
                        <>
                          <span>·</span>
                          <span className="text-slate-500">
                            {w.isCashWallet
                              ? 'নগদ ক্যাশ'
                              : w.accountType === 'personal'
                              ? 'পার্সোনাল (কমিশন ০)'
                              : 'কমিশন ০'}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onEditWallet(w)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer shrink-0"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>এডিট</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recharge SIM / Numbers Management Card */}
      <div className="bg-white border border-sky-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-sky-100 bg-sky-50/40 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-serif">
              রিচার্জ সিম / নম্বর তালিকা
            </h2>
            <p className="text-xs text-slate-500">
              মোবাইল রিচার্জের জন্য নতুন সিম নম্বর যোগ, এডিট অথবা মুছে ফেলুন
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingRecharge(null);
              setShowAddRechargeForm((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-sky-600 text-white rounded-xl hover:bg-sky-700 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>
              {showAddRechargeForm && !editingRecharge
                ? 'ফর্ম বন্ধ করুন'
                : 'নতুন রিচার্জ নম্বর যোগ করুন'}
            </span>
          </button>
        </div>

        {(showAddRechargeForm || editingRecharge) && (
          <div className="p-5 border-b border-sky-100 bg-sky-50/25">
            <RechargeNumberForm
              key={editingRecharge?.id ?? 'settings-new-rn'}
              initial={editingRecharge}
              numeralMode={settings.numeralMode}
              onSave={onSaveRechargeNumber}
              onSaved={() => {
                if (editingRecharge) setEditingRecharge(null);
              }}
              onCancel={() => {
                setEditingRecharge(null);
                setShowAddRechargeForm(false);
              }}
            />
          </div>
        )}

        {rechargeNumbers.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            কোনো রিচার্জ সিম / নম্বর এখনো যোগ করা হয়নি। উপরের বাটনে ক্লিক করে যোগ করুন।
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {rechargeNumbers.map((rn) => {
              const perThousand = getCommissionPerThousand(rn);
              return (
                <div
                  key={rn.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <SimOperatorIcon operator={rn.operator} className="w-8 h-8 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {rn.label}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        <span className="tabular-nums">
                          {rn.phoneNumber || RECHARGE_OPERATOR_META[rn.operator].label}
                        </span>
                        {' · '}শুরুর ব্যালেন্স:{' '}
                        {formatMoney(rn.openingBalance, settings.numeralMode)} · প্রতি হাজারে{' '}
                        <span className="font-semibold text-teal-700 tabular-nums">
                          {formatMoney(perThousand, settings.numeralMode)} (
                          {formatPercentFromPerThousand(perThousand, settings.numeralMode)})
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddRechargeForm(false);
                        setEditingRecharge(rn);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>এডিট</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingRecharge?.id === rn.id) setEditingRecharge(null);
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

      {exportModalOpen && (
        <ExportDataModal
          numeralMode={settings.numeralMode}
          transactions={transactions}
          rechargeLoads={rechargeLoads}
          dues={dues}
          dueCollections={dueCollections}
          expensesLog={expensesLog}
          debtPayments={debtPayments}
          cashWithdrawals={cashWithdrawals}
          cashDeposits={cashDeposits}
          wallets={wallets}
          rechargeNumbers={rechargeNumbers}
          bankAccounts={bankAccounts}
          onClose={() => setExportModalOpen(false)}
        />
      )}
    </div>
  );
}
