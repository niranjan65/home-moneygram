import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { Controller, useFormContext } from 'react-hook-form';
import { User, UserPlus, Calendar, FileText, ChevronDown, Upload, CheckCircle2, X, Search, RefreshCw, Hash, Phone } from 'lucide-react';
import { FieldLabel, fieldCls, ErrorMsg } from '../ui/FormUtilities';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { useCustomer } from '../../hooks/useCustomer';
import { useAppConfiguration } from '../../../../hooks/useAppConfiguration';
import { useUser } from '../../../../context/UserContext';
import { sessionAxios as axios } from '../../../../api/sessionClient.js';
import { fetchNewCustomerId } from '../../api/customer';
import {
  sanitizeAlphanumericWithSpaces,
  isAllowedAlphanumericWithSpaces,
  sanitizeLettersWithSpaces,
  isAllowedLettersWithSpaces,
  sanitizeDigitsOnly,
} from '../../../../utils/sanitizeInput';
import PhoneNumberInput from '../../../../components/common/PhoneNumberInput';
import {
  normalizePhoneInputValue,
  validatePhoneNumber,
} from '../../../../utils/phoneValidation';
import {
  buildFullName,
  splitFullNameFallback,
  resolveCustomerNameParts,
} from '../../../../utils/customerName';

const getDealerDisplayName = (c) => resolveCustomerNameParts(c).fullName;

const DEALER_NAME_FIELDS = [
  {
    name: 'firstName',
    label: 'First/Given Name',
    placeholder: 'e.g. John',
    required: true,
    rules: {
      required: 'First Name is required',
      minLength: { value: 2, message: 'First name is too short' },
    },
  },
  {
    name: 'middleName',
    label: 'Middle Name',
    placeholder: 'optional',
    required: false,
    rules: {
      minLength: { value: 2, message: 'Too short' },
    },
  },
  {
    name: 'lastName',
    label: 'Last/Family Name',
    placeholder: 'e.g. Smith',
    required: true,
    rules: {
      required: 'Last Name is required',
      minLength: { value: 2, message: 'Last name is too short' },
    },
  },
  {
    name: 'secondLastName',
    label: 'Second Last/Family Name',
    placeholder: 'optional',
    required: false,
    rules: {
      minLength: { value: 2, message: 'Too short' },
    },
  },
];

