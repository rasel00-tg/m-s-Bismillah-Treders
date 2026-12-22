import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type {
  Wallet,
  WalletAccountType,
  WalletProvider,
} from '../types/ledger';
import { PROVIDER_META } from '../utils/defaults';
import { parseFlexibleNumber } from '../utils/format';
import {
  formatPercentFromPerThousand,
  getAgentCommissionPerThousand,
  perThousandToRate,
} from '../utils/ledger';

interface WalletModalProps {
  wallet: Wallet | null;
  onSave: (wallet: Omit<Wallet, 'id' | 'sortOrder'> & { id?: string }) => Promise<void>;
  onClose: () => void;
}

const PROVIDER_OPTIONS: { value: WalletProvider; label: string }[] = [
  { value: 'bkash', label: 'বিকাশ (bKash)' },
  { value: 'nagad', label: 'নগদ (Nagad)' },
  { value: 'rocket', label: 'রকেট (Rocket)' },
  { value: 'upay', label: 'উপায় (Upay)' },
  { value: 'flexiload', label: 'ফ্লেক্সিলোড / রিচার্জ' },
  { value: 'bank', label: 'ব্যাংক অ্যাকাউন্ট' },
  { value: 'cash', label: 'নগদ ক্যাশ' },
  { value: 'other', label: 'অন্যান্য' },
];

const ACCOUNT_TYPE_OPTIONS: { value: WalletAccountType; label: string }[] = [
  { value: 'agent', label: 'এজেন্ট (Agent)' },
  { value: 'personal', label: 'পার্সোনাল (Personal)' },
  { value: 'recharge', label: 'রিচার্জ সিম' },
  { value: 'bank', label: 'ব্যাংক' },
  { value: 'cash', label: 'নগদ ক্যাশ' },
];

