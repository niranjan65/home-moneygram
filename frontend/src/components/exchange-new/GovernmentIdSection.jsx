import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import { sessionAxios as axios } from "../../api/sessionClient.js";
import { Controller, useFormContext } from "react-hook-form";
import {
  ChevronDown,
  BadgeCheck,
  Upload,
  FileText,
  CheckCircle2,
  ShieldCheck,
  ShieldAlert,
  X,
  Calendar,
  Globe,
  Plane,
  MapPin,
  Hash,
  QrCode,
  User,
  UserPlus,
  RefreshCw,
  Search,
  Phone,
  MessageSquare,
  Camera,
} from "lucide-react";
import {
  FieldLabel,
  fieldCls,
  selectCls,
  ErrorMsg,
  getIdExpiryStatus,
} from "./FormUtilities";
import { useCustomer } from "../../features/exchange/hooks/useCustomer";
import { fetchNewCustomerId } from "../../features/exchange/api/customer";
import { useCountries } from "../../hooks/useCountry";
import { useUser } from "../../context/UserContext";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import CustomerSelfieModal from "./CustomerSelfieModal";
import PhoneNumberInput from "../common/PhoneNumberInput";
import {
  normalizePhoneInputValue,
  validatePhoneNumber,
} from "../../utils/phoneValidation";
import {
  sanitizeAlphanumericWithSpaces,
  isAllowedAlphanumericWithSpaces,
  sanitizeLettersWithSpaces,
  isAllowedLettersWithSpaces,
  sanitizeDigitsOnly,
  isAllowedDigitsOnly,
} from "../../utils/sanitizeInput";
import {
  buildFullName,
  splitFullNameFallback,
  resolveCustomerNameParts,
} from "../../utils/customerName";

const getCustomerDisplayName = (c) =>
  resolveCustomerNameParts(c).fullName;

const NAME_PART_FIELDS = [
  {
    name: "firstName",
    label: "First/Given Name",
    placeholder: "e.g. Maria",
    required: true,
    rules: {
      required: "First name is required",
      minLength: { value: 2, message: "Too short" },
    },
  },
  {
    name: "middleName",
    label: "Middle Name",
    placeholder: "optional",
    required: false,
    rules: {
      minLength: { value: 2, message: "Too short" },
    },
  },
  {
    name: "lastName",
    label: "Last/Family Name",
    placeholder: "e.g. Garcia",
    required: true,
    rules: {
      required: "Last name is required",
    },
  },
  {
    name: "secondLastName",
    label: "Second Last/Family Name",
    placeholder: "optional",
    required: false,
    rules: {
      minLength: { value: 2, message: "Too short" },
    },
  },
];

