import { useEffect, useState } from "react";
import { sessionAxios as axios } from "../../api/sessionClient.js";

const REF_ALLOWED_REGEX = /^[A-Za-z0-9._-]+$/;

const SanctionEntryForm = ({
  initialEntry = null,
  onCancel,
  onSuccess,
  onViewEntry,
}) => {
  const isEdit = Boolean(initialEntry);

  const [referenceNumber, setReferenceNumber] = useState(
    initialEntry?.reference_number || ""
  );
  const [entryType, setEntryType] = useState(
    initialEntry?.entry_type || "Individual"
  );
  const [primaryName, setPrimaryName] = useState(
    initialEntry?.primary_name || ""
  );
  const [originalScriptName, setOriginalScriptName] = useState(
    initialEntry?.original_script_name || ""
  );
  const [aliases, setAliases] = useState(initialEntry?.aliases || []);
  const [aliasInput, setAliasInput] = useState("");
  const [isActive, setIsActive] = useState(
    initialEntry ? Boolean(initialEntry.is_active) : true
  );

  const [dateOfBirth, setDateOfBirth] = useState(
    initialEntry?.date_of_birth || ""
  );
  const [placeOfBirth, setPlaceOfBirth] = useState(
    initialEntry?.place_of_birth || ""
  );
  const [nationality, setNationality] = useState(
    initialEntry?.nationality || ""
  );
  const [designation, setDesignation] = useState(
    initialEntry?.designation || ""
  );
  const [passportNumbers, setPassportNumbers] = useState(
    initialEntry?.passport_numbers || ""
  );
  const [nationalIdNumbers, setNationalIdNumbers] = useState(
    initialEntry?.national_id_numbers || ""
  );
  const [addresses, setAddresses] = useState(initialEntry?.addresses || "");
  const [listedOn, setListedOn] = useState(initialEntry?.listed_on || "");
  const [otherInformation, setOtherInformation] = useState(
    initialEntry?.other_information || ""
  );

  const [existingImageUrl, setExistingImageUrl] = useState(
    initialEntry?.profile_pic || ""
  );
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const clearImage = () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview("");
    setExistingImageUrl("");
  };

  const [dupCheck, setDupCheck] = useState({
    loading: false,
    referenceExists: false,
    referenceEntry: null,
    similarEntries: [],
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [refCharWarning, setRefCharWarning] = useState(false);

  // Live duplicate check (create mode only)
  useEffect(() => {
    if (isEdit) return;
    const ref = referenceNumber.trim();
    const name = primaryName.trim();
    if (!ref && name.length < 2) {
      setDupCheck({
        loading: false,
        referenceExists: false,
        referenceEntry: null,
        similarEntries: [],
      });
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setDupCheck((prev) => ({ ...prev, loading: true }));
      try {
        const res = await axios.get(
          "/api/method/moneygram.moneygram.api.sanction_list.check_sanction_duplicate",
          {
            params: {
              reference_number: ref,
              primary_name: name,
            },
          }
        );
        const msg = res?.data?.message;
        if (!cancelled && msg?.status === "success") {
          const currentRef = (initialEntry?.reference_number || "").toLowerCase();
          const filteredSimilar = (msg.similar_entries || []).filter(
            (item) => (item.reference_number || "").toLowerCase() !== currentRef
          );
          setDupCheck({
            loading: false,
            referenceExists: isEdit ? false : Boolean(msg.reference_exists),
            referenceEntry: isEdit ? null : msg.reference_entry || null,
            similarEntries: filteredSimilar,
          });
        }
      } catch {
        if (!cancelled) {
          setDupCheck((prev) => ({ ...prev, loading: false }));
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [referenceNumber, primaryName, isEdit, initialEntry?.reference_number]);

  const handleAliasKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const val = aliasInput.trim();
      if (val && !aliases.some((a) => a.toLowerCase() === val.toLowerCase())) {
        setAliases((prev) => [...prev, val]);
      }
      setAliasInput("");
    }
  };

  const removeAlias = (idx) => {
    setAliases((prev) => prev.filter((_, i) => i !== idx));
  };

  const trimmedRef = referenceNumber.trim();
  const hasRef = trimmedRef.length > 0 && REF_ALLOWED_REGEX.test(trimmedRef);
  const hasType = entryType === "Individual" || entryType === "Entity";
  const hasName = primaryName.trim().length > 0;
  const missingCount = [!hasRef, !hasType, !hasName].filter(Boolean).length;
  const canSave = missingCount === 0 && !dupCheck.referenceExists && !submitting;

  const handleReferenceChange = (e) => {
    if (isEdit) return;
    const raw = e.target.value;
    const sanitized = raw.replace(/[^A-Za-z0-9._-]/g, "");
    setRefCharWarning(sanitized !== raw);
    setReferenceNumber(sanitized);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSave) return;

    setSubmitting(true);
    setError("");

    const pendingAlias = aliasInput.trim();
    const finalAliases =
      pendingAlias &&
        !aliases.some((a) => a.toLowerCase() === pendingAlias.toLowerCase())
        ? [...aliases, pendingAlias]
        : aliases;

    try {
      const endpoint = isEdit
        ? "/api/method/moneygram.moneygram.api.sanction_list.update_sanction_entry"
        : "/api/method/moneygram.moneygram.api.sanction_list.create_sanction_entry";

      const payload = {
        reference_number: trimmedRef,
        entry_type: entryType,
        primary_name: primaryName.trim(),
        original_script_name: originalScriptName.trim(),
        aliases: finalAliases,
        is_active: isActive ? 1 : 0,
        date_of_birth: dateOfBirth.trim(),
        place_of_birth: placeOfBirth.trim(),
        nationality: nationality.trim(),
        designation: designation.trim(),
        passport_numbers: passportNumbers.trim(),
        national_id_numbers: nationalIdNumbers.trim(),
        addresses: addresses.trim(),
        listed_on: listedOn.trim(),
        other_information: otherInformation.trim(),
      };

      if (isEdit && !imageFile) {
        payload.profile_pic = existingImageUrl || "";
      }

      const res = await axios.post(endpoint, { data: payload });

      const msg = res?.data?.message;
      if (msg?.status === "success") {
        if (imageFile && (msg.name || trimmedRef)) {
          const formData = new FormData();
          formData.append("file", imageFile);
          formData.append("docname", msg.name || trimmedRef);
          await axios.post(
            "/api/method/moneygram.moneygram.api.sanction_list.upload_sanction_image",
            formData,
            { headers: { "Content-Type": "multipart/form-data" } }
          );
        }
        onSuccess?.();
      } else {
        setError(msg?.message || "Failed to save sanction list entry.");
      }
    } catch (err) {
      let errMsg =
        err?.response?.data?.message ||
        err?.message ||
        "Error saving sanction list entry.";
      if (err?.response?.data?._server_messages) {
        try {
          const parsed = JSON.parse(err.response.data._server_messages);
          const first = JSON.parse(parsed[0]);
          if (first?.message) errMsg = first.message;
        } catch {
          // keep fallback message
        }
      }
      setError(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const displayedPhoto = imagePreview || existingImageUrl;

  return (
    <div>
      {/* Breadcrumb & Title */}
      <div className="mb-2 text-[14px]">
        <button
          type="button"
          onClick={onCancel}
          className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-[#9E0C24] hover:underline"
        >
          Sanction list
        </button>{" "}
        <span className="text-[#5B6270]">
          / {isEdit ? initialEntry.reference_number : "New entry"}
        </span>
      </div>
      <h1 className="m-0 mb-6 text-[28px] font-bold leading-[36px] text-[#14171F]">
        {isEdit ? initialEntry.primary_name || initialEntry.reference_number : "Add sanction entry"}
      </h1>

      {error && (
        <div className="mb-5 rounded-[12px] border border-[#F3C6CE] bg-[#FDF1F3] px-4 py-3 text-[14px] font-medium text-[#9E0C24]">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_360px]"
      >
        {/* Main Form Card */}
        <div className="overflow-hidden rounded-[16px] border border-[#E3E6EB] bg-white">
          {/* Section 1: Basic details */}
          <div className="border-b border-[#E3E6EB] p-7">
            <h2 className="m-0 mb-5 flex items-center gap-3 text-[18px] font-bold leading-[24px] text-[#14171F]">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[#14171F] text-[13px] font-bold text-white">
                1
              </span>
              Basic details
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                  UN permanent reference number{" "}
                  <b className="text-[#C8102E]">*</b>
                </span>
                <input
                  type="text"
                  value={referenceNumber}
                  onChange={handleReferenceChange}
                  disabled={isEdit}
                  placeholder="e.g. QDi.123"
                  className={`h-12 w-full rounded-[10px] border px-3.5 text-[15px] font-medium text-[#14171F] placeholder:font-normal placeholder:text-[#5B6270] focus:outline-none ${isEdit
                    ? "cursor-not-allowed border-[#E3E6EB] bg-[#FAFAFB] text-[#4A5160]"
                    : dupCheck.referenceExists || refCharWarning
                      ? "border-[#C8102E] bg-white focus:border-[#C8102E]"
                      : "border-[#BFC5CE] bg-white focus:border-[#14171F]"
                    }`}
                />
                {refCharWarning ? (
                  <div className="mt-1.5 text-[13px] font-medium text-[#9E0C24]">
                    Special characters and spaces are not allowed. Use only
                    letters, numbers, dots (.), hyphens (-), or underscores (_).
                  </div>
                ) : (
                  <div className="mt-1.5 text-[13px] text-[#5B6270]">
                    {isEdit
                      ? "Record ID cannot be changed after creation."
                      : "Must be unique. Used as the record ID (letters, numbers, ., -, _)."}
                  </div>
                )}
              </label>

              <div>
                <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                  Entry type <b className="text-[#C8102E]">*</b>
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {["Individual", "Entity"].map((typeOpt) => {
                    const selected = entryType === typeOpt;
                    return (
                      <button
                        key={typeOpt}
                        type="button"
                        onClick={() => setEntryType(typeOpt)}
                        className={`h-12 rounded-[10px] border-[1.5px] px-3.5 text-left text-[15px] font-semibold transition-colors ${selected
                          ? "border-[#C8102E] bg-[#FDF1F3] text-[#9E0C24]"
                          : "border-[#CDD2DA] bg-white text-[#2C323D] hover:bg-[#FAFAFB]"
                          }`}
                      >
                        {typeOpt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block">
                  <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                    Primary name <b className="text-[#C8102E]">*</b>
                  </span>
                  <input
                    type="text"
                    value={primaryName}
                    onChange={(e) => setPrimaryName(e.target.value)}
                    placeholder="Name as published on the list"
                    className="h-12 w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 text-[15px] font-medium text-[#14171F] placeholder:font-normal placeholder:text-[#5B6270] focus:border-[#14171F] focus:outline-none"
                  />
                  <div className="mt-1.5 text-[13px] text-[#5B6270]">
                    The search name is created automatically from this.
                  </div>
                </label>
              </div>

              <div className="sm:col-span-2">
                <label className="block">
                  <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                    Name in original script{" "}
                    <i className="font-normal not-italic text-[#5B6270]">
                      (optional)
                    </i>
                  </span>
                  <input
                    type="text"
                    value={originalScriptName}
                    onChange={(e) => setOriginalScriptName(e.target.value)}
                    className="h-12 w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 text-[15px] font-medium text-[#14171F] focus:border-[#14171F] focus:outline-none"
                  />
                </label>
              </div>

              <div className="sm:col-span-2">
                <label className="block">
                  <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                    Aliases{" "}
                    <i className="font-normal not-italic text-[#5B6270]">
                      (optional)
                    </i>
                  </span>
                  {aliases.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-2">
                      {aliases.map((alias, idx) => (
                        <button
                          key={`${alias}-${idx}`}
                          type="button"
                          onClick={() => removeAlias(idx)}
                          aria-label={`Remove alias ${alias}`}
                          className="inline-flex h-8 items-center gap-2 rounded-full border-0 bg-[#EEF0F3] px-3 text-[13px] font-semibold text-[#2C323D] hover:bg-[#E3E6EB]"
                        >
                          {alias} <span aria-hidden="true">×</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <input
                    type="text"
                    value={aliasInput}
                    onChange={(e) => setAliasInput(e.target.value)}
                    onKeyDown={handleAliasKeyDown}
                    placeholder="Type an alias and press Enter"
                    className="h-12 w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 text-[15px] font-medium text-[#14171F] placeholder:font-normal placeholder:text-[#5B6270] focus:border-[#14171F] focus:outline-none"
                  />
                  <div className="mt-1.5 text-[13px] text-[#5B6270]">
                    Add every known spelling or alias, one at a time.
                  </div>
                </label>
              </div>

              <div className="flex items-center gap-3 rounded-[12px] border border-[#E3E6EB] p-3.5 sm:col-span-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={isActive}
                  onClick={() => setIsActive((v) => !v)}
                  className={`relative h-[26px] w-[44px] flex-none cursor-pointer rounded-full border-0 transition-colors ${isActive ? "bg-[#0B7A44]" : "bg-[#BFC5CE]"
                    }`}
                >
                  <span
                    className={`absolute top-[3px] h-5 w-5 rounded-full bg-white transition-all ${isActive ? "right-[3px]" : "left-[3px]"
                      }`}
                  />
                </button>
                <span className="text-[14px] leading-5">
                  <strong className="text-[#14171F]">Active</strong>
                  <br />
                  <span className="text-[#5B6270]">
                    Only active entries are used for screening.
                  </span>
                </span>
              </div>
            </div>
          </div>

          {/* Section 2: Identity details */}
          <div className="border-b border-[#E3E6EB] p-7">
            <h2 className="m-0 mb-5 flex items-center gap-3 text-[18px] font-bold leading-[24px] text-[#14171F]">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[#14171F] text-[13px] font-bold text-white">
                2
              </span>
              Identity details
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                  Date of birth{" "}
                  <i className="font-normal not-italic text-[#5B6270]">
                    (optional)
                  </i>
                </span>
                <textarea
                  rows={2}
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 py-3 text-[15px] leading-[22px] text-[#14171F] focus:border-[#14171F] focus:outline-none"
                />
                <div className="mt-1.5 text-[13px] text-[#5B6270]">
                  Exact date, year only or approximate. One per line.
                </div>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                  Place of birth{" "}
                  <i className="font-normal not-italic text-[#5B6270]">
                    (optional)
                  </i>
                </span>
                <textarea
                  rows={2}
                  value={placeOfBirth}
                  onChange={(e) => setPlaceOfBirth(e.target.value)}
                  className="w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 py-3 text-[15px] leading-[22px] text-[#14171F] focus:border-[#14171F] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                  Nationality{" "}
                  <i className="font-normal not-italic text-[#5B6270]">
                    (optional)
                  </i>
                </span>
                <textarea
                  rows={2}
                  value={nationality}
                  onChange={(e) => setNationality(e.target.value)}
                  className="w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 py-3 text-[15px] leading-[22px] text-[#14171F] focus:border-[#14171F] focus:outline-none"
                />
                <div className="mt-1.5 text-[13px] text-[#5B6270]">
                  One per line if more than one.
                </div>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                  Designation{" "}
                  <i className="font-normal not-italic text-[#5B6270]">
                    (optional)
                  </i>
                </span>
                <textarea
                  rows={2}
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 py-3 text-[15px] leading-[22px] text-[#14171F] focus:border-[#14171F] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                  Passport numbers{" "}
                  <i className="font-normal not-italic text-[#5B6270]">
                    (optional)
                  </i>
                </span>
                <textarea
                  rows={3}
                  value={passportNumbers}
                  onChange={(e) => setPassportNumbers(e.target.value)}
                  className="w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 py-3 text-[15px] leading-[22px] text-[#14171F] focus:border-[#14171F] focus:outline-none"
                />
                <div className="mt-1.5 text-[13px] text-[#5B6270]">
                  One per line.
                </div>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                  National ID numbers{" "}
                  <i className="font-normal not-italic text-[#5B6270]">
                    (optional)
                  </i>
                </span>
                <textarea
                  rows={3}
                  value={nationalIdNumbers}
                  onChange={(e) => setNationalIdNumbers(e.target.value)}
                  className="w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 py-3 text-[15px] leading-[22px] text-[#14171F] focus:border-[#14171F] focus:outline-none"
                />
                <div className="mt-1.5 text-[13px] text-[#5B6270]">
                  One per line.
                </div>
              </label>

              <div className="sm:col-span-2">
                <label className="block">
                  <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                    Addresses{" "}
                    <i className="font-normal not-italic text-[#5B6270]">
                      (optional)
                    </i>
                  </span>
                  <textarea
                    rows={3}
                    value={addresses}
                    onChange={(e) => setAddresses(e.target.value)}
                    className="w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 py-3 text-[15px] leading-[22px] text-[#14171F] focus:border-[#14171F] focus:outline-none"
                  />
                </label>
              </div>

              <div className="sm:col-span-2">
                <label className="block">
                  <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                    Listed or amended on{" "}
                    <i className="font-normal not-italic text-[#5B6270]">
                      (optional)
                    </i>
                  </span>
                  <input
                    type="text"
                    value={listedOn}
                    onChange={(e) => setListedOn(e.target.value)}
                    placeholder="e.g. 2026-11-20"
                    className="h-12 w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 text-[15px] font-medium text-[#14171F] placeholder:font-normal placeholder:text-[#5B6270] focus:border-[#14171F] focus:outline-none"
                  />
                  <div className="mt-1.5 text-[13px] text-[#5B6270]">
                    Enter as published. Several dates are allowed.
                  </div>
                </label>
              </div>
            </div>
          </div>

          {/* Section 3: Additional information */}
          <div className="border-b border-[#E3E6EB] p-7">
            <h2 className="m-0 mb-5 flex items-center gap-3 text-[18px] font-bold leading-[24px] text-[#14171F]">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[#14171F] text-[13px] font-bold text-white">
                3
              </span>
              Additional information
            </h2>
            <label className="block">
              <span className="mb-1.5 block text-[14px] font-semibold text-[#14171F]">
                Other information{" "}
                <i className="font-normal not-italic text-[#5B6270]">
                  (optional)
                </i>
              </span>
              <textarea
                rows={4}
                value={otherInformation}
                onChange={(e) => setOtherInformation(e.target.value)}
                placeholder="Anything else published about this entry"
                className="w-full rounded-[10px] border border-[#BFC5CE] bg-white px-3.5 py-3 text-[15px] leading-[22px] text-[#14171F] placeholder:font-normal placeholder:text-[#5B6270] focus:border-[#14171F] focus:outline-none"
              />
            </label>
          </div>

          {/* Section 4: Source and audit */}
          <div className="p-7">
            <h2 className="m-0 mb-3 text-[18px] font-bold leading-[24px] text-[#14171F]">
              Source and audit
            </h2>
            <div className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[#E3E6EB] bg-[#FAFAFB] p-3.5 text-[14px]">
              <span>
                <strong>Source:</strong>{" "}
                {isEdit
                  ? initialEntry.source_name || "Unknown"
                  : "Manual entry"}
              </span>
              {isEdit && initialEntry.last_imported_at && (
                <span className="text-[#5B6270]">
                  · Imported: {initialEntry.last_imported_at}
                </span>
              )}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex justify-end gap-3 border-t border-[#E3E6EB] bg-[#FAFAFB] px-7 py-5">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex h-12 cursor-pointer items-center rounded-[12px] border border-[#BFC5CE] bg-white px-6 text-[15px] font-semibold text-[#14171F] hover:bg-[#F4F5F7]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSave}
              aria-disabled={!canSave}
              className={`inline-flex h-12 items-center rounded-[12px] border-0 px-6 text-[15px] font-semibold transition-colors ${canSave
                ? "cursor-pointer bg-[#C8102E] text-white hover:bg-[#A60D25]"
                : "cursor-not-allowed bg-[#E3E6EB] text-[#4A5160]"
                }`}
            >
              {submitting
                ? "Saving..."
                : isEdit
                  ? "Save changes"
                  : "Save entry"}
            </button>
          </div>
        </div>

        {/* Sticky Sidebar */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-6">
          {/* Profile picture card */}
          <div className="rounded-[16px] border border-[#E3E6EB] bg-white p-6">
            <h2 className="m-0 mb-3 text-[18px] font-bold leading-[24px] text-[#14171F]">
              Profile picture
            </h2>
            {isEdit ? (
              displayedPhoto ? (
                <img
                  src={displayedPhoto}
                  alt={primaryName || referenceNumber}
                  className="h-48 w-full rounded-[12px] border border-[#E3E6EB] object-cover"
                />
              ) : (
                <div className="grid h-36 w-full place-items-center rounded-[12px] border border-dashed border-[#BFC5CE] bg-[#FAFAFB] text-[13px] text-[#5B6270]">
                  No profile picture
                </div>
              )
            ) : (
              <>
                <div className="flex flex-col items-center gap-3 rounded-[12px] border border-[#E3E6EB] bg-[#FAFAFB] p-4">
                  {displayedPhoto ? (
                    <img
                      src={displayedPhoto}
                      alt="Profile preview"
                      className="h-36 w-full rounded-[10px] border border-[#E3E6EB] object-cover"
                    />
                  ) : (
                    <div className="grid h-32 w-full place-items-center rounded-[10px] border border-dashed border-[#BFC5CE] bg-white text-[13px] text-[#5B6270]">
                      No photo selected
                    </div>
                  )}
                  <div className="flex w-full flex-wrap items-center justify-center gap-2">
                    <label className="inline-flex h-10 cursor-pointer items-center rounded-[10px] border border-[#BFC5CE] bg-white px-4 text-[14px] font-semibold text-[#14171F] hover:bg-[#F4F5F7]">
                      {displayedPhoto ? "Change image" : "Upload image"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleImageChange}
                        className="hidden"
                      />
                    </label>
                    {displayedPhoto && (
                      <button
                        type="button"
                        onClick={clearImage}
                        className="inline-flex h-10 cursor-pointer items-center rounded-[10px] border border-[#BFC5CE] bg-white px-3 text-[13px] font-semibold text-[#9E0C24] hover:bg-[#FDF1F3]"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {imageFile && (
                    <div className="w-full truncate text-center text-[12px] text-[#5B6270]">
                      {imageFile.name}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {!isEdit && (
            <>
              {/* Ready to save */}
              {/* Ready to save */}
              <div className="rounded-[16px] border border-[#E3E6EB] bg-white p-6">
                <h2 className="m-0 mb-3 text-[20px] font-bold leading-[28px] text-[#14171F]">
                  Ready to save
                </h2>
                <div className="flex flex-col gap-2 text-[14px]">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`h-[18px] w-[18px] flex-none rounded-full ${hasRef && !dupCheck.referenceExists
                        ? "bg-[#0B7A44]"
                        : "border-2 border-[#BFC5CE]"
                        }`}
                    />
                    <span>Reference number</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`h-[18px] w-[18px] flex-none rounded-full ${hasType ? "bg-[#0B7A44]" : "border-2 border-[#BFC5CE]"
                        }`}
                    />
                    <span>Entry type</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`h-[18px] w-[18px] flex-none rounded-full ${hasName ? "bg-[#0B7A44]" : "border-2 border-[#BFC5CE]"
                        }`}
                    />
                    <span>Primary name</span>
                  </div>
                </div>
                <div className="mt-3 text-[13px] text-[#5B6270]">
                  {dupCheck.referenceExists
                    ? "Reference number already exists and must be unique."
                    : missingCount === 0
                      ? "All required fields complete. Ready to save."
                      : `Fill the ${missingCount} missing required ${missingCount === 1 ? "field" : "fields"
                      } to save.`}
                </div>
              </div>

              {/* Duplicate check */}
              <div className="rounded-[16px] border border-[#E3E6EB] bg-white p-6">
                <h2 className="m-0 mb-3 text-[18px] font-bold leading-[24px] text-[#14171F]">
                  Duplicate check
                </h2>

                {dupCheck.referenceExists && dupCheck.referenceEntry && (
                  <div className="mb-3 rounded-[10px] bg-[#FDF1F3] px-3.5 py-3 text-[14px] leading-5 text-[#9E0C24]">
                    <strong>Reference number already exists</strong>
                    <br />
                    {dupCheck.referenceEntry.primary_name} ·{" "}
                    {dupCheck.referenceEntry.reference_number} ·{" "}
                    {dupCheck.referenceEntry.is_active ? "Active" : "Inactive"}
                  </div>
                )}

                {dupCheck.similarEntries.length > 0 ? (
                  <div className="rounded-[10px] bg-[#FFF3D6] px-3.5 py-3 text-[14px] leading-5 text-[#7A4B00]">
                    <strong>
                      {dupCheck.similarEntries.length} similar{" "}
                      {dupCheck.similarEntries.length === 1 ? "name" : "names"}{" "}
                      found
                    </strong>
                    <div className="mt-1.5 space-y-2">
                      {dupCheck.similarEntries.map((item) => (
                        <div key={item.name}>
                          <div>
                            {item.primary_name} · {item.reference_number} ·{" "}
                            {item.is_active ? "Active" : "Inactive"}
                          </div>
                          {onViewEntry && (
                            <button
                              type="button"
                              onClick={() => onViewEntry(item)}
                              className="cursor-pointer border-0 bg-transparent p-0 text-[13px] font-semibold text-[#7A4B00] underline"
                            >
                              View entry
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-[10px] bg-[#F4F5F7] px-3.5 py-3 text-[13px] text-[#4A5160]">
                    {dupCheck.loading
                      ? "Checking names and aliases..."
                      : "No similar names found yet."}
                  </div>
                )}

                <div className="mt-3 text-[13px] text-[#5B6270]">
                  Checked against names and aliases as you type. A matching
                  reference number blocks saving.
                </div>
              </div>
            </>
          )}
        </aside>
      </form>
    </div>
  );
};

export default SanctionEntryForm;
