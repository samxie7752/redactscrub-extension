/**
 * Zero-dependency offline PII checksum helpers.
 * Pure in-memory functions: no storage, no logging, no network.
 */

const IBAN_LENGTHS = {
  AD: 24, AT: 20, BE: 16, CH: 21, CZ: 24, DE: 22, DK: 18, ES: 24,
  FI: 18, FR: 27, GB: 22, GR: 27, HR: 21, HU: 28, IE: 22, IT: 27,
  LI: 21, LU: 20, NL: 18, NO: 15, PL: 28, PT: 25, RO: 24, SE: 24,
  SI: 19, SK: 24,
};

export function isValidLuhn(raw) {
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  if (/^(\d)\1+$/.test(digits)) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function isValidIban(text) {
  const compact = String(text).replace(/[\s-]+/g, '').toUpperCase();
  if (compact.length < 15 || compact.length > 34) return false;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(compact)) return false;
  const expectedLen = IBAN_LENGTHS[compact.slice(0, 2)];
  if (expectedLen && compact.length !== expectedLen) return false;

  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      remainder = (remainder * 10 + (code - 48)) % 97;
    } else if (code >= 65 && code <= 90) {
      remainder = (remainder * 100 + (code - 55)) % 97;
    } else {
      return false;
    }
  }
  return remainder === 1;
}

export function isValidDeSteuerId(raw) {
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length !== 11) return false;
  if (digits[0] === '0') return false;

  // First 10 digits: exactly one digit must occur 2 or 3 times, all others at most once.
  const counts = new Array(10).fill(0);
  for (let i = 0; i < 10; i++) {
    counts[digits.charCodeAt(i) - 48]++;
  }
  let repeatedDigits = 0;
  for (const count of counts) {
    if (count > 3) return false;
    if (count === 2 || count === 3) repeatedDigits++;
  }
  if (repeatedDigits !== 1) return false;

  // ISO/IEC 7064 Mod 11,10 check digit per § 139b AO.
  let product = 10;
  for (let i = 0; i < 10; i++) {
    let sum = ((digits.charCodeAt(i) - 48) + product) % 10;
    if (sum === 0) sum = 10;
    product = (2 * sum) % 11;
  }
  let check = 11 - product;
  if (check === 10) check = 0;
  return digits.charCodeAt(10) - 48 === check;
}

export function isUsSsnPattern(text) {
  const raw = String(text).trim();
  if (!/^\d{3}-\d{2}-\d{4}$/.test(raw)) return false;
  const [area, group, serial] = raw.split('-').map((part) => Number(part));
  if (area === 0 || area === 666 || area >= 900) return false;
  if (group === 0 || serial === 0) return false;
  return true;
}

export function validatePiiCandidate(raw) {
  const value = String(raw ?? '').trim();
  if (!value) {
    return {
      type: 'unknown',
      valid: false,
      summary: 'Enter a card number, IBAN, DE Steuer-ID, or US SSN (XXX-XX-XXXX).',
    };
  }

  if (/^[A-Za-z]{2}\d{2}[A-Za-z0-9\s-]{11,34}$/.test(value)) {
    const valid = isValidIban(value);
    return {
      type: 'iban',
      valid,
      summary: valid
        ? 'IBAN: valid ISO 7064 Mod-97 checksum.'
        : 'IBAN: invalid format or Mod-97 checksum.',
    };
  }

  if (/^\d{3}-\d{2}-\d{4}$/.test(value)) {
    const valid = isUsSsnPattern(value);
    return {
      type: 'ssn',
      valid,
      summary: valid
        ? 'US SSN: valid format range (XXX-XX-XXXX).'
        : 'US SSN: invalid area/group/serial (000, 666, 900-999, or all-zero segment).',
    };
  }

  const digits = value.replace(/[\s-]/g, '');
  if (/^\d+$/.test(digits)) {
    if (digits.length === 11) {
      const valid = isValidDeSteuerId(digits);
      return {
        type: 'de_steuer_id',
        valid,
        summary: valid
          ? 'DE Steuer-ID: valid 11-digit Mod-11/10 checksum and digit distribution.'
          : 'DE Steuer-ID: invalid distribution or check digit.',
      };
    }
    if (digits.length >= 13 && digits.length <= 19) {
      const valid = isValidLuhn(digits);
      return {
        type: 'credit_card',
        valid,
        summary: valid
          ? 'Card number: valid Luhn checksum (13-19 digits).'
          : 'Card number: invalid Luhn checksum.',
      };
    }
  }

  return {
    type: 'unknown',
    valid: false,
    summary: 'Not a recognized card, IBAN, DE Steuer-ID, or US SSN format.',
  };
}
