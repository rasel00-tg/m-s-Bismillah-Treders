/**
 * Client-side WebAuthn (Platform Biometric / Fingerprint) + Web Crypto AES-GCM helpers
 * and owner-scoped encrypted PIN encoding for Settings display.
 */

const BIOMETRIC_DB_NAME = 'ms_bismillah_biometric_db';
const BIOMETRIC_STORE_NAME = 'biometric_records';
const BIOMETRIC_RECORD_KEY = 'owner';
const BIOMETRIC_META_KEY = 'ms_bismillah_biometric_meta_v1';

const PIN_CIPHER_VERSION = 'v1';
const PIN_KEY_SALT = 'ms-bismillah-traders::owner-pin-vault::2026';

export interface BiometricDeviceMeta {
  uid: string;
  enabled: boolean;
  updatedAt: number;
}

interface StoredBiometricRecord {
  credentialId: string;
  uid: string;
  email: string;
  phone: string;
  key: CryptoKey;
  iv: Uint8Array;
  ciphertext: ArrayBuffer;
  updatedAt: number;
}

export interface DecryptedBiometricCredentials {
  uid: string;
  email: string;
  phone: string;
  pin: string;
}

export type BiometricSupportResult =
  | { supported: true }
  | { supported: false; reason: string };

export const FINGERPRINT_NOT_SETUP_MESSAGE =
  'ফিঙ্গারপ্রিন্ট এখনো সেট করা হয়নি। ফিঙ্গারপ্রিন্ট চালু করতে প্রথমে জিমেইল/নম্বর ও পাসওয়ার্ড (পিন) দিয়ে লগইন করে সেটিংস থেকে ফিঙ্গারপ্রিন্ট সেট করুন।';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function isIpAddress(hostname: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':');
}

function openBiometricDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB এই ব্রাউজারে সমর্থিত নয়।'));
      return;
    }
    const request = indexedDB.open(BIOMETRIC_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BIOMETRIC_STORE_NAME)) {
        db.createObjectStore(BIOMETRIC_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('ডিভাইস সিকিউরিটি স্টোরেজ খোলা যায়নি।'));
  });
}

async function readStoredBiometricRecord(): Promise<StoredBiometricRecord | null> {
  const db = await openBiometricDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BIOMETRIC_STORE_NAME, 'readonly');
    const store = tx.objectStore(BIOMETRIC_STORE_NAME);
    const req = store.get(BIOMETRIC_RECORD_KEY);
    req.onsuccess = () => resolve((req.result as StoredBiometricRecord) ?? null);
    req.onerror = () => reject(req.error ?? new Error('ফিঙ্গারপ্রিন্ট তথ্য পড়া যায়নি।'));
    tx.oncomplete = () => db.close();
  });
}

async function writeStoredBiometricRecord(record: StoredBiometricRecord): Promise<void> {
  const db = await openBiometricDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BIOMETRIC_STORE_NAME, 'readwrite');
    const store = tx.objectStore(BIOMETRIC_STORE_NAME);
    const req = store.put(record, BIOMETRIC_RECORD_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () =>
      reject(req.error ?? new Error('ফিঙ্গারপ্রিন্ট তথ্য সংরক্ষণ করা যায়নি।'));
    tx.oncomplete = () => db.close();
  });
}

async function deleteStoredBiometricRecord(): Promise<void> {
  const db = await openBiometricDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BIOMETRIC_STORE_NAME, 'readwrite');
    const store = tx.objectStore(BIOMETRIC_STORE_NAME);
    const req = store.delete(BIOMETRIC_RECORD_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () =>
      reject(req.error ?? new Error('ফিঙ্গারপ্রিন্ট তথ্য মুছে ফেলা যায়নি।'));
    tx.oncomplete = () => db.close();
  });
}

