import { describe, expect, it } from 'vitest';
import {
  isValidDeSteuerId,
  isValidIban,
  isValidLuhn,
  isUsSsnPattern,
  validatePiiCandidate,
} from '../src/core/pii-check.js';

describe('pii-check', () => {
  it('validates Luhn card numbers (13-19 digits)', () => {
    expect(isValidLuhn('4111 1111 1111 1111')).toBe(true);
    expect(isValidLuhn('5500-0000-0000-0004')).toBe(true);
    expect(isValidLuhn('4111111111111112')).toBe(false);
    expect(isValidLuhn('1234')).toBe(false);
    expect(isValidLuhn('0000000000000000')).toBe(false);
  });

  it('validates IBAN with ISO 7064 Mod-97', () => {
    expect(isValidIban('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(isValidIban('DE89370400440532013000')).toBe(true);
    expect(isValidIban('DE89370400440532013001')).toBe(false);
    expect(isValidIban('DE89')).toBe(false);
  });

  it('validates German 11-digit Steuer-ID distribution and Mod-11/10 check digit', () => {
    expect(isValidDeSteuerId('65929970487')).toBe(true);
    expect(isValidDeSteuerId('659 299 704 87')).toBe(true);
    // Wrong check digit
    expect(isValidDeSteuerId('65929970489')).toBe(false);
    // Leading zero forbidden
    expect(isValidDeSteuerId('05929970487')).toBe(false);
    // Valid checksum but no repeated digit in first 10 positions
    expect(isValidDeSteuerId('12345678900')).toBe(false);
    // Wrong length
    expect(isValidDeSteuerId('1234567890')).toBe(false);
  });

  it('validates US SSN pattern and excludes reserved ranges', () => {
    expect(isUsSsnPattern('123-45-6789')).toBe(true);
    expect(isUsSsnPattern('000-12-3456')).toBe(false);
    expect(isUsSsnPattern('666-12-3456')).toBe(false);
    expect(isUsSsnPattern('900-12-3456')).toBe(false);
    expect(isUsSsnPattern('123-00-4567')).toBe(false);
    expect(isUsSsnPattern('123-45-0000')).toBe(false);
    expect(isUsSsnPattern('123456789')).toBe(false);
  });

  it('routes candidates to the right validator via validatePiiCandidate', () => {
    expect(validatePiiCandidate('DE89 3704 0044 0532 0130 00')).toMatchObject({
      type: 'iban',
      valid: true,
    });
    expect(validatePiiCandidate('4111111111111111')).toMatchObject({
      type: 'credit_card',
      valid: true,
    });
    expect(validatePiiCandidate('65929970487')).toMatchObject({
      type: 'de_steuer_id',
      valid: true,
    });
    expect(validatePiiCandidate('123-45-6789')).toMatchObject({
      type: 'ssn',
      valid: true,
    });
    expect(validatePiiCandidate('hello')).toMatchObject({
      type: 'unknown',
      valid: false,
    });
    expect(validatePiiCandidate('')).toMatchObject({ type: 'unknown', valid: false });
  });
});
