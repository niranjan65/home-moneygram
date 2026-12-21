import React from 'react';
import { useAppMoneyFieldLimit } from '../../hooks/useAppConfiguration';
import { useSettings } from '../../context/SettingsContext';

/**
 * Extracts a normalized branch name from a string or warehouse/branch object.
 */
function getBranchName(branch) {
  if (!branch) return '';
  if (typeof branch === 'string') return branch.trim();
  if (typeof branch === 'object') {
    return (branch.warehouse || branch.branch || branch.name || '').trim();
  }
  return '';
}

/**
 * Compares two branch names case-insensitively and handles company suffix (e.g. "Labasa - MME" vs "Labasa").
 */
function isBranchMatch(ruleBranch, targetBranch) {
  const rb = getBranchName(ruleBranch).toLowerCase();
  const tb = getBranchName(targetBranch).toLowerCase();
  if (!rb || !tb) return false;
  if (rb === tb) return true;
  const rbBase = rb.split(' - ')[0].trim();
  const tbBase = tb.split(' - ')[0].trim();
  return rbBase === tbBase;
}

/**
 * Helper to parse a numeric limit from fieldLimits.
 * 1. Checks if a branch-specific limit exists (e.g. Labasa -> 15000).
 * 2. If no branch record exists, falls back to the global limit (e.g. 10000).
 * 3. If neither exists, falls back to undefined (unlimited).
 */
function parseFieldLimit(limits, fieldIdentifier, branch) {
  if (limits === null || limits === undefined) return undefined;

  // Direct number: e.g. 10000
  if (typeof limits === 'number') {
    return isFinite(limits) && limits > 0 ? limits : undefined;
  }

  // Direct numeric string: e.g. "10000"
  if (typeof limits === 'string') {
    const num = parseFloat(limits);
    return !isNaN(num) && isFinite(num) && num > 0 ? num : undefined;
  }

  // Array of branch limits: e.g. [{ branch: 'Labasa', limit: 15000 }]
  if (Array.isArray(limits)) {
    const branchItem = branch
      ? limits.find((l) => isBranchMatch(l?.branch || l?.warehouse || l?.name, branch))
      : null;
    if (branchItem) {
      const val = branchItem.limit ?? branchItem.max ?? branchItem.value;
      const num = typeof val === 'number' ? val : parseFloat(val);
      if (!isNaN(num) && isFinite(num) && num > 0) return num;
    }

    // Fallback to global item in array
    const globalItem = limits.find((l) => !l?.branch && !l?.warehouse);
    if (globalItem) {
      const val = globalItem.limit ?? globalItem.max ?? globalItem.value ?? globalItem.global;
      const num = typeof val === 'number' ? val : parseFloat(val);
      if (!isNaN(num) && isFinite(num) && num > 0) return num;
    }
    return undefined;
  }

  // Object of limits: { global: 10000, branches: [{ branch: "Labasa", limit: 15000 }] }
  if (typeof limits === 'object') {
    if (limits.status === 'error') {
      return undefined;
    }

    // 1. Check if there is a branch-specific limit in limits.branches
    if (branch && Array.isArray(limits.branches) && limits.branches.length > 0) {
      const branchRule = limits.branches.find((b) =>
        isBranchMatch(b?.branch || b?.warehouse || b?.name, branch)
      );
      if (branchRule && branchRule.limit !== undefined && branchRule.limit !== null) {
        const num = typeof branchRule.limit === 'number' ? branchRule.limit : parseFloat(branchRule.limit);
        if (!isNaN(num) && isFinite(num) && num > 0) {
          return num;
        }
      }
    }

    // Check if limits has key matching branch name (e.g. limits["Labasa"])
    const targetBranchName = getBranchName(branch);
    if (targetBranchName && limits[targetBranchName] !== undefined) {
      const val = limits[targetBranchName];
      const num = typeof val === 'number' ? val : parseFloat(val);
      if (!isNaN(num) && isFinite(num) && num > 0) {
        return num;
      }
    }

    // 2. Check fieldIdentifier limit if specified
    if (fieldIdentifier && limits[fieldIdentifier] !== undefined) {
      const val = limits[fieldIdentifier];
      const num = typeof val === 'number' ? val : parseFloat(val);
      if (!isNaN(num) && isFinite(num) && num > 0) {
        return num;
      }
    }

    // 3. Fallback to global limit
    let globalVal =
      limits.global !== undefined
        ? limits.global
        : limits.global_money_field_limit !== undefined
          ? limits.global_money_field_limit
          : limits.limit !== undefined
            ? limits.limit
            : limits.max;

    if (globalVal !== undefined && globalVal !== null) {
      const num = typeof globalVal === 'number' ? globalVal : parseFloat(globalVal);
      if (!isNaN(num) && isFinite(num) && num > 0) {
        return num;
      }
    }

    // 4. Fallback to unlimited
    return undefined;
  }

  return undefined;
}

/**
 * CurrencyInput
 * Renders a text-type input formatted for numeric currency entry.
 * Eliminates native browser increment/decrement buttons,
 * enforces strict numeric validation (digits and at most one decimal point),
 * dynamically restricts values to branch-specific or global limits,
 * and handles paste/keyboard input cleanly.
 */
