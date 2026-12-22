import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Fingerprint, KeyRound, Lock, UserCheck } from 'lucide-react';
import { SHOP_BRAND_NAME } from '../utils/defaults';
import {
  isValidEightDigitPin,
  type AdminOwnerRecord,
} from '../utils/adminAuth';
import {
  FINGERPRINT_NOT_SETUP_MESSAGE,
  hasDeviceFingerprintSetup,
  verifyFingerprintAndGetCredentials,
} from '../utils/biometricAuth';
import {
  loginAdminWithIdentifier,
  mapAuthErrorMessage,
  sendAdminPinReset,
} from '../services/firestoreLedger';

interface AdminLoginScreenProps {
  adminOwner: AdminOwnerRecord;
}

export function AdminLoginScreen({ adminOwner }: AdminLoginScreenProps) {
  const [identifier, setIdentifier] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [bioLoading, setBioLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [error, setError] = useState('');
  const [resetMsg, setResetMsg] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) {
      setError('জিমেইল অথবা ১১ ডিজিটের মোবাইল নম্বর দিন।');
      return;
    }
    if (!isValidEightDigitPin(pin)) {
      setError('ঠিক ৮ ডিজিটের পিন (0-9) দিন।');
      return;
    }

    setError('');
    setResetMsg('');
    setLoading(true);
    try {
      await loginAdminWithIdentifier({
        identifier,
        pin,
        owner: adminOwner,
      });
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPin = async () => {
    setError('');
    setResetMsg('');
    setResetLoading(true);
    try {
      await sendAdminPinReset(adminOwner.email);
      setResetMsg(
        `আপনার নিবন্ধিত জিমেইল (${adminOwner.email})-এ পিন রিসেট করার লিংক পাঠানো হয়েছে।`
      );
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setResetLoading(false);
    }
  };

  const handleFingerprintLogin = async () => {
    setError('');
    setResetMsg('');
    setBioLoading(true);
    try {
      const configured = await hasDeviceFingerprintSetup(adminOwner.uid);
      if (!configured) {
        setError(FINGERPRINT_NOT_SETUP_MESSAGE);
        return;
      }

      const creds = await verifyFingerprintAndGetCredentials();
      await loginAdminWithIdentifier({
        identifier: creds.email,
        pin: creds.pin,
        owner: adminOwner,
      });
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setBioLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 text-balance">
            {adminOwner.shopName || SHOP_BRAND_NAME}
          </h1>
          <p className="text-sm font-medium text-slate-600">
            অ্যাডমিন লগইন প্যানেল
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="login-identifier"
              className="block text-sm font-medium text-slate-700"
            >
              জিমেইল অথবা মোবাইল নম্বর
            </label>
            <div className="relative">
              <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-identifier"
                type="text"
                autoComplete="username"
                autoFocus
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="example@gmail.com বা 017XXXXXXXX"
                className="w-full h-11 pl-10 pr-3.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-pin"
              className="block text-sm font-medium text-slate-700"
            >
              ৮ ডিজিটের পিন
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-pin"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 8))}
                placeholder="••••••••"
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

          {error && (
            <p
              className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
              role="alert"
            >
              {error}
            </p>
          )}

          {resetMsg && (
            <p
              className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5"
              role="status"
            >
              {resetMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || bioLoading}
            className="w-full h-11 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            {loading ? 'যাচাই করা হচ্ছে...' : 'লগইন করুন'}
          </button>

          <button
            type="button"
            disabled={loading || bioLoading}
            onClick={() => void handleFingerprintLogin()}
            className="w-full h-11 inline-flex items-center justify-center gap-2 bg-linear-to-r from-teal-50 to-emerald-50 hover:from-teal-100 hover:to-emerald-100 border border-emerald-300 text-emerald-900 text-sm font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <Fingerprint className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>
              {bioLoading ? 'ফিঙ্গারপ্রিন্ট যাচাই হচ্ছে...' : 'ফিঙ্গারপ্রিন্ট দিয়ে লগইন'}
            </span>
          </button>
        </form>

        <div className="pt-1 border-t border-slate-100 text-center space-y-2">
          <button
            type="button"
            disabled={resetLoading}
            onClick={() => void handleForgotPin()}
            className="text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer disabled:opacity-50"
          >
            {resetLoading
              ? 'রিসেট ইমেইল পাঠানো হচ্ছে...'
              : 'পিন ভুলে গেছেন? জিমেইলে রিসেট লিংক পাঠান'}
          </button>
          <p className="text-xs text-slate-500 leading-relaxed">
            সকল লেনদেন ও হিসাব শুধুমাত্র অনুমোদিত অ্যাডমিনের জন্য সংরক্ষিত।
          </p>
        </div>
      </div>
    </div>
  );
}
