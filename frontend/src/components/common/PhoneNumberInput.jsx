import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import PhoneInput, {
  getCountryCallingCode,
  parsePhoneNumber,
} from "react-phone-number-input";
import flags from "react-phone-number-input/flags";
import "react-phone-number-input/style.css";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import {
  normalizePhoneInputValue,
  validatePhoneNumber,
} from "../../utils/phoneValidation";
import "./PhoneNumberInput.css";

/**
 * Dynamic international/national phone number input powered by `react-phone-number-input`.
 * Allows selecting a country, formats input dynamically, and validates using
 * `isPossiblePhoneNumber` / `isValidPhoneNumber` to display inline errors.
 */
const PhoneNumberInput = React.forwardRef(
  (
    {
      id,
      name,
      label,
      value,
      defaultValue = "",
      onChange,
      onBlur,
      onFocus,
      onCountryChange,
      onValidationChange,
      defaultCountry = "FJ",
      international = false,
      addInternationalOption,
      required = false,
      disabled = false,
      readOnly = false,
      placeholder = "Enter phone number",
      error: externalError = "",
      helperText = "",
      requiredMessage = "Phone number is required.",
      invalidMessage = "Please enter a valid phone number.",
      validateOnChange = true,
      validateOnBlur = true,
      showError = false,
      showValidIndicator = true,
      showCallingCode = true,
      className = "",
      containerClassName = "",
      labelClassName = "",
      numberInputProps = {},
      countrySelectProps = {},
      ...restProps
    },
    ref
  ) => {
    const generatedId = useId();
    const inputId = id || `${generatedId}-phone`;
    const errorId = `${inputId}-error`;
    const helperId = `${inputId}-helper`;
    const wrapperRef = useRef(null);

    const isControlled = value !== undefined;
    const [internalValue, setInternalValue] = useState(() =>
      defaultValue ? String(defaultValue) : ""
    );
    const [selectedCountry, setSelectedCountry] = useState(defaultCountry);
    const [touched, setTouched] = useState(false);
    const [hasUnparsedInput, setHasUnparsedInput] = useState(false);

    const rawValue = isControlled ? value ?? "" : internalValue;
    const activeCountry = useMemo(() => {
      if (rawValue && typeof rawValue === "string" && rawValue.startsWith("+")) {
        const parsed = parsePhoneNumber(rawValue);
        if (parsed?.country) return parsed.country;
      }
      return selectedCountry;
    }, [rawValue, selectedCountry]);

    const phoneInputValue = useMemo(
      () => normalizePhoneInputValue(rawValue, activeCountry),
      [rawValue, activeCountry]
    );

    const validation = useMemo(() => {
      if (hasUnparsedInput && !String(rawValue || "").trim()) {
        return {
          isValid: false,
          isPossible: false,
          error: invalidMessage,
        };
      }
      return validatePhoneNumber(phoneInputValue ?? rawValue, {
        country: activeCountry,
        required,
        requiredMessage,
        invalidMessage,
      });
    }, [
      hasUnparsedInput,
      phoneInputValue,
      rawValue,
      activeCountry,
      required,
      requiredMessage,
      invalidMessage,
    ]);

    const hasValue = Boolean(String(rawValue || "").trim()) || hasUnparsedInput;
    const shouldShowInternalError =
      Boolean(validation.error) &&
      (showError ||
        touched ||
        (validateOnChange && hasValue));

    const displayedError = externalError || (shouldShowInternalError ? validation.error : "");
    const isValidAndNonEmpty = hasValue && validation.isValid && !displayedError;

    const lastValidationReportRef = useRef("");
    useEffect(() => {
      if (!onValidationChange) return;
      const domVal = String(wrapperRef.current?.querySelector("input")?.value || "").trim();
      const hasRaw = Boolean(String(rawValue || "").trim());
      const effectiveHasValue = hasRaw || (hasUnparsedInput && Boolean(domVal));
      const effectiveValidation =
        !hasRaw && hasUnparsedInput && Boolean(domVal)
          ? { isValid: false, isPossible: false, error: invalidMessage }
          : validation;
      const reportKey = `${effectiveHasValue}|${effectiveValidation.isValid}|${effectiveValidation.isPossible}|${activeCountry}|${String(rawValue || "")}`;
      if (reportKey !== lastValidationReportRef.current) {
        lastValidationReportRef.current = reportKey;
        onValidationChange({
          ...effectiveValidation,
          value: String(rawValue || ""),
          country: activeCountry,
          hasValue: effectiveHasValue,
        });
      }
    }, [rawValue, hasUnparsedInput, validation, invalidMessage, activeCountry, onValidationChange]);

    const callingCode = useMemo(() => {
      if (!showCallingCode || international || !activeCountry) return "";
      try {
        return `+${getCountryCallingCode(activeCountry)}`;
      } catch {
        return "";
      }
    }, [showCallingCode, international, activeCountry]);

    const handlePhoneChange = (nextValue) => {
      const normalizedNext = nextValue ?? "";
      const domVal = String(wrapperRef.current?.querySelector("input")?.value || "").trim();
      const unparsed = !normalizedNext && Boolean(domVal);
      setHasUnparsedInput(unparsed);

      if (!isControlled) {
        setInternalValue(normalizedNext);
      }

      const nextParsed = normalizedNext ? parsePhoneNumber(normalizedNext) : undefined;
      const nextCountry = nextParsed?.country || selectedCountry;
      const nextValidation = unparsed
        ? {
            isValid: false,
            isPossible: false,
            error: invalidMessage,
          }
        : validatePhoneNumber(normalizedNext, {
            country: nextCountry,
            required,
            requiredMessage,
            invalidMessage,
          });

      onValidationChange?.({
        ...nextValidation,
        value: normalizedNext,
        country: nextCountry,
        hasValue: Boolean(normalizedNext) || unparsed,
      });

      onChange?.(normalizedNext, {
        isValid: nextValidation.isValid,
        isPossible: nextValidation.isPossible,
        error: nextValidation.error,
        country: nextCountry,
        parsed: nextParsed,
        hasValue: Boolean(normalizedNext) || unparsed,
      });
    };

    const handleCountryChange = (nextCountry) => {
      setSelectedCountry(nextCountry);
      if (hasValue) {
        setTouched(true);
      }
      onCountryChange?.(nextCountry);
    };

    const handleWrapperBlurCapture = (event) => {
      // Avoid marking touched when moving focus between the country selector and number input.
      const movingInside =
        wrapperRef.current &&
        event.relatedTarget &&
        wrapperRef.current.contains(event.relatedTarget);

      if (!movingInside && validateOnBlur) {
        setTouched(true);
        onValidationChange?.({
          ...validation,
          value: String(rawValue || ""),
          country: activeCountry,
        });
      }
    };

    const handleInputBlur = (event) => {
      onBlur?.(event);
    };

    const describedBy = [
      numberInputProps["aria-describedby"],
      displayedError ? errorId : helperText ? helperId : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

    return (
      <div
        ref={wrapperRef}
        onBlurCapture={handleWrapperBlurCapture}
        className={`phone-number-input-wrapper w-full ${containerClassName}`.trim()}
      >
        {label && (
          <label
            htmlFor={inputId}
            className={
              labelClassName ||
              "text-label font-semibold text-ink mb-1.5 flex items-center justify-between gap-2"
            }
          >
            <span>
              {label}
              {required && <span className="text-danger ml-0.5">*</span>}
            </span>
            {callingCode && (
              <span className="text-caption font-medium text-muted tnum">
                {activeCountry} ({callingCode})
              </span>
            )}
          </label>
        )}

        <div
          data-invalid={displayedError ? "true" : undefined}
          className={`phone-number-input-control flex items-center gap-2 h-12 w-full rounded-input border border-line-strong bg-surface px-3.5 ${
            disabled ? "opacity-60 cursor-not-allowed bg-surface-alt" : ""
          } ${className}`.trim()}
        >
          {!label && callingCode && (
            <span className="text-caption font-semibold text-muted tnum shrink-0 select-none">
              {callingCode}
            </span>
          )}

          <PhoneInput
            ref={ref}
            flags={flags}
            international={international}
            addInternationalOption={
              addInternationalOption !== undefined
                ? addInternationalOption
                : Boolean(international)
            }
            defaultCountry={defaultCountry}
            value={phoneInputValue}
            onChange={handlePhoneChange}
            onCountryChange={handleCountryChange}
            onFocus={onFocus}
            onBlur={handleInputBlur}
            disabled={disabled}
            readOnly={readOnly}
            placeholder={placeholder}
            countrySelectProps={countrySelectProps}
            numberInputProps={{
              ...numberInputProps,
              id: inputId,
              name,
              onInput: (e) => {
                numberInputProps.onInput?.(e);
                const domVal = String(e.currentTarget?.value || "").trim();
                const unparsed = Boolean(domVal) && !String(rawValue || "").trim();
                if (unparsed !== hasUnparsedInput) {
                  setHasUnparsedInput(unparsed);
                }
              },
              "aria-invalid": Boolean(displayedError) || undefined,
              "aria-required": required || undefined,
              "aria-describedby": describedBy,
            }}
            {...restProps}
          />

          {showValidIndicator && isValidAndNonEmpty && (
            <CheckCircle2
              size={16}
              strokeWidth={2.25}
              aria-hidden="true"
              className="text-success shrink-0"
            />
          )}
        </div>

        {displayedError ? (
          <p
            id={errorId}
            role="alert"
            className="flex items-center gap-1.5 text-danger text-label mt-1.5 font-normal"
          >
            <AlertCircle size={14} strokeWidth={2.5} className="shrink-0" />
            <span>{displayedError}</span>
          </p>
        ) : helperText ? (
          <p id={helperId} className="mt-1.5 text-caption text-muted">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);

PhoneNumberInput.displayName = "PhoneNumberInput";

export { PhoneNumberInput };
export default PhoneNumberInput;
