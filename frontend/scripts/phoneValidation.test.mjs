import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizePhoneInputValue,
  validatePhoneNumber,
} from "../src/utils/phoneValidation.js";

test("normalizePhoneInputValue preserves E.164 and normalizes national numbers", () => {
  assert.equal(normalizePhoneInputValue("", "IN"), undefined);
  assert.equal(normalizePhoneInputValue(null, "IN"), undefined);
  assert.equal(normalizePhoneInputValue("+919876543210", "IN"), "+919876543210");
  assert.equal(normalizePhoneInputValue("+91 98765-43210", "IN"), "+919876543210");
  assert.equal(normalizePhoneInputValue("9876543210", "IN"), "+919876543210");
  assert.equal(normalizePhoneInputValue("+", "IN"), undefined);
});

test("validatePhoneNumber handles empty optional vs required numbers", () => {
  assert.deepEqual(validatePhoneNumber("", { required: false }), {
    isValid: true,
    isPossible: true,
    error: "",
  });

  assert.deepEqual(
    validatePhoneNumber("", {
      required: true,
      requiredMessage: "Phone number is required.",
    }),
    {
      isValid: false,
      isPossible: false,
      error: "Phone number is required.",
    }
  );
});

test("validatePhoneNumber validates E.164 and country-scoped phone numbers", () => {
  assert.deepEqual(validatePhoneNumber("+919876543210"), {
    isValid: true,
    isPossible: true,
    error: "",
  });

  assert.deepEqual(validatePhoneNumber("+12025550173"), {
    isValid: true,
    isPossible: true,
    error: "",
  });

  assert.deepEqual(validatePhoneNumber("+6799123456"), {
    isValid: true,
    isPossible: true,
    error: "",
  });

  const invalidShort = validatePhoneNumber("+9198765");
  assert.equal(invalidShort.isValid, false);
  assert.equal(invalidShort.error, "Please enter a valid phone number.");

  const invalidPattern = validatePhoneNumber("+910000000000");
  assert.equal(invalidPattern.isValid, false);
  assert.equal(invalidPattern.error, "Please enter a valid phone number.");

  const invalidForUs = validatePhoneNumber("+19876543210");
  assert.equal(invalidForUs.isValid, false);
  assert.equal(invalidForUs.error, "Please enter a valid phone number.");

  const validNational = validatePhoneNumber("9876543210", { country: "IN" });
  assert.equal(validNational.isValid, true);
  assert.equal(validNational.error, "");
});