export const CurrencyInput = React.forwardRef(({
  value,
  onChange,
  onKeyDown,
  onPaste,
  placeholder = "0.00",
  allowDecimals = true,
  maxDecimals = 4,
  max,
  min = 0,
  className = "",
  fieldLimits: propFieldLimits,
  branch: propBranch,
  disableFieldLimit = false,
  ignoreLimits = true,
  ...props
}, ref) => {
  const { fieldLimits: hookFieldLimits } = useAppMoneyFieldLimit();
  const activeLimits = propFieldLimits !== undefined ? propFieldLimits : hookFieldLimits;
  const [limitError, setLimitError] = React.useState(false);
  const limitErrorId = React.useId();

  // Reactively track selected branch from SettingsContext
  const settings = useSettings?.();
  const selectedWh = settings?.selectedWarehouse;
  const currentBranch =
    propBranch ||
    selectedWh?.warehouse ||
    (typeof selectedWh === 'string' ? selectedWh : null) ||
    selectedWh?.name ||
    (() => {
      try {
        const stored = localStorage.getItem("selected_warehouse");
        if (stored) {
          const parsed = JSON.parse(stored);
          return parsed?.warehouse || (typeof parsed === 'string' ? parsed : null) || parsed?.name || null;
        }
      } catch {}
      return null;
    })();

  const configuredLimit = disableFieldLimit
    ? undefined
    : parseFieldLimit(activeLimits, props.name || props.id, currentBranch);

  let effectiveMax = undefined;
  if (!ignoreLimits) {
    if (max !== undefined && max !== null && max !== '') {
      const parsedMax = Number(max);
      if (!isNaN(parsedMax)) {
        effectiveMax = configuredLimit !== undefined ? Math.min(parsedMax, configuredLimit) : parsedMax;
      } else {
        effectiveMax = configuredLimit;
      }
    } else {
      effectiveMax = configuredLimit;
    }
  }
  const showLimitError = limitError && effectiveMax !== undefined;

  const sanitize = (raw) => {
    if (raw === null || raw === undefined) return '';
    const str = String(raw);

    if (!allowDecimals) {
      return str.replace(/\D/g, '');
    }

    // Keep only numbers and at most one decimal point
    let cleaned = str.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    if (parts.length > 2) {
      cleaned = parts[0] + '.' + parts.slice(1).join('');
    }

    if (parts.length >= 2 && typeof maxDecimals === 'number') {
      cleaned = parts[0] + '.' + parts.slice(1).join('').slice(0, maxDecimals);
    }

    // If starts with '.', prepend '0' for clean formatting
    if (cleaned.startsWith('.')) {
      cleaned = '0' + cleaned;
    }

    return cleaned;
  };

  const handleChange = (e) => {
    const raw = e.target.value;
    const sanitized = sanitize(raw);

    if (effectiveMax !== undefined && sanitized !== '') {
      const num = parseFloat(sanitized);
      if (!isNaN(num) && num > Number(effectiveMax)) {
        setLimitError(true);
        e.target.value = value !== undefined && value !== null ? String(value) : '';
        return;
      }
    }

    setLimitError(false);
    if (onChange) {
      const synthEvent = {
        ...e,
        target: {
          ...e.target,
          name: props.name,
          value: sanitized,
        },
      };
      onChange(synthEvent);
    }
  };

  const handleKeyDown = (e) => {
    // Call user-provided onKeyDown if present
    onKeyDown?.(e);
    if (e.defaultPrevented) return;

    // Allow navigation, deletion, copy/paste shortcuts
    const allowedKeys = [
      'Backspace',
      'Delete',
      'F5',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Tab',
      'Home',
      'End',
      'Enter',
      'Escape',
    ];
    if (allowedKeys.includes(e.key)) return;
    if ((e.ctrlKey || e.metaKey) && ['a', 'c', 'v', 'x', 'z', 'y', 'r'].includes(e.key.toLowerCase())) return;

    if (e.key === '.') {
      if (!allowDecimals || String(value || '').includes('.')) {
        e.preventDefault();
      }
      return;
    }

    // Block any non-digit key
    if (!/^[0-9]$/.test(e.key)) {
      e.preventDefault();
    }
  };

  const handlePaste = (e) => {
    onPaste?.(e);
    if (e.defaultPrevented) return;

    e.preventDefault();
    const pasted = e.clipboardData.getData('text/plain');
    const input = e.target;
    const start = typeof input?.selectionStart === 'number' ? input.selectionStart : 0;
    const end = typeof input?.selectionEnd === 'number' ? input.selectionEnd : 0;
    const currentVal = String(value ?? '');
    const combined = currentVal.slice(0, start) + pasted + currentVal.slice(end);
    const sanitized = sanitize(combined);

    if (effectiveMax !== undefined && sanitized !== '') {
      const num = parseFloat(sanitized);
      if (!isNaN(num) && num > Number(effectiveMax)) {
        setLimitError(true);
        return;
      }
    }

    setLimitError(false);
    if (onChange) {
      const synthEvent = {
        ...e,
        target: {
          ...e.target,
          name: props.name,
          value: sanitized,
        },
      };
      onChange(synthEvent);
    }
  };

  return (
    <>
      <input
        ref={ref}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value ?? ''}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        placeholder={placeholder}
        className={className}
        title={props.title || (effectiveMax !== undefined ? `Max limit: ${effectiveMax}` : undefined)}
        {...props}
        aria-invalid={showLimitError || props['aria-invalid'] || undefined}
        aria-describedby={
          showLimitError
            ? [props['aria-describedby'], limitErrorId].filter(Boolean).join(' ')
            : props['aria-describedby']
        }
      />
      {showLimitError && (
        <p id={limitErrorId} role="alert" className="mt-1 text-xs text-red-500">
          The amount cannot exceed {effectiveMax}.
        </p>
      )}
    </>
  );
});

CurrencyInput.displayName = 'CurrencyInput';
export default CurrencyInput;
