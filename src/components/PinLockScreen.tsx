import { useState, type FormEvent } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { SHOP_BRAND_NAME } from '../utils/defaults';
import { toEnglishDigits } from '../utils/format';

interface PinLockScreenProps {
  onUnlock: (pin: string) => boolean | Promise<boolean>;
  onGoogleLogin: () => Promise<void>;
  userEmail?: string | null;
}

export function PinLockScreen({
  onUnlock,
  onGoogleLogin,
  userEmail,
}: PinLockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const normalized = toEnglishDigits(pin.trim()).replace(/[^0-9]/g, '');
    if (!normalized) {
      setError('অনুগ্রহ করে পিন নম্বর দিন।');
      return;
    }
    setSubmitting(true);
    try {
      const ok = await onUnlock(normalized);
      if (!ok) {
        setError('ভুল পিন নম্বর! আবার চেষ্টা করুন।');
        setPin('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-slate-50 flex flex-col items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 text-balance font-serif">
            {SHOP_BRAND_NAME}
          </h1>
          <p className="text-sm text-slate-600">
            মোবাইল ব্যাংকিং হিসাব ও অটোমেশন সফটওয়্যার
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="pin-input"
              className="block text-sm font-medium text-slate-700"
            >
              কাউন্টার কুইক পিন দিন
            </label>
            <input
              id="pin-input"
              type="password"
              inputMode="numeric"
              autoFocus
              value={pin}
              onChange={(e) => {
                setPin(toEnglishDigits(e.target.value).replace(/[^0-9]/g, '').slice(0, 6));
                if (error) setError('');
              }}
              placeholder="••••"
              maxLength={6}
              className="w-full h-12 px-4 text-center text-xl tabular-nums tracking-[0.4em] bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
            />
            {error ? (
              <p className="text-xs font-medium text-red-600" role="alert">
                {error}
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                সেটিংস থেকে নির্ধারিত ৪–৬ ডিজিটের কুইক পিন দিয়ে প্রবেশ করুন
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-12 bg-slate-900 text-white text-sm font-semibold rounded-xl hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            {submitting ? 'যাচাই হচ্ছে...' : 'প্রবেশ করুন'}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-100 space-y-2">
          {userEmail ? (
            <div className="flex items-center justify-center gap-2 text-xs text-emerald-700">
              <ShieldCheck className="w-4 h-4" />
              <span>লগইনকৃত অ্যাডমিন: {userEmail}</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void onGoogleLogin()}
              className="w-full py-2.5 px-4 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              অ্যাডমিন লগইন পেইজে ফিরে যান
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