function saveMetaToLocalStorage(meta: BiometricDeviceMeta | null): void {
  try {
    if (!meta) {
      localStorage.removeItem(BIOMETRIC_META_KEY);
    } else {
      localStorage.setItem(BIOMETRIC_META_KEY, JSON.stringify(meta));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getDeviceBiometricMeta(): BiometricDeviceMeta | null {
  try {
    const raw = localStorage.getItem(BIOMETRIC_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BiometricDeviceMeta>;
    if (!parsed.enabled || !parsed.uid) return null;
    return {
      uid: String(parsed.uid),
      enabled: true,
      updatedAt: Number(parsed.updatedAt) || Date.now(),
    };
  } catch {
    return null;
  }
}

export async function hasDeviceFingerprintSetup(uid?: string): Promise<boolean> {
  try {
    const rec = await readStoredBiometricRecord();
    if (!rec || !rec.credentialId || !rec.ciphertext || !rec.key) {
      return false;
    }
    if (uid && rec.uid !== uid) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function checkBiometricSupport(): Promise<BiometricSupportResult> {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      reason: 'এই পরিবেশে ফিঙ্গারপ্রিন্ট (WebAuthn) সাপোর্ট নেই।',
    };
  }

  const isLocalhost =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if (!window.isSecureContext && !isLocalhost) {
    return {
      supported: false,
      reason: 'ফিঙ্গারপ্রিন্ট ব্যবহারের জন্য নিরাপদ HTTPS সংযোগে অ্যাপটি ওপেন করুন।',
    };
  }

  if (
    typeof window.PublicKeyCredential !== 'function' ||
    !navigator.credentials ||
    !globalThis.crypto?.subtle
  ) {
    return {
      supported: false,
      reason: 'আপনার এই ব্রাউজার বা ডিভাইস ফিঙ্গারপ্রিন্ট (WebAuthn) সাপোর্ট করে না।',
    };
  }

  try {
    const available =
      await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!available) {
      return {
        supported: false,
        reason:
          'এই ডিভাইসে ফিঙ্গারপ্রিন্ট বা বায়োমেট্রিক স্ক্রিন লক চালু/পাওয়া যায়নি। ফোনের সিকিউরিটি সেটিংসে ফিঙ্গারপ্রিন্ট চালু করে আবার চেষ্টা করুন।',
      };
    }
  } catch {
    return {
      supported: false,
      reason: 'ডিভাইসের ফিঙ্গারপ্রিন্ট সুবিধা যাচাই করা যায়নি।',
    };
  }

  return { supported: true };
}

function mapWebAuthnError(err: unknown, mode: 'setup' | 'login'): string {
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name)
      : '';
  switch (name) {
    case 'NotAllowedError':
    case 'AbortError':
      return mode === 'setup'
        ? 'ফিঙ্গারপ্রিন্ট সেটআপ বাতিল করা হয়েছে বা সময় শেষ হয়ে গেছে। আবার চেষ্টা করুন।'
        : 'ফিঙ্গারপ্রিন্ট ভেরিফিকেশন বাতিল করা হয়েছে বা মেলেনি। আবার চেষ্টা করুন অথবা ৮ ডিজিটের পিন দিয়ে লগইন করুন।';
    case 'SecurityError':
      return 'নিরাপত্তা ত্রুটি: ফিঙ্গারপ্রিন্ট ব্যবহারের জন্য নিরাপদ HTTPS ডোমেইনে অ্যাপটি ওপেন করুন।';
    case 'NotSupportedError':
      return 'এই ডিভাইস বা ব্রাউজারে এই বায়োমেট্রিক পদ্ধতিটি সমর্থিত নয়।';
    case 'InvalidStateError':
      return 'এই ডিভাইসে ফিঙ্গারপ্রিন্ট আগেই রেজিস্টার করা আছে।';
    default:
      return err instanceof Error && err.message
        ? err.message
        : mode === 'setup'
        ? 'ফিঙ্গারপ্রিন্ট সেট করা যায়নি। আবার চেষ্টা করুন।'
        : 'ফিঙ্গারপ্রিন্ট দিয়ে লগইন করা যায়নি। ৮ ডিজিটের পিন ব্যবহার করুন।';
  }
}

async function encryptCredentialsWithKey(
  key: CryptoKey,
  payload: DecryptedBiometricCredentials
): Promise<{ iv: Uint8Array; ciphertext: ArrayBuffer }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );
  return { iv, ciphertext };
}

export async function setupDeviceFingerprint(params: {
  uid: string;
  email: string;
  phone: string;
  pin: string;
}): Promise<{ updatedAt: number }> {
  const support = await checkBiometricSupport();
  if (!support.supported) {
    throw new Error(support.reason);
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userHash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(params.uid))
  ).slice(0, 32);

  const rp: PublicKeyCredentialRpEntity = {
    name: 'এম.এস বিসমিল্লাহ ট্রেডার্স',
    ...(window.location.hostname && !isIpAddress(window.location.hostname)
      ? { id: window.location.hostname }
      : {}),
  };

  let created: Credential | null;
  try {
    created = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp,
        user: {
          id: userHash,
          name: params.email,
          displayName: params.phone || params.email,
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' },
          { alg: -257, type: 'public-key' },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    });
  } catch (err) {
    throw new Error(mapWebAuthnError(err, 'setup'));
  }

  if (!created || created.type !== 'public-key') {
    throw new Error('ফিঙ্গারপ্রিন্ট ক্রেডেনশিয়াল তৈরি করা যায়নি।');
  }

  const pubKeyCred = created as PublicKeyCredential;
  const credentialId = bytesToBase64Url(new Uint8Array(pubKeyCred.rawId));

  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const { iv, ciphertext } = await encryptCredentialsWithKey(key, {
    uid: params.uid,
    email: params.email.trim().toLowerCase(),
    phone: params.phone,
    pin: params.pin,
  });

  const updatedAt = Date.now();
  await writeStoredBiometricRecord({
    credentialId,
    uid: params.uid,
    email: params.email.trim().toLowerCase(),
    phone: params.phone,
    key,
    iv,
    ciphertext,
    updatedAt,
  });
  saveMetaToLocalStorage({ uid: params.uid, enabled: true, updatedAt });

  return { updatedAt };
}

