import { toEnglishDigits } from './format';

export interface AdminOwnerRecord {
  uid: string;
  email: string;
  phone: string;
  pinHash: string;
  role: 'super_admin';
  shopName: string;
  isSetupComplete: boolean;
  pinUpdatedAt?: number | null;
  setupCreatedAt?: number | null;
  biometricEnabled?: boolean;
  biometricUpdatedAt?: number | null;
}

/**
 * Converts Bangla digits to English digits and strips spaces/hyphens.
 */
export function normalizeMobileNumber(raw: string): string {
  return toEnglishDigits(raw).replace(/[\s\-()]/g, '').trim();
}

export function normalizePinDigits(raw: string): string {
  return toEnglishDigits(raw).trim();
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function isValidBdMobile(raw: string): boolean {
  const normalized = normalizeMobileNumber(raw);
  return /^01\d{9}$/.test(normalized);
}

export function isValidEightDigitPin(pin: string): boolean {
  return /^[0-9]{8}$/.test(normalizePinDigits(pin));
}

export function validateAdminSetupInput(input: {
  email: string;
  phone: string;
  pin: string;
  confirmPin: string;
}): {
  ok: true;
  email: string;
  phone: string;
  pin: string;
} | {
  ok: false;
  error: string;
} {
  const email = input.email.trim().toLowerCase();
  if (!isValidEmail(email)) {
    return { ok: false, error: 'সঠিক জিমেইল (ইমেইল) ঠিকানা লিখুন।' };
  }

  const phone = normalizeMobileNumber(input.phone);
  if (!isValidBdMobile(phone)) {
    return {
      ok: false,
      error: '১১ ডিজিটের বৈধ মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।',
    };
  }

  const pin = normalizePinDigits(input.pin);
  const confirmPin = normalizePinDigits(input.confirmPin);

  if (!/^[0-9]{8}$/.test(pin)) {
    return {
      ok: false,
      error: 'পিন অবশ্যই শুধুমাত্র সংখ্যা (0-9) এবং ঠিক ৮ ডিজিটের হতে হবে।',
    };
  }

  if (pin !== confirmPin) {
    return { ok: false, error: 'দুটি ৮ ডিজিটের পিন হুবহু মিলছে না।' };
  }

  return { ok: true, email, phone, pin };
}

export function validateAdminUpdateInput(input: {
  currentPin: string;
  phone: string;
  newPin: string;
  confirmNewPin: string;
}): {
  ok: true;
  currentPin: string;
  phone: string;
  newPin?: string;
} | {
  ok: false;
  error: string;
} {
  const currentPin = normalizePinDigits(input.currentPin);
  if (!/^[0-9]{8}$/.test(currentPin)) {
    return {
      ok: false,
      error: 'যাচাইয়ের জন্য বর্তমান ৮ ডিজিটের পিন (0-9) সঠিকভাবে দিন।',
    };
  }

  const phone = normalizeMobileNumber(input.phone);
  if (!isValidBdMobile(phone)) {
    return {
      ok: false,
      error: '১১ ডিজিটের বৈধ মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।',
    };
  }

  const newPin = normalizePinDigits(input.newPin);
  const confirmNewPin = normalizePinDigits(input.confirmNewPin);

  if (newPin.length > 0 || confirmNewPin.length > 0) {
    if (!/^[0-9]{8}$/.test(newPin)) {
      return {
        ok: false,
        error: 'নতুন পিন অবশ্যই শুধুমাত্র সংখ্যা (0-9) এবং ঠিক ৮ ডিজিটের হতে হবে।',
      };
    }
    if (newPin !== confirmNewPin) {
      return { ok: false, error: 'নতুন পিন ও কনফার্ম পিন হুবহু মিলছে না।' };
    }
    return {
      ok: true,
      currentPin,
      phone,
      newPin,
    };
  }

  return { ok: true, currentPin, phone };
}

/**
 * Matches either owner's Gmail or normalized 11-digit mobile number against admin/owner.
 */
export function resolveLoginEmail(
  identifier: string,
  owner: Pick<AdminOwnerRecord, 'email' | 'phone'>
): string | null {
  const trimmed = identifier.trim();
  if (!trimmed) return null;

  if (trimmed.includes('@')) {
    return trimmed.toLowerCase() === owner.email.trim().toLowerCase()
      ? owner.email.trim().toLowerCase()
      : null;
  }

  const normalizedPhone = normalizeMobileNumber(trimmed);
  if (normalizedPhone && normalizedPhone === normalizeMobileNumber(owner.phone)) {
    return owner.email.trim().toLowerCase();
  }

  return null;
}

/**
 * Computes lowercase hex SHA-256 hash of the PIN using Web Crypto API.
 */
export async function hashPinSha256(pin: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto SHA-256 এই ব্রাউজারে সমর্থিত নয়।');
  }
  const bytes = new TextEncoder().encode(pin);
  const digest = await subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
