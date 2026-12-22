import { Plus } from 'lucide-react';
import type { AppTab } from '../types/ledger';
import { NavColorIcon } from './ColorIcons';

interface MobileBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenNewTransaction: () => void;
}

export function MobileBottomNav({
  activeTab,
  onSelectTab,
  onOpenNewTransaction,
}: MobileBottomNavProps) {
  const navItems: { id: AppTab; label: string; activeText: string }[] = [
    { id: 'dashboard', label: 'হোম', activeText: 'text-emerald-700 bg-emerald-50/70' },
    { id: 'cash_deposit', label: 'ক্যাশ জমা', activeText: 'text-emerald-700 bg-emerald-50/70' },
    { id: 'summary', label: 'সামারি', activeText: 'text-sky-700 bg-sky-50/70' },
    { id: 'history', label: 'হিস্ট্রি', activeText: 'text-indigo-700 bg-indigo-50/70' },
    { id: 'dues', label: 'বাকি', activeText: 'text-amber-700 bg-amber-50/70' },
    { id: 'settings', label: 'সেটিংস', activeText: 'text-teal-700 bg-teal-50/70' },
  ];

  return (
    <>
      <button
        type="button"
        onClick={onOpenNewTransaction}
        aria-label="দ্রুত নতুন লেনদেন যোগ করুন"
        className="md:hidden fixed right-3 bottom-16 z-40 w-11 h-11 rounded-full bg-linear-to-br from-emerald-500 to-teal-700 text-white shadow-lg shadow-emerald-900/25 flex items-center justify-center active:scale-95 transition-transform cursor-pointer no-print"
      >
        <Plus className="w-5 h-5" />
      </button>

      <nav
        aria-label="মোবাইল নেভিগেশন"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 w-full max-w-full bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-6 items-center py-1 px-0.5 gap-0.5 box-border no-print"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`w-full min-w-0 min-h-[40px] py-1 px-0.5 rounded-lg flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer overflow-hidden ${
                isActive ? `${item.activeText} font-bold` : 'text-slate-500 font-medium'
              }`}
            >
              <NavColorIcon id={item.id} active={isActive} className="w-4 h-4 shrink-0" />
              <span className="text-[9.5px] leading-tight whitespace-nowrap truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
