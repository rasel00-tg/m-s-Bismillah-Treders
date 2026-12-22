import type { RechargeOperator, WalletProvider } from '../types/ledger';

interface IconProps {
  className?: string;
}

export function ProviderColorIcon({
  provider,
  className = 'w-8 h-8',
}: {
  provider: WalletProvider;
  className?: string;
}) {
  switch (provider) {
    case 'bkash':
      return (
        <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="bkGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F52C85" />
              <stop offset="100%" stopColor="#C10B5C" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="11" fill="url(#bkGrad)" />
          <path d="M12.5 11.5L23.5 19.2L18.4 22.8L12.5 11.5Z" fill="#FFFFFF" />
          <path d="M23.5 19.2L29.5 15.6L26.2 21.8L23.5 19.2Z" fill="#FFD1E6" />
          <path d="M18.4 22.8L26.2 21.8L20.8 29.2L18.4 22.8Z" fill="#FFFFFF" fillOpacity="0.92" />
          <path d="M12.5 11.5L11 23.2L18.4 22.8L12.5 11.5Z" fill="#FFE4F0" />
          <circle cx="25.2" cy="17.8" r="1.1" fill="#C10B5C" />
        </svg>
      );

    case 'nagad':
      return (
        <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="ngGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF8A1F" />
              <stop offset="55%" stopColor="#F15A24" />
              <stop offset="100%" stopColor="#D61F26" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="11" fill="url(#ngGrad)" />
          <circle cx="20" cy="20" r="11" fill="#FFF7ED" fillOpacity="0.22" />
          <path
            d="M27.5 18.8C27.5 23.5 24 27 19.6 27C15.1 27 12.2 23.7 12.2 19.4C12.2 15.3 15.2 12.2 19.2 12.2C20.6 12.2 21.9 12.5 22.9 13.1L21 15.9C20.5 15.6 19.9 15.5 19.2 15.5C17 15.5 15.5 17.2 15.5 19.4C15.5 21.8 17.2 23.6 19.7 23.6C21.8 23.6 23.4 22.3 23.9 20.4H19.4V17.4H27.4C27.5 17.9 27.5 18.3 27.5 18.8Z"
            fill="#FFFFFF"
          />
          <path d="M23.5 10.5L26.8 13.5L22.5 14.2L23.5 10.5Z" fill="#FDE047" />
        </svg>
      );

    case 'rocket':
      return (
        <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="rkGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#A855F7" />
              <stop offset="100%" stopColor="#6B21A8" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="11" fill="url(#rkGrad)" />
          <path
            d="M27.8 12.2C23.5 12.4 18.8 14.6 15.8 18.6L21.4 24.2C25.4 21.2 27.6 16.5 27.8 12.2Z"
            fill="#FFFFFF"
          />
          <circle cx="22.2" cy="17.8" r="2.2" fill="#8C3494" />
          <path d="M15.8 18.6L11.2 19.4L14.3 22.5L15.8 18.6Z" fill="#FDE047" />
          <path d="M21.4 24.2L20.6 28.8L17.5 25.7L21.4 24.2Z" fill="#FDE047" />
          <path d="M14.2 22.8L10.8 29.2L17.2 25.8L14.2 22.8Z" fill="#FB923C" />
        </svg>
      );

    case 'upay':
      return (
        <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="upGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0284C7" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="11" fill="url(#upGrad)" />
          <rect x="6" y="25" width="28" height="9" rx="4" fill="#FACC15" fillOpacity="0.92" />
          <path
            d="M14 12.5V20.2C14 23.2 16.5 25.5 20 25.5C23.5 25.5 26 23.2 26 20.2V12.5H22.2V20C22.2 21.4 21.3 22.3 20 22.3C18.7 22.3 17.8 21.4 17.8 20V12.5H14Z"
            fill="#FFFFFF"
          />
          <circle cx="28" cy="11.5" r="2.2" fill="#FDE047" />
        </svg>
      );

    case 'flexiload':
      return (
        <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="flGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0EA5E9" />
              <stop offset="100%" stopColor="#0369A1" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="11" fill="url(#flGrad)" />
          <path d="M13 10H23.5L28 14.5V29C28 30.1 27.1 31 26 31H13C11.9 31 11 30.1 11 29V12C11 10.9 11.9 10 13 10Z" fill="#FFFFFF" />
          <rect x="14.5" y="18" width="10" height="9" rx="2" fill="#FBBF24" />
          <path d="M19.5 18V27M14.5 22.5H24.5" stroke="#92400E" strokeWidth="1.2" />
          <circle cx="29.5" cy="11.5" r="3" fill="#22C55E" />
          <path d="M29.5 10V13M28 11.5H31" stroke="#FFFFFF" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      );

    case 'cash':
      return (
        <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="csGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#10B981" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="11" fill="url(#csGrad)" />
          <rect x="8.5" y="11" width="21" height="13" rx="2.5" transform="rotate(-6 8.5 11)" fill="#A7F3D0" />
          <rect x="9.5" y="15" width="21" height="13.5" rx="2.5" fill="#ECFDF5" stroke="#065F46" strokeWidth="0.9" />
          <circle cx="20" cy="21.75" r="3.6" fill="#059669" />
          <text x="20" y="23.5" textAnchor="middle" fill="#FFFFFF" fontSize="6.5" fontWeight="700">৳</text>
          <rect x="11.5" y="17" width="3" height="1.8" rx="0.8" fill="#10B981" />
          <rect x="25.5" y="24.5" width="3" height="1.8" rx="0.8" fill="#10B981" />
        </svg>
      );

    case 'bank':
      return (
        <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="bnGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="11" fill="url(#bnGrad)" />
          <path d="M20 9.5L31 15.5H9L20 9.5Z" fill="#FDE047" />
          <rect x="11.5" y="16.8" width="3" height="9.5" rx="0.8" fill="#FFFFFF" />
          <rect x="18.5" y="16.8" width="3" height="9.5" rx="0.8" fill="#FFFFFF" />
          <rect x="25.5" y="16.8" width="3" height="9.5" rx="0.8" fill="#FFFFFF" />
          <rect x="9" y="27.2" width="22" height="3.2" rx="1" fill="#DBEAFE" />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="otGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6366F1" />
              <stop offset="100%" stopColor="#3730A3" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="11" fill="url(#otGrad)" />
          <rect x="9" y="12.5" width="22" height="15" rx="3" fill="#FFFFFF" fillOpacity="0.95" />
          <rect x="9" y="16" width="22" height="3.5" fill="#4338CA" />
          <circle cx="26" cy="23.5" r="2" fill="#F59E0B" />
        </svg>
      );
  }
}

export function SimOperatorIcon({
  operator,
  className = 'w-7 h-7',
}: {
  operator: RechargeOperator;
  className?: string;
}) {
  const palette: Record<RechargeOperator, { c1: string; c2: string; text: string }> = {
    gp: { c1: '#0093E9', c2: '#005BAC', text: 'GP' },
    robi: { c1: '#EF4444', c2: '#B91C1C', text: 'R' },
    airtel: { c1: '#F43F5E', c2: '#9F1239', text: 'A' },
    banglalink: { c1: '#FB923C', c2: '#EA580C', text: 'BL' },
    teletalk: { c1: '#22C55E', c2: '#15803D', text: 'TT' },
    skitto: { c1: '#A855F7', c2: '#6D28D9', text: 'SK' },
    all: { c1: '#0EA5E9', c2: '#6366F1', text: 'SIM' },
  };
  const p = palette[operator] ?? palette.all;

  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`sim-${operator}`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={p.c1} />
          <stop offset="100%" stopColor={p.c2} />
        </linearGradient>
      </defs>
      <path d="M8 4H22L28 10V30C28 31.1 27.1 32 26 32H8C6.9 32 6 31.1 6 30V6C6 4.9 6.9 4 8 4Z" fill={`url(#sim-${operator})`} />
      <rect x="9.5" y="13.5" width="15" height="12.5" rx="2.5" fill="#FDE68A" fillOpacity="0.96" />
      <text x="17" y="22.3" textAnchor="middle" fill="#1E293B" fontSize="7.2" fontWeight="800">
        {p.text}
      </text>
    </svg>
  );
}

