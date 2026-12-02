import {
  isPossiblePhoneNumber,
  isValidPhoneNumber,
  parsePhoneNumber,
} from "react-phone-number-input";

export { isPossiblePhoneNumber, isValidPhoneNumber, parsePhoneNumber };

/**
 * Normalizes a phone string into E.164 format for `react-phone-number-input`
 * when a legacy national number is passed without a leading `+`.
 */
export function normalizePhoneInputValue(rawValue, country) {
  if (rawValue === null || rawValue === undefined) return undefined;
  const trimmed = String(rawValue).trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith("+")) {
    const cleaned = `+${trimmed.slice(1).replace(/\D/g, "")}`;
    return cleaned.length > 1 ? cleaned : undefined;
  }

  const parsed = country
    ? parsePhoneNumber(trimmed, country)
    : parsePhoneNumber(trimmed);
  if (parsed?.number) {
    return parsed.number;
  }

  return undefined;
}

/**
 * Validates a phone number using `react-phone-number-input`'s
 * `isPossiblePhoneNumber` and `isValidPhoneNumber`.
 */
export function validatePhoneNumber(
  value,
  {
    country,
    required = false,
    requiredMessage = "Phone number is required.",
    invalidMessage = "Please enter a valid phone number.",
  } = {}
) {
  const normalized =
    value === null || value === undefined ? "" : String(value).trim();

  if (!normalized) {
    return {
      isValid: !required,
      isPossible: !required,
      error: required ? requiredMessage : "",
    };
  }

  const hasPlus = normalized.startsWith("+");
  const isPossible = hasPlus
    ? isPossiblePhoneNumber(normalized)
    : country
      ? isPossiblePhoneNumber(normalized, country)
      : isPossiblePhoneNumber(normalized);

  if (!isPossible) {
    return {
      isValid: false,
      isPossible: false,
      error: invalidMessage,
    };
  }

  const isValid = hasPlus
    ? isValidPhoneNumber(normalized)
    : country
      ? isValidPhoneNumber(normalized, country)
      : isValidPhoneNumber(normalized);

  if (!isValid) {
    return {
      isValid: false,
      isPossible: true,
      error: invalidMessage,
    };
  }

  return {
    isValid: true,
    isPossible: true,
    error: "",
  };
}