export function WalletModal({ wallet, onSave, onClose }: WalletModalProps) {
  const [name, setName] = useState(wallet?.name ?? '');
  const [provider, setProvider] = useState<WalletProvider>(wallet?.provider ?? 'bkash');
  const [accountType, setAccountType] = useState<WalletAccountType>(
    wallet?.accountType ?? 'agent'
  );
  const [accountNumber, setAccountNumber] = useState(wallet?.accountNumber ?? '');
  const [agentCompanyName, setAgentCompanyName] = useState(
    wallet?.agentCompanyName ?? ''
  );
  const [openingBalance, setOpeningBalance] = useState(
    wallet && wallet.openingBalance !== 0 ? String(wallet.openingBalance) : ''
  );
  const initialCashIn = wallet ? getAgentCommissionPerThousand(wallet, 'cash_in') : 0;
  const initialCashOut = wallet ? getAgentCommissionPerThousand(wallet, 'cash_out') : 0;
  const [cashInPerThousandStr, setCashInPerThousandStr] = useState(
    wallet && wallet.accountType === 'agent' && initialCashIn > 0
      ? String(initialCashIn)
      : ''
  );
  const [cashOutPerThousandStr, setCashOutPerThousandStr] = useState(
    wallet && wallet.accountType === 'agent' && initialCashOut > 0
      ? String(initialCashOut)
      : ''
  );
  const [color, setColor] = useState(
    wallet?.color ?? PROVIDER_META[provider].color
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const isAgentAccount = !wallet?.isCashWallet && accountType === 'agent' && provider !== 'cash';
  const cashInVal = Math.max(0, Math.min(1000, parseFlexibleNumber(cashInPerThousandStr)));
  const cashOutVal = Math.max(0, Math.min(1000, parseFlexibleNumber(cashOutPerThousandStr)));
  const cashInPercentLabel = formatPercentFromPerThousand(cashInVal, 'bn');
  const cashOutPercentLabel = formatPercentFromPerThousand(cashOutVal, 'bn');

  const handleProviderChange = (nextProvider: WalletProvider) => {
    setProvider(nextProvider);
    setColor(PROVIDER_META[nextProvider].color);
    if (nextProvider === 'cash') {
      setAccountType('cash');
    } else if (nextProvider === 'flexiload') {
      setAccountType('recharge');
    } else if (nextProvider === 'bank') {
      setAccountType('bank');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('অ্যাকাউন্টের নাম লিখুন।');
      return;
    }
    const parsedBalance = parseFlexibleNumber(openingBalance);
    const savedCashInPerThousand = isAgentAccount ? cashInVal : 0;
    const savedCashOutPerThousand = isAgentAccount ? cashOutVal : 0;
    const savedCashInRate = perThousandToRate(savedCashInPerThousand);
    const savedCashOutRate = perThousandToRate(savedCashOutPerThousand);

    setSaving(true);
    try {
      await onSave({
        id: wallet?.id,
        name: name.trim(),
        provider,
        accountType,
        accountNumber: accountNumber.trim() || undefined,
        agentCompanyName: isAgentAccount
          ? agentCompanyName.trim() || PROVIDER_META[provider].label
          : undefined,
        openingBalance: parsedBalance,
        cashInCommissionPerThousand: savedCashInPerThousand,
        cashInCommissionRate: savedCashInRate,
        cashOutCommissionPerThousand: savedCashOutPerThousand,
        cashOutCommissionRate: savedCashOutRate,
        commissionPerThousand: savedCashInPerThousand,
        defaultCommissionRate: savedCashInRate,
        color,
        isCashWallet: wallet?.isCashWallet ?? provider === 'cash',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
    >
      <div className="w-full max-w-[95vw] sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 id="wallet-modal-title" className="text-lg font-bold text-slate-900">
            {wallet ? 'অ্যাকাউন্ট তথ্য এডিট করুন' : 'নতুন ওয়ালেট / ব্যাংক যোগ করুন'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="wallet-name"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              অ্যাকাউন্টের নাম *
            </label>
            <input
              id="wallet-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="যেমন: বিকাশ (এজেন্ট-২) বা ডাচ-বাংলা ব্যাংক"
              className="w-full h-11 px-3.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="wallet-provider"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                সার্ভিস / প্রোভাইডার
              </label>
              <select
                id="wallet-provider"
                value={provider}
                onChange={(e) =>
                  handleProviderChange(e.target.value as WalletProvider)
                }
                disabled={wallet?.isCashWallet}
                className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {PROVIDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="wallet-type"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                অ্যাকাউন্টের ধরন
              </label>
              <select
                id="wallet-type"
                value={accountType}
                onChange={(e) =>
                  setAccountType(e.target.value as WalletAccountType)
                }
                disabled={wallet?.isCashWallet}
                className="w-full h-11 px-3 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {ACCOUNT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="wallet-number"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                মোবাইল / অ্যাকাউন্ট নম্বর
              </label>
              <input
                id="wallet-number"
                type="text"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="017XXXXXXXX"
                className="w-full h-11 px-3.5 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label
                htmlFor="wallet-opening"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                শুরুর ব্যালেন্স (৳)
              </label>
              <input
                id="wallet-opening"
                type="text"
                inputMode="decimal"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                placeholder="এখানে টাকার পরিমাণ লিখুন"
                className="w-full h-11 px-3.5 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          {/* Agent-Only Separate Cash-In & Cash-Out Commission Fields */}
          {isAgentAccount ? (
            <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-3.5">
              <div>
                <p className="text-xs font-bold text-emerald-900">
                  এজেন্ট তথ্য ও কমিশন সেটিংস (প্রতি হাজারে টাকা)
                </p>
                <p className="text-[11px] text-emerald-700">
                  প্রতি হাজারে টাকা দিলে পাশে অটো শতকরা হার (%) দেখাবে (প্রতি হাজারে টাকা ÷ ১০)
                </p>
              </div>

              <div>
                <label
                  htmlFor="wallet-agent-company"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  এজেন্ট কোম্পানির নাম (B2B / ডিস্ট্রিবিউটর)
                </label>
                <input
                  id="wallet-agent-company"
                  type="text"
                  value={agentCompanyName}
                  onChange={(e) => setAgentCompanyName(e.target.value)}
                  placeholder={`যেমন: ${PROVIDER_META[provider].label}`}
                  className="w-full h-11 px-3.5 border border-emerald-200 bg-white rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label
                  htmlFor="wallet-cashin-rate"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  ক্যাশ-ইন কমিশন (প্রতি হাজারে টাকা)
                </label>
                <div className="flex items-stretch gap-2">
                  <input
                    id="wallet-cashin-rate"
                    type="text"
                    inputMode="decimal"
                    value={cashInPerThousandStr}
                    onChange={(e) => setCashInPerThousandStr(e.target.value)}
                    placeholder="এখানে টাকার পরিমাণ লিখুন"
                    className="flex-1 min-w-0 h-11 px-3.5 border border-emerald-200 bg-white rounded-xl text-sm font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <div className="px-3.5 rounded-xl bg-emerald-100/80 border border-emerald-200 flex flex-col justify-center shrink-0 text-right min-w-[78px]">
                    <span className="text-[10px] font-medium text-emerald-800 leading-tight">
                      অটো হার
                    </span>
                    <span
                      data-testid="wallet-cashin-percent"
                      className="text-xs font-bold font-mono tabular-nums text-emerald-950"
                    >
                      {cashInPercentLabel}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="wallet-cashout-rate"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  ক্যাশ-আউট কমিশন (প্রতি হাজারে টাকা)
                </label>
                <div className="flex items-stretch gap-2">
                  <input
                    id="wallet-cashout-rate"
                    type="text"
                    inputMode="decimal"
                    value={cashOutPerThousandStr}
                    onChange={(e) => setCashOutPerThousandStr(e.target.value)}
                    placeholder="এখানে টাকার পরিমাণ লিখুন"
                    className="flex-1 min-w-0 h-11 px-3.5 border border-emerald-200 bg-white rounded-xl text-sm font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <div className="px-3.5 rounded-xl bg-orange-50 border border-orange-200 flex flex-col justify-center shrink-0 text-right min-w-[78px]">
                    <span className="text-[10px] font-medium text-orange-800 leading-tight">
                      অটো হার
                    </span>
                    <span
                      data-testid="wallet-cashout-percent"
                      className="text-xs font-bold font-mono tabular-nums text-orange-950"
                    >
                      {cashOutPercentLabel}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              পার্সোনাল বা নন-এজেন্ট অ্যাকাউন্টের জন্য কোনো কমিশন রেট নেই (কমিশন স্বয়ংক্রিয়ভাবে ০ থাকবে)।
            </div>
          )}

          <div>
            <label
              htmlFor="wallet-color"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              ব্র্যান্ড কালার
            </label>
            <div className="flex items-center gap-2 h-11">
              <input
                id="wallet-color"
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-11 h-11 rounded-lg border border-slate-200 cursor-pointer"
              />
              <span className="text-xs font-mono text-slate-600">{color}</span>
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
              className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              {saving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
