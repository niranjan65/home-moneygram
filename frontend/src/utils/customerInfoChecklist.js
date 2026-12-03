import { isAllowedLettersWithSpaces } from "./sanitizeInput.js";
import { validatePhoneNumber } from "./phoneValidation.js";

const VALID_RISK_LEVELS = new Set(["Low", "Medium", "High"]);

export const EXCHANGE_TIN_THRESHOLDS_FJD = {
  BUY: 5000,
  SELL: 2000,
};

/**
 * Returns true when TIN is mandatory for a currency exchange transaction:
 * BUY (receiving) above FJD 5,000, or SELL (sending) above FJD 2,000.
 */
export function isExchangeTinRequired(exchangeType, fjdAmount) {
  const type = String(exchangeType || "").trim().toUpperCase();
  const threshold = EXCHANGE_TIN_THRESHOLDS_FJD[type];
  if (threshold === undefined) return false;
  const numericAmount = Number(fjdAmount || 0);
  return Number.isFinite(numericAmount) && numericAmount > threshold;
}

const formatLocalYmd = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

/**
 * Checks whether a date of birth value represents a valid calendar date strictly in the past
 * and satisfies an optional minimum age in years.
 */
export function isValidPastDob(dobVal, referenceDate = new Date(), { minAgeYears = 0 } = {}) {
  if (!dobVal) return false;

  let y = 0;
  let m = 0;
  let d = 0;

  if (dobVal instanceof Date) {
    if (Number.isNaN(dobVal.getTime())) return false;
    y = dobVal.getFullYear();
    m = dobVal.getMonth() + 1;
    d = dobVal.getDate();
  } else if (typeof dobVal === "string") {
    const trimmed = dobVal.trim();
    if (!trimmed) return false;

    const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
    const dmyMatch = !isoMatch && trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);

    if (isoMatch) {
      y = parseInt(isoMatch[1], 10);
      m = parseInt(isoMatch[2], 10);
      d = parseInt(isoMatch[3], 10);
    } else if (dmyMatch) {
      d = parseInt(dmyMatch[1], 10);
      m = parseInt(dmyMatch[2], 10);
      y = parseInt(dmyMatch[3], 10);
    } else {
      const parsed = new Date(trimmed);
      if (Number.isNaN(parsed.getTime())) return false;
      y = parsed.getUTCFullYear();
      m = parsed.getUTCMonth() + 1;
      d = parsed.getUTCDate();
    }
  } else {
    return false;
  }

  if (y < 1900 || m < 1 || m > 12 || d < 1 || d > 31) return false;

  const utcCheck = new Date(Date.UTC(y, m - 1, d));
  if (
    utcCheck.getUTCFullYear() !== y ||
    utcCheck.getUTCMonth() + 1 !== m ||
    utcCheck.getUTCDate() !== d
  ) {
    return false;
  }

  const dobIso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const todayIso = formatLocalYmd(referenceDate);
  if (dobIso >= todayIso) return false;

  if (minAgeYears > 0) {
    const cutoffDate = new Date(
      referenceDate.getFullYear() - minAgeYears,
      referenceDate.getMonth(),
      referenceDate.getDate()
    );
    if (dobIso > formatLocalYmd(cutoffDate)) return false;
  }

  return true;
}

/**
 * Validates customer information fields for the Ready-to-Submit checklist.
 * Required by default: first_name, last_name (plus valid optional middle/second_last name parts),
 * phone_number, dob (past date), tin_number (digits only), and risk_level.
 * Occupation is optional. Options allow configuring optional phone/TIN and minimum age/name length.
 */
export function validateCustomerChecklistInfo(
  form,
  {
    phoneCountry = "FJ",
    referenceDate = new Date(),
    requirePhone = true,
    hasInvalidPhoneInput = false,
    requireTin = true,
    requireOet = false,
    minDobAgeYears = 0,
    minFirstNameLength = 1,
    minOptionalNameLength = 1,
  } = {}
) {
  const firstName = String(form?.first_name || "").trim();
  const middleName = String(form?.middle_name || "").trim();
  const lastName = String(form?.last_name || "").trim();
  const secondLastName = String(form?.second_last_name_family_name || "").trim();

  if (
    !firstName ||
    firstName.length < minFirstNameLength ||
    !isAllowedLettersWithSpaces(firstName)
  ) {
    return { isValid: false, firstInvalidField: "first_name" };
  }
  if (
    middleName &&
    (middleName.length < minOptionalNameLength || !isAllowedLettersWithSpaces(middleName))
  ) {
    return { isValid: false, firstInvalidField: "middle_name" };
  }
  if (!lastName || !isAllowedLettersWithSpaces(lastName)) {
    return { isValid: false, firstInvalidField: "last_name" };
  }
  if (
    secondLastName &&
    (secondLastName.length < minOptionalNameLength || !isAllowedLettersWithSpaces(secondLastName))
  ) {
    return { isValid: false, firstInvalidField: "second_last_name_family_name" };
  }

  const phoneCheck = validatePhoneNumber(form?.phone_number, {
    country: phoneCountry,
    required: requirePhone,
  });
  if (hasInvalidPhoneInput || !phoneCheck.isValid) {
    return { isValid: false, firstInvalidField: "phone_number" };
  }

  if (!isValidPastDob(form?.dob, referenceDate, { minAgeYears: minDobAgeYears })) {
    return { isValid: false, firstInvalidField: "dob" };
  }

  const tinNumber = String(form?.tin_number || "").trim();
  if ((requireTin && !tinNumber) || (tinNumber && !/^\d+$/.test(tinNumber))) {
    return { isValid: false, firstInvalidField: "tin_number" };
  }

  if (requireOet) {
    const oetCode = String(form?.oet_code || "").trim();
    if (!oetCode) {
      return { isValid: false, firstInvalidField: "oet_code" };
    }
  }

  const riskLevel = String(form?.risk_level || "").trim();
  if (!VALID_RISK_LEVELS.has(riskLevel)) {
    return { isValid: false, firstInvalidField: "risk_level" };
  }

  return { isValid: true, firstInvalidField: null };
}