export const GovernmentIdSection = ({
  exchangeType,
  tinRequired = false,
  onCustomerChange,
  onResetAllFields,
  onPhoneCountryChange,
  onPhoneValidationChange,
  useDocumentTable = false,
  prefillCustomerId = "",
  selectedCustomer: controlledCustomer,
}) => {
  const loginUser = useUser();
  const {
    countries,
    loading: countryLoading,
    error: countryError,
  } = useCountries();
  const {
    register,
    watch,
    setValue,
    getValues,
    clearErrors,
    control,
    formState: { errors },
  } = useFormContext();
  const tinRequiredRef = useRef(tinRequired);
  tinRequiredRef.current = tinRequired;
  useEffect(() => {
    if (!tinRequired) {
      const val = String(getValues("tinNumber") || "").trim();
      if (!val || /^\d+$/.test(val)) {
        clearErrors("tinNumber");
      }
    }
  }, [tinRequired, getValues, clearErrors]);
  const [dragOver, setDragOver] = useState(false);
  const [ticketPreview, setTicketPreview] = useState(null);
  const [ticketFile, setTicketFile] = useState(null);
  const [ticketDragOver, setTicketDragOver] = useState(false);
  const [isSelfieModalOpen, setIsSelfieModalOpen] = useState(false);
  const [phoneCountry, setPhoneCountry] = useState("FJ");
  const phoneInvalidRef = useRef(false);

  const {
    previewUrl,
    previewFile,
    fetchAndFillCustomer,
    removeFile,
    handleFile,
  } = useCustomer({ autoFillDocument: true });

  const governmentId = watch("government_id");
  const idName = watch("idName");
  const dateOfBirth = watch("dateOfBirth");
  const idExpiryDateVal = watch("id_expiry_date");

  const idExpiryStatus = useMemo(
    () => getIdExpiryStatus(idExpiryDateVal),
    [idExpiryDateVal],
  );

  const expiryBadge = idExpiryStatus.isExpired ? (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-caption font-semibold bg-red-600 text-white shadow-xs animate-pulse">
      <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
      Expired ID (
      {idExpiryStatus.daysExpired === 1
        ? "1 day ago"
        : `${idExpiryStatus.daysExpired}d ago`}
      )
    </span>
  ) : idExpiryStatus.isExpiringSoon ? (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-caption font-semibold bg-amber-100 text-amber-800 border border-amber-300">
      ⚠️ Expires in {idExpiryStatus.daysDiff}d
    </span>
  ) : null;

  const customerId = watch("customer_id");
  const [selectedCustomer, setSelectedCustomer] = useState(
    controlledCustomer || null,
  );

  const firstNameVal = watch("firstName");
  const middleNameVal = watch("middleName");
  const lastNameVal = watch("lastName");
  const secondLastNameVal = watch("secondLastName");
  const computedFullName = useMemo(
    () => buildFullName(firstNameVal, middleNameVal, lastNameVal, secondLastNameVal),
    [firstNameVal, middleNameVal, lastNameVal, secondLastNameVal],
  );

  // ── Unified Customer Search State ──
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(() =>
    getCustomerDisplayName(controlledCustomer) || "",
  );
  const [customers, setCustomers] = useState([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const searchContainerRef = useRef(null);
  const searchDebounceRef = useRef(null);
  const masterListRef = useRef([]);
  const activeSearchTermRef = useRef("");
  const requestPrefillAppliedRef = useRef(false);
  const selectionTokenRef = useRef(0);

  const hasExistingCustomer = Boolean(
    selectedCustomer &&
    (selectedCustomer.name ||
      selectedCustomer.customer_id ||
      selectedCustomer.custom_customer_id),
  );

  useEffect(() => {
    if (controlledCustomer === null && selectedCustomer !== null) {
      setSelectedCustomer(null);
    } else if (
      controlledCustomer &&
      (!selectedCustomer ||
        selectedCustomer.name !== controlledCustomer.name)
    ) {
      setSelectedCustomer(controlledCustomer);
      const cName = getCustomerDisplayName(controlledCustomer);
      if (cName) setSearchQuery(cName);
    }
  }, [controlledCustomer]);

  // Auto-compute full name (idName) when creating a new customer
  useEffect(() => {
    if (!selectedCustomer) {
      if ((getValues("idName") || "") !== computedFullName) {
        setValue("idName", computedFullName, {
          shouldDirty: Boolean(computedFullName),
        });
      }
    }
  }, [computedFullName, selectedCustomer, setValue, getValues]);

  // Clear all fields that were auto-fetched from previous customer
  const clearFetchedFields = useCallback(
    async (keepSearch = false) => {
      selectionTokenRef.current += 1;
      setValue("firstName", "");
      setValue("middleName", "");
      setValue("lastName", "");
      setValue("secondLastName", "");
      setValue("email", "");
      setValue("phone_number", "");
      setValue("phoneNumber", "");
      clearErrors("phone_number");
      setPhoneCountry("FJ");
      phoneInvalidRef.current = false;
      onPhoneCountryChange?.("FJ");
      onPhoneValidationChange?.({ hasValue: false, isValid: true, value: "", country: "FJ" });
      setValue("dateOfBirth", "");
      setValue("id_issue_date", null);
      setValue("id_expiry_date", null);
      setValue("government_id", "Passport");
      setValue("idType", "Passport");
      setValue("idNumber", "");
      setValue("idIssueCountry", "");
      setValue("idIssueState", "");
      setValue("occupation", "");
      setValue("country", "");
      setValue("city", "");
      setValue("tinNumber", "");
      if (useDocumentTable) setValue("documents", undefined);
      setValue("docFile", null);
      setValue("risk_level", "");
      setValue("idName", "");

      removeFile();
      setSelectedCustomer(null);

      if (!keepSearch) {
        setSearchQuery("");
        setValue("customer_id", "");
      } else if (loginUser?.user) {
        try {
          const code = await fetchNewCustomerId(loginUser);
          if (code)
            setValue("customer_id", code, { shouldValidate: true });
        } catch (e) {
          console.error(
            "Failed to regenerate Customer ID on customer change:",
            e,
          );
        }
      }

      onCustomerChange?.({
        customerFound: false,
        customer: null,
        imageUrl: "",
        resetPhoto: true,
      });
    },
    [
      setValue,
      clearErrors,
      removeFile,
      loginUser,
      onCustomerChange,
      onPhoneCountryChange,
      onPhoneValidationChange,
      useDocumentTable,
    ],
  );

  // Handle user detail edit when an existing customer was loaded
  const handleUserDetailEdit = useCallback(() => {
    // Do not reset the form when editing details
  }, []);

  // Auto-generate unique Customer ID only when customer name details are being entered
  useEffect(() => {
    if (
      !customerId &&
      loginUser?.user &&
      !selectedCustomer &&
      (firstNameVal?.trim() ||
        lastNameVal?.trim() ||
        idName?.trim())
    ) {
      fetchNewCustomerId(loginUser).then((code) => {
        if (code) setValue("customer_id", code);
      });
    }
  }, [
    customerId,
    loginUser,
    setValue,
    selectedCustomer,
    firstNameVal,
    lastNameVal,
    idName,
  ]);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target)
      ) {
        setIsSearchDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () =>
      document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Fetch customers from backend
  const searchCustomers = useCallback(
    async (searchTerm = "") => {
      if (!loginUser?.user) return;
      const trimmedTerm = searchTerm.trim();
      activeSearchTermRef.current = trimmedTerm.toLowerCase();
      setCustomersLoading(true);
      try {
        const authHeaders = {};

        const res = await axios.get(
          "/api/method/moneygram.moneygram.api.get_transactions.get_customers_list",
          {
            params: {
              search: trimmedTerm || undefined,
              limit: 25,
            },
            headers: authHeaders,
          },
        );
        let list = res.data?.message ?? [];
        if (!Array.isArray(list)) list = [];
        // Filter out Dealer and Warehouse customer groups in Currency Exchange
        list = list.filter((c) => {
          const grp = (c?.customer_group || "").trim().toLowerCase();
          return (
            grp !== "dealer" &&
            grp !== "warehouse branch" &&
            grp !== "warehouse vault"
          );
        });

        // Direct search on Customer DocType by mobile_no, custom_customer_id, or name if searchTerm is provided
        if (trimmedTerm) {
          try {
            const directCustRes = await axios.get(
              "/api/resource/Customer",
              {
                params: {
                  filters: JSON.stringify([
                    [
                      "customer_group",
                      "not in",
                      [
                        "Warehouse Branch",
                        "Warehouse Vault",
                        "Dealer",
                      ],
                    ],
                  ]),
                  or_filters: JSON.stringify([
                    ["mobile_no", "like", `%${trimmedTerm}%`],
                    [
                      "custom_customer_id",
                      "like",
                      `%${trimmedTerm}%`,
                    ],
                    ["name", "like", `%${trimmedTerm}%`],
                    [
                      "custom_full_name",
                      "like",
                      `%${trimmedTerm}%`,
                    ],
                    ["customer_name", "like", `%${trimmedTerm}%`],
                    [
                      "custom_first_name",
                      "like",
                      `%${trimmedTerm}%`,
                    ],
                    [
                      "custom_last_name",
                      "like",
                      `%${trimmedTerm}%`,
                    ],
                  ]),
                  fields: JSON.stringify([
                    "name",
                    "customer_name",
                    "customer_group",
                    "custom_customer_id",
                    "custom_full_name",
                    "custom_first_name",
                    "custom_middle_name",
                    "custom_last_name",
                    "custom_second_last_name_family_name",
                    "custom_date_of_birth",
                    "mobile_no",
                    "custom_government_id",
                    "custom_passport_number",
                    "custom_drivers_licence_number",
                    "custom_voter_id_number",
                    "custom_tin_number",
                    "image",
                    "custom_risk_level",
                  ]),
                  limit_page_length: 25,
                },
                headers: authHeaders,
              },
            );
            const directCusts = directCustRes.data?.data ?? [];
            directCusts.forEach((dc) => {
              if (
                (dc.customer_group || "")
                  .trim()
                  .toLowerCase() === "dealer"
              )
                return;
              dc.customer_id = dc.custom_customer_id || dc.name;
              dc.phone_number = dc.mobile_no || "";
              if (
                !list.some(
                  (existing) => existing.name === dc.name,
                )
              ) {
                list.push(dc);
              }
            });
          } catch (e) {
            console.warn(
              "Direct Customer search query error in MoneyExchange:",
              e,
            );
          }
        }

        // Check if any returned customers lack mobile_no, and fetch directly from Customer doctype
        const missingPhoneNames = list
          .filter((c) => !c.mobile_no && !c.phone_number)
          .map((c) => c.name);
        if (missingPhoneNames.length > 0) {
          try {
            const custLookupRes = await axios.get(
              "/api/resource/Customer",
              {
                params: {
                  filters: JSON.stringify([
                    ["name", "in", missingPhoneNames],
                  ]),
                  fields: JSON.stringify([
                    "name",
                    "mobile_no",
                  ]),
                  limit_page_length: missingPhoneNames.length,
                },
                headers: authHeaders,
              },
            );
            const lookupList = custLookupRes.data?.data ?? [];
            const phoneMap = {};
            lookupList.forEach((cd) => {
              if (cd.mobile_no) phoneMap[cd.name] = cd.mobile_no;
            });
            list.forEach((c) => {
              if (
                (!c.mobile_no || !c.phone_number) &&
                phoneMap[c.name]
              ) {
                c.mobile_no = phoneMap[c.name];
                c.phone_number = phoneMap[c.name];
              }
            });
          } catch (e) {
            console.warn(
              "Could not batch lookup Customer mobile_no in MoneyExchange:",
              e,
            );
          }
        }

        if (Array.isArray(list)) {
          if (!searchTerm && list.length > 0) {
            masterListRef.current = list;
          }
          setCustomers(list);
        }
      } catch (err) {
        console.error(
          "Error searching customers in MoneyExchange:",
          err,
        );
      } finally {
        setCustomersLoading(false);
      }
    },
    [loginUser],
  );

  // Visible customers sorted by unified search match score (name / ID / phone)
  const visibleCustomers = useMemo(() => {
    const q = (searchQuery || "").trim().toLowerCase();
    const source = (
      masterListRef.current.length > 0 ? masterListRef.current : customers
    ).filter(
      (c) =>
        c && (c.customer_group || "").trim().toLowerCase() !== "dealer",
    );

    if (!q) {
      return source.slice(0, 20);
    }

    const queryTokens = q.split(/\s+/).filter(Boolean);
    const cleanDigits = q.replace(/[\s\-()+]/g, "");
    const isPhoneLikeQuery = /^[\d\s\-()+]+$/.test(q) || cleanDigits.length >= 4;

    const getSearchScore = (c) => {
      const displayName = getCustomerDisplayName(c).toLowerCase();
      const partsName = buildFullName(
        c.custom_first_name,
        c.custom_middle_name,
        c.custom_last_name,
        c.custom_second_last_name_family_name,
      ).toLowerCase();
      const combinedName = `${displayName} ${partsName}`.trim();
      const id = (
        c.custom_customer_id ||
        c.customer_id ||
        c.name ||
        ""
      ).toLowerCase();
      const rawNameKey = (c.name || "").toLowerCase();
      const idNum = (
        c.id_number ||
        c.custom_passport_number ||
        c.custom_drivers_licence_number ||
        c.custom_voter_id_number ||
        c.custom_tin_number ||
        ""
      ).toLowerCase();
      const dob = (c.custom_date_of_birth || "").toLowerCase();
      const phone = (
        c.phone_number ||
        c.mobile_no ||
        c.phone ||
        c.contact_mobile_no ||
        c.contact_phone ||
        ""
      ).toLowerCase();
      const phoneDigits = phone.replace(/[\s\-()+]/g, "");

      if (id === q || rawNameKey === q) return 100;

      if (isPhoneLikeQuery && cleanDigits && phoneDigits) {
        if (phoneDigits === cleanDigits) return 100;
        if (phoneDigits.endsWith(cleanDigits)) return 98;
        if (phoneDigits.startsWith(cleanDigits)) return 96;
        if (cleanDigits.endsWith(phoneDigits)) return 94;
        if (
          phoneDigits.includes(cleanDigits) ||
          cleanDigits.includes(phoneDigits)
        ) {
          return 90;
        }
      }

      if (phone && phone.includes(q)) return 88;
      if (displayName === q || partsName === q) return 95;
      if (idNum === q) return 90;
      if (id.startsWith(q)) return 85;
      if (displayName.startsWith(q) || partsName.startsWith(q)) return 80;
      if (idNum.startsWith(q)) return 75;
      if (dob.includes(q)) return 70;
      if (displayName.includes(q) || partsName.includes(q)) return 65;
      if (
        queryTokens.length > 1 &&
        queryTokens.every((tok) => combinedName.includes(tok))
      ) {
        return 62;
      }
      if (id.includes(q) || rawNameKey.includes(q)) return 55;
      if (idNum.includes(q)) return 50;

      return 0;
    };

    const scored = [];
    const seen = new Set();
    const isLiveResultForCurrentQuery =
      activeSearchTermRef.current === q;

    customers.forEach((c) => {
      if ((c?.customer_group || "").trim().toLowerCase() === "dealer")
        return;
      const cId = c?.name || c?.custom_customer_id || c?.customer_id;
      if (!cId || seen.has(cId)) return;
      seen.add(cId);
      const score = getSearchScore(c);
      if (score > 0) {
        scored.push({ c, score });
      } else if (isLiveResultForCurrentQuery) {
        // Keep backend-matched results (e.g. linked contact phone) at lower rank
        scored.push({ c, score: 10 });
      }
    });

    masterListRef.current.forEach((c) => {
      if ((c?.customer_group || "").trim().toLowerCase() === "dealer")
        return;
      const cId = c?.name || c?.custom_customer_id || c?.customer_id;
      if (!cId || seen.has(cId)) return;
      seen.add(cId);
      const score = getSearchScore(c);
      if (score > 0) scored.push({ c, score });
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.map((item) => item.c).slice(0, 20);
  }, [customers, searchQuery]);

  // Prevent typing disallowed characters via validator
  const handleSanitizedBeforeInput = (e, isAllowedFn) => {
    if (e.data && !isAllowedFn(e.data)) {
      e.preventDefault();
    }
  };

  // Update field after running sanitizer, optionally invoking a side-effect callback
  const applySanitizedFieldValue = (fieldName, raw, sanitizeFn, onAfterSet) => {
    const sanitized = sanitizeFn(raw);
    setValue(fieldName, sanitized, {
      shouldValidate: true,
      shouldDirty: true,
    });
    onAfterSet?.(sanitized);
    return sanitized;
  };

  // Sanitize pasted text in inputs with restricted character sets
  const handleSanitizedPaste = (e, fieldName, sanitizeFn, onAfterSet) => {
    const pasted = e.clipboardData?.getData("text") || "";
    const sanitized = sanitizeFn(pasted);
    if (sanitized !== pasted) {
      e.preventDefault();
      const input = e.target;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? 0;
      const current = input.value || "";
      const updated = sanitizeFn(
        current.slice(0, start) + sanitized + current.slice(end),
      );
      input.value = updated;
      setValue(fieldName, updated, {
        shouldValidate: true,
        shouldDirty: true,
      });
      onAfterSet?.(updated);
      const newCursorPos = start + sanitized.length;
      input.setSelectionRange?.(newCursorPos, newCursorPos);
    }
  };

  // Prevent typing of any special characters in travel details inputs (letters, digits, spaces only)
  const handleTravelInputBeforeInput = (e) =>
    handleSanitizedBeforeInput(e, isAllowedAlphanumericWithSpaces);

  // Sanitize text pasted into travel details inputs
  const handleTravelInputPaste = (e, fieldName) =>
    handleSanitizedPaste(e, fieldName, sanitizeAlphanumericWithSpaces);

  // Sanitize value on change for travel details inputs (strips any special characters)
  const handleTravelInputChange = (e, fieldName) => {
    const raw = e.target.value;
    const sanitized = applySanitizedFieldValue(
      fieldName,
      raw,
      sanitizeAlphanumericWithSpaces,
    );
    if (sanitized !== raw) {
      e.target.value = sanitized;
    }
  };

  // Handle typing in the single customer searchbar (searches by name, ID, or phone; no special chars)
  const handleSearchBeforeInput = (e) =>
    handleSanitizedBeforeInput(e, isAllowedAlphanumericWithSpaces);

  const handleSearchPaste = (e) => {
    const pasted = e.clipboardData?.getData("text") || "";
    const sanitized = sanitizeAlphanumericWithSpaces(pasted);
    if (sanitized !== pasted) {
      e.preventDefault();
      const input = e.target;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? 0;
      const current = input.value || "";
      const updated = sanitizeAlphanumericWithSpaces(
        current.slice(0, start) + sanitized + current.slice(end),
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
    const hadSelectedUser = Boolean(
      selectedCustomer &&
      (selectedCustomer.name ||
        selectedCustomer.customer_id ||
        selectedCustomer.custom_customer_id),
    );

    setSearchQuery(val);

    if (isCleared) {
      if (hadSelectedUser) {
        onResetAllFields?.();
        clearFetchedFields(false);
      } else {
        setSearchQuery("");
      }
      setIsSearchDropdownOpen(true);
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = setTimeout(() => {
        searchCustomers("");
      }, 200);
      return;
    }

    setIsSearchDropdownOpen(true);
    setHighlightedIndex(-1);

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      searchCustomers(val);
    }, 250);
  };

  const handleClearSearch = () => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    selectionTokenRef.current += 1;
    setIsSearchDropdownOpen(false);
    setHighlightedIndex(-1);
    if (selectedCustomer) {
      onResetAllFields?.();
      clearFetchedFields(false);
    } else {
      setSearchQuery("");
    }
  };

  const trimmedSearchQuery = searchQuery.trim();
  const isSearchMatchingSelected = Boolean(
    selectedCustomer &&
    trimmedSearchQuery &&
    trimmedSearchQuery.toLowerCase() ===
    getCustomerDisplayName(selectedCustomer).trim().toLowerCase(),
  );
  const canPopulateFromSearch = Boolean(
    /\p{L}/u.test(trimmedSearchQuery) ||
    trimmedSearchQuery.replace(/\D/g, "").length > 0,
  );
  const showAddFromSearch = Boolean(
    trimmedSearchQuery &&
    !customersLoading &&
    visibleCustomers.length === 0 &&
    !isSearchMatchingSelected &&
    canPopulateFromSearch,
  );

  // Populate name fields or phone number from the search bar when no customer matches
  const handleAddFromSearch = () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    if (selectedCustomer) {
      onResetAllFields?.();
      clearFetchedFields(false);
    }

    const hasLetters = /\p{L}/u.test(trimmed);
    const digitsOnly = trimmed.replace(/\D/g, "");

    if (!hasLetters && digitsOnly.length > 0) {
      handlePhoneChange(digitsOnly);
    } else {
      const cleanName = sanitizeLettersWithSpaces(trimmed)
        .replace(/\s+/g, " ")
        .trim();
      if (!cleanName) return;
      const parts = splitFullNameFallback(cleanName);
      setValue("firstName", parts.firstName, {
        shouldValidate: true,
        shouldDirty: true,
      });
      setValue("middleName", parts.middleName, {
        shouldValidate: true,
        shouldDirty: true,
      });
      setValue("lastName", parts.lastName, {
        shouldValidate: true,
        shouldDirty: true,
      });
      setValue("secondLastName", parts.secondLastName, {
        shouldValidate: true,
        shouldDirty: true,
      });
      setValue(
        "idName",
        buildFullName(
          parts.firstName,
          parts.middleName,
          parts.lastName,
          parts.secondLastName,
        ),
        { shouldDirty: true },
      );
    }

    setSearchQuery("");
    setIsSearchDropdownOpen(false);
    setHighlightedIndex(-1);
  };

  const syncComputedIdName = (fieldName, val) => {
    const nextFirst = fieldName === "firstName" ? val : getValues("firstName");
    const nextMiddle = fieldName === "middleName" ? val : getValues("middleName");
    const nextLast = fieldName === "lastName" ? val : getValues("lastName");
    const nextSecondLast =
      fieldName === "secondLastName" ? val : getValues("secondLastName");
    const nextFullName = buildFullName(
      nextFirst,
      nextMiddle,
      nextLast,
      nextSecondLast,
    );
    setValue("idName", nextFullName, {
      shouldDirty: true,
    });
  };

  // Handle typing in individual name fields (letters and spaces only; no digits or special chars) and auto-compute idName
  const handleNamePartBeforeInput = (e) =>
    handleSanitizedBeforeInput(e, isAllowedLettersWithSpaces);

  const resetCustomerOnManualNameChange = () => {
    if (searchQuery) {
      setSearchQuery("");
    }
    setIsSearchDropdownOpen(false);
    setHighlightedIndex(-1);

    if (hasExistingCustomer) {
      selectionTokenRef.current += 1;
      setSelectedCustomer(null);
      setValue("customer_id", "");
      onCustomerChange?.({
        customerFound: false,
        customer: null,
        imageUrl: "",
        resetPhoto: true,
      });
    }
  };

  const handleNamePartChange = (e, fieldName) => {
    const raw = e.target.value;
    const sanitized = applySanitizedFieldValue(
      fieldName,
      raw,
      sanitizeLettersWithSpaces,
      (cleanVal) => syncComputedIdName(fieldName, cleanVal),
    );
    if (sanitized !== raw) {
      e.target.value = sanitized;
    }
    resetCustomerOnManualNameChange();
  };

  const handleNamePartPaste = (e, fieldName) => {
    handleSanitizedPaste(
      e,
      fieldName,
      sanitizeLettersWithSpaces,
      (cleanVal) => syncComputedIdName(fieldName, cleanVal),
    );
    if (e.clipboardData?.getData("text")) {
      resetCustomerOnManualNameChange();
    }
  };

  // Handle typing in TIN Number (digits only)
  const handleTinBeforeInput = (e) =>
    handleSanitizedBeforeInput(e, isAllowedDigitsOnly);

  const handleTinChange = (e) => {
    if (selectedCustomer) handleUserDetailEdit();
    const raw = e.target.value;
    const sanitized = applySanitizedFieldValue(
      "tinNumber",
      raw,
      sanitizeDigitsOnly,
    );
    if (sanitized !== raw) {
      e.target.value = sanitized;
    }
  };

  const handleTinPaste = (e) => {
    if (selectedCustomer) handleUserDetailEdit();
    handleSanitizedPaste(e, "tinNumber", sanitizeDigitsOnly);
  };

  // Populate phone number field cleanly from search/paste actions
  const handlePhoneChange = (raw) => {
    const digits = sanitizeDigitsOnly(raw);
    const val = normalizePhoneInputValue(digits, phoneCountry) || digits;
    setValue("phone_number", val, {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("phoneNumber", val, {
      shouldValidate: true,
      shouldDirty: true,
    });
    if (!val || validatePhoneNumber(val, { country: phoneCountry }).isValid) {
      clearErrors("phone_number");
    }
    return val;
  };

  // When existing customer is selected from dropdown
  const handleSelectCustomer = async (c) => {
    if (!c || (c?.customer_group || "").trim().toLowerCase() === "dealer")
      return;

    const selectionToken = ++selectionTokenRef.current;

    // When teller selects an existing customer from dropdown, reset previous customer fields
    onResetAllFields?.();
    if (useDocumentTable) {
      setValue("documents", [], { shouldDirty: true });
      for (const field of ["docFile", "ticket"]) {
        setValue(field, null);
        clearErrors(field);
      }
      clearErrors("documents");
      removeFile();
    }
    setSelectedCustomer(c);
    const chosenId = c.custom_customer_id || c.customer_id || c.name || "";
    const fallbackParts = resolveCustomerNameParts(c);
    const chosenName = fallbackParts.fullName;
    const chosenPhoneRaw = c.mobile_no || c.phone_number || c.phone || "";
    const chosenPhone =
      normalizePhoneInputValue(chosenPhoneRaw, phoneCountry) || chosenPhoneRaw;
    const custGovDoc = c.custom_government_document || "";
    const rawImg = c.image || c.custom_image || "";
    const chosenImg = rawImg && rawImg !== custGovDoc ? rawImg : "";
    const idNum =
      c.custom_passport_number ||
      c.custom_drivers_licence_number ||
      c.custom_tin_number ||
      c.custom_voter_id_number ||
      c.id_number ||
      "";

    setSearchQuery(chosenName || chosenId);
    setValue("customer_id", chosenId, {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("idName", chosenName, {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("phone_number", chosenPhone, {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("phoneNumber", chosenPhone, {
      shouldValidate: true,
      shouldDirty: true,
    });
    if (!chosenPhone || validatePhoneNumber(chosenPhone, { country: phoneCountry }).isValid) {
      clearErrors("phone_number");
    }
    setValue("dateOfBirth", c.custom_date_of_birth || "", {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("government_id", c.custom_government_id || "Passport", {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("idNumber", idNum || "", {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("tinNumber", sanitizeDigitsOnly(c.custom_tin_number || ""), {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("occupation", c.custom_occupation || "", {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("country", c.custom_country || "", {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("city", c.custom_city || "", {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("idIssueCountry", c.custom_id_issue_country || "", {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("idIssueState", c.custom_id_issue_stateprovince || "", {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("firstName", fallbackParts.firstName, {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("middleName", fallbackParts.middleName, {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("lastName", fallbackParts.lastName, {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("secondLastName", fallbackParts.secondLastName, {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("email", c.email_id || c.receiver_mailid || "", {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("risk_level", c.custom_risk_level || c.risk_level || "Low", {
      shouldValidate: true,
      shouldDirty: true,
    });
    setIsSearchDropdownOpen(false);

    onCustomerChange?.({
      customerFound: true,
      customer: c,
      imageUrl: chosenImg,
      resetPhoto: true,
    });

    try {
      const fullCustomer = await fetchAndFillCustomer(c.name);
      if (selectionTokenRef.current !== selectionToken) return;
      if (fullCustomer) {
        const fullName =
          getCustomerDisplayName(fullCustomer) || chosenName;
        const fullGovDoc =
          fullCustomer.custom_government_document || custGovDoc;
        const fullRawImg =
          fullCustomer.image ||
          fullCustomer.custom_image ||
          chosenImg;
        const resolvedImg =
          fullRawImg && fullRawImg !== fullGovDoc ? fullRawImg : "";
        setSelectedCustomer(fullCustomer);
        setSearchQuery(fullName);
        onCustomerChange?.({
          customerFound: true,
          customer: fullCustomer,
          imageUrl: resolvedImg,
        });
      }
    } catch (err) {
      console.error("Error fetching customer from dropdown:", err);
    }
  };

  // A Customer Request must follow the same path as selecting the customer
  // from this form so every stored customer field is loaded consistently.
  useEffect(() => {
    if (!prefillCustomerId || requestPrefillAppliedRef.current) return;
    requestPrefillAppliedRef.current = true;
    handleSelectCustomer({
      name: prefillCustomerId,
      customer_id: prefillCustomerId,
      custom_customer_id: prefillCustomerId,
    });
  }, [prefillCustomerId]);

  const handleSearchKeyDown = (e) => {
    if (e.key === "Escape") {
      setIsSearchDropdownOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setIsSearchDropdownOpen(true);
      setHighlightedIndex((prev) =>
        prev < visibleCustomers.length - 1 ? prev + 1 : 0,
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : visibleCustomers.length - 1,
      );
    } else if (
      e.key === "Enter" &&
      isSearchDropdownOpen &&
      highlightedIndex >= 0 &&
      visibleCustomers[highlightedIndex]
    ) {
      e.preventDefault();
      handleSelectCustomer(visibleCustomers[highlightedIndex]);
    }
  };

  // When SELL, auto-lock ID type to Passport
  useEffect(() => {
    if (exchangeType === "SELL") {
      setValue("government_id", "Passport", { shouldValidate: true });
    }
  }, [exchangeType, setValue]);

  useEffect(() => {
    if (exchangeType !== "SELL") {
      setValue("ticket", null);
      clearErrors("ticket");
      setTicketFile(null);
      setTicketPreview(null);
    }
  }, [exchangeType, setValue, clearErrors]);

  register("docFile", {
    validate: (v) => {
      if (useDocumentTable && governmentId) {
        const documents = watch("documents");
        const attachment =
          documents === undefined
            ? v
            : documents.find(
              (row) =>
                row.document_type?.trim() && row.attachment,
            )?.attachment;
        return attachment
          ? true
          : "Upload an attachment in the Documents table to continue.";
      }
      if (exchangeType === "SELL" && !v) {
        return "Passport photo / scan is required for Sell transactions";
      }
      return true;
    },
  });
  register("ticket", {
    validate: (v) => {
      if (useDocumentTable) {
        const documents = watch("documents");
        if (
          documents?.some(
            (row) => row.document_type?.trim() && row.attachment,
          )
        )
          return true;
      }
      if (exchangeType === "SELL" && !v) {
        return "Ticket copy is required";
      }
      return true;
    },
  });

  const handleTicketFile = (file) => {
    if (!file) return;
    setTicketFile(file);
    setValue("ticket", file, { shouldValidate: true });
    if (file.type === "application/pdf") {
      setTicketPreview(file.name);
    } else {
      const url = URL.createObjectURL(file);
      setTicketPreview(url);
    }
  };

  const removeTicketFile = () => {
    setTicketFile(null);
    setTicketPreview(null);
    setValue("ticket", null, { shouldValidate: true });
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    handleFile(e.dataTransfer.files[0]);
  };

  const placeholders = {
    Passport: "e.g. A12345678",
    "Government ID": "e.g. 987654321",
    "Driver's Licence": "e.g. DL12345678",
    "Voter ID Card": "e.g. V12345678",
    "TIN Card": "e.g. 785865000",
  };

  return (
    <div
      id="section-id-verification"
      className={"flex flex-col gap-5 w-full min-w-0"}
    >
      <div
        className={
          "flex flex-col gap-5 border-l-2 border-line pl-4 sm:pl-6"
        }
      >
        {/* Hidden inputs to keep customer_id and computed idName registered with react-hook-form */}
        <input
          type="hidden"
          {...register("customer_id", {
            required: "Customer ID is required",
          })}
          value={customerId || ""}
        />
        <input type="hidden" {...register("idName")} />

        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-surface-alt border border-line flex items-center justify-center text-ink shrink-0">
            <ShieldCheck size={15} strokeWidth={2} />
          </div>
          <p className="text-caption text-muted">
            Search existing customer by name, ID, or phone number, or enter details below for a new customer
          </p>
        </div>

        {/* Row 1: Single Unified Customer Searchbar */}
        <div className="grid grid-cols-1 gap-5">
          <div
            id="field-customer-search"
            className="relative"
            ref={searchContainerRef}
          >
            <FieldLabel icon={Search}>
              Search Customer
            </FieldLabel>
            <div className="flex items-stretch gap-2 mt-1">
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  name="search_customer_unified_field"
                  placeholder="Search customer by name, ID, or phone number..."
                  autoComplete="one-time-code"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-form-type="other"
                  role="combobox"
                  aria-autocomplete="list"
                  value={searchQuery}
                  onFocus={() => {
                    setIsSearchDropdownOpen(true);
                    if (customers.length === 0) {
                      searchCustomers(searchQuery || "");
                    }
                  }}
                  onBeforeInput={handleSearchBeforeInput}
                  onPaste={handleSearchPaste}
                  onChange={(e) => {
                    handleSearchQueryChange(e.target.value);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  className={`${fieldCls(false)} pr-16`}
                />
                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-muted">
                  {(searchQuery || selectedCustomer) && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      title="Clear search and reset customer"
                      className="p-1 rounded-md hover:bg-chip text-muted hover:text-ink transition-colors cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  )}
                  {customersLoading ? (
                    <RefreshCw
                      size={14}
                      className="animate-spin text-brand-600"
                    />
                  ) : (
                    <Search size={14} />
                  )}
                </div>
              </div>
              {!!searchQuery && (
                <button
                  type="button"
                  onClick={handleAddFromSearch}
                  className="inline-flex items-center gap-1.5 px-4 rounded-input bg-brand-600 hover:bg-brand-700 text-white text-label font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 shadow-xs"
                  title="Populate new customer fields with entered search value"
                >
                  <UserPlus size={15} />
                  <span>Add</span>
                </button>
              )}
            </div>

            {isSearchDropdownOpen && (
              <div className="absolute left-0 top-full mt-1.5 w-full min-w-[320px] bg-surface border border-line rounded-xl shadow-xl z-50 overflow-hidden animate-in fade-in duration-100">
                <div className="px-3.5 py-2 bg-surface-alt border-b border-line flex items-center justify-between text-caption text-muted font-medium">
                  <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-muted">
                    <User
                      size={12}
                      className="text-brand-600"
                    />
                    Matching Customers (
                    {visibleCustomers.length})
                  </span>
                  {customersLoading ? (
                    <span className="flex items-center gap-1 text-muted text-overline">
                      <RefreshCw
                        size={10}
                        className="animate-spin"
                      />{" "}
                      Searching…
                    </span>
                  ) : (
                    <span className="text-overline text-muted">
                      Select to auto-fill details
                    </span>
                  )}
                </div>

                <div className="max-h-64 overflow-y-auto divide-y divide-line">
                  {customersLoading &&
                    visibleCustomers.length === 0 ? (
                    <div className="px-4 py-5 text-center text-caption text-muted flex items-center justify-center gap-2">
                      <RefreshCw
                        size={13}
                        className="animate-spin text-muted"
                      />
                      <span>
                        Searching customer records…
                      </span>
                    </div>
                  ) : visibleCustomers.length === 0 ? (
                    <div className="px-4 py-4 text-center text-caption text-muted">
                      <p className="font-semibold text-ink">
                        No matching customer
                      </p>
                      <p className="text-caption text-muted mt-0.5">
                        Enter name and details below to register as a new customer
                      </p>
                    </div>
                  ) : (
                    visibleCustomers.map((c, idx) => {
                      const name = getCustomerDisplayName(c);
                      const cId =
                        c.custom_customer_id ||
                        c.customer_id ||
                        c.name;
                      const idNum =
                        c.id_number ||
                        c.custom_passport_number ||
                        c.custom_drivers_licence_number ||
                        c.custom_voter_id_number ||
                        c.custom_tin_number ||
                        "";
                      const phoneNum =
                        c.phone_number ||
                        c.mobile_no ||
                        c.phone ||
                        c.contact_mobile_no ||
                        c.contact_phone ||
                        "";
                      const isHighlighted =
                        highlightedIndex === idx;
                      return (
                        <div
                          key={c.name}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectCustomer(c);
                          }}
                          onMouseEnter={() =>
                            setHighlightedIndex(idx)
                          }
                          className={`px-3.5 py-2.5 cursor-pointer transition-colors flex items-center justify-between ${isHighlighted
                            ? "bg-danger-bg text-brand-600"
                            : "hover:bg-chip text-ink"
                            }`}
                        >
                          <div className="truncate pr-2">
                            <div
                              className={`text-body-value ${isHighlighted
                                ? "font-bold text-brand-600"
                                : "font-medium text-ink"
                                } truncate flex items-center gap-2`}
                            >
                              <span>{name}</span>
                              <span className="font-mono text-overline font-semibold px-1.5 py-0.2 bg-chip rounded text-muted">
                                {cId}
                              </span>
                            </div>
                            <div className="text-caption text-muted font-mono truncate mt-0.5">
                              {c.custom_date_of_birth
                                ? `DOB: ${c.custom_date_of_birth}`
                                : ""}
                              {idNum
                                ? ` • ID: ${idNum}`
                                : ""}
                              {phoneNum
                                ? ` • 📞 ${phoneNum}`
                                : ""}
                            </div>
                          </div>
                          <div className="shrink-0 flex items-center gap-1 text-caption font-semibold text-muted">
                            <span
                              className={
                                isHighlighted
                                  ? "text-brand-600"
                                  : "text-muted"
                              }
                            >
                              Select &rarr;
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Existing Customer Status Alert */}
        {selectedCustomer && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 text-label px-3.5 py-2.5 rounded-lg font-medium ${getIdExpiryStatus(
              selectedCustomer.custom_id_expiry_date ||
              selectedCustomer.id_expiry_date,
            ).isExpired
              ? "text-red-900 bg-red-50 border border-red-300"
              : "text-green-700 bg-green-50 border border-green-200"
              }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2
                size={16}
                className={
                  getIdExpiryStatus(
                    selectedCustomer.custom_id_expiry_date ||
                    selectedCustomer.id_expiry_date,
                  ).isExpired
                    ? "text-red-600 flex-shrink-0"
                    : "text-green-600 flex-shrink-0"
                }
              />
              <span>
                Existing customer loaded:{" "}
                <strong>
                  {getCustomerDisplayName(selectedCustomer)}
                </strong>{" "}
                (ID:{" "}
                {selectedCustomer.custom_customer_id ||
                  selectedCustomer.name}
                )
              </span>
            </div>
            <div className="flex items-center gap-2">
              {getIdExpiryStatus(
                selectedCustomer.custom_id_expiry_date ||
                selectedCustomer.id_expiry_date,
              ).isExpired && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-caption font-semibold bg-red-600 text-white animate-pulse">
                    ⚠️ Expired ID
                  </span>
                )}
              <button
                type="button"
                onClick={handleClearSearch}
                className="text-caption font-semibold underline underline-offset-2 hover:opacity-80 cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Row 2: Individual Name Fields (replacing Full Name) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {NAME_PART_FIELDS.map(({ name, label, placeholder, required, rules }) => (
            <div key={name} id={`field-${name}`}>
              <FieldLabel required={required} icon={User}>
                {label}
              </FieldLabel>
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

        {(computedFullName || idName) && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-surface-alt border border-line text-caption text-muted">
            <FileText size={13} className="text-brand-600 shrink-0" />
            <span>
              Full Name (auto-computed):{" "}
              <strong className="text-ink font-semibold">
                {computedFullName || idName}
              </strong>
            </span>
          </div>
        )}

        {/* Row 3: Phone Number & Date of Birth (2 columns) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {/* Phone Number Field (Optional, no search dropdown) */}
          <div id="field-phone_number">
            <FieldLabel icon={Phone}>
              Phone Number (Optional)
            </FieldLabel>
            <div className="mt-1">
              <Controller
                name="phone_number"
                control={control}
                rules={{
                  validate: (val) => {
                    if (!val || !String(val).trim()) {
                      return phoneInvalidRef.current
                        ? "Please enter a valid phone number."
                        : true;
                    }
                    const res = validatePhoneNumber(val, {
                      country: phoneCountry,
                    });
                    return (
                      res.isValid ||
                      res.error ||
                      "Please enter a valid phone number."
                    );
                  },
                }}
                render={({ field, fieldState }) => (
                  <PhoneNumberInput
                    id="input-phone_number"
                    name={field.name}
                    ref={field.ref}
                    value={field.value || ""}
                    defaultCountry="FJ"
                    international={false}
                    placeholder="Enter customer phone number"
                    autoComplete="off"
                    error={fieldState.error?.message || ""}
                    onValidationChange={(nextValidation) => {
                      phoneInvalidRef.current = Boolean(
                        nextValidation?.hasValue && !nextValidation?.isValid
                      );
                      onPhoneValidationChange?.(nextValidation);
                    }}
                    onCountryChange={(nextCountry) => {
                      if (nextCountry) {
                        setPhoneCountry(nextCountry);
                        onPhoneCountryChange?.(nextCountry);
                      }
                    }}
                    onChange={(nextValue, nextValidation) => {
                      field.onChange(nextValue);
                      setValue("phoneNumber", nextValue, {
                        shouldValidate: false,
                        shouldDirty: true,
                      });
                      if (nextValidation?.isValid || !nextValidation?.hasValue) {
                        clearErrors("phone_number");
                      }
                    }}
                    onBlur={field.onBlur}
                  />
                )}
              />
            </div>
          </div>

          {/* Date of Birth Field */}
          <div id="field-dateOfBirth">
            <FieldLabel required icon={Calendar}>
              Date of Birth
            </FieldLabel>
            <Controller
              name="dateOfBirth"
              rules={{
                required: "Date of birth is required",
                validate: (v) => {
                  if (!v) return "Date of birth is required";
                  const today = new Date();
                  const dob = new Date(v);
                  if (dob >= today)
                    return "Date of birth must be in the past";
                  const minAge = new Date(
                    today.getFullYear() - 18,
                    today.getMonth(),
                    today.getDate(),
                  );
                  if (dob > minAge)
                    return "You must be at least 18 years old";
                  return true;
                },
              }}
              render={({ field }) => (
                <div className="dob-picker-wrapper mt-1">
                  <DatePicker
                    selected={
                      field.value
                        ? field.value instanceof Date
                          ? field.value
                          : new Date(field.value)
                        : null
                    }
                    onChange={(date) => {
                      if (selectedCustomer)
                        handleUserDetailEdit();
                      field.onChange(date);
                    }}
                    onBlur={field.onBlur}
                    dateFormat="yyyy-MM-dd"
                    placeholderText="YYYY-MM-DD"
                    maxDate={
                      new Date(
                        new Date().getFullYear() - 18,
                        new Date().getMonth(),
                        new Date().getDate(),
                      )
                    }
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
        </div>

        {/* Row 4: TIN Number */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div id="field-tinNumber">
            <FieldLabel required={tinRequired} icon={Hash}>
              {tinRequired ? "TIN Number" : "TIN Number (Optional)"}
            </FieldLabel>
            <input
              id="input-tinNumber"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder={
                tinRequired
                  ? "Enter TIN Number (digits only)"
                  : "e.g. 123456789 (Optional)"
              }
              {...register("tinNumber", {
                validate: (val) => {
                  const trimmed = String(val || "").trim();
                  if (tinRequiredRef.current && !trimmed) {
                    return exchangeType === "SELL"
                      ? "TIN Number is required for Sell transactions above FJD 2,000"
                      : "TIN Number is required for Buy transactions above FJD 5,000";
                  }
                  if (trimmed && !/^\d+$/.test(trimmed)) {
                    return "TIN Number must contain numbers only";
                  }
                  return true;
                },
              })}
              onBeforeInput={handleTinBeforeInput}
              onPaste={handleTinPaste}
              onChange={handleTinChange}
              className={`${fieldCls(errors.tinNumber)} mt-1`}
            />
            <p className="text-caption text-muted mt-1">
              Required above FJD 5,000 (Buy) or FJD 2,000 (Sell); otherwise optional.
            </p>
            <ErrorMsg message={errors.tinNumber?.message} />
          </div>
        </div>

        {/* Row 5: ID Number & ID Issue Country are managed via Document Upload Table */}
        {useDocumentTable ? (
          <>
            <input type="hidden" {...register("idNumber")} />
            <input type="hidden" {...register("idIssueCountry")} />
          </>
        ) : (
          <>
            {/* Row 3: ID Type / ID Number (2 columns) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div id="field-idType">
                <FieldLabel icon={FileText}>ID Type</FieldLabel>
                <div className="relative mt-1">
                  <select
                    className={`${selectCls(errors.government_id)} ${exchangeType === "SELL" ? "bg-gray-100 text-gray-500 cursor-not-allowed" : ""}`}
                    disabled={exchangeType === "SELL"}
                    {...register("government_id")}
                    onChange={(e) => {
                      if (selectedCustomer)
                        handleUserDetailEdit();
                      register("government_id").onChange(
                        e,
                      );
                    }}
                  >
                    <option value="">
                      Select ID Type (Optional)
                    </option>
                    <option value="Driver's Licence">
                      Driver's Licence
                    </option>
                    <option value="Voter ID Card">
                      Voter ID Card
                    </option>
                    <option value="Passport">
                      Passport
                    </option>
                    <option value="TIN Card">
                      TIN Card
                    </option>
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-400">
                    <ChevronDown size={16} />
                  </div>
                </div>
                {exchangeType === "SELL" && (
                  <p className="text-xs text-[#B70000] mt-1 font-semibold">
                    Passport is required for Sell
                    transactions.
                  </p>
                )}
              </div>

              <div id="field-idNumber">
                <FieldLabel icon={BadgeCheck}>
                  ID Number
                </FieldLabel>
                <input
                  type="text"
                  placeholder={
                    placeholders[governmentId] ||
                    "e.g. 123456789 (Optional)"
                  }
                  {...register("idNumber")}
                  onInput={() => {
                    if (selectedCustomer)
                      handleUserDetailEdit();
                  }}
                  className={`${fieldCls(errors.idNumber)} mt-1`}
                />
                <ErrorMsg message={errors.idNumber?.message} />
              </div>
            </div>

            {/* Row 4: Issue Date / Expiry Date / Issue Country (3 columns for short fields) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              <div id="field-idIssueDate">
                <FieldLabel icon={Calendar}>
                  ID Issue Date
                </FieldLabel>
                <Controller
                  name="id_issue_date"
                  control={control}
                  render={({ field }) => (
                    <div className="dob-picker-wrapper mt-1">
                      <DatePicker
                        selected={
                          field.value
                            ? field.value instanceof
                              Date
                              ? field.value
                              : new Date(
                                field.value,
                              )
                            : null
                        }
                        onChange={(date) => {
                          if (selectedCustomer)
                            handleUserDetailEdit();
                          field.onChange(date);
                        }}
                        onBlur={field.onBlur}
                        dateFormat="yyyy-MM-dd"
                        placeholderText="YYYY-MM-DD"
                        maxDate={new Date()}
                        showMonthDropdown
                        showYearDropdown
                        dropdownMode="select"
                        yearDropdownItemNumber={100}
                        scrollableYearDropdown
                        className={fieldCls(
                          errors.id_issue_date,
                        )}
                        wrapperClassName="block w-full"
                        autoComplete="off"
                      />
                    </div>
                  )}
                />
                <ErrorMsg
                  message={errors.id_issue_date?.message}
                />
              </div>

              <div id="field-idExpiryDate">
                <FieldLabel icon={Calendar} badge={expiryBadge}>
                  ID Expiry Date
                </FieldLabel>
                <Controller
                  name="id_expiry_date"
                  control={control}
                  render={({ field }) => (
                    <div className="dob-picker-wrapper mt-1">
                      <DatePicker
                        selected={
                          field.value
                            ? field.value instanceof
                              Date
                              ? field.value
                              : new Date(
                                field.value,
                              )
                            : null
                        }
                        onChange={(date) => {
                          if (selectedCustomer)
                            handleUserDetailEdit();
                          field.onChange(date);
                        }}
                        onBlur={field.onBlur}
                        dateFormat="yyyy-MM-dd"
                        placeholderText="YYYY-MM-DD"
                        showMonthDropdown
                        showYearDropdown
                        dropdownMode="select"
                        yearDropdownItemNumber={100}
                        scrollableYearDropdown
                        className={`${fieldCls(errors.id_expiry_date)} ${idExpiryStatus.isExpired ? "border-red-500 bg-red-50/20" : ""}`}
                        wrapperClassName="block w-full"
                        autoComplete="off"
                      />
                    </div>
                  )}
                />
                {idExpiryStatus.isExpired && (
                  <p className="flex items-center gap-1 text-[#E00000] text-xs mt-1.5 font-bold">
                    ⚠️ Customer ID expired on{" "}
                    {idExpiryStatus.formattedDate} (
                    {idExpiryStatus.daysExpired} days ago).
                    Expired IDs cannot be accepted.
                  </p>
                )}
                <ErrorMsg
                  message={errors.id_expiry_date?.message}
                />
              </div>

              <div id="field-idIssueCountry">
                <FieldLabel required icon={Globe}>
                  ID Issue Country
                </FieldLabel>
                {countryError ? (
                  <p className="text-[#E00000] text-sm font-medium mt-1">
                    Failed to load countries
                  </p>
                ) : countryLoading ? (
                  <div className="h-12 rounded-lg animate-pulse bg-gray-100 mt-1" />
                ) : (
                  <div className="relative mt-1">
                    <Globe
                      size={15}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                    />
                    <select
                      {...register("idIssueCountry", {
                        required:
                          "ID Issue Country is required",
                      })}
                      onChange={(e) => {
                        if (selectedCustomer)
                          handleUserDetailEdit();
                        register(
                          "idIssueCountry",
                        ).onChange(e);
                      }}
                      className={`${selectCls(errors.idIssueCountry)} pl-9 pr-9`}
                    >
                      <option value="">
                        Select Country
                      </option>
                      {countries?.map((c) => (
                        <option
                          key={c.name}
                          value={c.name}
                        >
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      size={15}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                    />
                  </div>
                )}
                <ErrorMsg
                  message={errors.idIssueCountry?.message}
                />
              </div>
            </div>
          </>
        )}

        {/* Hidden field to preserve state value compatibility */}
        <input type="hidden" {...register("idIssueState")} />

        {!useDocumentTable && (
          <div id="field-docFile">
            <div className="flex items-center justify-between">
              <FieldLabel required icon={Upload}>
                {governmentId === "Passport"
                  ? "Passport Photo / Scan"
                  : "Government ID Photo / Scan"}
              </FieldLabel>
              <button
                type="button"
                onClick={() => setIsSelfieModalOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#E00000] hover:text-[#c00000] bg-red-50 hover:bg-red-100 px-2.5 py-1 rounded-lg transition"
              >
                <Camera size={13} />
                <span>Take Live Photo</span>
              </button>
            </div>
            <div className="mt-1">
              {previewUrl ? (
                <div
                  className={`rounded-lg border overflow-hidden ${errors.docFile ? "border-brand-600/30" : "border-line"}`}
                >
                  {previewFile?.type === "application/pdf" ? (
                    <div className="flex items-center gap-3 px-4 py-3 bg-surface">
                      <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-danger-bg">
                        <FileText
                          size={16}
                          className="text-brand-600"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-ink text-sm truncate">
                          {previewFile.name}
                        </p>
                        <p className="text-xs text-muted">
                          {(
                            previewFile.size / 1024
                          ).toFixed(1)}{" "}
                          KB · PDF
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={removeFile}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-brand-600 hover:bg-danger-bg transition-colors"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <img
                        src={previewUrl}
                        alt="ID"
                        className="w-full max-h-48 object-contain p-3 bg-surface-alt"
                      />
                      <button
                        type="button"
                        onClick={removeFile}
                        className="absolute top-2 right-2 w-7 h-7 bg-surface border border-line rounded-lg shadow-sm flex items-center justify-center text-muted hover:text-brand-600 transition-colors"
                      >
                        <X size={13} />
                      </button>
                      <div className="flex items-center gap-1.5 px-4 py-2 bg-success-bg border-t border-success-border text-xs font-medium text-success-fg">
                        <CheckCircle2
                          size={11}
                          strokeWidth={2.5}
                        />{" "}
                        Document uploaded
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={onDrop}
                  className={`flex flex-col items-center justify-center gap-3 py-8 px-5 rounded-lg border-2 border-dashed cursor-pointer transition-all ${dragOver
                    ? "border-brand-600 bg-danger-bg"
                    : errors.docFile
                      ? "border-brand-600/30 bg-danger-bg/50"
                      : "border-line bg-surface-alt hover:border-line-strong hover:bg-chip"
                    }`}
                >
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) =>
                      handleFile(e.target.files[0])
                    }
                  />
                  <Upload
                    size={20}
                    className={
                      dragOver
                        ? "text-brand-600"
                        : errors.docFile
                          ? "text-brand-600"
                          : "text-muted"
                    }
                    strokeWidth={1.5}
                  />
                  <div className="text-center">
                    <p className="text-sm text-muted">
                      Drop here or{" "}
                      <span className="text-brand-600 underline underline-offset-2">
                        browse
                      </span>
                    </p>
                    <p className="text-xs text-muted mt-0.5">
                      JPG, PNG, WEBP or PDF · Max 10 MB
                    </p>
                  </div>
                </label>
              )}
            </div>
            <ErrorMsg message={errors.docFile?.message} />
          </div>
        )}

        <CustomerSelfieModal
          isOpen={isSelfieModalOpen}
          onClose={() => setIsSelfieModalOpen(false)}
          onCapture={({ file }) => handleFile(file)}
        />

        {/* Travel Details — only for SELL */}
        {exchangeType === "SELL" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mt-2 p-4 bg-gray-50 border border-gray-100 rounded-xl">
            <div className="sm:col-span-2 py-2 flex items-center gap-2">
              <Plane className="text-[#E00000]" size={18} />
              <p className="text-sm font-semibold text-gray-800">
                Travel Details
              </p>
            </div>
            <div id="field-flightNumber">
              <FieldLabel required icon={Hash}>
                Ticket Number
              </FieldLabel>
              <input
                type="text"
                placeholder="Ticket Number"
                {...register("flightNumber", {
                  required: "Ticket Number is required",
                })}
                onBeforeInput={handleTravelInputBeforeInput}
                onPaste={(e) => handleTravelInputPaste(e, "flightNumber")}
                onChange={(e) => handleTravelInputChange(e, "flightNumber")}
                className={`${fieldCls(errors.flightNumber)} mt-1`}
              />
              <ErrorMsg message={errors.flightNumber?.message} />
            </div>
            <div id="field-destination">
              <FieldLabel icon={MapPin}>Destination</FieldLabel>
              <input
                type="text"
                placeholder="Destination"
                {...register("destination")}
                onBeforeInput={handleTravelInputBeforeInput}
                onPaste={(e) => handleTravelInputPaste(e, "destination")}
                onChange={(e) => handleTravelInputChange(e, "destination")}
                className={`${fieldCls(errors.destination)} mt-1`}
              />
              <ErrorMsg message={errors.destination?.message} />
            </div>
            <div id="field-travelDate">
              <FieldLabel icon={Calendar}>Travel Date</FieldLabel>
              <Controller
                name="travelDate"
                render={({ field }) => (
                  <div className="dob-picker-wrapper mt-1">
                    <DatePicker
                      selected={field.value}
                      onChange={(date) =>
                        field.onChange(date)
                      }
                      onBlur={field.onBlur}
                      dateFormat="yyyy-MM-dd"
                      placeholderText="YYYY-MM-DD"
                      minDate={new Date()}
                      showMonthDropdown
                      showYearDropdown
                      dropdownMode="select"
                      className={fieldCls(
                        errors.travelDate,
                      )}
                      wrapperClassName="block w-full"
                      autoComplete="off"
                    />
                  </div>
                )}
              />
              <ErrorMsg message={errors.travelDate?.message} />
            </div>
            <div id="field-airwaysName">
              <FieldLabel icon={Plane}>Airways Name</FieldLabel>
              <input
                type="text"
                placeholder="Airways Name"
                {...register("airwaysName")}
                onBeforeInput={handleTravelInputBeforeInput}
                onPaste={(e) => handleTravelInputPaste(e, "airwaysName")}
                onChange={(e) => handleTravelInputChange(e, "airwaysName")}
                className={`${fieldCls(errors.airwaysName)} mt-1`}
              />
              <ErrorMsg message={errors.airwaysName?.message} />
            </div>


            {/* Ticket Copy Upload Field */}
            {!useDocumentTable && (
              <div id="field-ticket" className="sm:col-span-2">
                <FieldLabel required icon={Upload}>
                  Ticket Copy
                </FieldLabel>
                {ticketPreview ? (
                  <div
                    className={`rounded-xl border overflow-hidden mt-1 ${errors.ticket ? "border-brand-600/40" : "border-line"} bg-surface shadow-xs`}
                  >
                    {ticketFile?.type ===
                      "application/pdf" ? (
                      <div className="flex items-center justify-between p-3.5 bg-surface-alt">
                        <div className="flex items-center gap-3 overflow-hidden">
                          <FileText
                            size={26}
                            className="text-brand-600 shrink-0"
                          />
                          <div className="truncate">
                            <p className="font-semibold text-ink text-xs truncate">
                              {ticketFile.name}
                            </p>
                            <p className="text-[11px] text-muted">
                              {(
                                ticketFile.size /
                                1024
                              ).toFixed(1)}{" "}
                              KB · PDF
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={removeTicketFile}
                          className="p-1.5 rounded-lg hover:bg-chip text-muted hover:text-ink transition cursor-pointer"
                          title="Remove file"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ) : (
                      <div className="relative group flex items-center justify-center bg-surface-alt p-2">
                        <img
                          src={ticketPreview}
                          alt="Ticket Copy"
                          className="w-full max-h-52 object-contain rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={removeTicketFile}
                          className="absolute top-3 right-3 p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white transition cursor-pointer"
                          title="Remove image"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setTicketDragOver(true);
                    }}
                    onDragLeave={() =>
                      setTicketDragOver(false)
                    }
                    onDrop={(e) => {
                      e.preventDefault();
                      setTicketDragOver(false);
                      handleTicketFile(
                        e.dataTransfer.files[0],
                      );
                    }}
                    className={`flex flex-col items-center justify-center gap-2 py-5 px-5 mt-1 rounded-xl border-2 border-dashed cursor-pointer transition-all bg-surface ${ticketDragOver
                      ? "border-brand-600 bg-danger-bg"
                      : errors.ticket
                        ? "border-brand-600/60 bg-danger-bg"
                        : "border-line hover:border-line-strong hover:bg-chip"
                      }`}
                  >
                    <Upload
                      size={20}
                      className={
                        errors.ticket
                          ? "text-brand-600"
                          : "text-muted"
                      }
                      strokeWidth={1.5}
                    />
                    <div className="text-center">
                      <p className="text-xs font-bold text-ink">
                        Click to upload or drag &amp;
                        drop Ticket Copy
                      </p>
                      <p className="text-[11px] text-muted mt-0.5">
                        PDF, PNG, JPG up to 10MB
                      </p>
                    </div>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) =>
                        handleTicketFile(
                          e.target.files[0],
                        )
                      }
                    />
                  </label>
                )}
                <ErrorMsg message={errors.ticket?.message} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
