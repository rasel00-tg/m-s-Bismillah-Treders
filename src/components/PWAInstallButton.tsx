import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant: 'header' | 'settings';
}

export function PWAInstallButton({ variant }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Auto-hide completely when running as an installed app or unsupported
  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={handleClick}
          aria-label="অ্যাপ ইনস্টল করুন"
          title="অ্যাপ ইনস্টল করুন"
          className="inline-flex items-center gap-1.5 px-2 py-1 sm:px-2.5 md:px-3 sm:py-2 text-[11px] sm:text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/90 rounded-lg sm:rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[30px] sm:min-h-[36px] md:min-h-[40px]"
        >
          <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-700 shrink-0" />
          <span className="hidden lg:inline">অ্যাপ ইনস্টল করুন</span>
          <span className="hidden sm:inline lg:hidden">ইনস্টল</span>
        </button>
      ) : (
        <div className="bg-linear-to-r from-emerald-50 via-teal-50/70 to-white border border-emerald-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icons/icon-192.png"
              alt="এম.এস বিসমিল্লাহ ট্রেডার্স অ্যাপ আইকন"
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl shadow-xs shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 font-serif flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>অ্যাপ হিসেবে ইনস্টল করুন</span>
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                মোবাইল বা ল্যাপটপের হোম স্ক্রিনে সরাসরি ইনস্টল করে আসল অ্যাপের মতো দ্রুত ও ফুল-স্ক্রিনে ব্যবহার করুন।
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClick}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>অ্যাপ ইনস্টল করুন</span>
          </button>
        </div>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/icons/icon-192.png"
                  alt="অ্যাপ আইকন"
                  className="w-9 h-9 rounded-lg shrink-0"
                />
                <h3
                  id="ios-install-title"
                  className="text-base font-bold text-slate-900 font-serif"
                >
                  আইফোন / আইপ্যাডে ইনস্টল করুন
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="বন্ধ করুন"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-2.5 text-xs sm:text-sm text-slate-700 list-decimal list-inside leading-relaxed">
              <li>
                Safari ব্রাউজারের নিচে{' '}
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                  <Share className="w-3.5 h-3.5 inline" /> Share
                </span>{' '}
                বাটনে ট্যাপ করুন।
              </li>
              <li>
                নিচে স্ক্রল করে{' '}
                <strong className="font-semibold text-slate-900">
                  Add to Home Screen
                </strong>{' '}
                নির্বাচন করুন।
              </li>
              <li>
                উপরে ডানপাশে{' '}
                <strong className="font-semibold text-slate-900">Add</strong>{' '}
                ট্যাপ করলেই অ্যাপটি হোম স্ক্রিনে যুক্ত হয়ে যাবে।
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              বুঝেছি
            </button>
          </div>
        </div>
      )}
    </>
  );
}
