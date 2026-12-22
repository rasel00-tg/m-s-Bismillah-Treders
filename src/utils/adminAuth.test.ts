import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPinSha256,
  isValidEightDigitPin,
  normalizeMobileNumber,
  resolveLoginEmail,
  validateAdminSetupInput,
  validateAdminUpdateInput,
} from './adminAuth';

test('normalizeMobileNumber converts Bangla digits to English and strips formatting', () => {
  assert.equal(normalizeMobileNumber('০১৭১১-২২৩৩৪৪'), '01711223344');
  assert.equal(normalizeMobileNumber(' 01819 876543 '), '01819876543');
});

test('isValidEightDigitPin enforces exact 8 numeric 0-9 digits', () => {
  assert.equal(isValidEightDigitPin('12345678'), true);
  assert.equal(isValidEightDigitPin('00112233'), true);
  assert.equal(isValidEightDigitPin('1234567'), false);
  assert.equal(isValidEightDigitPin('123456789'), false);
  assert.equal(isValidEightDigitPin('1234abcd'), false);
  assert.equal(isValidEightDigitPin('১২৩৪৫৬৭৮'), false);
});

test('validateAdminSetupInput validates Gmail, 11-digit mobile, and matching 8-digit PIN', () => {
  const valid = validateAdminSetupInput({
    email: ' Owner@Gmail.com ',
    phone: '০১৭০০-১১২২৩৩',
    pin: '24681357',
    confirmPin: '24681357',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.email, 'owner@gmail.com');
    assert.equal(valid.phone, '01700112233');
    assert.equal(valid.pin, '24681357');
  }

  const mismatch = validateAdminSetupInput({
    email: 'owner@gmail.com',
    phone: '01700112233',
    pin: '24681357',
    confirmPin: '24681358',
  });
  assert.equal(mismatch.ok, false);

  const badPhone = validateAdminSetupInput({
    email: 'owner@gmail.com',
    phone: '017001122',
    pin: '24681357',
    confirmPin: '24681357',
  });
  assert.equal(badPhone.ok, false);
});

test('resolveLoginEmail matches owner email or Bangla/English mobile number', () => {
  const owner = {
    email: 'bismillah@gmail.com',
    phone: '01712345678',
  };

  assert.equal(resolveLoginEmail('BISMILLAH@GMAIL.COM', owner), 'bismillah@gmail.com');
  assert.equal(resolveLoginEmail('01712345678', owner), 'bismillah@gmail.com');
  assert.equal(resolveLoginEmail('০১৭১২-৩৪৫৬৭৮', owner), 'bismillah@gmail.com');
  assert.equal(resolveLoginEmail('01800000000', owner), null);
  assert.equal(resolveLoginEmail('other@gmail.com', owner), null);
});

test('validateAdminUpdateInput supports phone-only and phone+PIN updates', () => {
  const phoneOnly = validateAdminUpdateInput({
    currentPin: '11223344',
    phone: '০১৯১১-২২৩৩৪৪',
    newPin: '',
    confirmNewPin: '',
  });
  assert.equal(phoneOnly.ok, true);
  if (phoneOnly.ok) {
    assert.equal(phoneOnly.phone, '01911223344');
    assert.equal(phoneOnly.newPin, undefined);
  }

  const withNewPin = validateAdminUpdateInput({
    currentPin: '11223344',
    phone: '01911223344',
    newPin: '88776655',
    confirmNewPin: '88776655',
  });
  assert.equal(withNewPin.ok, true);
  if (withNewPin.ok) {
    assert.equal(withNewPin.newPin, '88776655');
  }
});

test('hashPinSha256 produces deterministic 64-char SHA-256 hex digest', async () => {
  const h1 = await hashPinSha256('12345678');
  const h2 = await hashPinSha256('12345678');
  const h3 = await hashPinSha256('87654321');
  assert.equal(h1.length, 64);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});
