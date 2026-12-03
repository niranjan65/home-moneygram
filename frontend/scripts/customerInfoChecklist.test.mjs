import test from "node:test";
import assert from "node:assert/strict";
import {
  isExchangeTinRequired,
  isValidPastDob,
  validateCustomerChecklistInfo,
} from "../src/utils/customerInfoChecklist.js";

const REF_DATE = new Date(2026, 11, 2); // 2026-12-02 local

const validCustomerForm = () => ({
  first_name: "John",
  middle_name: "",
  last_name: "Doe",
  second_last_name_family_name: "",
  phone_number: "+6799123456",
  dob: "1990-05-15",
  tin_number: "123456789",
  risk_level: "Low",
  occupation: "",
});

test("validateCustomerChecklistInfo passes when all required customer fields are provided and valid (occupation optional)", () => {
  assert.deepEqual(
    validateCustomerChecklistInfo(validCustomerForm(), { referenceDate: REF_DATE }),
    { isValid: true, firstInvalidField: null }
  );

  assert.deepEqual(
    validateCustomerChecklistInfo(
      {
        ...validCustomerForm(),
        middle_name: "Paul",
        second_last_name_family_name: "Smith",
        occupation: "Accountant",
        risk_level: "High",
      },
      { referenceDate: REF_DATE }
    ),
    { isValid: true, firstInvalidField: null }
  );
});

test("validateCustomerChecklistInfo requires valid name parts", () => {
  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), first_name: "" },
      { referenceDate: REF_DATE }
    ),
    { isValid: false, firstInvalidField: "first_name" }
  );

  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), first_name: "John123" },
      { referenceDate: REF_DATE }
    ),
    { isValid: false, firstInvalidField: "first_name" }
  );

  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), middle_name: "M1" },
      { referenceDate: REF_DATE }
    ),
    { isValid: false, firstInvalidField: "middle_name" }
  );

  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), last_name: "   " },
      { referenceDate: REF_DATE }
    ),
    { isValid: false, firstInvalidField: "last_name" }
  );

  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), second_last_name_family_name: "Jr." },
      { referenceDate: REF_DATE }
    ),
    { isValid: false, firstInvalidField: "second_last_name_family_name" }
  );
});

test("validateCustomerChecklistInfo requires valid phone number", () => {
  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), phone_number: "" },
      { referenceDate: REF_DATE }
    ),
    { isValid: false, firstInvalidField: "phone_number" }
  );

  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), phone_number: "12345" },
      { referenceDate: REF_DATE }
    ),
    { isValid: false, firstInvalidField: "phone_number" }
  );

  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), phone_number: "9876543210" },
      { phoneCountry: "IN", referenceDate: REF_DATE }
    ),
    { isValid: true, firstInvalidField: null }
  );
});

test("validateCustomerChecklistInfo requires valid past date of birth", () => {
  assert.equal(isValidPastDob("", REF_DATE), false);
  assert.equal(isValidPastDob("2026-12-02", REF_DATE), false);
  assert.equal(isValidPastDob("2027-01-01", REF_DATE), false);
  assert.equal(isValidPastDob("1990-02-30", REF_DATE), false);
  assert.equal(isValidPastDob("0001-01-01", REF_DATE), false);
  assert.equal(isValidPastDob("1990-05-15", REF_DATE), true);

  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), dob: "2026-12-02" },
      { referenceDate: REF_DATE }
    ),
    { isValid: false, firstInvalidField: "dob" }
  );
});

test("validateCustomerChecklistInfo requires digits-only tin_number and valid risk_level", () => {
  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), tin_number: "" },
      { referenceDate: REF_DATE }
    ),
    { isValid: false, firstInvalidField: "tin_number" }
  );

  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), tin_number: "12AB34" },
      { referenceDate: REF_DATE }
    ),
    { isValid: false, firstInvalidField: "tin_number" }
  );

  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), risk_level: "" },
      { referenceDate: REF_DATE }
    ),
    { isValid: false, firstInvalidField: "risk_level" }
  );

  assert.deepEqual(
    validateCustomerChecklistInfo(
      { ...validCustomerForm(), risk_level: "Unknown" },
      { referenceDate: REF_DATE }
    ),
    { isValid: false, firstInvalidField: "risk_level" }
  );
});