export function BankBrandIcon({
  color = '#1D4ED8',
  className = 'w-8 h-8',
}: {
  color?: string;
  className?: string;
}) {
  const safeId = `bank-${color.replace(/[^a-zA-Z0-9]/g, '') || 'default'}`;
  return (
    <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={safeId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={color} />
          <stop offset="100%" stopColor="#0F172A" stopOpacity="0.88" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${safeId})`} />
      <path d="M20 8.8L31.5 15.2H8.5L20 8.8Z" fill="#FDE047" />
      <circle cx="20" cy="12.7" r="1.4" fill="#92400E" />
      <rect x="10.8" y="16.6" width="3.2" height="9.8" rx="0.9" fill="#FFFFFF" />
      <rect x="18.4" y="16.6" width="3.2" height="9.8" rx="0.9" fill="#FFFFFF" />
      <rect x="26" y="16.6" width="3.2" height="9.8" rx="0.9" fill="#FFFFFF" />
      <rect x="8.5" y="27.4" width="23" height="3.2" rx="1.2" fill="#E2E8F0" />
      <rect x="7" y="31.2" width="26" height="1.6" rx="0.8" fill="#FDE68A" fillOpacity="0.9" />
    </svg>
  );
}

export function CashInColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#DCFCE7" />
      <rect x="6" y="12" width="16" height="10" rx="2" fill="#10B981" />
      <circle cx="14" cy="17" r="2.2" fill="#ECFDF5" />
      <path d="M21 15L26 10M26 10H21.5M26 10V14.5" stroke="#047857" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CashOutColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#FFEDD5" />
      <rect x="10" y="12" width="16" height="10" rx="2" fill="#F97316" />
      <circle cx="18" cy="17" r="2.2" fill="#FFF7ED" />
      <path d="M11 9L6 14M6 14H10.5M6 14V9.5" stroke="#C2410C" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SendMoneyColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#FCE7F3" />
      <path d="M7 15.5L25 8L19.5 24.5L15 18L7 15.5Z" fill="#DB2777" />
      <path d="M15 18L25 8" stroke="#FCE7F3" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function RechargeColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#E0F2FE" />
      <rect x="9.5" y="5.5" width="13" height="21" rx="3" fill="#0284C7" />
      <rect x="11.5" y="8" width="9" height="13.5" rx="1.2" fill="#E0F2FE" />
      <path d="M17.2 10L13.5 15.2H16.2L15 19.5L18.7 14.3H16L17.2 10Z" fill="#F59E0B" />
      <circle cx="16" cy="24" r="1" fill="#FFFFFF" />
    </svg>
  );
}

export function RechargeLoadColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#DBEAFE" />
      <path d="M10 6H20L24 10V24C24 25.1 23.1 26 22 26H10C8.9 26 8 25.1 8 24V8C8 6.9 8.9 6 10 6Z" fill="#2563EB" />
      <rect x="11" y="13.5" width="10" height="8" rx="1.5" fill="#FACC15" />
      <path d="M16 14.5V20.5M13 17.5H19" stroke="#1E3A8A" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function DueBookColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#FEF3C7" />
      <rect x="8" y="6" width="16" height="20" rx="2.5" fill="#F59E0B" />
      <rect x="11" y="10" width="10" height="2.2" rx="1" fill="#FFFBEB" />
      <rect x="11" y="14.5" width="10" height="2" rx="1" fill="#FFFBEB" />
      <rect x="11" y="19" width="6.5" height="2" rx="1" fill="#FFFBEB" />
      <circle cx="22.5" cy="22.5" r="4.5" fill="#D97706" stroke="#FEF3C7" strokeWidth="1.5" />
      <text x="22.5" y="24.5" textAnchor="middle" fill="#FFFFFF" fontSize="6" fontWeight="700">৳</text>
    </svg>
  );
}

export function ExpenseColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#FFE4E6" />
      <path d="M9 6.5H23V25.5L20.5 23.5L18 25.5L16 23.5L14 25.5L11.5 23.5L9 25.5V6.5Z" fill="#E11D48" />
      <rect x="12" y="10.5" width="8" height="2" rx="1" fill="#FFE4E6" />
      <rect x="12" y="14.5" width="8" height="2" rx="1" fill="#FFE4E6" />
      <rect x="12" y="18.5" width="5" height="2" rx="1" fill="#FFE4E6" />
    </svg>
  );
}

export function ProfitColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#CCFBF1" />
      <rect x="7" y="18" width="4" height="7" rx="1.2" fill="#14B8A6" />
      <rect x="14" y="14" width="4" height="11" rx="1.2" fill="#0D9488" />
      <rect x="21" y="9" width="4" height="16" rx="1.2" fill="#0F766E" />
      <path d="M7.5 14.5L14.5 10L20.5 11.5L25 6.5" stroke="#F59E0B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CapitalColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#EDE9FE" />
      <path d="M16 6L26 11.5L16 17L6 11.5L16 6Z" fill="#7C3AED" />
      <path d="M6 16.5L16 22L26 16.5" stroke="#6D28D9" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 21L16 26.5L26 21" stroke="#A78BFA" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BillPayColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#FEF9C3" />
      <path d="M17.5 6L9.5 17.2H15.5L14 26L22.5 14.5H16.5L17.5 6Z" fill="#CA8A04" />
    </svg>
  );
}

export function DebtPayColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#FCE7F3" />
      <circle cx="16" cy="16" r="9.5" fill="#BE185D" />
      <path d="M11.5 16H20.5M17 12.5L20.5 16L17 19.5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function WithdrawColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#E0E7FF" />
      <rect x="6" y="10" width="20" height="12" rx="2.5" fill="#4F46E5" />
      <circle cx="16" cy="16" r="3" fill="#FDE047" />
      <path d="M16 19.5V26M13 23L16 26L19 23" stroke="#312E81" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CashDepositColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#D1FAE5" />
      <rect x="6" y="13" width="20" height="12" rx="2.5" fill="#059669" />
      <circle cx="16" cy="19" r="3" fill="#ECFDF5" />
      <text x="16" y="21" textAnchor="middle" fill="#047857" fontSize="5.8" fontWeight="800">৳</text>
      <path d="M16 5.5V12M12.5 8.5L16 12L19.5 8.5" stroke="#047857" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CashDepositHistoryColorIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#CFFAFE" />
      <circle cx="16" cy="16" r="10" fill="#0891B2" />
      <path d="M16 10.5V16L19.8 18.2" stroke="#FDE047" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="22.5" cy="9.5" r="3.5" fill="#10B981" stroke="#CFFAFE" strokeWidth="1.2" />
      <path d="M22.5 8V11M21 9.5H24" stroke="#FFFFFF" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}

export function NavColorIcon({
  id,
  active,
  className = 'w-5 h-5',
}: {
  id:
    | 'dashboard'
    | 'summary'
    | 'history'
    | 'dues'
    | 'cash_deposit'
    | 'settings';
  active?: boolean;
  className?: string;
}) {
  const opacity = active ? 1 : 0.78;
  switch (id) {
    case 'dashboard':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} opacity={opacity} aria-hidden="true">
          <rect x="3" y="3" width="8" height="8" rx="2" fill="#10B981" />
          <rect x="13" y="3" width="8" height="5" rx="2" fill="#3B82F6" />
          <rect x="13" y="10" width="8" height="11" rx="2" fill="#8B5CF6" />
          <rect x="3" y="13" width="8" height="8" rx="2" fill="#F59E0B" />
        </svg>
      );
    case 'summary':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} opacity={opacity} aria-hidden="true">
          <rect x="4" y="3" width="16" height="18" rx="2.5" fill="#0EA5E9" />
          <rect x="7" y="13" width="2.5" height="5" rx="1" fill="#FFFFFF" />
          <rect x="10.8" y="10" width="2.5" height="8" rx="1" fill="#FDE047" />
          <rect x="14.5" y="7" width="2.5" height="11" rx="1" fill="#FFFFFF" />
        </svg>
      );
    case 'history':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} opacity={opacity} aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="#6366F1" />
          <path d="M12 7V12L15.5 14" stroke="#FDE047" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'dues':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} opacity={opacity} aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="3" fill="#F59E0B" />
          <rect x="3" y="9" width="18" height="3" fill="#B45309" />
          <circle cx="17" cy="14.5" r="2" fill="#FFFBEB" />
        </svg>
      );
    case 'cash_deposit':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} opacity={opacity} aria-hidden="true">
          <rect x="3" y="9" width="18" height="11" rx="2.5" fill="#10B981" />
          <circle cx="12" cy="14.5" r="2.5" fill="#ECFDF5" />
          <path d="M12 3.5V9M9 6.5L12 9.5L15 6.5" stroke="#047857" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} opacity={opacity} aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="#14B8A6" />
          <circle cx="12" cy="12" r="4" fill="#FFFFFF" />
          <circle cx="12" cy="12" r="1.8" fill="#0F766E" />
        </svg>
      );
  }
}
