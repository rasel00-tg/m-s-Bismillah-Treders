import { LogOut, Plus } from 'lucide-react';
import type { AppTab } from '../types/ledger';
import { SHOP_BRAND_NAME } from '../utils/defaults';
import { NavColorIcon } from './ColorIcons';
import { PWAInstallButton } from './PWAInstallButton';

interface TopNavProps {
  shopName: string;
  activeTab: AppTab;
  showLogout?: boolean;
  onSelectTab: (tab: AppTab) => void;
  onOpenNewTransaction: () => void;
  onLogout?: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string; activeColor: string }[] = [
  { id: 'dashboard', label: 'ড্যাশবোর্ড', activeColor: 'border-emerald-600 text-emerald-800 bg-emerald-50/80' },
  { id: 'cash_deposit', label: 'ক্যাশ জমা করুন', activeColor: 'border-emerald-600 text-emerald-800 bg-emerald-50/80' },
  { id: 'summary', label: 'ডেইলি সামারি', activeColor: 'border-sky-600 text-sky-800 bg-sky-50/80' },
  { id: 'history', label: 'হিস্ট্রি ও সার্চ', activeColor: 'border-indigo-600 text-indigo-800 bg-indigo-50/80' },
  { id: 'dues', label: 'বাকি ও খরচ', activeColor: 'border-amber-500 text-amber-800 bg-amber-50/80' },
  { id: 'settings', label: 'সেটিংস', activeColor: 'border-teal-600 text-teal-800 bg-teal-50/80' },
];

export function TopNav({
  shopName,
  activeTab,
  showLogout,
  onSelectTab,
  onOpenNewTransaction,
  onLogout,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 w-full bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs no-print">
      <div className="w-full max-w-none px-2.5 py-1.5 sm:px-5 sm:py-0 sm:h-14 md:h-16 lg:px-6 flex items-center justify-between gap-2 lg:gap-4">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('dashboard')}
          className="text-[13px] sm:text-base lg:text-lg font-bold tracking-tight bg-linear-to-r from-emerald-700 via-teal-700 to-indigo-700 bg-clip-text text-transparent whitespace-nowrap shrink-0 truncate max-w-[75vw] sm:max-w-none text-left cursor-pointer"
        >
          {shopName || SHOP_BRAND_NAME}
        </button>

        {/* Zone 2: Colorful navigation links */}
        <nav
          aria-label="প্রধান মেনু"
          className="hidden md:flex items-center justify-center gap-0.5 lg:gap-1 text-xs lg:text-[13px] font-semibold min-w-0"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-2 lg:px-2.5 py-2 rounded-xl border-b-2 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? item.activeColor
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                }`}
              >
                <NavColorIcon id={item.id} active={isActive} className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary CTA + Install + Logout (no cloud/storage status badges) */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <PWAInstallButton variant="header" />

          <button
            type="button"
            onClick={onOpenNewTransaction}
            className="hidden md:inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-linear-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl shadow-xs transition-all whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন লেনদেন</span>
          </button>

          {showLogout && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              aria-label="লগআউট"
              title="লগআউট"
              className="inline-flex items-center gap-1.5 px-2 py-1 sm:px-2.5 md:px-3 sm:py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200/80 rounded-lg sm:rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[30px] sm:min-h-[36px] md:min-h-[40px]"
            >
              <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="hidden md:inline">লগআউট</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