export async function verifyFingerprintAndGetCredentials(): Promise<DecryptedBiometricCredentials> {
  const record = await readStoredBiometricRecord();
  if (!record || !record.credentialId || !record.key || !record.ciphertext) {
    throw new Error(FINGERPRINT_NOT_SETUP_MESSAGE);
  }

  const support = await checkBiometricSupport();
  if (!support.supported) {
    throw new Error(support.reason);
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const rawCredId = base64UrlToBytes(record.credentialId);

  let assertion: Credential | null;
  try {
    assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: rawCredId,
            type: 'public-key',
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    });
  } catch (err) {
    throw new Error(mapWebAuthnError(err, 'login'));
  }

  if (!assertion) {
    throw new Error(
      'ফিঙ্গারপ্রিন্ট ভেরিফিকেশন সম্পন্ন হয়নি। আবার চেষ্টা করুন অথবা পিন দিয়ে লগইন করুন।'
    );
  }

  try {
    const ivCopy = new Uint8Array(record.iv);
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivCopy },
      record.key,
      record.ciphertext
    );
    const parsed = JSON.parse(
      new TextDecoder().decode(decryptedBuffer)
    ) as DecryptedBiometricCredentials;
    if (!parsed.email || !parsed.pin) {
      throw new Error('Invalid credential payload');
    }
    return parsed;
  } catch {
    throw new Error(
      'সংরক্ষিত ফিঙ্গারপ্রিন্ট তথ্য পড়া যায়নি। অনুগ্রহ করে পিন দিয়ে লগইন করে সেটিংস থেকে পুনরায় ফিঙ্গারপ্রিন্ট সেট করুন।'
    );
  }
}

/**
 * Re-encrypts stored device fingerprint credentials when the owner updates
 * their 8-digit PIN or mobile number so fingerprint login keeps working seamlessly.
 */
export async function syncBiometricCredentialsIfEnabled(params: {
  uid: string;
  email: string;
  phone: string;
  pin: string;
}): Promise<boolean> {
  try {
    const record = await readStoredBiometricRecord();
    if (!record || record.uid !== params.uid || !record.key) {
      return false;
    }
    const { iv, ciphertext } = await encryptCredentialsWithKey(record.key, {
      uid: params.uid,
      email: params.email.trim().toLowerCase(),
      phone: params.phone,
      pin: params.pin,
    });
    const updatedAt = Date.now();
    await writeStoredBiometricRecord({
      ...record,
      email: params.email.trim().toLowerCase(),
      phone: params.phone,
      iv,
      ciphertext,
      updatedAt,
    });
    saveMetaToLocalStorage({ uid: params.uid, enabled: true, updatedAt });
    return true;
  } catch {
    return false;
  }
}

export async function removeDeviceFingerprint(): Promise<void> {
  try {
    await deleteStoredBiometricRecord();
  } finally {
    saveMetaToLocalStorage(null);
  }
}

async function deriveOwnerPinVaultKey(uid: string): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto এই ব্রাউজারে সমর্থিত নয়।');
  }
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(`${uid}::${PIN_KEY_SALT}`),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new TextEncoder().encode(PIN_KEY_SALT),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts the admin's 8-digit PIN with AES-GCM (owner-UID derived key)
 * for storage in the owner-only Firestore document `admin_private/credentials`.
 */
export async function encryptOwnerPinForVault(
  uid: string,
  pin: string
): Promise<string> {
  const key = await deriveOwnerPinVaultKey(uid);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(pin)
  );
  return `${PIN_CIPHER_VERSION}.${bytesToBase64Url(iv)}.${bytesToBase64Url(
    new Uint8Array(encrypted)
  )}`;
}

export async function decryptOwnerPinFromVault(
  uid: string,
  encoded: string
): Promise<string | null> {
  try {
    const parts = encoded.split('.');
    if (parts.length !== 3 || parts[0] !== PIN_CIPHER_VERSION) {
      return null;
    }
    const key = await deriveOwnerPinVaultKey(uid);
    const iv = base64UrlToBytes(parts[1]);
    const ciphertext = base64UrlToBytes(parts[2]);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );
    const pin = new TextDecoder().decode(decrypted).trim();
    return /^[0-9]{8}$/.test(pin) ? pin : null;
  } catch {
    return null;
  }
}
