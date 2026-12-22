import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { BankAccount } from '../types/ledger';
import { BANGLADESH_BANKS } from '../utils/defaults';
import { parseFlexibleNumber } from '../utils/format';
import { BankBrandIcon } from './ColorIcons';

interface BankAccountModalProps {
  bankAccount: BankAccount | null;
  onSave: (
    bank: Omit<BankAccount, 'id' | 'sortOrder'> & { id?: string }
  ) => Promise<void>;
  onClose: () => void;
}

const DEFAULT_BANK_COLOR = '#0F766E';

export function BankAccountModal({
  bankAccount,
  onSave,
  onClose,
}: BankAccountModalProps) {
  const matchedPreset = bankAccount
    ? BANGLADESH_BANKS.find(
        (b) => b.name.toLowerCase() === bankAccount.bankName.trim().toLowerCase()
      )
    : undefined;

  const [selectedPreset, setSelectedPreset] = useState<string>(
    matchedPreset?.name ?? (bankAccount ? 'custom' : '')
  );
  const [bankName, setBankName] = useState(bankAccount?.bankName ?? '');
  const [accountHolderName, setAccountHolderName] = useState(
    bankAccount?.accountHolderName ?? ''
  );
  const [accountNumber, setAccountNumber] = useState(
    bankAccount?.accountNumber ?? ''
  );
  const [branchOrRouting, setBranchOrRouting] = useState(
    bankAccount?.branchOrRouting ?? ''
  );
  const [openingBalance, setOpeningBalance] = useState(
    bankAccount && bankAccount.openingBalance !== 0
      ? String(bankAccount.openingBalance)
      : ''
  );
  const [color, setColor] = useState(
    bankAccount?.color ?? matchedPreset?.color ?? DEFAULT_BANK_COLOR
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handlePresetChange = (value: string) => {
    setSelectedPreset(value);
    if (value && value !== 'custom') {
      const preset = BANGLADESH_BANKS.find((b) => b.name === value);
      if (preset) {
        setBankName(preset.name);
        setColor(preset.color);
      }
    } else if (value === 'custom' && !bankAccount) {
      setBankName('');
    }
    setError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanBankName = bankName.trim();
    const cleanAccountNumber = accountNumber.trim();
    if (!cleanBankName) {
      setError('ব্যাংকের নাম লিখুন অথবা তালিকা থেকে নির্বাচন করুন।');
      return;
    }
    if (!cleanAccountNumber) {
      setError('ব্যাংক অ্যাকাউন্ট নম্বর লিখুন।');
      return;
    }

    const parsedOpening = parseFlexibleNumber(openingBalance);
    setSaving(true);
    setError('');
    try {
      await onSave({
        id: bankAccount?.id,
        bankName: cleanBankName,
        accountHolderName: accountHolderName.trim() || undefined,
        accountNumber: cleanAccountNumber,
        branchOrRouting: branchOrRouting.trim() || undefined,
        openingBalance: Number.isFinite(parsedOpening) ? parsedOpening : 0,
        color: color || DEFAULT_BANK_COLOR,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ব্যাংক অ্যাকাউন্ট সংরক্ষণ করা যায়নি।'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bank-modal-title"
    >
      <div className="w-full max-w-[95vw] sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <BankBrandIcon color={color} className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <h2
                id="bank-modal-title"
                className="text-lg font-bold text-slate-900 truncate"
              >
                {bankAccount
                  ? 'ব্যাংক অ্যাকাউন্ট এডিট করুন'
                  : 'নতুন ব্যাংক অ্যাকাউন্ট যোগ করুন'}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {bankName.trim() || 'ব্যাংকের তথ্য দিয়ে অ্যাকাউন্ট যুক্ত করুন'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="bank-preset"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              জনপ্রিয় ব্যাংক নির্বাচন করুন
            </label>
            <select
              id="bank-preset"
              value={selectedPreset}
              onChange={(e) => handlePresetChange(e.target.value)}
              className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="">-- ব্যাংক নির্বাচন করুন --</option>
              {BANGLADESH_BANKS.map((bank) => (
                <option key={bank.shortCode} value={bank.name}>
                  {bank.name}
                </option>
              ))}
              <option value="custom">অন্যান্য ব্যাংক (নিজে লিখুন)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="bank-name"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              ব্যাংকের নাম *
            </label>
            <input
              id="bank-name"
              type="text"
              value={bankName}
              onChange={(e) => {
                setBankName(e.target.value);
                setError('');
              }}
              placeholder="যেমন: ইসলামী ব্যাংক, ডাচ-বাংলা ব্যাংক"
              className="w-full h-11 px-3.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="bank-holder-name"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                অ্যাকাউন্টের নাম / হোল্ডার (ঐচ্ছিক)
              </label>
              <input
                id="bank-holder-name"
                type="text"
                value={accountHolderName}
                onChange={(e) => setAccountHolderName(e.target.value)}
                placeholder="যেমন: এম.এস বিসমিল্লাহ ট্রেডার্স"
                className="w-full h-11 px-3.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="bank-account-number"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                অ্যাকাউন্ট নম্বর *
              </label>
              <input
                id="bank-account-number"
                type="text"
                value={accountNumber}
                onChange={(e) => {
                  setAccountNumber(e.target.value);
                  setError('');
                }}
                placeholder="যেমন: 2050XXXXXXXX"
                className="w-full h-11 px-3.5 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="bank-branch-routing"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                শাখা / রাউটিং নম্বর (ঐচ্ছিক)
              </label>
              <input
                id="bank-branch-routing"
                type="text"
                value={branchOrRouting}
                onChange={(e) => setBranchOrRouting(e.target.value)}
                placeholder="যেমন: মতিঝিল শাখা / 125274568"
                className="w-full h-11 px-3.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="bank-opening-balance"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                শুরুর ব্যালেন্স (৳)
              </label>
              <input
                id="bank-opening-balance"
                type="text"
                inputMode="decimal"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                placeholder="এখানে টাকার পরিমাণ লিখুন"
                className="w-full h-11 px-3.5 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="bank-color"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              ব্র্যান্ড কালার
            </label>
            <div className="flex items-center gap-3">
              <input
                id="bank-color"
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-11 h-11 rounded-lg border border-slate-200 cursor-pointer shrink-0"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {BANGLADESH_BANKS.slice(0, 8).map((preset) => (
                  <button
                    key={preset.shortCode}
                    type="button"
                    onClick={() => setColor(preset.color)}
                    title={preset.name}
                    aria-label={preset.name}
                    className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform hover:scale-110 ${
                      color.toLowerCase() === preset.color.toLowerCase()
                        ? 'border-slate-900 scale-110'
                        : 'border-white shadow-xs'
                    }`}
                    style={{ backgroundColor: preset.color }}
                  />
                ))}
              </div>
              <span className="text-xs font-mono text-slate-500 ml-auto">
                {color}
              </span>
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-red-600" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              {saving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
