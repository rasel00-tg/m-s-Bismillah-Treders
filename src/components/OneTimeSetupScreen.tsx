import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Mail, Phone, ShieldCheck } from 'lucide-react';
import { SHOP_BRAND_NAME } from '../utils/defaults';
import { validateAdminSetupInput, type AdminOwnerRecord } from '../utils/adminAuth';
import {
  completeOneTimeAdminSetup,
  mapAuthErrorMessage,
} from '../services/firestoreLedger';

interface OneTimeSetupScreenProps {
  onSetupComplete: (owner: AdminOwnerRecord) => void;
}

export function OneTimeSetupScreen({ onSetupComplete }: OneTimeSetupScreenProps) {
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validation = validateAdminSetupInput({
      email,
      phone,
      pin,
      confirmPin,
    });

    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setError('');
    setLoading(true);
    try {
      const created = await completeOneTimeAdminSetup({
        email: validation.email,
        phone: validation.phone,
        pin: validation.pin,
      });
      onSetupComplete(created);
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 text-balance">
            {SHOP_BRAND_NAME}
          </h1>
          <p className="text-sm font-medium text-slate-700">
            প্রাথমিক অ্যাডমিন সেটআপ (One-Time Setup)
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            দোকানের প্রধান অ্যাডমিন অ্যাকাউন্ট একবারের জন্য সেটআপ করুন। সেটআপ সম্পন্ন
            হলে এই পেজটি স্থায়ীভাবে বন্ধ হয়ে যাবে।
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="setup-email"
              className="block text-sm font-medium text-slate-700"
            >
              জিমেইল (Gmail)
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="setup-email"
                type="email"
                autoComplete="email"
                autoFocus
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@gmail.com"
                className="w-full h-11 pl-10 pr-3.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="setup-phone"
              className="block text-sm font-medium text-slate-700"
            >
              মোবাইল নম্বর (১১ ডিজিট)
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="setup-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="017XXXXXXXX বা ০১৭XXXXXXXX"
                className="w-full h-11 pl-10 pr-3.5 border border-slate-200 rounded-xl text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="setup-pin"
              className="block text-sm font-medium text-slate-700"
            >
              ৮ ডিজিটের পিন (0-9)
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="setup-pin"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={8}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 8))}
                placeholder="৮ সংখ্যার পিন দিন"
                className="w-full h-11 pl-10 pr-11 border border-slate-200 rounded-xl text-sm font-mono tabular-nums tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                aria-label={showPin ? 'পিন লুকান' : 'পিন দেখুন'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="setup-confirm-pin"
              className="block text-sm font-medium text-slate-700"
            >
              পিন নিশ্চিত করুন (Confirm 8-Digit PIN)
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="setup-confirm-pin"
                type={showConfirmPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={8}
                required
                value={confirmPin}
                onChange={(e) =>
                  setConfirmPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 8))
                }
                placeholder="পুনরায় ৮ সংখ্যার পিন লিখুন"
                className="w-full h-11 pl-10 pr-11 border border-slate-200 rounded-xl text-sm font-mono tabular-nums tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPin((prev) => !prev)}
                aria-label={showConfirmPin ? 'কনফার্ম পিন লুকান' : 'কনফার্ম পিন দেখুন'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showConfirmPin ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <p
              className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
              role="alert"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            {loading ? 'অ্যাকাউন্ট সেটআপ হচ্ছে...' : 'সেটআপ সম্পন্ন করুন'}
          </button>
        </form>

        <p className="text-xs text-slate-500 text-center leading-relaxed">
          পিনটি Firebase Authentication এবং SHA-256 এনক্রিপ্টেড হ্যাশ হিসেবে নিরাপদে
          সংরক্ষিত হবে।
        </p>
      </div>
    </div>
  );
}
