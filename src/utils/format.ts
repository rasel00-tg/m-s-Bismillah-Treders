import type { NumeralMode } from '../types/ledger';

const EN_TO_BN_DIGITS: Record<string, string> = {
  '0': '০',
  '1': '১',
  '2': '২',
  '3': '৩',
  '4': '৪',
  '5': '৫',
  '6': '৬',
  '7': '৭',
  '8': '৮',
  '9': '৯',
};

const BN_TO_EN_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function toBanglaDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => EN_TO_BN_DIGITS[d] ?? d);
}

export function toEnglishDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => BN_TO_EN_DIGITS[d] ?? d);
}

export function formatDigits(input: string | number, mode: NumeralMode): string {
  const str = String(input);
  return mode === 'bn' ? toBanglaDigits(str) : toEnglishDigits(str);
}

export function parseFlexibleNumber(input: string): number {
  const cleaned = toEnglishDigits(input).replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return 0;
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatMoney(
  amount: number,
  mode: NumeralMode = 'bn',
  options?: { showSign?: boolean; decimals?: number }
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const rounded =
    options?.decimals !== undefined
      ? Number(safeAmount.toFixed(options.decimals))
      : Math.round(safeAmount * 100) / 100;

  const isNegative = rounded < 0;
  const absValue = Math.abs(rounded);

  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: absValue % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(absValue);

  const prefix = isNegative ? '-' : options?.showSign && rounded > 0 ? '+' : '';
  const result = `${prefix}৳${formatted}`;
  return mode === 'bn' ? toBanglaDigits(result) : result;
}

export function formatCount(count: number, mode: NumeralMode = 'bn'): string {
  const safeCount = Number.isFinite(count) ? count : 0;
  const formatted = new Intl.NumberFormat('en-IN').format(safeCount);
  return mode === 'bn' ? toBanglaDigits(formatted) : formatted;
}

export const DHAKA_TIMEZONE = 'Asia/Dhaka';

const DHAKA_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: DHAKA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getTodayDateStr(now: Date = new Date()): string {
  const safeDate =
    now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
  const parts = DHAKA_DATE_FORMATTER.formatToParts(safeDate);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  if (y && m && d) {
    return `${y}-${m}-${d}`;
  }
  const fy = safeDate.getFullYear();
  const fm = String(safeDate.getMonth() + 1).padStart(2, '0');
  const fd = String(safeDate.getDate()).padStart(2, '0');
  return `${fy}-${fm}-${fd}`;
}

export function getDaysAgoDateStr(days: number, now: Date = new Date()): string {
  const todayDhaka = getTodayDateStr(now);
  const [y, m, d] = todayDhaka.split('-').map(Number);
  const utcMid = Date.UTC(y, m - 1, d - days, 12, 0, 0);
  return getTodayDateStr(new Date(utcMid));
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Resolves a record's YYYY-MM-DD date string in Bangladesh local time (Asia/Dhaka).
 * Preserves explicit YYYY-MM-DD date strings (including backdated entries),
 * converts ISO timestamp strings via Asia/Dhaka, and falls back to timestamp/createdAt.
 */
export function resolveRecordDateStr(record: {
  dateStr?: string;
  date?: string;
  timestamp?: number;
  createdAt?: number;
}): string {
  const rawDate = (record.dateStr ?? record.date ?? '').trim();
  if (ISO_DATE_RE.test(rawDate)) {
    return rawDate;
  }
  if (rawDate) {
    const parsed = new Date(rawDate);
    if (Number.isFinite(parsed.getTime())) {
      return getTodayDateStr(parsed);
    }
  }
  const ts =
    typeof record.timestamp === 'number' && Number.isFinite(record.timestamp)
      ? record.timestamp
      : typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
      ? record.createdAt
      : null;
  if (ts !== null && ts > 0) {
    return getTodayDateStr(new Date(ts));
  }
  return '';
}

const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

export function formatDateLabel(dateStr: string, mode: NumeralMode = 'bn'): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const [y, m, d] = parts;
  const monthName = BN_MONTHS[m - 1] ?? String(m);
  const raw = `${d} ${monthName}, ${y}`;
  return formatDigits(raw, mode);
}

const DHAKA_TIME_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: DHAKA_TIMEZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

export function formatTimeLabel(timestamp: number, mode: NumeralMode = 'bn'): string {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '';
  const raw = DHAKA_TIME_FORMATTER.format(date).replace(/\u202f/g, ' ');
  return formatDigits(raw, mode);
}

/**
 * Formats an epoch millisecond timestamp in Bangladesh local time (Asia/Dhaka),
 * e.g. "২৩ ডিসেম্বর ২০২৬, ১২:২২ AM".
 */
export function formatDateTimeDhaka(
  timestamp: number | null | undefined,
  mode: NumeralMode = 'bn'
): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0) {
    return '';
  }
  const date = new Date(timestamp);
  const dateStr = getTodayDateStr(date);
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const [y, m, d] = parts;
  const monthName = BN_MONTHS[m - 1] ?? String(m);
  const timeRaw = DHAKA_TIME_FORMATTER.format(date).replace(/\u202f/g, ' ');
  const combined = `${d} ${monthName} ${y}, ${timeRaw}`;
  return formatDigits(combined, mode);
}
