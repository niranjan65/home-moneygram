import React, { useRef, useState, useEffect } from 'react';
import axios from 'axios';
import { SanctionMatchModal } from '../sanctions/SanctionMatchModal';
import { createPortal } from 'react-dom';
import DocumentUploadTable from './DocumentUploadTable';
import { useForm, FormProvider } from 'react-hook-form';
import { UserPlus, ArrowRight, AlertCircle, CheckCircle2, User, ArrowLeftRight, Banknote, ShieldCheck, FileText, ShieldAlert, MessageSquare, ChevronDown, BanIcon } from 'lucide-react';
import { useUser } from '../../context/UserContext';
import { useSettings } from '../../context/SettingsContext';

import { useBaseCurrency, useDenomination } from '../../hooks/useDenomination';
import { useERPFileUpload } from '../../hooks/useERPFileUpload';
import { useExchangeCalculation } from '../../features/exchange/hooks/useExchangeCalculation';
import { validateStockAvailability, validateWarehouseCashAccount } from '../../hooks/useStockValidation';
import { useAppConfiguration } from '../../hooks/useAppConfiguration';

import { GovernmentIdSection } from './GovernmentIdSection';
import { PersonalInfoSection } from './PersonalInfoSection';
import { ExchangeSection } from './ExchangeSection';
import { DenominationSection } from '../../features/exchange/components/sections/DenominationSection';
import { SectionCard, getIdExpiryStatus, FieldLabel, ErrorMsg, fieldCls, selectCls } from './FormUtilities';
import { RbfComplianceSection } from './RbfComplianceSection';
import { fetchCustomerLastTransaction, extractExchangePrefill } from '../../features/exchange/api/lastTransaction';
import { isExchangeTinRequired, validateCustomerChecklistInfo } from '../../utils/customerInfoChecklist';
import { sanitizeDigitsOnly } from '../../utils/sanitizeInput';
import { validatePhoneNumber } from '../../utils/phoneValidation';

