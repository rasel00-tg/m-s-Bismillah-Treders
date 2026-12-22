import { useState, type FormEvent } from 'react';
import type { NumeralMode, RechargeNumber, RechargeOperator } from '../types/ledger';
import { isValidBdMobile, normalizeMobileNumber } from '../utils/adminAuth';
import { RECHARGE_OPERATOR_META } from '../utils/defaults';
import { parseFlexibleNumber } from '../utils/format';
import {
  formatPercentFromPerThousand,
  getCommissionPerThousand,
  perThousandToRate,
} from '../utils/ledger';
import { SimOperatorIcon } from './ColorIcons';

interface RechargeNumberFormProps {
  initial?: RechargeNumber | null;
  numeralMode?: NumeralMode;
  submitLabel?: string;
  compact?: boolean;
  onSave: (
    rn: Omit<RechargeNumber, 'id' | 'sortOrder'> & { id?: string }
  ) => Promise<RechargeNumber>;
  onSaved?: (saved: RechargeNumber) => void;
  onCancel?: () => void;
}

export function RechargeNumberForm({
  initial,
  numeralMode = 'bn',
  submitLabel,
  compact = false,
  onSave,
  onSaved,
  onCancel,
}: RechargeNumberFormProps) {
  const [operator, setOperator] = useState<RechargeOperator>(initial?.operator ?? 'gp');
  const [phoneNumber, setPhoneNumber] = useState(initial?.phoneNumber ?? '');
  const [label, setLabel] = useState(initial?.label ?? '');
  const [openingBalanceStr, setOpeningBalanceStr] = useState(
    initial && initial.openingBalance > 0 ? String(initial.openingBalance) : ''
  );
  const [perThousandStr, setPerThousandStr] = useState(
    initial && getCommissionPerThousand(initial) > 0
      ? String(getCommissionPerThousand(initial))
      : ''
  );
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  const perThousandVal = Math.max(0, parseFlexibleNumber(perThousandStr));
  const autoPercentLabel = formatPercentFromPerThousand(perThousandVal, numeralMode);

  const handleSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    setSuccess('');

    const normalizedPhone = normalizeMobileNumber(phoneNumber);
    if (!isValidBdMobile(normalizedPhone)) {
      setError('১১ ডিজিটের সঠিক রিচার্জ মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।');
      return;
    }

    const opMeta = RECHARGE_OPERATOR_META[operator] ?? RECHARGE_OPERATOR_META.all;
    const finalLabel = label.trim() || `${opMeta.label} (${normalizedPhone.slice(-4)})`;
    const parsedOpening = Math.max(0, parseFlexibleNumber(openingBalanceStr));
    const parsedPerThousand = Math.max(0, Math.min(1000, perThousandVal));
    const computedRate = perThousandToRate(parsedPerThousand);

    setSaving(true);
    try {
      const saved = await onSave({
        id: initial?.id,
        operator,
        phoneNumber: normalizedPhone,
        label: finalLabel,
        openingBalance: parsedOpening,
        commissionPerThousand: parsedPerThousand,
        commissionRate: computedRate,
        color: opMeta.color,
      });

      setSuccess(
        initial
          ? 'রিচার্জ নম্বর সফলভাবে আপডেট হয়েছে!'
          : 'নতুন রিচার্জ নম্বর সফলভাবে সেভ হয়েছে!'
      );
      if (!initial) {
        setPhoneNumber('');
        setLabel('');
        setOpeningBalanceStr('');
        setPerThousandStr('');
      }
      onSaved?.(saved);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'রিচার্জ নম্বর সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`${
        compact
          ? 'p-4 rounded-xl bg-sky-50/70 border border-sky-200 space-y-3'
          : 'space-y-4'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <SimOperatorIcon operator={operator} className="w-8 h-8 shrink-0" />
        <h3 className="text-sm font-bold text-slate-900">
          {initial ? 'রিচার্জ নম্বর এডিট করুন' : 'নতুন রিচার্জ নম্বর যোগ করুন'}
        </h3>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label
            htmlFor={`rn-op-${initial?.id ?? 'new'}`}
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            অপারেটর *
          </label>
          <select
            id={`rn-op-${initial?.id ?? 'new'}`}
            value={operator}
            onChange={(e) => setOperator(e.target.value as RechargeOperator)}
            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          >
            {Object.entries(RECHARGE_OPERATOR_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`rn-phone-${initial?.id ?? 'new'}`}
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            রিচার্জ মোবাইল নম্বর (১১ ডিজিট) *
          </label>
          <input
            id={`rn-phone-${initial?.id ?? 'new'}`}
            type="tel"
            inputMode="tel"
            value={phoneNumber}
            onChange={(e) => {
              setPhoneNumber(e.target.value);
              if (error) setError('');
            }}
            placeholder="017XXXXXXXX বা ০১৭XXXXXXXX"
            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div>
          <label
            htmlFor={`rn-label-${initial?.id ?? 'new'}`}
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            নম্বরের নাম / লেবেল (ঐচ্ছিক)
          </label>
          <input
            id={`rn-label-${initial?.id ?? 'new'}`}
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="যেমন: জিপি লোড সিম ১"
            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div>
          <label
            htmlFor={`rn-open-${initial?.id ?? 'new'}`}
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            শুরুর ব্যালেন্স (৳)
          </label>
          <input
            id={`rn-open-${initial?.id ?? 'new'}`}
            type="text"
            inputMode="decimal"
            value={openingBalanceStr}
            onChange={(e) => setOpeningBalanceStr(e.target.value)}
            placeholder="এখানে টাকার পরিমাণ লিখুন"
            className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
      </div>

      {/* Per-Thousand Commission with Auto % Readout */}
      <div>
        <label
          htmlFor={`rn-comm-${initial?.id ?? 'new'}`}
          className="block text-xs font-semibold text-slate-700 mb-1"
        >
          প্রতি হাজারে কমিশন (টাকা)
        </label>
        <div className="flex items-stretch gap-2.5">
          <input
            id={`rn-comm-${initial?.id ?? 'new'}`}
            type="text"
            inputMode="decimal"
            value={perThousandStr}
            onChange={(e) => setPerThousandStr(e.target.value)}
            placeholder="এখানে টাকার পরিমাণ লিখুন"
            className="flex-1 min-w-0 h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <div className="px-3.5 rounded-xl bg-teal-50 border border-teal-200 flex flex-col justify-center shrink-0 text-right">
            <span className="text-[10px] font-medium text-teal-700 leading-tight">
              অটো শতকরা হার
            </span>
            <span className="text-sm font-bold font-mono tabular-nums text-teal-900">
              {autoPercentLabel}
            </span>
          </div>
        </div>
      </div>

      {error && (
        <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2" role="status">
          {success}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
          >
            বাতিল
          </button>
        )}
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSubmit()}
          className="px-5 py-2.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl cursor-pointer disabled:opacity-50"
        >
          {saving
            ? 'সেভ হচ্ছে...'
            : submitLabel ?? (initial ? 'আপডেট করুন' : 'রিচার্জ নম্বর সেভ করুন')}
        </button>
      </div>
    </div>
  );
}