test("validateCustomerChecklistInfo supports MoneyExchangeNew rules (optional phone, no TIN, 18+ DOB, 2-char names, OET required)", () => {
  const exchangeOptions = {
    referenceDate: REF_DATE,
    requirePhone: false,
    requireTin: false,
    requireOet: true,
    minDobAgeYears: 18,
    minFirstNameLength: 2,
    minOptionalNameLength: 2,
  };

  assert.deepEqual(
    validateCustomerChecklistInfo(
      {
        first_name: "Maria",
        middle_name: "",
        last_name: "Garcia",
        second_last_name_family_name: "",
        phone_number: "",
        dob: "2008-12-02",
        tin_number: "",
        oet_code: "1101",
        risk_level: "Medium",
        occupation: "",
      },
      exchangeOptions
    ),
    { isValid: true, firstInvalidField: null }
  );

  // Missing OET code fails when requireOet is enabled
  assert.deepEqual(
    validateCustomerChecklistInfo(
      {
        first_name: "Maria",
        last_name: "Garcia",
        phone_number: "",
        dob: "2008-12-02",
        oet_code: "",
        risk_level: "Medium",
      },
      exchangeOptions
    ),
    { isValid: false, firstInvalidField: "oet_code" }
  );

  // Under 18 fails
  assert.deepEqual(
    validateCustomerChecklistInfo(
      {
        first_name: "Maria",
        last_name: "Garcia",
        phone_number: "",
        dob: "2008-12-03",
        risk_level: "Low",
      },
      exchangeOptions
    ),
    { isValid: false, firstInvalidField: "dob" }
  );

  // 1-char first or optional middle/secondLast name fails minLength 2
  assert.deepEqual(
    validateCustomerChecklistInfo(
      {
        first_name: "M",
        last_name: "Garcia",
        dob: "1995-01-01",
        risk_level: "Low",
      },
      exchangeOptions
    ),
    { isValid: false, firstInvalidField: "first_name" }
  );

  assert.deepEqual(
    validateCustomerChecklistInfo(
      {
        first_name: "Maria",
        middle_name: "A",
        last_name: "Garcia",
        dob: "1995-01-01",
        risk_level: "Low",
      },
      exchangeOptions
    ),
    { isValid: false, firstInvalidField: "middle_name" }
  );

  // Provided invalid phone number fails even though phone is optional
  assert.deepEqual(
    validateCustomerChecklistInfo(
      {
        first_name: "Maria",
        last_name: "Garcia",
        phone_number: "123",
        dob: "1995-01-01",
        oet_code: "1101",
        risk_level: "Low",
      },
      exchangeOptions
    ),
    { isValid: false, firstInvalidField: "phone_number" }
  );

  // Unparsed invalid DOM phone text (e.g. "+" or "+679") fails even when phone_number value is empty
  assert.deepEqual(
    validateCustomerChecklistInfo(
      {
        first_name: "Maria",
        last_name: "Garcia",
        phone_number: "",
        dob: "1995-01-01",
        oet_code: "1101",
        risk_level: "Low",
      },
      { ...exchangeOptions, hasInvalidPhoneInput: true }
    ),
    { isValid: false, firstInvalidField: "phone_number" }
  );

  // Provided non-digit TIN fails even when TIN is optional
  assert.deepEqual(
    validateCustomerChecklistInfo(
      {
        first_name: "Maria",
        last_name: "Garcia",
        phone_number: "",
        dob: "1995-01-01",
        tin_number: "ABC123",
        risk_level: "Low",
      },
      exchangeOptions
    ),
    { isValid: false, firstInvalidField: "tin_number" }
  );
});

test("isExchangeTinRequired enforces > FJD 5,000 for BUY and > FJD 2,000 for SELL", () => {
  assert.equal(isExchangeTinRequired("BUY", 0), false);
  assert.equal(isExchangeTinRequired("BUY", 5000), false);
  assert.equal(isExchangeTinRequired("BUY", 5000.01), true);
  assert.equal(isExchangeTinRequired("buy", 7500), true);

  assert.equal(isExchangeTinRequired("SELL", 0), false);
  assert.equal(isExchangeTinRequired("SELL", 2000), false);
  assert.equal(isExchangeTinRequired("SELL", 2000.01), true);
  assert.equal(isExchangeTinRequired("sell", 3500), true);

  assert.equal(isExchangeTinRequired("", 10000), false);
  assert.equal(isExchangeTinRequired("BUY", NaN), false);
});