export const ReceiverForm = ({
  initialData,
  sendAmount: externalSendAmount,
  onContinue,
  onClear,
  onSummaryChange,
  ratesData,
  onCustomerChange,
  onProgressChange,
}) => {
  const methods = useForm({
    defaultValues: {
      documents: initialData?.documents,
      country: initialData?.country || '',
      firstName: initialData?.firstName || '',
      middleName: initialData?.middleName || '',
      lastName: initialData?.lastName || '',
      customer_id: initialData?.customer_id || '',
      email: initialData?.email || '',
      city: initialData?.city || '',
      idType: initialData?.idType || 'PASSPORT',
      idNumber: initialData?.idNumber || '',
      docFile: initialData?.docFile || null,
      travelDate: initialData?.travelDate || '',
      destination: initialData?.destination || '',
      airwaysName: initialData?.airwaysName || '',
      flightNumber: initialData?.flightNumber || '',
      ticket: initialData?.ticket || null,
      phone_number: initialData?.phone_number || initialData?.phoneNumber || '',
      pastReceiver: initialData?.pastReceiver || 'New Receiver',
      exchangeType: initialData?.exchangeType || 'BUY',
      government_id: initialData?.government_id || '',
      idName: initialData?.idName || '',
      dateOfBirth: initialData?.dateOfBirth || '',
      idIssueCountry: initialData?.idIssueCountry || '',
      idIssueState: initialData?.idIssueState || '',
      occupation: initialData?.occupation || '',
      secondLastName: initialData?.secondLastName || '',
      tinNumber: initialData?.tinNumber || '',
      oet_code: initialData?.oet_code || '',
      risk_level: initialData?.risk_level || '',
      purposeOfTransaction: initialData?.purposeOfTransaction || '',
      remarks: initialData?.remarks || '',
      sanction_list_id: initialData?.sanction_list_id || '',
      sanction_remarks: initialData?.sanction_remarks || '',
      address: initialData?.address || '',
      address_line_2: initialData?.address_line_2 || '',
      state: initialData?.state || '',
      postal_code: initialData?.postal_code || '',
      id_issue_date: initialData?.id_issue_date || null,
      id_expiry_date: initialData?.id_expiry_date || null,
      rbf_purpose: initialData?.rbf_purpose || '',
      rbf_documents: initialData?.rbf_documents || [],
      nationality: initialData?.nationality || '',
      residency_status: initialData?.residency_status || '',
      source_of_funds: initialData?.source_of_funds || '',
      passport_endorsed: initialData?.passport_endorsed || false,
      tf_form_reference: initialData?.tf_form_reference || '',
    },
  });

  const { handleSubmit, setFocus } = methods;
  const { uploadFile, loading: uploadLoading } = useERPFileUpload();
  const [stockError, setStockError] = useState('');
  const [stockLoading, setStockLoading] = useState(false);
  const [cashAccountError, setCashAccountError] = useState('');
  const [phoneCountry, setPhoneCountry] = useState('FJ');
  const [phoneInputHasInvalidText, setPhoneInputHasInvalidText] = useState(false);
  const handlePhoneValidationChange = React.useCallback((nextValidation) => {
    setPhoneInputHasInvalidText(Boolean(nextValidation?.hasValue && !nextValidation?.isValid));
  }, []);
  const stockErrorRef = useRef(null);

  const loginUser = useUser();
  const { selectedWarehouse } = useSettings();
  const { potOptions, loading: potLoading, error: potError } = useAppConfiguration();


  const {
    availableCurrencies,
    loading: ratesLoading,
    error: rateError,
    rateDate,
    noDataForToday,
    showUploadModal,
    setShowUploadModal,
  } = ratesData || {};

  const exchangeType = methods.watch('exchangeType');

  useEffect(() => {
    if (initialData?.exchangeType && initialData.exchangeType !== methods.getValues('exchangeType')) {
      methods.setValue('exchangeType', initialData.exchangeType, { shouldValidate: true, shouldDirty: true });
    }
  }, [initialData?.exchangeType, methods]);
  const tableDocuments = methods.watch('documents');
  const selectedId = methods.watch('government_id');
  const idDocument = methods.watch('docFile');
  const ticketDocument = methods.watch('ticket');
  const documentRows = Array.isArray(tableDocuments) ? tableDocuments : [
    ...(idDocument ? [{
      document_category: 'Proof of Identity',
      document_type: selectedId || 'Government ID',
      issue_date: methods.watch('id_issue_date') || '',
      expiry_date: methods.watch('id_expiry_date') || '',
      attachment: idDocument,
      file_name: typeof idDocument === 'string' ? idDocument.split('/').pop() : idDocument?.name || 'document.pdf',
      notes: '',
      isAutoFilled: true,
    }] : []),
    ...(ticketDocument ? [{
      document_category: 'Travel & Supporting',
      document_type: 'Ticket',
      issue_date: '',
      expiry_date: '',
      attachment: ticketDocument,
      file_name: typeof ticketDocument === 'string' ? ticketDocument.split('/').pop() : ticketDocument?.name || 'ticket.pdf',
      notes: '',
      isAutoFilled: true,
    }] : []),
  ];
  const changeDocuments = rows => {
    const nextRows = Array.isArray(rows) ? rows : [];
    methods.setValue('documents', nextRows, { shouldDirty: true });
    for (const [field, type] of [
      ['docFile', selectedId || 'Government ID'],
      ['ticket', 'Ticket'],
    ]) {
      methods.setValue(field, (nextRows.find(row => row.document_type === type)?.attachment || (field === 'docFile' ? nextRows.find(row => row.attachment)?.attachment : null)) || null, { shouldValidate: true, shouldDirty: true });
    }
    const primaryIdDoc = nextRows.find(r => r.document_type === selectedId) || nextRows[0];
    if (primaryIdDoc) {
      if (primaryIdDoc.issue_date) methods.setValue('id_issue_date', primaryIdDoc.issue_date, { shouldDirty: true });
      if (primaryIdDoc.expiry_date) methods.setValue('id_expiry_date', primaryIdDoc.expiry_date, { shouldDirty: true });
      if (primaryIdDoc.document_type) methods.setValue('government_id', primaryIdDoc.document_type, { shouldDirty: true });
      if (primaryIdDoc.document_number) methods.setValue('idNumber', primaryIdDoc.document_number, { shouldDirty: true });
    } else {
      methods.setValue('docFile', null, { shouldValidate: true, shouldDirty: true });
      methods.setValue('ticket', null, { shouldValidate: true, shouldDirty: true });
      methods.setValue('id_issue_date', '', { shouldDirty: true });
      methods.setValue('id_expiry_date', '', { shouldDirty: true });
      methods.setValue('idNumber', '', { shouldDirty: true });
      methods.setValue('id_number', '', { shouldDirty: true });
    }
    methods.clearErrors('documents');
  };


  const {
    toCurrency,
    setToCurrency,
    manualRate,
    useManualRate,
    setManualRate,
    sendAmount,
    setSendAmount,
    sendAmountError,
    setSendAmountError,
    effectiveRate,
    exchangePreview,
    fjdSendAmount,
  } = useExchangeCalculation({
    availableCurrencies,
    externalSendAmount,
    noDataForToday,
    onSummaryChange,
    exchangeType,
    initialCurrencyCode: initialData?.foreignCurrency || initialData?.currency || '',
    initialManualRate: initialData?.manualRate ?? '',
    initialUseManualRate: initialData?.useManualRate ?? false,
  });

  const { data: baseCurrencyInfo } = useBaseCurrency();
  const selectedDenomCountry = toCurrency?.country ?? null;
  const { data: foreignCurrencyInfo, loading: denomLoading, error: denomLoadError } = useDenomination(selectedDenomCountry);

  // In BUY FOREX: Currency In = Forex, Currency Out = FJD
  // In SELL FOREX: Currency In = FJD, Currency Out = Forex
  const senderInfo = exchangeType === 'BUY' ? foreignCurrencyInfo : baseCurrencyInfo;
  const receiverInfo = exchangeType === 'BUY' ? baseCurrencyInfo : foreignCurrencyInfo;
  const rbfFjdAmount = Number(
    exchangeType === 'BUY' ? exchangePreview?.rawAmount || 0 : (exchangePreview?.rawAmount || 0)
  );
  // const rbfFjdAmount = Number(exchangeType === 'BUY' ? fjdSendAmount || 0 : exchangePreview?.rawAmount || 0)

  // ── Shared stock check (called on blur + on submit) ────────────────────────────
  const runStockCheck = async (si = senderInfo, ri = receiverInfo) => {


    // Stock check only applies when selling (customer brings foreign currency)


    const warehouseName = selectedWarehouse?.warehouse;


    const getSelectedItems = (info, rows) => {
      if (!info || !rows) return [];
      return rows.filter(r => r.count > 0).map(r => {
        const nIdx = info.notes?.indexOf(r.denom) ?? -1;
        if (nIdx !== -1 && info.notes_name?.[nIdx]) return { item_code: info.notes_name[nIdx], requested_qty: r.count };
        const cIdx = info.coins?.indexOf(r.denom) ?? -1;
        if (cIdx !== -1 && info.coins_name?.[cIdx]) return { item_code: info.coins_name[cIdx], requested_qty: r.count };
        return null;
      }).filter(Boolean);
    };

    // Stock check validates the currency being disbursed to the customer (receiverInfo)
    const selectedItems = getSelectedItems(ri, receiverDenomRowsRef.current);
    if (!warehouseName || selectedItems.length === 0) return true; // nothing to check
    setStockLoading(true);
    try {
      const { outOfStock } = await validateStockAvailability(selectedItems, warehouseName, loginUser);
      if (outOfStock.length > 0) {
        setStockError(
          `Sufficient stock for ${ri?.currency} not available at ${warehouseName} for the denominations you've entered. (Check: ${outOfStock.join(', ')}) Please adjust the counts or contact admin.`
        );
        setTimeout(() => stockErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
        return false;
      }
      setStockError('');
      return true;
    } catch (err) {
      console.error('[Stock Check]', err);
      setStockError('');
      return true; // non-blocking on API error
    } finally {
      setStockLoading(false);
    }



  };

  // Clear stock error when currency changes — old error no longer applies
  React.useEffect(() => {
    setStockError('');
    setCashAccountError('');
  }, [toCurrency?.code, selectedWarehouse?.warehouse]);

  const [senderAvailability, setSenderAvailability] = useState({});
  const [receiverAvailability, setReceiverAvailability] = useState({});

  useEffect(() => {
    const warehouseName = selectedWarehouse?.warehouse;
    if (!warehouseName) {
      setSenderAvailability({});
      setReceiverAvailability({});
      return;
    }

    const senderItems = [
      ...(senderInfo?.notes_name || []).map(code => ({ item_code: code, requested_qty: 0 })),
      ...(senderInfo?.coins_name || []).map(code => ({ item_code: code, requested_qty: 0 })),
    ].filter(i => Boolean(i.item_code));

    const receiverItems = [
      ...(receiverInfo?.notes_name || []).map(code => ({ item_code: code, requested_qty: 0 })),
      ...(receiverInfo?.coins_name || []).map(code => ({ item_code: code, requested_qty: 0 })),
    ].filter(i => Boolean(i.item_code));

    const allItems = [...senderItems, ...receiverItems];
    if (allItems.length === 0) {
      setSenderAvailability({});
      setReceiverAvailability({});
      return;
    }

    let active = true;
    validateStockAvailability(allItems, warehouseName, loginUser)
      .then(res => {
        if (!active || !res?.qtyMap) return;

        if (senderInfo) {
          const sAvail = {};
          (senderInfo.notes || []).forEach((denom, i) => {
            const code = senderInfo.notes_name?.[i];
            if (code) {
              sAvail[String(Number(denom))] = Math.max(0, Number(res.qtyMap[code] ?? 0));
            }
          });
          (senderInfo.coins || []).forEach((denom, i) => {
            const code = senderInfo.coins_name?.[i];
            if (code) {
              sAvail[String(Number(denom))] = Math.max(0, Number(res.qtyMap[code] ?? 0));
            }
          });
          setSenderAvailability(sAvail);
        } else {
          setSenderAvailability({});
        }

        if (receiverInfo) {
          const rAvail = {};
          (receiverInfo.notes || []).forEach((denom, i) => {
            const code = receiverInfo.notes_name?.[i];
            if (code) {
              rAvail[String(Number(denom))] = Math.max(0, Number(res.qtyMap[code] ?? 0));
            }
          });
          (receiverInfo.coins || []).forEach((denom, i) => {
            const code = receiverInfo.coins_name?.[i];
            if (code) {
              rAvail[String(Number(denom))] = Math.max(0, Number(res.qtyMap[code] ?? 0));
            }
          });
          setReceiverAvailability(rAvail);
        } else {
          setReceiverAvailability({});
        }
      })
      .catch(err => {
        console.error('[Stock Availability Fetch Error]', err);
        if (active) {
          setSenderAvailability({});
          setReceiverAvailability({});
        }
      });

    return () => { active = false; };
  }, [
    selectedWarehouse?.warehouse,
    senderInfo?.currency,
    senderInfo?.notes_name?.join(','),
    senderInfo?.coins_name?.join(','),
    receiverInfo?.currency,
    receiverInfo?.notes_name?.join(','),
    receiverInfo?.coins_name?.join(','),
    loginUser,
  ]);

  const senderDenomRowsRef = useRef([]);
  const receiverDenomRowsRef = useRef([]);
  // { total, target } for each panel — updated on every row change
  const senderDenomStatusRef = useRef({ total: 0, target: 0 });
  const receiverDenomStatusRef = useRef({ total: 0, target: 0 });
  const [denomBalanceError, setDenomBalanceError] = useState('');
  const denomErrorRef = useRef(null);
  const [complianceAssessment, setComplianceAssessment] = useState(null);
  const missingComplianceDocs = complianceAssessment?.missing_documents || [];
  const hasMissingComplianceDocs = missingComplianceDocs.length > 0;
  const complianceDocsRequired = Boolean(
    (complianceAssessment?.required_documents?.length || 0) > 0 || hasMissingComplianceDocs
  );

  const [currentCustomer, setCurrentCustomer] = useState(() => {
    if (initialData?.selectedCustomer) return initialData.selectedCustomer;
    if (
      initialData?.selectedCustomer !== null &&
      (initialData?.customer_id || initialData?.idName || initialData?.firstName)
    ) {
      const fullName =
        initialData.idName ||
        [
          initialData.firstName,
          initialData.middleName,
          initialData.lastName,
          initialData.secondLastName,
        ]
          .filter(Boolean)
          .join(' ');
      return {
        name: initialData.customer_id,
        customer_id: initialData.customer_id,
        custom_customer_id: initialData.customer_id,
        customer_name: fullName,
        custom_full_name: fullName,
        custom_first_name: initialData.firstName || '',
        custom_middle_name: initialData.middleName || '',
        custom_last_name: initialData.lastName || '',
        custom_second_last_name_family_name: initialData.secondLastName || '',
        phone_number: initialData.phone_number || initialData.phoneNumber,
        mobile_no: initialData.phone_number || initialData.phoneNumber,
      };
    }
    return null;
  });

  const handleResetAllFields = React.useCallback(() => {
    setCurrentCustomer(null);
    // Do not clear the amount section when resetting customer fields

    // 2. Reset denomination counts & status
    if (senderDenomRowsRef.current) senderDenomRowsRef.current = [];
    if (receiverDenomRowsRef.current) receiverDenomRowsRef.current = [];
    senderDenomStatusRef.current = { total: 0, target: 0 };
    receiverDenomStatusRef.current = { total: 0, target: 0 };
    setDenomBalanceError('');

    // 3. Reset error messages
    setStockError('');
    setCashAccountError('');
    setComplianceAssessment(null);
    setPhoneCountry('FJ');
    setPhoneInputHasInvalidText(false);

    // 4. Reset form fields (preserving exchangeType)
    methods.reset({
      documents: [],
      country: '',
      firstName: '',
      middleName: '',
      lastName: '',
      customer_id: '',
      email: '',
      city: '',
      idType: 'PASSPORT',
      idNumber: '',
      docFile: null,
      travelDate: '',
      destination: '',
      airwaysName: '',
      flightNumber: '',
      ticket: null,
      phone_number: '',
      pastReceiver: 'New Receiver',
      exchangeType: methods.getValues('exchangeType') || 'BUY',
      government_id: '',
      idName: '',
      dateOfBirth: '',
      idIssueCountry: '',
      idIssueState: '',
      occupation: '',
      secondLastName: '',
      tinNumber: '',
      oet_code: '',
      risk_level: '',
      purposeOfTransaction: '',
      remarks: '',
      id_issue_date: null,
      id_expiry_date: null,
      rbf_purpose: '',
      rbf_documents: [],
      nationality: '',
      residency_status: '',
      source_of_funds: '',
      passport_endorsed: false,
      tf_form_reference: '',
    });
    methods.clearErrors();
  }, [methods]);

  const applyCustomerTransactionPrefill = React.useCallback(async (cust, activeExchangeType) => {
    if (!cust) return;

    // Explicitly reset travel and transaction-specific fields so no residual data persists
    const txFieldsToReset = [
      'destination', 'airwaysName', 'flightNumber', 'travelDate',
      'ticket', 'pastReceiver', 'rbf_purpose', 'source_of_funds', 'nationality',
      'residency_status', 'passport_endorsed', 'tf_form_reference', 'remarks'
    ];
    txFieldsToReset.forEach((field) => {
      const defaultVal =
        field === 'passport_endorsed'
          ? false
          : field === 'pastReceiver'
            ? 'New Receiver'
            : field === 'ticket'
              ? null
              : '';
      methods.setValue(field, defaultVal, { shouldDirty: true });
    });

    try {
      const res = await fetchCustomerLastTransaction(cust, 'Currency Exchange', activeExchangeType);
      const lastTx = res?.data;
      if (lastTx) {
        const prefill = extractExchangePrefill(lastTx);
        Object.entries(prefill).forEach(([k, v]) => {
          if (v !== undefined && v !== null && v !== '') {
            // Never autofill transaction or exchange type (preserve user's active session/tab)
            if (
              k === 'exchangeType' ||
              k === 'exchange_type' ||
              k === 'transfer_type' ||
              k === 'transaction_type' ||
              k === 'nationality' ||
              k === 'nationality_type' ||
              k === 'other_nationality' ||
              k === 'residency_status' ||
              k === 'rbf_purpose' ||
              k === 'source_of_funds' ||
              k === 'rbf_approval' ||
              k === 'rbf_documents' ||
              k === 'rbf_beneficiary_reference' ||
              k === 'rbf_student_reference' ||
              k === 'rbf_family_reference' ||
              k === 'rbf_invoice_reference' ||
              k === 'passport_endorsed' ||
              k === 'tf_form_reference' ||
              k === 'purposeOfTransaction'
            ) {
              return;
            }
            if (k === 'documents') {
              const curDocs = methods.getValues('documents');
              if (!curDocs || curDocs.length === 0) {
                methods.setValue('documents', v, { shouldValidate: true, shouldDirty: true });
              }
            } else if (k === 'docFile') {
              const curDocFile = methods.getValues('docFile');
              if (!curDocFile) {
                methods.setValue('docFile', v, { shouldValidate: true, shouldDirty: true });
              }
            } else if (k === 'tinNumber') {
              methods.setValue('tinNumber', sanitizeDigitsOnly(v), { shouldValidate: true, shouldDirty: true });
            } else {
              methods.setValue(k, v, { shouldValidate: true, shouldDirty: true });
            }
          }
        });
      }
    } catch (err) {
      console.warn('Error applying last transaction prefill in ReceiverForm:', err);
    }
  }, [methods]);

  const handleCustomerStateChange = React.useCallback(async (custState) => {
    if (custState?.customer) {
      setCurrentCustomer(custState.customer);
      const cust = custState.customer;
      const custEmail = cust.email_id || cust.contact_email_id || '';
      if (custEmail) {
        methods.setValue('email', custEmail, { shouldValidate: true, shouldDirty: true });
      }
      if (cust.custom_tin_number) {
        methods.setValue('tinNumber', cust.custom_tin_number, { shouldValidate: true, shouldDirty: true });
      }
      if (['Low', 'Medium', 'High'].includes(cust.custom_risk_level)) {
        methods.setValue('risk_level', cust.custom_risk_level, { shouldValidate: true, shouldDirty: true });
      }
      const doc = cust.custom_government_document || '';
      if (doc) {
        const docUrl = doc.startsWith('http') ? doc : `/${doc.replace(/^\/+/, '')}`;
        methods.setValue('docFile', docUrl, { shouldValidate: true, shouldDirty: true });
        const curDocs = methods.getValues('documents');
        if (!curDocs || curDocs.length === 0) {
          methods.setValue('documents', [{
            document_category: 'Proof of Identity',
            document_type: cust.custom_government_id || cust.government_id_type || 'Passport',
            document_number: cust.custom_passport_number || cust.custom_drivers_licence_number || cust.custom_tin_number || cust.custom_voter_id_number || cust.government_id_number || '',
            issue_date: cust.custom_id_issue_date || cust.id_issue_date || '',
            expiry_date: cust.custom_id_expiry_date || cust.id_expiry_date || '',
            issue_country: cust.custom_id_issue_country || cust.id_issue_country || '',
            attachment: docUrl,
            file_name: typeof docUrl === 'string' ? docUrl.split('/').pop() : 'document.pdf',
            notes: '',
            isAutoFilled: true,
          }], { shouldValidate: true, shouldDirty: true });
        }
      }

      const activeExchangeType = methods.getValues('exchangeType') || exchangeType || 'BUY';
      await applyCustomerTransactionPrefill(cust, activeExchangeType);

      // Fetch linked Address DocType if available
      try {
        let linkedAddress = null;
        if (cust.customer_primary_address) {
          const addrRes = await axios.get(`/api/resource/Address/${encodeURIComponent(cust.customer_primary_address)}`);
          linkedAddress = addrRes.data?.data || null;
        } else if (cust.name) {
          const addrListRes = await axios.get('/api/resource/Address', {
            params: {
              filters: JSON.stringify([
                ['Dynamic Link', 'link_doctype', '=', 'Customer'],
                ['Dynamic Link', 'link_name', '=', cust.name],
              ]),
              fields: JSON.stringify(['name', 'address_line1', 'address_line2', 'city', 'state', 'pincode', 'country']),
              limit_page_length: 1,
            },
          });
          linkedAddress = addrListRes.data?.data?.[0] || null;
        }
        if (linkedAddress) {
          if (linkedAddress.address_line1 && !methods.getValues('address')) {
            methods.setValue('address', linkedAddress.address_line1, { shouldValidate: true, shouldDirty: true });
          }
          if (linkedAddress.address_line2 && !methods.getValues('address_line_2')) {
            methods.setValue('address_line_2', linkedAddress.address_line2, { shouldValidate: true, shouldDirty: true });
          }
          if (linkedAddress.city && !methods.getValues('city')) {
            methods.setValue('city', linkedAddress.city, { shouldValidate: true, shouldDirty: true });
          }
          if (linkedAddress.state && !methods.getValues('state')) {
            methods.setValue('state', linkedAddress.state, { shouldValidate: true, shouldDirty: true });
          }
          if (linkedAddress.pincode && !methods.getValues('postal_code')) {
            methods.setValue('postal_code', linkedAddress.pincode, { shouldValidate: true, shouldDirty: true });
          }
          if (linkedAddress.country && !methods.getValues('country')) {
            methods.setValue('country', linkedAddress.country, { shouldValidate: true, shouldDirty: true });
          }
        }
      } catch (addrErr) {
        console.warn('⚠️ Could not fetch linked Address for customer:', addrErr);
      }
    } else if (custState?.customerFound === false) {
      setCurrentCustomer(null);
    }
    onCustomerChange?.(custState);
  }, [onCustomerChange, methods, exchangeType, applyCustomerTransactionPrefill]);

  const prevExchangeTypeRef = React.useRef(exchangeType);
  React.useEffect(() => {
    if (prevExchangeTypeRef.current !== exchangeType) {
      prevExchangeTypeRef.current = exchangeType;
      if (currentCustomer) {
        applyCustomerTransactionPrefill(currentCustomer, exchangeType);
      }
    }
  }, [exchangeType, currentCustomer, applyCustomerTransactionPrefill]);

  const [sanctionScreening, setSanctionScreening] = React.useState(null);
  const [sanctionLoading, setSanctionLoading] = React.useState(false);
  const [showSanctionModal, setShowSanctionModal] = React.useState(false);
  const watchedFirstName = methods.watch('firstName');
  const watchedLastName = methods.watch('lastName');
  const watchedFullName = methods.watch('fullName');
  const watchedDob = methods.watch('dateOfBirth');
  const watchedNationality = methods.watch('nationality');
  const watchedGovId = methods.watch('government_id');
  const watchedIdNumber = methods.watch('idNumber');
  const watchedPhone = methods.watch('phone_number');
  const watchedRiskLevel = methods.watch('risk_level');

  React.useEffect(() => {
    if (watchedRiskLevel && !['Low', 'Medium', 'High'].includes(watchedRiskLevel)) {
      methods.setValue('risk_level', '', { shouldValidate: true });
    }
  }, [watchedRiskLevel, methods]);

  React.useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        let data = null;
        const customerId = currentCustomer?.name || currentCustomer?.custom_customer_id || currentCustomer?.customer_id;
        if (customerId) {
          if (!cancelled) setSanctionLoading(true);
          const res = await fetch(
            `/api/method/moneygram.sanctions.service.preview?customer=${encodeURIComponent(customerId)}`
          );
          if (res.ok) {
            const json = await res.json();
            data = json?.message || null;
          }
        } else {
          const combinedName = (watchedFullName || `${watchedFirstName || ''} ${watchedLastName || ''}`).trim();
          if (combinedName.length < 3) {
            if (!cancelled) {
              setSanctionLoading(false);
              setSanctionScreening(null);
              methods.setValue('sanction_list_id', '');
            }
            return;
          }
          if (!cancelled) setSanctionLoading(true);
          const isPassport = String(watchedGovId || '').toLowerCase().includes('passport');
          const subject = {
            name: combinedName,
            date_of_birth: watchedDob ? formatDate(watchedDob) : undefined,
            nationality: watchedNationality || undefined,
            passport_number: isPassport ? watchedIdNumber || undefined : undefined,
            national_id_number: !isPassport ? watchedIdNumber || undefined : undefined,
          };
          const res = await fetch('/api/method/moneygram.sanctions.service.preview_subject', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(window.csrf_token ? { 'X-Frappe-CSRF-Token': window.csrf_token } : {}),
            },
            body: JSON.stringify({ subject }),
          });
          if (res.ok) {
            const json = await res.json();
            data = json?.message || null;
          }
        }

        if (cancelled) return;
        setSanctionScreening(data);
        const topMatch = data?.matches?.[0];
        methods.setValue('sanction_list_id', topMatch ? (topMatch.name || topMatch.reference_number || '') : '');
      } catch {
        // Non-blocking preview: ignore network errors
      } finally {
        if (!cancelled) setSanctionLoading(false);
      }
    }, (currentCustomer?.name || currentCustomer?.custom_customer_id || currentCustomer?.customer_id) ? 0 : 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    currentCustomer,
    watchedFirstName,
    watchedLastName,
    watchedFullName,
    watchedDob,
    watchedNationality,
    watchedGovId,
    watchedIdNumber,
    methods,
  ]);


  const idExpiryVal = methods.watch('id_expiry_date');
  const idExpiryStatus = getIdExpiryStatus(idExpiryVal);
  const hasExpiredId = idExpiryStatus.isExpired;

  const watchedValues = methods.watch();
  const fjdTransactionAmount = Number(exchangePreview?.rawAmount || 0);
  const tinRequired = isExchangeTinRequired(exchangeType, fjdTransactionAmount);

  const requiredFieldsInfo = React.useMemo(() => {
    const hasIdDoc = Boolean(
      (documentRows && documentRows.some(row => row.document_type?.trim() && (row.attachment instanceof File || (typeof row.attachment === 'string' && row.attachment.trim())))) ||
      (watchedValues.docFile instanceof File || (typeof watchedValues.docFile === 'string' && watchedValues.docFile.trim()))
    );

    const fields = [
      { fieldname: 'firstName', label: 'First Name', isFilled: Boolean(watchedValues.firstName?.trim?.()) },
      { fieldname: 'lastName', label: 'Last Name', isFilled: Boolean(watchedValues.lastName?.trim?.()) },
      { fieldname: 'dateOfBirth', label: 'Date of Birth', isFilled: Boolean(watchedValues.dateOfBirth) },
      { fieldname: 'documents', label: 'Identity Document', isFilled: hasIdDoc },
      { fieldname: 'country', label: 'Country', isFilled: Boolean(watchedValues.country?.trim?.()) },
      { fieldname: 'city', label: 'City', isFilled: Boolean(watchedValues.city?.trim?.()) },
      { fieldname: 'oet_code', label: 'OET Code', isFilled: Boolean(watchedValues.oet_code?.trim?.()) },
      { fieldname: 'risk_level', label: 'Risk Level', isFilled: Boolean(watchedValues.risk_level?.trim?.()) },
      { fieldname: 'toCurrency', label: 'Forex Currency', isFilled: Boolean(toCurrency?.code) },
      {
        fieldname: 'sendAmount',
        label: 'Forex Amount',
        isFilled: Number.isFinite(Number(sendAmount)) && Number(sendAmount) > 0,
      },
      { fieldname: 'rbf_purpose', label: 'Purpose of Transaction', isFilled: Boolean(watchedValues.rbf_purpose?.trim?.()) },
    ];

    if (tinRequired) {
      const tinStr = String(watchedValues.tinNumber || '').trim();
      fields.push({
        fieldname: 'tinNumber',
        label: 'TIN Number',
        isFilled: Boolean(tinStr && /^\d+$/.test(tinStr)),
      });
    }

    const phoneStr = String(watchedValues.phone_number || '').trim();
    if (phoneStr || phoneInputHasInvalidText) {
      const isPhoneValid =
        Boolean(phoneStr) &&
        !phoneInputHasInvalidText &&
        validatePhoneNumber(phoneStr, { country: phoneCountry, required: false }).isValid;
      fields.push({
        fieldname: 'phone_number',
        label: 'Phone Number',
        isFilled: isPhoneValid,
      });
    }

    if (exchangeType === 'SELL') {
      fields.push(
        { fieldname: 'flightNumber', label: 'Ticket Number', isFilled: Boolean(watchedValues.flightNumber?.trim?.()) },
      );
    }

    if (complianceDocsRequired) {
      fields.push({
        fieldname: 'complianceDocs',
        label: 'Compliance Document',
        isFilled: !hasMissingComplianceDocs,
      });
    }

    const cityDone = fields.find(field => field.fieldname === 'city')?.isFilled ?? false;
    const ticketNumberDone = fields.find(field => field.fieldname === 'flightNumber')?.isFilled ?? false;
    const totalCount = fields.length;
    const completedCount = fields.filter(f => f.isFilled).length;
    const missingFields = fields.filter(f => !f.isFilled);
    const isAllComplete = completedCount === totalCount;
    const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    return {
      fields,
      totalCount,
      completedCount,
      cityDone,
      ticketNumberDone,
      missingFields,
      isAllComplete,
      percent,
    };
  }, [watchedValues, exchangeType, sendAmount, toCurrency, documentRows, tinRequired, phoneCountry, phoneInputHasInvalidText, complianceDocsRequired, hasMissingComplianceDocs]);

  const customerChecklist = React.useMemo(
    () =>
      validateCustomerChecklistInfo(
        {
          first_name: watchedValues.firstName,
          middle_name: watchedValues.middleName,
          last_name: watchedValues.lastName,
          second_last_name_family_name: watchedValues.secondLastName,
          phone_number: watchedValues.phone_number,
          dob: watchedValues.dateOfBirth,
          tin_number: watchedValues.tinNumber,
          oet_code: watchedValues.oet_code,
          risk_level: watchedValues.risk_level,
        },
        {
          phoneCountry,
          requirePhone: false,
          hasInvalidPhoneInput: phoneInputHasInvalidText,
          requireTin: tinRequired,
          requireOet: true,
          minDobAgeYears: 18,
          minFirstNameLength: 2,
          minOptionalNameLength: 2,
        }
      ),
    [
      watchedValues.firstName,
      watchedValues.middleName,
      watchedValues.lastName,
      watchedValues.secondLastName,
      watchedValues.phone_number,
      watchedValues.dateOfBirth,
      watchedValues.tinNumber,
      watchedValues.oet_code,
      watchedValues.risk_level,
      phoneCountry,
      phoneInputHasInvalidText,
      tinRequired,
    ]
  );

  const lastProgressRef = React.useRef('');
  useEffect(() => {
    const fieldStates = {};
    requiredFieldsInfo.fields.forEach((f) => {
      fieldStates[f.fieldname] = Boolean(f.isFilled);
    });
    fieldStates.middleName = Boolean(watchedValues.middleName?.trim?.());
    fieldStates.secondLastName = Boolean(watchedValues.secondLastName?.trim?.());
    fieldStates.source_of_funds = Boolean(
      (watchedValues.source_of_funds || watchedValues.rbf_source_of_funds)?.trim?.()
    );

    const payload = {
      completedCount: requiredFieldsInfo.completedCount,
      totalCount: requiredFieldsInfo.totalCount,
      cityDone: requiredFieldsInfo.cityDone,
      ticketNumberDone: requiredFieldsInfo.ticketNumberDone,
      requiredFieldsInfo,
      fieldStates,
      hasExpiredId,
      hasMissingComplianceDocs,
      complianceDocsRequired,
      customerVerified: customerChecklist.isValid,
      customerFirstInvalidField: customerChecklist.firstInvalidField,
      amountDone: Boolean(Number(sendAmount || 0) > 0 && effectiveRate),
      complianceDone: Boolean(watchedValues.rbf_purpose && !hasMissingComplianceDocs),
      docsDone: Boolean(documentRows?.length > 0),
      fjdTotal: Number(exchangeType === 'BUY' ? fjdSendAmount || 0 : exchangePreview?.rawAmount || 0),
    };

    const fieldStatesKey = Object.entries(fieldStates)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${v ? 1 : 0}`)
      .join(',');

    const key = `${payload.completedCount}|${payload.totalCount}|${payload.cityDone}|${payload.ticketNumberDone}|${payload.hasExpiredId}|${payload.hasMissingComplianceDocs}|${payload.complianceDocsRequired}|${payload.customerVerified}|${payload.customerFirstInvalidField}|${payload.amountDone}|${payload.complianceDone}|${payload.docsDone}|${payload.fjdTotal}|${fieldStatesKey}`;

    if (key !== lastProgressRef.current) {
      lastProgressRef.current = key;
      onProgressChange?.(payload);
    }
  }, [
    requiredFieldsInfo,
    hasExpiredId,
    hasMissingComplianceDocs,
    complianceDocsRequired,
    customerChecklist.isValid,
    customerChecklist.firstInvalidField,
    sendAmount,
    effectiveRate,
    watchedValues.rbf_purpose,
    watchedValues.source_of_funds,
    watchedValues.rbf_source_of_funds,
    watchedValues.middleName,
    watchedValues.secondLastName,
    documentRows?.length,
    exchangeType,
    fjdSendAmount,
    exchangePreview?.rawAmount,
    onProgressChange,
  ]);

  const scrollToErrorField = (fieldname) => {
    let el = null;
    if (fieldname === 'customer_id') el = document.getElementById('field-customerId') || document.getElementById('field-firstName') || document.getElementById('field-customer-search');
    else if (fieldname === 'id_expiry_date') el = document.getElementById('field-idExpiryDate');
    else if (fieldname === 'documents' || fieldname === 'docFile') el = document.getElementById('exchange-documents') || document.getElementById('field-documents') || document.getElementById('field-docFile');
    else if (fieldname === 'compliance') el = document.getElementById('section-rbf-compliance') || document.getElementById('rbf-compliance-section');
    else el = document.getElementById(`field-${fieldname}`) || document.querySelector(`[name="${fieldname}"]`);

    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const input = el.querySelector('input, select, textarea') || el;
      if (input && typeof input.focus === 'function') {
        input.focus();
      }
    }
  };

  const formatDate = (date) => {
    if (!date) return null;

    const d = new Date(date); // ✅ convert
    if (isNaN(d)) return null; // safety check

    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');

    return `${y}-${m}-${day}`;
  };

  const onSubmit = async (data) => {
    if (!data.rbf_purpose?.trim()) {
      methods.setError('rbf_purpose', { type: 'required', message: 'Please select a purpose of transaction.' });
      scrollToErrorField('compliance');
      return;
    }

    if (hasMissingComplianceDocs) {
      methods.setError('documents', { type: 'manual', message: `Cannot submit exchange: missing required compliance documents (${missingComplianceDocs.join(', ')}). Please attach them in the Compliance / Documents section.` });
      document.getElementById('exchange-documents')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const hasValidIdDoc = Boolean(
      (documentRows && documentRows.some(row => row.document_type?.trim() && (row.attachment instanceof File || (typeof row.attachment === 'string' && row.attachment.trim())))) ||
      (watchedValues.docFile instanceof File || (typeof watchedValues.docFile === 'string' && watchedValues.docFile.trim()))
    );

    if (!hasValidIdDoc) {
      methods.setError('documents', { type: 'manual', message: 'An identity document is required to proceed with this exchange transaction.' });
      document.getElementById('exchange-documents')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (documentRows.some(row => !row.document_type?.trim() || !(row.attachment instanceof File || (typeof row.attachment === 'string' && row.attachment.trim())))) {
      methods.setError('documents', { type: 'manual', message: 'Each document row needs a document type and a valid attachment. Reselect files lost after a page refresh.' });
      document.getElementById('exchange-documents')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }


    if (!sendAmount || sendAmount <= 0) {
      setSendAmountError('Please enter a valid send amount');
      return;
    }
    if (!effectiveRate || effectiveRate <= 0) {
      setSendAmountError('Please select a currency and rate before continuing.');
      return;
    }
    if (useManualRate && (!manualRate || parseFloat(manualRate) <= 0)) return;
    setSendAmountError('');

    // ── Denomination balance check ──────────────────────────────────────────
    const senderTarget = senderDenomStatusRef.current.target;
    const senderTotal = senderDenomStatusRef.current.total;
    const receiverTarget = receiverDenomStatusRef.current.target;
    const receiverTotal = receiverDenomStatusRef.current.total;

    const senderDiff = senderTotal - senderTarget;
    const receiverDiff = receiverTotal - receiverTarget;
    const senderOk = Math.abs(senderDiff) < 0.01;
    const receiverOk = Math.abs(receiverDiff) < 0.01;

    if (!senderOk || !receiverOk) {
      const lines = [];
      if (!senderOk) {
        const label = senderDiff > 0 ? 'overage' : 'shortfall';
        lines.push(`Currency In has a ${label} of ${senderDiff > 0 ? '+' : ''}${senderDiff.toFixed(2)} (counted ${senderTotal.toFixed(2)}, expected ${senderTarget.toFixed(2)})`);
      }
      if (!receiverOk) {
        const label = receiverDiff > 0 ? 'overage' : 'shortfall';
        lines.push(`Currency Out has a ${label} of ${receiverDiff > 0 ? '+' : ''}${receiverDiff.toFixed(2)} (counted ${receiverTotal.toFixed(2)}, expected ${receiverTarget.toFixed(2)})`);
      }
      setDenomBalanceError(lines.join(' · '));
      setTimeout(() => denomErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }
    setDenomBalanceError('');

    // ── Warehouse Cash Account check ───────────────────────────────────────
    const warehouseName = selectedWarehouse?.warehouse;
    setStockLoading(true);
    try {
      const cashCheck = await validateWarehouseCashAccount(warehouseName);
      if (!cashCheck.ok) {
        setCashAccountError(cashCheck.error);
        setTimeout(() => stockErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
        return;
      }
      setCashAccountError('');
    } finally {
      setStockLoading(false);
    }

    // ── Stock availability check ─────────────────────────────────────────────
    const ok = await runStockCheck();
    if (!ok) return;

    const getDenomType = (denom, notesArr = [], coinsArr = []) => {
      if (notesArr.includes(denom)) return 'Note';
      if (coinsArr.includes(denom)) return 'Coin';
      return denom >= 1 ? 'Note' : 'Coin';
    };



    const uploadedDocuments = [];
    const uploadedRbfDocuments = [];
    try {
      for (const row of documentRows) {
        if (!row.attachment) continue;
        const attachment = row.attachment instanceof File
          ? await uploadFile(row.attachment, { isPrivate: 1 })
          : row.attachment;
        if (!attachment) throw new Error(`Unable to upload ${row.document_type}. Please try again.`);
        uploadedDocuments.push({
          document_category: row.document_category || 'Proof of Identity',
          document_type: (row.document_type || 'Government ID').trim(),
          document_number: row.document_number || '',
          issue_date: row.issue_date || null,
          expiry_date: row.expiry_date || null,
          attachment: attachment.replace(/^\/+(?=(?:private\/)?files\/)/, '/'),
          notes: row.notes || '',
        });
      }
      for (const row of data.rbf_documents || []) {
        if (!row.document_type || !row.attachment) continue;
        const attachment = row.attachment instanceof File ? await uploadFile(row.attachment, { isPrivate: 1 }) : row.attachment;
        if (!attachment) throw new Error(`Unable to upload ${row.document_type}. Please try again.`);
        uploadedRbfDocuments.push({ document_type: row.document_type, attachment, file_url: attachment, verification_status: row.verification_status || 'UPLOADED' });
      }
      changeDocuments(uploadedDocuments);
    } catch (error) {
      methods.setError('documents', { type: 'manual', message: error.message });
      return;
    }

    const computedIdName =
      (data.idName || '').trim() ||
      [data.firstName, data.middleName, data.lastName, data.secondLastName]
        .map((part) => (part || '').trim())
        .filter(Boolean)
        .join(' ');

    onContinue?.({
      ...data,
      idName: computedIdName,
      documents: uploadedDocuments,
      idType: data.government_id === 'Passport' ? 'PASSPORT' : 'GOVERNMENT_ID',
      docFile: uploadedDocuments.find(row => row.document_type === data.government_id)?.attachment || uploadedDocuments[0]?.attachment || null,
      id_issue_date: uploadedDocuments[0]?.issue_date || data.id_issue_date || null,
      id_expiry_date: uploadedDocuments[0]?.expiry_date || data.id_expiry_date || null,
      customer_id: data.customer_id || initialData?.customer_id || '',
      dateOfBirth: data.dateOfBirth ? formatDate(data.dateOfBirth) : null,
      sender_notes: senderInfo?.notes ?? [],
      sender_notes_name: senderInfo?.notes_name ?? [],
      sender_coins: senderInfo?.coins ?? [],
      sender_coins_name: senderInfo?.coins_name ?? [],
      notes: receiverInfo?.notes ?? [],
      notes_name: receiverInfo?.notes_name ?? [],
      coins: receiverInfo?.coins ?? [],
      coins_name: receiverInfo?.coins_name ?? [],
      sendAmount,
      localCurrency: baseCurrencyInfo?.currency ?? 'FJD',
      foreignCurrency: toCurrency?.code ?? '',
      exchangeRate: exchangePreview?.rate ?? 0,
      receiverGets: exchangePreview?.rawAmount ?? 0,
      totalAmount: exchangePreview?.rawAmount ?? 0,
      rateSource: useManualRate ? 'manual' : 'erpnext',
      rateDate: useManualRate ? null : rateDate,
      travelDate: data.travelDate,
      destination: data.destination,
      airwaysName: data.airwaysName,
      flightNumber: data.flightNumber,
      ticket: data.ticket || null,
      phone_number: data.phone_number || data.phoneNumber || '',
      rbf_purpose: data.rbf_purpose || null,
      purposeOfTransaction: data.purposeOfTransaction || null,
      rbf_documents: uploadedRbfDocuments,
      nationality: data.nationality || null,
      residency_status: data.residency_status || null,
      source_of_funds: data.source_of_funds || null,
      passport_endorsement_completed: data.passport_endorsed ? 1 : 0,
      passport_endorsed: data.passport_endorsed ? 1 : 0,
      tf_form_reference: data.tf_form_reference || null,
      tinNumber: String(data.tinNumber || '').trim() || null,
      risk_level: data.risk_level || 'Low',
      remarks: data.remarks || '',
      sanction_list_id: data.sanction_list_id || '',
      sanction_remarks: data.sanction_remarks || '',
      address: data.address || '',
      address_line_2: data.address_line_2 || '',
      state: data.state || '',
      postal_code: data.postal_code || '',
      id_issue_date: data.id_issue_date ? formatDate(data.id_issue_date) : null,
      id_expiry_date: data.id_expiry_date ? formatDate(data.id_expiry_date) : null,
      selectedCustomer: currentCustomer,
      manualRate: useManualRate ? manualRate : '',
      useManualRate,
      rawSenderDenomRows: senderDenomRowsRef.current,
      rawReceiverDenomRows: receiverDenomRowsRef.current,
      senderDenominationRows: senderDenomRowsRef.current.filter(r => r.count > 0).map(r => ({
        denomination_value: r.denom,
        denomination_type: getDenomType(r.denom, senderInfo?.notes, senderInfo?.coins),
        count: r.count,
        subtotal: r.denom * r.count,
      })),
      receiverDenominationRows: receiverDenomRowsRef.current.filter(r => r.count > 0).map(r => ({
        denomination_value: r.denom,
        denomination_type: getDenomType(r.denom, receiverInfo?.notes, receiverInfo?.coins),
        count: r.count,
        subtotal: r.denom * r.count,
      })),
    });
  };

  // Ordered list of fields: text-focusable ones use setFocus, file ones use element id scroll
  const FIELD_ORDER = [
    'exchangeType', 'oet_code', 'risk_level', 'remarks',
    'firstName', 'middleName', 'lastName', 'secondLastName', 'phone_number', 'dateOfBirth', 'tinNumber', 'government_id', 'idNumber', 'id_issue_date', 'id_expiry_date',
    'idIssueCountry', 'idIssueState', 'docFile', 'travelDate', 'destination', 'airwaysName', 'flightNumber', 'ticket',
    'city', 'country',
  ];
  const FILE_FIELDS = new Set(['docFile', 'ticket']);


  const onError = (errors) => {
    const firstErrorField = FIELD_ORDER.find(f => errors[f]);
    if (!firstErrorField) return;
    if (FILE_FIELDS.has(firstErrorField)) {
      const el = document.getElementById('exchange-documents');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      try { setFocus(firstErrorField); } catch (_) { }
      const el = document.getElementById(`field-${firstErrorField}`) ||
        document.querySelector(`[name="${firstErrorField}"]`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const [sidebarSlot, setSidebarSlot] = useState(() =>
    typeof document !== 'undefined' ? document.getElementById('exchange-sidebar-progress-slot') : null
  );

  useEffect(() => {
    if (!sidebarSlot && typeof document !== 'undefined') {
      const el = document.getElementById('exchange-sidebar-progress-slot');
      if (el) setSidebarSlot(el);
    }
  }, [sidebarSlot]);

  const progressCard = (
    <div className="rounded-3xl border border-gray-200 bg-white p-5 shadow-[0_4px_25px_rgba(0,0,0,0.04)] w-full min-w-0 box-border">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-caption transition-colors shrink-0 ${hasExpiredId
              ? 'bg-red-100 text-red-700'
              : hasMissingComplianceDocs
                ? 'bg-amber-100 text-amber-700'
                : requiredFieldsInfo.isAllComplete
                  ? 'bg-green-100 text-green-700'
                  : 'bg-blue-50 text-blue-700'
              }`}
          >
            {hasExpiredId ? (
              <span className="text-base font-bold text-red-600">⚠</span>
            ) : hasMissingComplianceDocs ? (
              <span className="text-base font-bold text-amber-600">!</span>
            ) : requiredFieldsInfo.isAllComplete ? (
              <CheckCircle2 size={20} strokeWidth={2.5} />
            ) : (
              `${requiredFieldsInfo.percent}%`
            )}
          </div>
          <div>
            <h3 className="text-label font-bold uppercase tracking-wider text-gray-900">Exchange Progress</h3>
            <p className="text-caption text-gray-700 mt-0.5">
              {hasExpiredId ? (
                <span className="font-bold text-red-600">
                  ⚠️ ID expired ({idExpiryStatus.daysExpired === 1 ? '1 day ago' : `${idExpiryStatus.daysExpired}d ago`})
                </span>
              ) : (
                <>
                  <strong className="text-gray-900 font-bold">
                    {requiredFieldsInfo.completedCount} of {requiredFieldsInfo.totalCount} fields
                  </strong>
                  {hasMissingComplianceDocs ? (
                    <span className="font-bold text-amber-700 ml-1">
                      · ⚠️ {missingComplianceDocs.length} compliance {missingComplianceDocs.length === 1 ? 'issue' : 'issues'}
                    </span>
                  ) : requiredFieldsInfo.isAllComplete ? (
                    <span className="font-bold text-green-700 ml-1">· ✓ Ready!</span>
                  ) : (
                    <span className="text-gray-500 ml-1">
                      ({requiredFieldsInfo.totalCount - requiredFieldsInfo.completedCount} remaining)
                    </span>
                  )}
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Progress Bar Track */}
      <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden my-3">
        <div
          className={`h-full rounded-full transition-all duration-300 ease-out ${hasExpiredId
            ? 'bg-red-600'
            : hasMissingComplianceDocs
              ? 'bg-amber-500'
              : requiredFieldsInfo.isAllComplete
                ? 'bg-green-600'
                : 'bg-blue-600'
            }`}
          style={{ width: `${requiredFieldsInfo.percent}%` }}
        />
      </div>

      {/* Missing Required Fields Pills */}
      {!requiredFieldsInfo.isAllComplete && requiredFieldsInfo.missingFields.length > 0 && (
        <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-gray-700 font-bold shrink-0">Required:</span>
          {requiredFieldsInfo.missingFields.map((field) => (
            <button
              key={field.fieldname}
              type="button"
              onClick={() => scrollToErrorField(field.fieldname)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-gray-50 hover:bg-red-50 hover:text-red-700 hover:border-red-200 border border-gray-200 text-gray-700 font-medium text-[11px] transition-colors cursor-pointer"
              title={`Click to jump to ${field.label}`}
            >
              • {field.label}
            </button>
          ))}
        </div>
      )}

      {/* Missing Compliance Docs */}
      {hasMissingComplianceDocs && (
        <div className="mt-2 pt-2 border-t border-gray-100 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-amber-800 font-bold shrink-0">Compliance:</span>
          <button
            type="button"
            onClick={() => scrollToErrorField('compliance')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-300 font-semibold text-[11px] hover:bg-amber-100 transition-colors cursor-pointer"
            title="Click to jump to Compliance section"
          >
            📄 {missingComplianceDocs.join(', ')}
          </button>
        </div>
      )}
    </div>
  );

  const FJD = { code: 'FJD', symbol: 'FJ$', name: 'Fijian Dollar' };

  return (
    <FormProvider {...methods}>
      {sidebarSlot && createPortal(progressCard, sidebarSlot)}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-surface rounded-2xl shadow-xl p-7 max-w-sm w-full mx-4 text-center border border-line">
            <div className="text-4xl mb-4">📂</div>
            <h2 className="text-lg font-semibold text-ink mb-2">No Exchange Rates Found</h2>
            <p className="text-muted text-sm mb-6 leading-relaxed">
              Please contact admin to update the rates.
            </p>
            <button type="button" onClick={() => setShowUploadModal(false)}
              className="w-full bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm py-2.5 rounded-xl transition-colors">
              OK, Got it
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit, onError)} autoComplete="off" className="flex flex-col gap-6 w-full min-w-0" noValidate>

        {!ratesLoading && availableCurrencies?.length === 0 && (
          <div className="flex items-start gap-3 px-4 py-3.5 rounded-xl border border-danger-border bg-danger-bg">
            <AlertCircle size={15} className="text-danger-fg flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm text-danger-fg">Exchange Rates Unavailable</p>
              <p className="text-xs text-danger-fg mt-0.5">
                No rates found for today. Please contact admin to update the rates.
              </p>
            </div>
          </div>
        )}

        {/* Unified Form Card matching exchange.html */}
        <div className="card" style={{ overflow: "hidden" }}>

          {/* SECTION 1: CURRENCY AND AMOUNT */}
          <div className="sec" id="section-currency-amount">
            <h2 className="h">
              <span className="n">1</span>
              Currency and amount
              <span className="ml-4 shrink-0 rounded-full border border-brand-600/20 bg-danger-bg px-3 py-1 text-xs font-semibold text-brand-600">
                {exchangeType === 'BUY' ? 'Buy Forex' : 'Sell Forex'}
              </span>
            </h2>
            <ExchangeSection
              exchangeType={exchangeType}
              availableCurrencies={availableCurrencies}
              ratesLoading={ratesLoading}
              rateError={rateError}
              toCurrency={toCurrency}
              setToCurrency={setToCurrency}
              useManualRate={useManualRate}
              setManualRate={setManualRate}
              sendAmount={sendAmount}
              setSendAmount={setSendAmount}
              sendAmountError={sendAmountError}
              setSendAmountError={setSendAmountError}
              effectiveRate={effectiveRate}
              exchangePreview={exchangePreview}
              onAmountBlur={runStockCheck}
            />
          </div>

          {/* SECTION 2: CUSTOMER */}
          <div className="sec" id="section-customer">
            <h2 className="h"><span className="n">2</span>Customer</h2>
            {/* Merged Sub-Section: ID Verification */}
            <GovernmentIdSection
              hideCardWrapper={true}
              useDocumentTable
              prefillCustomerId={initialData?.request_customer_id || ''}
              exchangeType={exchangeType}
              tinRequired={tinRequired}
              onCustomerChange={handleCustomerStateChange}
              onResetAllFields={handleResetAllFields}
              onPhoneCountryChange={setPhoneCountry}
              onPhoneValidationChange={handlePhoneValidationChange}
              selectedCustomer={currentCustomer}
            />

            {/* Divider */}
            <div className="my-6 border-t border-line" />

            {/* Sub-Section: Regulatory & Transaction Details */}
            <div className="flex flex-col gap-5 border-l-2 border-line pl-4 sm:pl-6">

              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-surface-alt border border-line flex items-center justify-center text-ink shrink-0">
                  <FileText size={15} strokeWidth={2} className="" />
                </div>
                <p className="text-caption text-muted">OET code classification, risk assessment, and remarks</p>
              </div>
              {/* Row 1: OET Code & Risk Level */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div id="field-oetCode">
                  <FieldLabel required icon={FileText}>OET Code</FieldLabel>
                  {potError ? (
                    <p className="text-danger text-label font-medium mt-1">Failed to load OET codes</p>
                  ) : potLoading ? (
                    <div className="h-12 rounded-lg animate-pulse bg-gray-100 mt-1" />
                  ) : (
                    <div className="relative mt-1">
                      <select
                        {...methods.register('oet_code', { required: 'OET Code is required' })}
                        className={selectCls(methods.formState.errors.oet_code)}
                        value={methods.watch('oet_code') || ''}
                        onChange={(e) => {
                          methods.setValue('oet_code', e.target.value, { shouldValidate: true, shouldDirty: true });
                        }}
                      >
                        <option value="" disabled>Select OET Code</option>
                        {potOptions?.map(pot => (
                          <option key={pot.code} value={pot.code}>{pot.label}</option>
                        ))}
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-400">
                        <ChevronDown size={16} />
                      </div>
                    </div>
                  )}
                  <ErrorMsg message={methods.formState.errors.oet_code?.message} />
                </div>

                <div id="field-riskLevel">
                  <FieldLabel required icon={ShieldAlert}>Risk Level</FieldLabel>
                  <div className="relative mt-1">
                    <select
                      {...methods.register('risk_level', { required: 'Risk Level is required' })}
                      value={methods.watch('risk_level') || ''}
                      onChange={(e) => {
                        methods.setValue('risk_level', e.target.value, { shouldValidate: true, shouldDirty: true });
                      }}
                      className={selectCls(methods.formState.errors.risk_level)}
                    >
                      <option value="" disabled>Select Risk Level</option>
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-gray-400">
                      <ChevronDown size={16} />
                    </div>
                  </div>
                  <ErrorMsg message={methods.formState.errors.risk_level?.message} />
                </div>
              </div>

              {/* Row 2: Full width small textarea for Remarks */}
              <div id="field-remarks" className="w-full">
                <FieldLabel icon={MessageSquare}>Remarks</FieldLabel>
                <div className="relative mt-1">
                  <textarea
                    rows={2}
                    placeholder="Enter remarks..."
                    {...methods.register('remarks')}
                    className={`${fieldCls(methods.formState.errors.remarks)} resize-y min-h-[52px]`}
                  />
                </div>
                <ErrorMsg message={methods.formState.errors.remarks?.message} />
              </div>

              {sanctionLoading && (
                <div className="rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-2.5 text-xs font-medium text-amber-900">
                  Matching with UN sanction list...
                </div>
              )}

              {!sanctionLoading && sanctionScreening && (!sanctionScreening.matches || sanctionScreening.matches.length === 0) && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50/90 px-4 py-2.5 text-xs font-medium text-emerald-900">
                  No UN sanction list match found.
                </div>
              )}

              {!sanctionLoading && sanctionScreening?.matches?.length > 0 && (
                <div className="rounded-xl border border-red-300 bg-red-50/90 p-4 text-red-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">
                      UN Sanction List Warning ({sanctionScreening.matches[0].risk_level || 'MATCH'})
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono bg-red-100 px-2 py-0.5 rounded">
                        {sanctionScreening.matches[0].reference_number || sanctionScreening.matches[0].name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowSanctionModal(true)}
                        className="rounded-md bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800 cursor-pointer"
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-red-800">
                    Matched: <strong>{sanctionScreening.matches[0].primary_name}</strong>
                    {sanctionScreening.matches[0].match_reasons?.length
                      ? ` (${sanctionScreening.matches[0].match_reasons.join(', ')})`
                      : ''}
                  </p>
                  <div className="mt-3">
                    <FieldLabel icon={MessageSquare}>Sanction Remarks</FieldLabel>
                    <textarea
                      rows={2}
                      placeholder="Enter sanction remarks..."
                      {...methods.register('sanction_remarks')}
                      className={`${fieldCls(methods.formState.errors.sanction_remarks)} mt-1 resize-y min-h-[52px] bg-white`}
                    />
                  </div>
                </div>
              )}
              <SanctionMatchModal
                open={showSanctionModal}
                match={sanctionScreening?.matches?.[0]}
                onClose={() => setShowSanctionModal(false)}
              />
            </div>

            {/* Divider */}
            <div className="my-6 border-t border-line" />

            {/* Sub-Section: Address & Personal Details */}
            <div className="flex flex-col gap-5 border-l-2 border-line pl-4 sm:pl-6">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-surface-alt border border-line flex items-center justify-center text-ink shrink-0">
                  <User size={15} strokeWidth={2} className="" />
                </div>
                <p className="text-caption text-muted">Occupation, country and contact address</p>
              </div>
              <PersonalInfoSection />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel>Address</FieldLabel>
                  <input
                    type="text"
                    placeholder="Street address"
                    {...methods.register('address')}
                    className={fieldCls(methods.formState.errors.address)}
                  />
                </div>
                <div>
                  <FieldLabel>Address Line 2</FieldLabel>
                  <input
                    type="text"
                    placeholder="Apartment, suite, unit, etc."
                    {...methods.register('address_line_2')}
                    className={fieldCls(methods.formState.errors.address_line_2)}
                  />
                </div>
                <div>
                  <FieldLabel>State / Province</FieldLabel>
                  <input
                    type="text"
                    placeholder="State / Province"
                    {...methods.register('state')}
                    className={fieldCls(methods.formState.errors.state)}
                  />
                </div>
                <div>
                  <FieldLabel>Pin Code</FieldLabel>
                  <input
                    type="text"
                    placeholder="Pin code"
                    {...methods.register('postal_code')}
                    className={fieldCls(methods.formState.errors.postal_code)}
                  />
                </div>
              </div>
            </div>

            {/* Divider */}
            <div className="my-6 border-t border-line" />

            {/* Merged Sub-Section: Identification Documents Table */}
            <div id="exchange-documents" className="border-l-2 border-line pl-4 sm:pl-6">
              <DocumentUploadTable
                rows={documentRows}
                onChange={changeDocuments}
                disabled={uploadLoading || stockLoading}
                disableAutoFilledDelete
                title="Identification Documents"
                subtitle="Passport, ID or other document"
                defaultDocumentNumber={methods.watch('idNumber') || methods.watch('id_number') || ''}
              />
              {['documents', 'docFile', 'ticket'].map(field => methods.formState.errors[field] && (
                <p key={field} role="alert" className="mt-2 text-label text-danger">{methods.formState.errors[field].message}</p>
              ))}
            </div>
          </div>

          {/* SECTION 3: COMPLIANCE */}
          <div className="sec">
            <h2 className="h"><span className="n">3</span>Compliance</h2>
            <div id="rbf-compliance-section">
              <RbfComplianceSection
                fjdAmount={rbfFjdAmount}
                exchangeType={exchangeType}
                currency="FJD"
                rate={exchangePreview?.rate}
                customerId={methods.watch('customer_id')}
                onAssessmentChange={setComplianceAssessment}
                hideCardHeader={true}
                hideIdentityScreening={true}
              />
              {methods.formState.errors.rbf_purpose && (
                <p role="alert" className="mt-2 text-label text-danger">
                  {methods.formState.errors.rbf_purpose.message}
                </p>
              )}
            </div>
          </div>

          {/* SECTION 4: DOCUMENTS AND CASH COUNT */}
          <div className="sec">
            <h2 className="h"><span className="n">4</span>Documents and cash count</h2>
            {denomBalanceError && (
              <div ref={denomErrorRef} className="mb-4 flex items-start gap-3 px-4 py-3.5 rounded-xl border border-danger-border bg-danger-bg">
                <AlertCircle size={15} className="text-danger-fg flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-label text-danger-fg">Denomination Imbalance</p>
                  <p className="text-label text-danger mt-0.5">{denomBalanceError}</p>
                </div>
              </div>
            )}
            {stockError && (
              <div ref={stockErrorRef} className="mb-4 flex items-start gap-3 px-4 py-3.5 rounded-xl border border-danger-border bg-danger-bg">
                <AlertCircle size={15} className="text-danger-fg flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-label text-danger-fg">Out of Stock</p>
                  <p className="text-label text-danger mt-0.5">{stockError}</p>
                </div>
              </div>
            )}
            {cashAccountError && (
              <div ref={stockErrorRef} className="mb-4 flex items-start gap-3 px-4 py-3.5 rounded-xl border border-danger-border bg-danger-bg">
                <AlertCircle size={15} className="text-danger-fg flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-label text-danger-fg">Warehouse Cash Account Not Mapped</p>
                  <p className="text-label text-danger mt-0.5">{cashAccountError}</p>
                </div>
              </div>
            )}
            <DenominationSection
              senderInfo={senderInfo}
              receiverInfo={receiverInfo}
              exchangeType={exchangeType}
              sendAmount={sendAmount}
              receiverGets={exchangePreview?.rawAmount ?? 0}
              denomLoading={denomLoading}
              denomError={denomLoadError}
              selectedDenomCountry={selectedDenomCountry}
              senderDenomRowsRef={senderDenomRowsRef}
              receiverDenomRowsRef={receiverDenomRowsRef}
              initialSenderRows={initialData?.rawSenderDenomRows || initialData?.senderDenominationRows}
              initialReceiverRows={initialData?.rawReceiverDenomRows || initialData?.receiverDenominationRows}
              onSenderStatusChange={s => { senderDenomStatusRef.current = s; }}
              onReceiverStatusChange={s => { receiverDenomStatusRef.current = s; }}
              senderAvailabilityByDenomination={senderAvailability}
              receiverAvailabilityByDenomination={receiverAvailability}
            />
          </div>

          {/* Expiry and compliance warnings */}
          {hasExpiredId && (
            <div style={{ margin: "20px 28px 0" }} className="flex items-start gap-3 px-4 py-3.5 rounded-xl border border-danger-border bg-danger-bg text-danger-fg">
              <BanIcon className="text-base" />
              <div>
                <p className="font-bold text-label text-danger-fg">Expired Customer ID</p>
                <p className="text-body text-danger-fg mt-0.5">Customer ID expired on <strong>{idExpiryStatus.formattedDate}</strong> ({idExpiryStatus.daysExpired} days ago). Review the document and follow applicable procedures before proceeding.</p>
              </div>
            </div>
          )}

          {hasMissingComplianceDocs && (
            <div style={{ margin: "20px 28px 0" }} className="flex items-start gap-3 px-4 py-3.5 rounded-xl border border-warning-border bg-warning-bg text-warning-fg">
              <BanIcon className="text-base" />
              <div>
                <p className="font-bold text-label text-warning-fg">Missing Required Compliance Documents</p>
                <p className="text-body text-warning-fg mt-0.5">Submission is blocked until required RBF compliance documents are attached: <strong>{missingComplianceDocs.join(', ')}</strong></p>
              </div>
            </div>
          )}

          {/* CARD FOOTER ACTIONS BAR (exchange.html style) */}
          <div style={{ padding: "20px 28px", display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--color-surface-alt)", borderTop: "1px solid var(--color-line)", flexWrap: "wrap", gap: "12px", marginTop: "20px" }}>
            <button
              type="button"
              onClick={onClear}
              className="btn ghost"
            >
              Clear
            </button>

            <button
              type="submit"
              disabled={!requiredFieldsInfo.isAllComplete || ratesLoading || uploadLoading || stockLoading || hasMissingComplianceDocs || (!ratesLoading && availableCurrencies?.length === 0)}
              className="btn"
              style={{ padding: "0 40px" }}
            >
              {stockLoading
                ? 'Checking stock…'
                : uploadLoading
                  ? 'Uploading...'
                  : hasMissingComplianceDocs
                    ? `Missing Docs (${missingComplianceDocs.length})`
                    : !requiredFieldsInfo.isAllComplete
                      ? `Continue (${requiredFieldsInfo.completedCount}/${requiredFieldsInfo.totalCount})`
                      : `Continue to review · FJD ${Number(exchangeType === 'BUY' ? fjdSendAmount || 0 : exchangePreview?.rawAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              }
            </button>
          </div>
        </div>
      </form>
    </FormProvider>
  );
};