export const DealerPersonalInfoSection = ({
  hideCardWrapper = false,
  hideDocFile = false,
  onResetAllFields,
  onDealerChange,
  selectedDealer: controlledDealer,
}) => {
  const { register, control, watch, setValue, getValues, formState: { errors } } = useFormContext();
  const { previewUrl, previewFile, fetchAndFillCustomer, removeFile, handleFile } = useCustomer();
  const { potOptions, loading: potLoading, error: potError } = useAppConfiguration();
  const loginUser = useUser();
  const [dragOver, setDragOver] = useState(false);
  const [phoneCountry, setPhoneCountry] = useState('FJ');

  // Combobox & Unified Dealer Search State
  const [dealers, setDealers] = useState([]);
  const [dealersLoading, setDealersLoading] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(() => getDealerDisplayName(controlledDealer) || '');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [selectedDealer, setSelectedDealer] = useState(controlledDealer || null);

  const firstNameVal = watch('firstName');
  const middleNameVal = watch('middleName');
  const lastNameVal = watch('lastName');
  const secondLastNameVal = watch('secondLastName');
  const fullName = watch('fullName');
  const customerId = watch('customer_id');

  const computedFullName = useMemo(
    () => buildFullName(firstNameVal, middleNameVal, lastNameVal, secondLastNameVal),
    [firstNameVal, middleNameVal, lastNameVal, secondLastNameVal]
  );

  useEffect(() => {
    if (controlledDealer === null && selectedDealer !== null) {
      setSelectedDealer(null);
    } else if (controlledDealer && (!selectedDealer || selectedDealer.name !== controlledDealer.name)) {
      setSelectedDealer(controlledDealer);
      const dName = getDealerDisplayName(controlledDealer);
      if (dName) setSearchQuery(dName);
    }
  }, [controlledDealer]);

  // Auto-compute fullName when creating a new dealer
  useEffect(() => {
    if (!selectedDealer) {
      if ((getValues('fullName') || '') !== computedFullName) {
        setValue('fullName', computedFullName, { shouldDirty: Boolean(computedFullName) });
      }
    }
  }, [computedFullName, selectedDealer, setValue, getValues]);

  const containerRef = useRef(null);
  const debounceRef = useRef(null);
  const masterListRef = useRef([]);
  const activeSearchTermRef = useRef('');

  // Auto-generate unique 6-character Dealer ID (ME#### series) when name details are entered
  useEffect(() => {
    if (
      !customerId &&
      loginUser?.user &&
      !selectedDealer &&
      (firstNameVal?.trim() || lastNameVal?.trim() || fullName?.trim())
    ) {
      fetchNewCustomerId(loginUser).then((code) => {
        if (code) setValue('customer_id', code);
      });
    }
  }, [customerId, loginUser, setValue, selectedDealer, firstNameVal, lastNameVal, fullName]);

  const handleRegenerateId = async () => {
    const code = await fetchNewCustomerId(loginUser);
    if (code) setValue('customer_id', code);
  };

  register('fullName');

  register('docFile', {
    required: 'Passport photo / scan is required',
    validate: (v) => {
      if (!v) return 'Passport photo / scan is required';
      return true;
    },
  });

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Search dealers from Customer DocType with customer_group = 'Dealer'
  const searchDealers = useCallback(
    async (searchTerm = '') => {
      if (!loginUser?.user) return;
      const trimmedTerm = searchTerm.trim();
      activeSearchTermRef.current = trimmedTerm.toLowerCase();
      setDealersLoading(true);
      try {
        let list = [];

        // 1. Try get_customers_list with customer_group='Dealer'
        try {
          const res = await axios.get(
            '/api/method/moneygram.moneygram.api.get_transactions.get_customers_list',
            {
              params: {
                search: trimmedTerm || undefined,
                customer_group: 'Dealer',
                limit: 50,
              },
            }
          );
          const raw = res.data?.message ?? [];
          if (Array.isArray(raw)) {
            // Strictly keep only customer_group === 'Dealer'
            list = raw.filter(
              (c) => (c?.customer_group || '').trim().toLowerCase() === 'dealer'
            );
          }
        } catch (err) {
          console.warn('[DealerSearch] get_customers_list error:', err);
        }

        // 2. Direct Customer doctype fallback query strictly with customer_group = 'Dealer'
        // Only run fallback if list is empty and searchTerm is empty (or filter client-side), and NEVER use or_filters as it overrides the AND condition
        if (list.length === 0) {
          try {
            const params = {
              filters: JSON.stringify([['customer_group', '=', 'Dealer']]),
              fields: JSON.stringify([
                'name',
                'customer_name',
                'customer_group',
                'custom_customer_id',
                'custom_full_name',
                'custom_first_name',
                'custom_middle_name',
                'custom_last_name',
                'custom_second_last_name_family_name',
                'custom_date_of_birth',
                'mobile_no',
                'image',
                'custom_government_document',
                'custom_government_id',
                'custom_passport_number',
              ]),
              limit_page_length: 50,
            };

            const directRes = await axios.get('/api/resource/Customer', { params });
            const directCusts = directRes.data?.data ?? [];
            directCusts.forEach((dc) => {
              if ((dc.customer_group || '').trim().toLowerCase() === 'dealer') {
                dc.customer_id = dc.custom_customer_id || dc.name;
                dc.phone_number = dc.mobile_no || '';
                if (!list.some((existing) => existing.name === dc.name)) {
                  list.push(dc);
                }
              }
            });
          } catch (e) {
            console.warn('[DealerSearch] Direct Customer query error:', e);
          }
        }

        // 3. Absolute client-side guarantee: Only customer_group === 'Dealer' can ever enter state
        const strictlyDealers = (Array.isArray(list) ? list : []).filter(
          (c) => (c?.customer_group || '').trim().toLowerCase() === 'dealer'
        );

        if (!trimmedTerm && strictlyDealers.length > 0) {
          masterListRef.current = strictlyDealers;
        }
        setDealers(strictlyDealers);
      } catch (err) {
        console.error('Error searching dealers in Customer doctype:', err);
      } finally {
        setDealersLoading(false);
      }
    },
    [loginUser]
  );

  // Filtered & scored matching dealers (by name, ID, or phone)
  const visibleDealers = useMemo(() => {
    const q = (searchQuery || '').trim().toLowerCase();
    const source = (masterListRef.current.length > 0 ? masterListRef.current : dealers)
      .filter((c) => (c?.customer_group || '').trim().toLowerCase() === 'dealer');

    if (!q) {
      return source.slice(0, 20);
    }

    const queryTokens = q.split(/\s+/).filter(Boolean);
    const cleanDigits = q.replace(/[\s\-()+]/g, '');
    const isPhoneLikeQuery = /^[\d\s\-()+]+$/.test(q) || cleanDigits.length >= 4;

    const getScore = (c) => {
      const displayName = getDealerDisplayName(c).toLowerCase();
      const partsName = buildFullName(
        c.custom_first_name,
        c.custom_middle_name,
        c.custom_last_name,
        c.custom_second_last_name_family_name
      ).toLowerCase();
      const combinedName = `${displayName} ${partsName}`.trim();
      const id = (c.custom_customer_id || c.customer_id || c.name || '').toLowerCase();
      const rawNameKey = (c.name || '').toLowerCase();
      const phone = (c.mobile_no || c.phone_number || c.phone || c.contact_mobile_no || c.contact_phone || '').toLowerCase();
      const phoneDigits = phone.replace(/[\s\-()+]/g, '');
      const dob = (c.custom_date_of_birth || '').toLowerCase();
      const passport = (c.custom_passport_number || '').toLowerCase();

      if (id === q || rawNameKey === q) return 100;

      if (isPhoneLikeQuery && cleanDigits && phoneDigits) {
        if (phoneDigits === cleanDigits) return 100;
        if (phoneDigits.endsWith(cleanDigits)) return 98;
        if (phoneDigits.startsWith(cleanDigits)) return 96;
        if (cleanDigits.endsWith(phoneDigits)) return 94;
        if (phoneDigits.includes(cleanDigits) || cleanDigits.includes(phoneDigits)) return 90;
      }

      if (phone && phone.includes(q)) return 88;
      if (displayName === q || partsName === q) return 95;
      if (id.startsWith(q)) return 88;
      if (displayName.startsWith(q) || partsName.startsWith(q)) return 85;
      if (displayName.includes(q) || partsName.includes(q)) return 70;
      if (queryTokens.length > 1 && queryTokens.every((tok) => combinedName.includes(tok))) return 65;
      if (id.includes(q) || rawNameKey.includes(q)) return 60;
      if (passport.includes(q)) return 55;
      if (dob.includes(q)) return 50;

      return 0;
    };

    const scored = [];
    const seen = new Set();
    const isLiveResultForCurrentQuery = activeSearchTermRef.current === q;

    const addCandidate = (c, allowBackendFallback) => {
      if ((c?.customer_group || '').trim().toLowerCase() !== 'dealer') return;
      const cId = c?.name || c?.custom_customer_id || c?.customer_id;
      if (!cId || seen.has(cId)) return;
      seen.add(cId);
      const score = getScore(c);
      if (score > 0) {
        scored.push({ c, score });
      } else if (allowBackendFallback) {
        scored.push({ c, score: 10 });
      }
    };

    dealers.forEach((c) => addCandidate(c, isLiveResultForCurrentQuery));
    masterListRef.current.forEach((c) => addCandidate(c, false));

    scored.sort((a, b) => b.score - a.score);
    return scored.map((item) => item.c).slice(0, 20);
  }, [dealers, searchQuery]);

  // Shared sanitization helpers for restricted fields
  const handleSanitizedBeforeInput = (e, isAllowedFn) => {
    if (e.data && !isAllowedFn(e.data)) {
      e.preventDefault();
    }
  };

  const applySanitizedFieldValue = (fieldName, raw, sanitizeFn, onAfterSet) => {
    const sanitized = sanitizeFn(raw);
    setValue(fieldName, sanitized, { shouldValidate: true, shouldDirty: true });
    onAfterSet?.(sanitized);
    return sanitized;
  };

  const handleSanitizedPaste = (e, fieldName, sanitizeFn, onAfterSet) => {
    const pasted = e.clipboardData?.getData('text') || '';
    const sanitized = sanitizeFn(pasted);
    if (sanitized !== pasted) {
      e.preventDefault();
      const input = e.target;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? 0;
      const current = input.value || '';
      const updated = sanitizeFn(current.slice(0, start) + sanitized + current.slice(end));
      input.value = updated;
      setValue(fieldName, updated, { shouldValidate: true, shouldDirty: true });
      onAfterSet?.(updated);
      const newCursorPos = start + sanitized.length;
      input.setSelectionRange?.(newCursorPos, newCursorPos);
    }
  };

  // Handle typing in the separate unified dealer searchbar (no special chars)
  const handleSearchBeforeInput = (e) =>
    handleSanitizedBeforeInput(e, isAllowedAlphanumericWithSpaces);

  const handleSearchPaste = (e) => {
    const pasted = e.clipboardData?.getData('text') || '';
    const sanitized = sanitizeAlphanumericWithSpaces(pasted);
    if (sanitized !== pasted) {
      e.preventDefault();
      const input = e.target;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? 0;
      const current = input.value || '';
      const updated = sanitizeAlphanumericWithSpaces(
        current.slice(0, start) + sanitized + current.slice(end)
      );
      handleSearchQueryChange(updated);
      const newCursorPos = start + sanitized.length;
      requestAnimationFrame(() => {
        input.setSelectionRange?.(newCursorPos, newCursorPos);
      });
    }
  };

  const handleSearchQueryChange = (rawVal) => {
    const val = sanitizeAlphanumericWithSpaces(rawVal);
    const isCleared = !val || !val.trim();
    const hadSelectedDealer = Boolean(
      selectedDealer && (selectedDealer.name || selectedDealer.customer_id || selectedDealer.custom_customer_id)
    );

    setSearchQuery(val);

    if (isCleared) {
      if (hadSelectedDealer) {
        onResetAllFields?.();
        handleClearDealer(false);
      } else {
        setSearchQuery('');
      }
      setIsDropdownOpen(true);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        searchDealers('');
      }, 200);
      return;
    }

    setIsDropdownOpen(true);
    setHighlightedIndex(-1);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      searchDealers(val);
    }, 250);
  };

  const handleClearSearch = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setIsDropdownOpen(false);
    setHighlightedIndex(-1);
    if (selectedDealer) {
      onResetAllFields?.();
      handleClearDealer(false);
    } else {
      setSearchQuery('');
    }
  };

  const syncComputedFullName = (fieldName, val) => {
    const nextFirst = fieldName === 'firstName' ? val : getValues('firstName');
    const nextMiddle = fieldName === 'middleName' ? val : getValues('middleName');
    const nextLast = fieldName === 'lastName' ? val : getValues('lastName');
    const nextSecondLast = fieldName === 'secondLastName' ? val : getValues('secondLastName');
    const combined = buildFullName(nextFirst, nextMiddle, nextLast, nextSecondLast);
    setValue('fullName', combined, { shouldDirty: true });
  };

  // Name fields: disallow numbers and special characters (letters and spaces only)
  const handleNamePartBeforeInput = (e) =>
    handleSanitizedBeforeInput(e, isAllowedLettersWithSpaces);

  const handleNamePartChange = (e, fieldName) => {
    const raw = e.target.value;
    const sanitized = applySanitizedFieldValue(
      fieldName,
      raw,
      sanitizeLettersWithSpaces,
      (cleanVal) => syncComputedFullName(fieldName, cleanVal)
    );
    if (sanitized !== raw) {
      e.target.value = sanitized;
    }
  };

  const handleNamePartPaste = (e, fieldName) =>
    handleSanitizedPaste(
      e,
      fieldName,
      sanitizeLettersWithSpaces,
      (cleanVal) => syncComputedFullName(fieldName, cleanVal)
    );

  // Populate phone number cleanly from search/autofill actions
  const handlePhoneChange = (raw) => {
    const digits = sanitizeDigitsOnly(raw);
    const val = normalizePhoneInputValue(digits, phoneCountry) || digits;
    setValue('phone_number', val, { shouldValidate: true, shouldDirty: true });
    setValue('phoneNumber', val, { shouldValidate: true, shouldDirty: true });
    return val;
  };

  const trimmedSearchQuery = searchQuery.trim();
  const isSearchMatchingSelected = Boolean(
    selectedDealer &&
    trimmedSearchQuery &&
    trimmedSearchQuery.toLowerCase() === getDealerDisplayName(selectedDealer).trim().toLowerCase()
  );
  const canPopulateFromSearch = Boolean(
    /\p{L}/u.test(trimmedSearchQuery) ||
    trimmedSearchQuery.replace(/\D/g, '').length > 0
  );
  const showAddFromSearch = Boolean(
    trimmedSearchQuery &&
    !dealersLoading &&
    visibleDealers.length === 0 &&
    !isSearchMatchingSelected &&
    canPopulateFromSearch
  );

  // Populate name fields or phone number from the search bar when no dealer matches
  const handleAddFromSearch = () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    if (selectedDealer) {
      onResetAllFields?.();
      handleClearDealer(false);
    }

    const hasLetters = /\p{L}/u.test(trimmed);
    const digitsOnly = sanitizeDigitsOnly(trimmed);

    if (!hasLetters && digitsOnly.length > 0) {
      handlePhoneChange(digitsOnly);
    } else {
      const cleanName = sanitizeLettersWithSpaces(trimmed).replace(/\s+/g, ' ').trim();
      if (!cleanName) return;
      const parts = splitFullNameFallback(cleanName);
      setValue('firstName', parts.firstName, { shouldValidate: true, shouldDirty: true });
      setValue('middleName', parts.middleName, { shouldValidate: true, shouldDirty: true });
      setValue('lastName', parts.lastName, { shouldValidate: true, shouldDirty: true });
      setValue('secondLastName', parts.secondLastName, { shouldValidate: true, shouldDirty: true });
      setValue(
        'fullName',
        buildFullName(parts.firstName, parts.middleName, parts.lastName, parts.secondLastName),
        { shouldDirty: true }
      );
    }

    setSearchQuery('');
    setIsDropdownOpen(false);
    setHighlightedIndex(-1);
  };

  // Handle user detail edit when an existing dealer was loaded
  const handleUserDetailEdit = useCallback(() => {
    // Do not reset the form on editing dealer details
  }, []);

  // Keyboard navigation for dropdown
  const handleKeyDown = (e) => {
    if (!isDropdownOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setIsDropdownOpen(true);
        if (dealers.length === 0) searchDealers(searchQuery);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < visibleDealers.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : visibleDealers.length - 1
      );
    } else if (e.key === 'Enter') {
      if (highlightedIndex >= 0 && visibleDealers[highlightedIndex]) {
        e.preventDefault();
        handleSelectDealer(visibleDealers[highlightedIndex]);
      } else {
        e.preventDefault();
        setIsDropdownOpen(false);
      }
    } else if (e.key === 'Escape') {
      setIsDropdownOpen(false);
    }
  };

  // Select dealer from combobox dropdown
  const handleSelectDealer = async (c) => {
    if (!c) return;

    // Reset previous dealer fields when selecting an existing dealer
    onResetAllFields?.();

    setSelectedDealer(c);
    onDealerChange?.(c);

    const resolvedParts = resolveCustomerNameParts(c);
    const chosenFullName = resolvedParts.fullName;
    const chosenId = c.custom_customer_id || c.customer_id || c.name || '';
    const rawPhone = c.mobile_no || c.phone_number || c.phone || '';
    const cleanedPhoneDigits = sanitizeDigitsOnly(rawPhone);
    const chosenPhone =
      (rawPhone && String(rawPhone).trim().startsWith('+')
        ? normalizePhoneInputValue(rawPhone, phoneCountry)
        : normalizePhoneInputValue(cleanedPhoneDigits, phoneCountry)) ||
      cleanedPhoneDigits;
    const docImg = c.custom_government_document || c.image;

    setSearchQuery(chosenFullName || chosenId);
    setValue('fullName', chosenFullName, { shouldValidate: true, shouldDirty: true });
    setValue('firstName', resolvedParts.firstName, { shouldValidate: true, shouldDirty: true });
    setValue('middleName', resolvedParts.middleName, { shouldValidate: true, shouldDirty: true });
    setValue('lastName', resolvedParts.lastName, { shouldValidate: true, shouldDirty: true });
    setValue('secondLastName', resolvedParts.secondLastName, { shouldValidate: true, shouldDirty: true });
    setValue('phone_number', chosenPhone, { shouldValidate: true, shouldDirty: true });
    setValue('phoneNumber', chosenPhone, { shouldValidate: true, shouldDirty: true });
    setValue('customer_id', chosenId, { shouldValidate: true, shouldDirty: true });

    if (c.custom_date_of_birth) {
      const parsedDate = new Date(c.custom_date_of_birth);
      if (!isNaN(parsedDate.getTime())) {
        setValue('dateOfBirth', parsedDate, { shouldValidate: true, shouldDirty: true });
      }
    }

    if (docImg) {
      const url = docImg.startsWith('http') || docImg.startsWith('/') ? docImg : `/${docImg}`;
      setValue('docFile', url, { shouldValidate: true });
    }

    setIsDropdownOpen(false);

    try {
      const fullDealer = await fetchAndFillCustomer(c.name);
      if (fullDealer) {
        const fullNameResolved = getDealerDisplayName(fullDealer) || chosenFullName;
        setSelectedDealer(fullDealer);
        onDealerChange?.(fullDealer);
        setSearchQuery(fullNameResolved || chosenId);
      }
    } catch (err) {
      console.warn('Error fetching full dealer profile:', err);
    }
  };

  // Clear dealer selection
  const handleClearDealer = (keepSearch = false) => {
    setSelectedDealer(null);
    onDealerChange?.(null);
    if (!keepSearch) {
      setSearchQuery('');
    }
    setValue('fullName', '');
    setValue('firstName', '');
    setValue('middleName', '');
    setValue('lastName', '');
    setValue('secondLastName', '');
    setValue('phone_number', '');
    setValue('phoneNumber', '');
    setPhoneCountry('FJ');
    setValue('customer_id', '');
    removeFile();
  };

  return (
    <div id="section-dealer-personal-info" className={hideCardWrapper ? "flex flex-col gap-5 w-full min-w-0" : "rounded-2xl border border-line overflow-hidden bg-surface shadow-xs"}>
      {!hideCardWrapper ? (
        <div className="px-5 sm:px-6 py-4 border-b border-line flex items-center justify-between gap-3 bg-surface">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-surface-alt border border-line flex items-center justify-center text-ink shrink-0">
              <User size={16} strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-ink leading-tight">Personal Information</h3>
              <p className="text-xs text-muted mt-0.5 truncate">Select an existing registered dealer or enter new details</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-brand-50 text-brand-700 border border-brand-200 shrink-0">
              <User size={12} strokeWidth={2.5} /> Dealer Check
            </span>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between pb-3 ">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-surface-alt border border-line flex items-center justify-center text-ink shrink-0">
              <User size={15} strokeWidth={2} />
            </div>
            <div>
              <h4 className="text-xs uppercase font-bold text-ink tracking-wider">
                Dealer Details &amp; Lookup
              </h4>
              <p className="text-caption text-muted">Select an existing registered dealer or enter new details</p>
            </div>
          </div>
        </div>
      )}

      <div className={hideCardWrapper ? "flex flex-col gap-5" : "p-5 sm:p-6 flex flex-col gap-5"}>
        <input type="hidden" {...register('fullName')} />

        {/* Row 1: Separate Unified Dealer Search Bar */}
        <div id="field-dealer-search" className="relative" ref={containerRef}>
          <FieldLabel icon={Search}>Search Dealer</FieldLabel>
          <div className="flex items-stretch gap-2 mt-1">
            <div className="relative flex-1 min-w-0">
              <input
                type="text"
                name="search_dealer_unified_field"
                id="search_dealer_name_input"
                placeholder="Search dealer by name, ID, or phone number..."
                autoComplete="one-time-code"
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={isDropdownOpen}
                value={searchQuery}
                onFocus={() => {
                  setIsDropdownOpen(true);
                  if (dealers.length === 0) {
                    searchDealers(searchQuery || '');
                  }
                }}
                onBeforeInput={handleSearchBeforeInput}
                onPaste={handleSearchPaste}
                onChange={(e) => handleSearchQueryChange(e.target.value)}
                onKeyDown={handleKeyDown}
                className={`${fieldCls(false)} pr-16 bg-surface`}
              />
              <div className="absolute right-3 top-1/2 -translate-y-1/2 text-muted flex items-center gap-1.5">
                {(searchQuery || selectedDealer) && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="p-1 rounded-md hover:bg-chip text-muted hover:text-ink cursor-pointer transition-colors"
                    title="Clear search and reset dealer"
                  >
                    <X size={14} />
                  </button>
                )}
                {dealersLoading ? (
                  <RefreshCw size={14} className="animate-spin text-brand-600" />
                ) : (
                  <Search size={14} />
                )}
              </div>
            </div>
            {showAddFromSearch && (
              <button
                type="button"
                onClick={handleAddFromSearch}
                className="inline-flex items-center gap-1.5 px-4 rounded-input bg-brand-600 hover:bg-brand-700 text-white text-label font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 shadow-xs"
                title="Populate new dealer fields with entered search value"
              >
                <UserPlus size={15} />
                <span>Add</span>
              </button>
            )}
          </div>

          {/* Autocomplete Dropdown for Dealer */}
          {isDropdownOpen && (
            <div className="absolute left-0 top-full mt-1.5 w-full min-w-[320px] bg-surface border border-line rounded-xl shadow-xl z-50 overflow-hidden animate-in fade-in duration-100">
              <div className="px-3.5 py-2 bg-surface-alt border-b border-line flex items-center justify-between text-[11px] text-muted font-medium">
                <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-muted">
                  <User size={12} className="text-brand-600" />
                  Matching Dealers ({visibleDealers.length})
                </span>
                {dealersLoading ? (
                  <span className="flex items-center gap-1 text-muted text-overline">
                    <RefreshCw size={10} className="animate-spin" /> Searching…
                  </span>
                ) : (
                  <span className="text-overline text-muted">Select to auto-fill details</span>
                )}
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-line">
                {dealersLoading && visibleDealers.length === 0 ? (
                  <div className="px-4 py-5 text-center text-xs text-muted flex items-center justify-center gap-2">
                    <RefreshCw size={13} className="animate-spin text-muted" />
                    <span>Searching dealer records…</span>
                  </div>
                ) : visibleDealers.length === 0 ? (
                  <div className="px-4 py-4 text-center text-xs text-muted">
                    <p className="font-semibold text-ink">No matching dealer</p>
                    <p className="text-caption text-muted mt-0.5">
                      Enter name and details below to register as new dealer
                    </p>
                  </div>
                ) : (
                  visibleDealers.map((c, idx) => {
                    const isHighlighted = idx === highlightedIndex;
                    const cName = getDealerDisplayName(c);
                    const cId = c.custom_customer_id || c.customer_id || c.name;
                    const phoneNum = c.mobile_no || c.phone_number || c.phone;
                    const dob = c.custom_date_of_birth;

                    return (
                      <div
                        key={c.name || cId || idx}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectDealer(c);
                        }}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                        className={`px-3.5 py-2.5 flex items-center justify-between cursor-pointer transition-colors ${isHighlighted ? 'bg-danger-bg text-ink' : 'hover:bg-chip text-ink'
                          }`}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-ink truncate">{cName}</span>
                            <span className="text-overline font-mono font-semibold px-1.5 py-0.5 rounded bg-chip text-muted">
                              {cId}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-caption text-muted mt-0.5">
                            {dob && <span>DOB: {dob}</span>}
                            {phoneNum && <span className="text-ink font-medium">📞 {phoneNum}</span>}
                          </div>
                        </div>
                        <div className="text-overline font-mono font-semibold px-2 py-0.5 rounded bg-brand-50 text-brand-700 border border-brand-200 whitespace-nowrap ml-2">
                          Dealer
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Existing Dealer Status Alert */}
        {selectedDealer && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-label px-3.5 py-2.5 rounded-lg font-medium text-green-700 bg-green-50 border border-green-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={16} className="text-green-600 flex-shrink-0" />
              <span>
                Existing dealer loaded:{' '}
                <strong>{getDealerDisplayName(selectedDealer)}</strong>{' '}
                (ID: {selectedDealer.custom_customer_id || selectedDealer.name})
              </span>
            </div>
            <button
              type="button"
              onClick={handleClearSearch}
              className="text-caption font-semibold underline underline-offset-2 hover:opacity-80 cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}

        {/* Row 2: Individual Name Fields (letters & spaces only; no numbers or special chars) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {DEALER_NAME_FIELDS.map(({ name, label, placeholder, required, rules }) => (
            <div key={name} id={`field-${name}`}>
              <FieldLabel required={required} icon={User}>{label}</FieldLabel>
              <input
                type="text"
                placeholder={placeholder}
                {...register(name, rules)}
                onBeforeInput={handleNamePartBeforeInput}
                onPaste={(e) => handleNamePartPaste(e, name)}
                onChange={(e) => handleNamePartChange(e, name)}
                className={`${fieldCls(errors[name])} mt-1`}
              />
              <ErrorMsg message={errors[name]?.message} />
            </div>
          ))}
        </div>

        {(computedFullName || fullName) && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-surface-alt border border-line text-caption text-muted">
            <FileText size={13} className="text-brand-600 shrink-0" />
            <span>
              Full Name (auto-computed):{' '}
              <strong className="text-ink font-semibold">
                {computedFullName || fullName}
              </strong>
            </span>
          </div>
        )}

        {/* Row 3: Phone Number, Date of Birth, OET Code & Dealer ID */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div id="field-phone_number">
            <FieldLabel icon={Phone}>Phone Number (Optional)</FieldLabel>
            <div className="mt-1">
              <Controller
                name="phone_number"
                control={control}
                rules={{
                  validate: (val) => {
                    if (!val || !String(val).trim()) return true;
                    const res = validatePhoneNumber(val, {
                      country: phoneCountry,
                    });
                    return (
                      res.isValid ||
                      res.error ||
                      'Please enter a valid phone number.'
                    );
                  },
                }}
                render={({ field, fieldState }) => (
                  <PhoneNumberInput
                    id="input-dealer-phone_number"
                    name={field.name}
                    ref={field.ref}
                    value={field.value || ''}
                    defaultCountry="FJ"
                    international={false}
                    placeholder="Enter dealer phone number"
                    autoComplete="off"
                    error={fieldState.error?.message || ''}
                    onCountryChange={(nextCountry) => {
                      if (nextCountry) setPhoneCountry(nextCountry);
                    }}
                    onChange={(nextValue) => {
                      field.onChange(nextValue);
                      setValue('phoneNumber', nextValue, {
                        shouldValidate: false,
                        shouldDirty: true,
                      });
                    }}
                    onBlur={field.onBlur}
                  />
                )}
              />
            </div>
          </div>

          <div id="field-dateOfBirth">
            <FieldLabel required icon={Calendar}>Date of Birth</FieldLabel>
            <Controller
              name="dateOfBirth"
              rules={{
                required: 'Date of birth is required',
                validate: (v) => {
                  if (!v) return 'Date of birth is required';
                  const today = new Date();
                  const dob = new Date(v);
                  if (dob >= today) return 'Date of birth must be in the past';
                  const minAge = new Date(today.getFullYear() - 18, today.getMonth(), today.getDate());
                  if (dob > minAge) return 'You must be at least 18 years old';
                  return true;
                },
              }}
              render={({ field }) => (
                <div className="dob-picker-wrapper mt-1">
                  <DatePicker
                    selected={field.value ? (field.value instanceof Date ? field.value : new Date(field.value)) : null}
                    onChange={(date) => {
                      if (selectedDealer) handleUserDetailEdit();
                      field.onChange(date);
                    }}
                    onBlur={field.onBlur}
                    dateFormat="yyyy-MM-dd"
                    placeholderText="YYYY-MM-DD"
                    maxDate={new Date(new Date().getFullYear() - 18, new Date().getMonth(), new Date().getDate())}
                    showMonthDropdown
                    showYearDropdown
                    dropdownMode="select"
                    yearDropdownItemNumber={100}
                    scrollableYearDropdown
                    className={fieldCls(errors.dateOfBirth)}
                    wrapperClassName="block w-full"
                    autoComplete="off"
                  />
                </div>
              )}
            />
            <ErrorMsg message={errors.dateOfBirth?.message} />
          </div>

          <div id="field-oetCode">
            <FieldLabel required icon={FileText}>OET Code</FieldLabel>
            {potError ? (
              <p className="text-[#E00000] text-sm font-medium mt-1">Failed to load OET codes</p>
            ) : potLoading ? (
              <div className="h-12 rounded-lg animate-pulse bg-gray-100 mt-1" />
            ) : (
              <div className="relative mt-1">
                <select
                  {...register('oet_code', { required: 'OET Code is required' })}
                  className={`${fieldCls(errors.oet_code)} appearance-none pr-10`}
                  value={watch('oet_code') || ''}
                  onChange={(e) => {
                    setValue('oet_code', e.target.value, { shouldValidate: true, shouldDirty: true });
                  }}
                >
                  <option value="" disabled>Select OET Code</option>
                  {potOptions.map(pot => (
                    <option key={pot.code} value={pot.code}>{pot.label}</option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-400">
                  <ChevronDown size={16} />
                </div>
              </div>
            )}
            <ErrorMsg message={errors.oet_code?.message} />
          </div>

          <div id="field-customerId">
            <div className="flex items-center justify-between">
              <FieldLabel icon={Hash}>Dealer ID</FieldLabel>
              {!selectedDealer && (
                <button
                  type="button"
                  onClick={handleRegenerateId}
                  className="text-[11px] text-gray-500 hover:text-[#E00000] flex items-center gap-1 font-medium transition-colors cursor-pointer"
                  title="Generate new Dealer ID"
                >
                  <RefreshCw size={11} /> Regenerate
                </button>
              )}
            </div>
            <div className="relative mt-1">
              <input
                type="text"
                readOnly
                placeholder="Generated on name entry..."
                value={customerId || ''}
                {...register('customer_id')}
                className={`w-full px-3.5 py-2.5 rounded-lg border font-mono font-bold tracking-widest text-sm bg-gray-50 ${customerId ? 'text-[#E00000] border-gray-300' : 'text-gray-400 border-gray-200'
                  }`}
              />
            </div>
            <ErrorMsg message={errors.customer_id?.message} />
          </div>
        </div>

        {/* Mandatory Passport Photo / Scan Field */}
        {!hideDocFile && (
          <div id="field-docFile" className="md:col-span-2">
            <FieldLabel required icon={Upload}>
              Passport Photo / Scan
            </FieldLabel>
            <div className="mt-1">
              {previewUrl ? (
                <div className={`rounded-lg border overflow-hidden ${errors.docFile ? 'border-brand-600/30' : 'border-line'}`}>
                  {previewFile?.type === 'application/pdf' ? (
                    <div className="flex items-center gap-3 px-4 py-3 bg-surface">
                      <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-brand-50">
                        <FileText size={16} className="text-brand-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-ink text-sm truncate">{previewFile.name}</p>
                        <p className="text-xs text-muted">{(previewFile.size / 1024).toFixed(1)} KB · PDF</p>
                      </div>
                      <button type="button" onClick={removeFile}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-brand-600 hover:bg-brand-50 transition-colors cursor-pointer">
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <img src={previewUrl} alt="Passport" className="w-full max-h-48 object-contain p-3 bg-surface-alt" />
                      <button type="button" onClick={removeFile}
                        className="absolute top-2 right-2 w-7 h-7 bg-surface border border-line rounded-lg shadow-sm flex items-center justify-center text-muted hover:text-brand-600 transition-colors cursor-pointer">
                        <X size={13} />
                      </button>
                      <div className="flex items-center gap-1.5 px-4 py-2 bg-green-50 border-t border-green-100 text-xs font-medium text-green-700">
                        <CheckCircle2 size={11} strokeWidth={2.5} /> Document uploaded
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <label
                  onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={onDrop}
                  className={`flex flex-col items-center justify-center gap-3 py-8 px-5 rounded-lg border-2 border-dashed cursor-pointer transition-all ${dragOver
                    ? 'border-[#E00000] bg-[#E00000]/5'
                    : errors.docFile
                      ? 'border-[#E00000]/30 bg-[#E00000]/5'
                      : 'border-gray-200 bg-gray-50/50 hover:border-gray-300 hover:bg-gray-50'
                    }`}>
                  <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden" onChange={e => handleFile(e.target.files[0])} />
                  <Upload size={20} className={dragOver ? 'text-[#E00000]' : errors.docFile ? 'text-[#E00000]' : 'text-gray-300'} strokeWidth={1.5} />
                  <div className="text-center">
                    <p className="text-sm text-gray-600">
                      Drop here or <span className="text-[#E00000] underline underline-offset-2">browse</span>
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5">JPG, PNG, WEBP or PDF · Max 10 MB</p>
                  </div>
                </label>
              )}
            </div>
            <ErrorMsg message={errors.docFile?.message} />
          </div>
        )}

      </div>
    </div>
  );
};
