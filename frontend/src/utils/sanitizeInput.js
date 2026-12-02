/**
 * Utility functions for sanitizing user inputs.
 */

/**
 * Disallows any special characters except dot (.), plus (+), and apostrophe (').
 * Allows letters (Unicode support), digits, spaces, and . + ' (normalizing curly apostrophe ’ to ').
 *
 * @param {string|any} str
 * @returns {string}
 */
export const sanitizeCustomerInput = (str) => {
  if (!str) return '';
  return String(str)
    .replace(/[’]/g, "'")
    .replace(/[^\p{L}\p{N}\s.+']/gu, '');
};

/**
 * Checks if incoming input characters are within allowed set (used for onBeforeInput).
 *
 * @param {string} data
 * @returns {boolean}
 */
export const isAllowedCustomerChar = (data) => {
  if (!data) return true;
  return /^[\p{L}\p{N}\s.+']+$/u.test(data) || data === '’';
};

/**
 * Disallows ANY special characters.
 * Allows letters (Unicode support), digits, and spaces.
 *
 * @param {string|any} str
 * @returns {string}
 */
export const sanitizeAlphanumericWithSpaces = (str) => {
  if (!str) return '';
  return String(str).replace(/[^\p{L}\p{N}\s]/gu, '');
};

/**
 * Checks if incoming input characters are within allowed set (used for onBeforeInput).
 * Disallows all special characters (allows only letters, digits, and spaces).
 *
 * @param {string} data
 * @returns {boolean}
 */
export const isAllowedAlphanumericWithSpaces = (data) => {
  if (!data) return true;
  return /^[\p{L}\p{N}\s]+$/u.test(data);
};

/**
 * Disallows ANY special characters and numbers.
 * Allows letters (Unicode support) and spaces only.
 *
 * @param {string|any} str
 * @returns {string}
 */
export const sanitizeLettersWithSpaces = (str) => {
  if (!str) return '';
  return String(str).replace(/[^\p{L}\s]/gu, '');
};

/**
 * Checks if incoming input characters are letters or spaces only (used for onBeforeInput).
 * Disallows all digits and special characters.
 *
 * @param {string} data
 * @returns {boolean}
 */
export const isAllowedLettersWithSpaces = (data) => {
  if (!data) return true;
  return /^[\p{L}\s]+$/u.test(data);
};

/**
 * Strips all non-digit characters (allows numbers 0-9 only).
 *
 * @param {string|any} str
 * @returns {string}
 */
export const sanitizeDigitsOnly = (str) => {
  if (!str) return '';
  return String(str).replace(/\D/g, '');
};

/**
 * Checks if incoming input characters are digits only (used for onBeforeInput).
 * Disallows letters and symbols.
 *
 * @param {string} data
 * @returns {boolean}
 */
export const isAllowedDigitsOnly = (data) => {
  if (!data) return true;
  return /^\d+$/u.test(data);
};
